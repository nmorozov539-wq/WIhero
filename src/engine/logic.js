import { exhausted, pickOf, requestPool } from './pools.js';
export { poolViews } from './pools.js';
import { displayValue, fieldValue, readFields } from './fields.js';

const participating = status => status === 'open' || status === 'waiting';
const normalize = value => String(value).trim().replace(/\.$/, '').trim().toLowerCase();
function compare(ref, raw) {
    if (raw === '') return false;
    const convert = ref.field.numeric ? Number : normalize;
    const a = convert(raw), b = convert(ref.value);
    switch (ref.op) {
        case '=': return a === b;
        case '!=': return a !== b;
        case '>': return a > b;
        case '>=': return a >= b;
        case '<': return a < b;
        case '<=': return a <= b;
    }
}

export function decision(node, state) {
    const record = state.logic?.[node.key];
    const status = node.blocked ? 'blocked' : record?.status ?? 'blocked';
    return { status, mask: participating(status) ? record.mask ?? null : null, text: record?.reason ?? status };
}

// Evaluate a complete message. Resolve availability first, then commit irreversible effects
// together. Repeat only when a closure or occurrence supplies a new fact.
function resolve(state, model, greeting, message, at, tick, seed = message) {
    const records = state.logic;
    const nodes = model.logic;
    const met = (gate, record, statuses) => !gate || (gate.memory && record.memory[gate.memory]) ||
        (gate.once && met(gate.once, record, statuses)) || gate.rows.some(row => row.every(r => {
            if (r.greeting) return r.valid && greeting === r.greeting;
            if (r.moment) return records[r.moment].occurred !== undefined && statuses.get(r.moment) === 'closed';
            const status = statuses.get(r.key);
            return r.field ? status === 'open' && compare(r, fieldValue(state, r.field)) : status === r.state;
        }));
    const fixed = n => n.blocked ? 'blocked' : n.off ? 'off' : state.closed[n.key] || exhausted(records,n) ? 'closed' : null;
    const inherited = (n, statuses) => {
        const parent = statuses.get(n.parent);
        if (parent === 'blocked' || n.blocked) return 'blocked';
        if (parent === 'off' || n.off) return 'off';
        if (parent === 'closed' || state.closed[n.key] || exhausted(records,n)) return 'closed';
        return parent === 'waiting' ? 'waiting' : null;
    };
    // Resolve in the same waves as gate dependencies. Pack order and native
    // entry order cannot decide a tie. Authored alias order does.
    const winner = (node, statuses) => {
        let best = -1;
        for (let i = 0; i < node.aliases.length; i++) {
            const a = node.aliases[i];
            if ((a.pool ? !pickOf(records,a.pack,node) : statuses.get(a.pack) !== 'open') || !met(a.gate, records[node.key], statuses)) continue;
            if (best < 0 || a.priority > node.aliases[best].priority) best = i;
        }
        return best;
    };
    const unstable = new Set();
    const requested = new Set();
    // The first observation after writes uses the previous effective states. An outcome
    // remains visible to every receiver even if another field just ended the scene.
    const before = message && new Map(nodes.map(n => [n.key, records[n.key].status]));
    const retire = new Set();
    if (before) for (const n of nodes) {
        const rec = records[n.key];
        if (!participating(rec.status)) continue;
        if (n.until && met(n.until, rec, before)) retire.add(n.key);
        const remember = gate => {
            if (gate?.memory && met(gate, rec, before)) rec.memory[gate.memory] = true;
        };
        remember(n.when?.once ?? n.when);
        for (const m of n.masks) remember(m.gate);
        for (const a of n.aliases) remember(a.gate);
    }
    for (;;) {
        const statuses = new Map(nodes.map(n => [n.key, fixed(n) ?? 'waiting']));
        // Publish each wave together. Only direct consumers of a change need another check.
        let pending = nodes;
        for (let pass = 0; pending.length; pass++) {
            const changes = new Map();
            for (const n of pending) {
                const rec = records[n.key];
                const stopped = inherited(n, statuses);
                const ready = !stopped && met(n.when, rec, statuses);
                const elapsed = (rec.elapsed ?? 0) + (tick && rec.elapsed !== undefined ? 1 : 0);
                const original = stopped || (n.poolKey ? (pickOf(records,n.poolKey,n) ? 'open' : 'waiting') : ready && elapsed >= (n.logic.delay ?? 0) ? 'open' : 'waiting');
                const status = unstable.has(n.key) ? 'blocked' :
                    original === 'waiting' && !n.poolKey && n.aliases.length && winner(n, statuses) >= 0 ? 'open' : original;
                if (statuses.get(n.key) !== status) changes.set(n.key, status);
            }
            const consumers = new Set();
            for (const [key, status] of changes) {
                if (pass > 2 * nodes.length) unstable.add(key);
                statuses.set(key, unstable.has(key) ? 'blocked' : status);
                for (const n of model.consumers.get(key) ?? []) consumers.add(n);
            }
            pending = [...consumers];
        }
        const closing = [];
        for (const node of nodes) {
            const rec = records[node.key];
            rec.status = statuses.get(node.key);
            rec.aliases = [];
            rec.teach = [];
            delete rec.reason;
            if (unstable.has(node.key)) rec.reason = 'unstable dependency: ' + [...unstable].join(' → ');
            if (rec.status === 'waiting' && statuses.get(node.parent) === 'waiting') rec.reason = 'waiting for ' + node.parent;
            if (!participating(rec.status)) {
                if (rec.status === 'off') delete rec.elapsed;
                continue;
            }
            const qualify = gate => {
                if (!met(gate, rec, statuses)) return false;
                if (gate?.memory) rec.memory[gate.memory] = true;
                if (gate?.once && met(gate.once, rec, statuses)) rec.memory[gate.once.memory] = true;
                return true;
            };
            const ready = qualify(node.when) && !inherited(node, statuses);
            if (node.logic.delay) {
                if (!ready) delete rec.elapsed;
                else rec.elapsed = Math.min(node.logic.delay, (rec.elapsed ?? 0) + (tick && rec.elapsed !== undefined ? 1 : 0));
            }
            if (node.poolKey) rec.eligible = ready && (rec.elapsed ?? 0) >= (node.logic.delay ?? 0);
            rec.mask = null;
            for (const m of node.masks) if (qualify(m.gate)) rec.mask = m.name;
            for (const a of node.aliases) if (a.gate) qualify(a.gate);
            if (rec.status === 'open' && node.aliases.length) {
                const index = winner(node, statuses);
                if (index >= 0) rec.aliases.push(index);
            }
            if (rec.status === 'open') for (const f of node.fields.values()) rec.teach.push(f.key);
            if (retire.has(node.key) || (node.until && qualify(node.until))) closing.push([node.key, 'closeGate']);
            else if (node.moment && rec.status === 'open' && message &&
                (!node.moment.by || node.moment.by === (message.is_user ? 'user' : 'char')) &&
                node.matches.some(matches => matches(message.mes))) closing.push([node.key, 'moment']);
        }
        if (!closing.length) {
            let changed = false;
            for (const pool of model.pools ?? []) {
                if (!pool.trigger || pool.blocked) continue;
                const rec = records[pool.key];
                const edges = pool.trigger.rows.map(row => row.every(ref => {
                    if (!ref.moment) return met({rows:[[ref]]},rec,statuses);
                    // A Moment is latched for normal gates. A pool listens to each
                    // matching message, including later visits to the same hub.
                    const src = model.nodes.get(ref.moment);
                    return !!message && records[ref.moment].occurred !== undefined &&
                        statuses.get(ref.moment) === 'closed' &&
                        (!src.moment.by || src.moment.by === (message.is_user ? 'user' : 'char')) &&
                        src.matches.some(match => match(message.mes));
                }));
                const index = edges.findIndex((on,i) => on &&
                    (!rec.edges?.[i] || pool.trigger.rows[i].some(ref => ref.moment)));
                rec.edges = edges;
                if (index < 0 || rec.status !== 'open' || requested.has(pool.key)) continue;
                requested.add(pool.key);
                const trigger = pool.trigger.rows[index].map(ref => {
                    if (ref.greeting) return ref.greeting;
                    const src = model.nodes.get(ref.key ?? ref.moment);
                    return src.label + (ref.field ? ' · ' + ref.field.label + ' ' + ref.op + ' ' + ref.value : ref.state ? ' · ' + ref.state : '');
                }).join(' + ');
                if (requestPool(state,pool,trigger,at,seed)) changed = true;
            }
            if (!changed) break;
            tick = false;
            continue;
        }
        tick = false;
        for (const [key, by] of closing) {
            state.closed[key] = { at, by, wasHolding: false };
            if (by === 'moment') records[key].occurred = at;
        }
    }
}

export function scanLogic(state, model, chat, index, greeting) {
    if (!model.logic?.length) return;
    state.logic ??= {};
    state.fieldEvents = [];
    state.opening = greeting ?? null;
    for (const n of model.logic) state.logic[n.key] ??= { memory: {}, values: {} };
    resolve(state, model, greeting, null, Math.max(0,index), false, chat[0]);
    for (let i = index + 1; i < chat.length; i++) {
        const m = chat[i];
        if (!m || m.is_system || (!m.is_user && i !== 0)) continue;
        readFields(state, model, m);
        resolve(state, model, greeting, m, i, false);
    }
}

export function drawPool(state,model,key,chat,at = chat.length - 1,replayId) {
    const pool = model.pools?.find(n => n.key === key);
    if (!pool || !requestPool(state,pool,'Manual',at,chat[at],replayId)) return false;
    resolve(state, model, state.opening, null, at, false, chat[at]);
    return true;
}

export function advanceLogic(next, model, reply, at) {
    if (!model.logic?.length || !reply || reply.is_system || reply.is_user) return;
    readFields(next, model, reply);
    resolve(next, model, next.opening, reply, at, true);
}

export function renderFields(node, state, mask) {
    const text = node.masks.find(m => m.name === mask)?.content ?? node.logic.text ?? node.content;
    return text.replace(/{{field:([\w.:-]+)}}/g, (raw, id) => {
        const f = node.fields.get(id);
        return f ? displayValue(fieldValue(state, f)) : raw;
    });
}
