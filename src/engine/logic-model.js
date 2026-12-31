// Logic V2 uses an explicit namespace. Legacy firing gates are never interpreted as state tests.
import { canonical, getStringHash, isObject, phraseMatcher } from './util.js';
import { compileSyntax, normLabel, syntaxProblems } from './written.js';

const validId = s => typeof s === 'string' && /^[a-zA-Z0-9][\w.:-]*$/.test(s);
const list = (v, name) => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || !v.every(isObject)) throw Error('invalid ' + name);
    return v;
};
const check = (ok, message) => { if (!ok) throw Error(message); };
const allowed = (obj, names) => {
    for (const key of Object.keys(obj)) check(names.includes(key), 'unknown logic setting ' + key);
};

export function compileLogic(nodes, options, report, greetingInfo, manifestBooks = new Map()) {
    const logic = [...nodes.values()].filter(n => n.logic !== undefined);
    const writers = new Map();
    const prepare = (node, fn) => {
        if (node.blocked) return;
        try { fn(); } catch (e) { report(node, e.message); }
    };
    for (const node of logic) prepare(node, () => {
        const c = node.logic;
        check(!node.opens.all.length && !node.closes.length, 'legacy outgoing rule targets this V2 object');
        check(isObject(c), 'logic must be an object');
        allowed(c, ['manifest', 'moment', 'pack', 'pool', 'simultaneous', 'enabled', 'by', 'parent', 'when', 'until', 'live', 'delay', 'text', 'fields', 'aliases', 'masks']);
        for (const flag of ['pack', 'moment', 'enabled', 'pool', 'simultaneous']) check(c[flag] === undefined || typeof c[flag] === 'boolean', 'invalid ' + flag);
        check([c.pack, c.moment, c.manifest].filter(Boolean).length <= 1, 'conflicting object types');
        node.functional = !!(c.pack || c.moment || c.manifest);
        node.off = node.functional ? c.enabled === false : node.disabled;
        node.fields = new Map();
        node.aliases = [];
        if (c.manifest !== undefined) {
            check(isObject(c.manifest) && Object.keys(c).length === 1, 'invalid manifest');
            node.off = true;
            return;
        }
        check(c.text === undefined || typeof c.text === 'string', 'invalid field template');
        check(!c.pool || c.pack, 'a pool needs a zone');
        check(c.pool || c.simultaneous === undefined, 'only a pool can allow simultaneous episodes');
        if (c.pool) node.candidates = [];
        check(!node.functional || !(c.text || c.fields || c.masks || (c.aliases && (!c.pack || c.pool))), 'functional entries cannot own lore');
        check(!c.pack || !c.by, 'packs have no activation strategy');
        check(!c.pack || c.parent === undefined, 'packs cannot nest');
        check(c.delay === undefined || (Number.isSafeInteger(c.delay) && c.delay >= 0), 'invalid delay');
        check(!c.by || ['char', 'user'].includes(c.by), 'invalid speaker');
        if (c.moment) {
            check(node.phrases.length, 'Moment needs a phrase');
            node.moment = { phrases: node.phrases, by: c.by };
            node.matches = node.phrases.map(phraseMatcher);
        } else node.by = c.by ?? null;
        for (const f of list(c.fields, 'fields')) {
            allowed(f, ['id', 'label', 'prompt', 'shape', 'start', 'numeric', 'append', 'list', 'by', 'teachWhen', 'live']);
            check(validId(f.id) && !node.fields.has(f.id), 'missing or duplicate field ID');
            check(typeof f.label === 'string' && f.label.trim(), 'field needs a label');
            const label = f.label.replace(/{{user}}/gi, () => options.user ?? '{{user}}').trim();
            const start = f.list ? f.start ?? [] : String(f.start ?? '');
            check(!f.list || (!f.numeric && !f.append && Array.isArray(start) && start.every(x => typeof x === 'string')), 'invalid list field');
            check(!f.by || ['char', 'user'].includes(f.by), 'invalid field speaker');
            check(!f.numeric || (!f.append && (!start || Number.isFinite(Number(start)))), 'invalid numeric field');
            const field = { ...f, field: true, label, start, key: node.key + '|f:' + f.id, entryKey: node.key,
                shape: f.shape === 'block' ? 'block' : 'line', describe: String(f.prompt ?? '').replace(/{{user}}/gi, () => options.user ?? '{{user}}') };
            node.fields.set(f.id, field);
        }
    });

    for (const node of logic) prepare(node, () => {
        const c = node.logic;
        if (c.manifest) return;
        const source = id => {
            const n = nodes.get(node.book + '/' + id);
            check(validId(id) && isObject(n?.logic) && !n.logic.manifest, 'missing Logic V2 source ' + id);
            return n;
        };
        const pack = id => {
            const n = source(id);
            check(n.logic.pack === true, id + ' is not a pack');
            return n.key;
        };
        if (c.parent !== undefined) {
            const owner = pack(c.parent);
            if (nodes.get(owner).logic.pool) {
                check(!node.functional, 'only entries can live inside pools');
                node.poolKey = owner;
            } else node.parent = owner;
        }
        const item = (ref, closing) => {
            if ('greeting' in ref) {
                allowed(ref, ['greeting', 'char', 'name', 'fp']);
                check(!closing && typeof ref.char === 'string' && Number.isInteger(ref.greeting) && ref.greeting >= 0, 'invalid greeting gate');
                const g = greetingInfo(node.book, ref);
                const fp = options.greetingFp?.(ref.char, ref.greeting);
                const valid = !options.greetingFp || (fp != null && (ref.fp === undefined || String(fp) === String(ref.fp)));
                if (!valid) report(node, 'unmatched greeting ' + g.key, { warning: true });
                return { greeting: '@' + ref.char + ':' + ref.greeting, valid: valid && (options.activeAvatar === undefined || ref.char === options.activeAvatar) };
            }
            if ('moment' in ref) {
                allowed(ref, ['moment']);
                const n = source(ref.moment);
                check(n.logic.moment, 'expected a Moment');
                return { moment: n.key };
            }
            const n = source(ref.id);
            if ('field' in ref) {
                allowed(ref, ['field', 'id', 'op', 'value']);
                const field = n.fields?.get(ref.field);
                const op = ref.op ?? '=';
                check(field && !field.list && ref.value != null && (['=', '!='].includes(op) || (field.numeric && ['<', '>', '<=', '>='].includes(op))), 'invalid field comparison');
                check(!field.numeric || Number.isFinite(Number(ref.value)), 'invalid numeric comparison');
                return { key: n.key, field, op, value: ref.value };
            }
            allowed(ref, ['id', 'state']);
            check(['waiting', 'open', 'closed'].includes(ref.state), 'invalid state test');
            return { key: n.key, state: ref.state };
        };
        // A flat list is one AND row. An array of rows supplies alternatives.
        const gate = (raw, owner, live, closing = false) => {
            if (raw === undefined) return null;
            check(Array.isArray(raw) && raw.length, 'empty gate');
            const rows = (Array.isArray(raw[0]) ? raw : [raw]).map(row => {
                check(list(row, 'row').length, 'empty row');
                return row.map(ref => item(ref, closing));
            });
            // Broken or out-of-scope greetings cannot inherit a remembered match from
            // another avatar. Fingerprint checks do not change unrelated gate keys.
            const valid = rows.flat().filter(r => r.greeting).map(r => r.valid);
            return { rows, memory: live ? null : owner + ':' + getStringHash(canonical([raw, valid])) };
        };
        if (c.pool) {
            node.trigger = gate(c.when, 'draw', true);
        } else if (Array.isArray(c.live)) {
            node.when = gate(c.when, 'when', true);
            check(node.when && c.live.length === node.when.rows.length && c.live.every(v => typeof v === 'boolean'), 'invalid live groups');
            // All remembered alternatives share the same consequence. Only a
            // complete Once row may latch it, even when a live row also matches.
            const raw = Array.isArray(c.when[0]) ? c.when : [c.when];
            const once = raw.filter((_, i) => !c.live[i]);
            if (once.length) node.when.once = gate(once, 'when', false);
        } else {
            check(c.live === undefined || typeof c.live === 'boolean', 'invalid live');
            node.when = gate(c.when, 'when', c.live);
        }
        node.until = gate(c.until, 'until', true, true);
        // Retain old field teaching metadata on disk. Only effective Open status controls participation.
        for (const m of list(c.masks, 'masks')) {
            allowed(m, ['name', 'content', 'when', 'live']);
            check(typeof m.name === 'string' && m.name && typeof m.content === 'string' && !node.masks.some(x => x.name === m.name), 'invalid or duplicate mask');
            node.masks.push({ name: m.name, content: m.content, opens: [], closes: [], key: node.key + '|m:' + m.name, gate: gate(m.when, 'mask:' + m.name, m.live) });
        }
        for (const [i, a] of list(c.aliases, 'aliases').entries()) {
            const owner = pack(a.pack);
            if (c.pack) {
                check(nodes.get(owner).logic.pool && !node.poolKey, 'a pack can only belong to one pool');
                allowed(a, ['pack']);
                node.poolKey = owner;
                continue;
            }
            const pool = !!nodes.get(owner).logic.pool;
            if (pool) check(!node.poolKey && !node.aliases.some(x => x.pack === owner), 'duplicate pool membership');
            allowed(a, ['pack', 'priority', 'permanent', 'vectorized', 'keys', 'secondary', 'selectiveLogic', 'probability', 'when', 'live']);
            const priority = a.priority ?? 100;
            check(Number.isSafeInteger(priority), 'invalid alias priority');
            for (const k of ['permanent', 'vectorized']) check(a[k] === undefined || typeof a[k] === 'boolean', 'invalid alias strategy');
            check(!(a.permanent && (a.keys || a.vectorized)), 'choose one alias strategy');
            for (const keys of [a.keys, a.secondary]) check(keys === undefined ||
                (Array.isArray(keys) && keys.every(k => typeof k === 'string' && k.trim())), 'invalid alias keywords');
            check(a.selectiveLogic === undefined || [0,1,2,3].includes(a.selectiveLogic), 'invalid secondary keyword rule');
            check(a.probability === undefined || (Number.isInteger(a.probability) && a.probability >= 0 && a.probability <= 100), 'invalid alias probability');
            node.aliases.push({ ...a, priority, pool, pack: owner, gate: gate(a.when, 'alias:' + i, a.live) });
        }
        for (const text of [c.text ?? node.content, ...node.masks.map(m => m.content)]) {
            for (const [, id] of text.matchAll(/{{field:([^}]+)}}/g)) check(node.fields.has(id), 'missing field ' + id);
        }
        for (const field of node.fields.values()) {
            if (!writers.has(node.book)) {
                const effective = manifestBooks.get(node.book)?.effective;
                writers.set(node.book, {
                    book: node.book, slots: [],
                    syntax: effective?.syntax ?? { line: '[{label}: {value}]', open: '<{label}>', close: '</{label}>' },
                    teach: effective?.teach ?? { on: true, depth: 1 },
                });
            }
            writers.get(node.book).slots.push(field);
        }
    });
    const pools = logic.filter(n => n.candidates);
    for (const n of logic) {
        if (n.poolKey) nodes.get(n.poolKey)?.candidates?.push({node:n, alias:false});
        for (const a of n.aliases ?? []) if (a.pool) nodes.get(a.pack)?.candidates?.push({node:n, alias:true});
    }
    for (const pool of pools) pool.candidates.sort((a,b) => a.node.id < b.node.id ? -1 : 1);
    for (const t of writers.values()) {
        const labels = new Map();
        const duplicates = new Set();
        for (const f of t.slots) {
            const label = normLabel(f.label);
            if (labels.has(label)) {
                duplicates.add(label);
                report(nodes.get(f.entryKey), 'ambiguous field label ' + f.label, { warning: true });
            } else labels.set(label, f);
        }
        const usable = [...labels.entries()].filter(([label]) => !duplicates.has(label)).map(([, f]) => f);
        const problems = syntaxProblems(t.syntax, t.slots);
        t.reader = !problems.length && usable.length ? compileSyntax(t.syntax, usable) : null;
        if (problems.length) report(nodes.get(t.slots[0].entryKey), `invalid field syntax: ${problems.join('; ')}`, { warning: true });
        else if (!t.reader && duplicates.size) report(nodes.get(t.slots[0].entryKey), 'ambiguous field labels; affected trackers are paused', { warning: true });
    }

    // An opening loop needs an independent row to get started. A member can legitimately close its parent.
    const possible = new Set(logic.filter(n => n.blocked).map(n => n.key));
    const deps = n => (n.when?.rows ?? [[]]).map(row => [
        ...(n.parent ? [n.parent] : []),
        ...row.flatMap(r => r.moment ? [r.moment] : r.field || r.state === 'open' || r.state === 'waiting' ? [r.key] : []),
    ]).concat(n.aliases.filter(a => !a.gate).map(a => [a.pack]));
    const pending = new Map(logic.filter(n => !n.blocked).map(n => [n.key, deps(n)]));
    for (let changed = true; changed;) {
        changed = false;
        for (const [key, rows] of pending) if (rows.some(row => row.every(k => possible.has(k)))) {
            possible.add(key);
            pending.delete(key);
            changed = true;
        }
    }
    for (const key of pending.keys()) {
        const path = new Set();
        let k = key;
        while (!path.has(k)) {
            path.add(k);
            k = pending.get(k).flat().find(x => pending.has(x));
        }
        report(nodes.get(key), 'cannot open: ' + [...path, k].join(' → '));
    }
    const consumers = new Map();
    for (const node of logic) {
        const refs = node.when?.rows.flat().map(r => r.key ?? r.moment) ?? [];
        for (const alias of node.aliases ?? []) {
            refs.push(alias.pack);
            for (const ref of alias.gate?.rows.flat() ?? []) refs.push(ref.key ?? ref.moment);
        }
        for (const key of new Set([node.parent, ...refs])) {
            if (!key) continue;
            if (!consumers.has(key)) consumers.set(key, []);
            consumers.get(key).push(node);
        }
    }
    return { logic, writers, consumers, pools };
}
