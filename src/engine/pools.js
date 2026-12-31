// Pool state belongs to the reply snapshot. Store book-local IDs so renames and
// native UID changes preserve draws. A pack opens independently of its pool.
import { getStringHash } from './util.js';

export function pickOf(records, pool, node) {
    return records[pool]?.picks?.find(p => p.id === node.id);
}

export function exhausted(records, pool) {
    return pool.candidates?.length && pool.candidates.every(c => {
        const pick = pickOf(records, pool.key, c.node);
        return pick && !pick.pending;
    });
}

function describe(records, pool) {
    const record = records[pool.key];
    const candidates = pool.candidates.map(({node,alias}) => {
        const r = records[node.key];
        const draw = pickOf(records, pool.key, node);
        const reason = !['waiting','open'].includes(r.status) ? r.status :
            draw ? 'open' : alias || r.eligible ? 'ready' : r.reason || 'waiting for conditions';
        return {id:node.id, name:node.label, pack:!!node.logic.pack, kind:alias ? 'Alias' : node.logic.pack ? 'Pack' : 'Entry', reason, draw};
    });
    const ready = candidates.filter(c => c.reason === 'ready');
    const remaining = candidates.filter(c => !c.draw && c.reason !== 'closed').length;
    const reason = exhausted(records,pool) ? 'Exhausted' : record.status !== 'open' ? record.status :
        !pool.logic.simultaneous && candidates.some(c => c.reason === 'open') ? 'An episode is still open' :
        !ready.length ? 'No eligible candidates' : '';
    return {key:pool.key, name:pool.label, book:pool.book, candidates, remaining, reason, ready, last:record.lastRequest};
}

export const poolViews = (model,state) => (model.pools ?? []).map(pool => describe(state.logic,pool));

export function requestPool(state, pool, trigger, at, message, replayId) {
    const record = state.logic[pool.key];
    const {ready,reason} = describe(state.logic,pool);
    if (replayId && (reason || !ready.some(c => c.id === replayId))) return false;
    record.lastRequest = {at,trigger,reason};
    if (reason) return false;
    const seed = [pool.key,at,message?.send_date,message?.mes,record.picks?.length ?? 0];
    const candidate = replayId ? ready.find(c => c.id === replayId) : ready[getStringHash(JSON.stringify(seed)) % ready.length];
    const pick = {id:candidate.id, at, trigger};
    if (!candidate.pack) pick.pending = true;
    (record.picks ??= []).push(pick);
    record.lastRequest.id = pick.id;
    return true;
}

export function poolForces(model,state) {
    const requests = new Set();
    for (const pool of model.pools ?? []) for (const {node} of pool.candidates) {
        if (pickOf(state.logic,pool.key,node)?.pending && state.logic[node.key].status === 'open') requests.add(node.stKey);
    }
    return requests;
}

// Consume an entry only if ST included it. A budget or probability miss
// releases it for a future request, without scheduling a retry.
export function finishPoolRequests(model,state,fired,at) {
    for (const pool of model.pools ?? []) {
        const r = state.logic[pool.key];
        if (!r.picks) continue;
        r.picks = r.picks.filter(p => {
            if (!p.pending) return true;
            const candidate = pool.candidates.find(c => c.node.id === p.id);
            if (!candidate || !fired.includes(candidate.node.stKey)) {
                r.lastRequest = {...p,reason:'Not sent by SillyTavern',at};
                return false;
            }
            delete p.pending;
            p.sentAt = at;
            return true;
        });
    }
}
