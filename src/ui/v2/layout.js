// Portable canvas layout: a pure snapshot of the editor's local arrangement and
// the translation back into the editor's local layout shape.
import { normalize } from '../../link-engine/shape.js';
import { routeBase, routeKey } from '../../engine/route-key.js';
import { compatibleSides, rawConfig } from '../../engine/manifest.js';
import { patchManifest, writeConfig } from '../../book.js';
export { compatibleSides };

const GATES = ['when', 'until'];

/** The local layout settings shape the editor saves for one book. */
export function localLayoutOf(rules, cards) {
    const entries = Object.entries(rules);
    return {
        manual: true,
        openingIds: entries.filter(([, r]) => r.opening).map(([id]) => id),
        cards: structuredClone(cards),
        frames: Object.fromEntries(entries.filter(([, r]) => r.pack).map(([id, r]) => [id, { w: r.frame.w, h: r.frame.h }])),
        openings: entries.filter(([, r]) => r.opening).map(([, r]) => structuredClone(r.opening.ref)),
    };
}

/** Entries the canvas placed without a persisted Hero ID, which must be promoted before sharing. */
export function promotionPlan(rules, cards) {
    const out = [];
    for (const [id, r] of Object.entries(rules)) {
        if (r.opening || r.uid == null) continue;
        const c = cards['id:' + id];
        if (!c || c.placed === false) continue;
        const provisional = r.provisional === true || r.persisted === false;
        if (provisional) out.push({ id, uid: r.uid, label: r.label || `uid ${r.uid}` });
    }
    return out;
}

export function remapRules(rules, map) {
    const out = {};
    const name = id => map.get(id) ?? id;
    for (const [id, r] of Object.entries(rules)) {
        const next = structuredClone(r);
        if (next.parent !== undefined) next.parent = name(next.parent);
        for (const a of next.aliases ?? []) if (a.pack !== undefined) a.pack = name(a.pack);
        for (const kind of GATES) {
            if (!next[kind]) continue;
            for (const row of next[kind]) for (const ref of row) {
                if (ref && typeof ref === 'object' && typeof ref.id === 'string') ref.id = name(ref.id);
            }
        }
        const nextId = name(id);
        if (nextId !== id) next.provisional = false;
        out[nextId] = next;
    }
    return out;
}

export function remapCards(cards, map) {
    const idMap = id => {
        if (typeof id !== 'string') return id;
        if (id.startsWith('id:')) return 'id:' + (map.get(id.slice(3)) ?? id.slice(3));
        return id;
    };
    const sites = k => {
        const parts = k.split('|');
        if (parts.length !== 5) return k;
        parts[0] = map.get(parts[0]) ?? parts[0];
        parts[2] = map.get(parts[2]) ?? parts[2];
        return parts.join('|');
    };
    const out = {};
    for (const [key, card] of Object.entries(cards)) {
        const c = structuredClone(card);
        if (c.routes) c.routes = Object.fromEntries(Object.entries(c.routes).map(([k, v]) => [sites(k), v]));
        out[idMap(key)] = c;
    }
    return out;
}

/** Resolve a shared greeting card against the loaded character greetings. */
export function resolveSharedGreeting(opening, openings) {
    if (!opening || typeof opening.char !== 'string' || !Number.isInteger(opening.greeting) || opening.greeting < 0)
        return { ok: false, reason: 'malformed greeting reference' };
    const match = (openings ?? []).find(o => o.ref?.char === opening.char && o.ref?.greeting === opening.greeting &&
        (opening.fp === undefined || String(opening.fp) === String(o.ref.fp)));
    if (!match) return { ok: false, reason: 'missing or changed greeting' };
    return { ok: true, opening: match };
}

function gateGroups(rule, kind) {
    const value = rule?.[kind];
    if (!Array.isArray(value) || !value.length) return [];
    return Array.isArray(value[0]) ? value : [value];
}

function cleanShape(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const shape = normalize(raw);
    if (!shape) return null;
    const plain = !shape.dots.length && shape.segments.length === 1 &&
        shape.segments[0].type === 'curve' && !shape.segments[0].flip && shape.segments[0].tension === undefined;
    return plain ? null : shape;
}

/**
 * The shared v1 layout snapshot of the editor's current arrangement. Only placed cards are included;
 * provisional IDs are never published. Callers must resolve promotionPlan first.
 */
export function buildSharedLayout(rules, cards) {
    const out = { cards: {}, routes: [] };
    for (const [id, r] of Object.entries(rules)) {
        const c = cards['id:' + id];
        if (!c || c.placed === false || !Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
        const card = { x: c.x, y: c.y };
        const pins = compatibleSides(r, c.sides, { opening: !!r.opening });
        if (r.opening) {
            const ref = r.opening.ref;
            if (!ref?.char || !Number.isInteger(ref.greeting) || ref.greeting < 0)
                throw Error(`Greeting card ${r.label ?? id} has no valid opening reference.`);
            card.opening = { char: ref.char, greeting: ref.greeting, ...(typeof ref.fp === 'string' && ref.fp ? { fp: ref.fp } : {}) };
        } else {
            if (r.provisional) throw Error(`Entry ${r.label ?? id} needs a stable Hero ID before sharing.`);
            if (r.pack) {
                if (!Number.isFinite(r.frame?.w) || r.frame.w <= 0 || !Number.isFinite(r.frame?.h) || r.frame.h <= 0)
                    throw Error(`Pack ${r.label ?? id} needs a usable frame size.`);
                card.frame = { w: r.frame.w, h: r.frame.h };
            }
        }
        if (pins.sides) card.sides = pins.sides;
        out.cards[id] = card;
    }
    for (const [to, target] of Object.entries(rules)) {
        for (const gate of GATES) {
            const counts = new Map();
            for (const row of gateGroups(target, gate)) {
                for (const ref of row) {
                    if (!ref || typeof ref !== 'object' || typeof ref.id !== 'string') continue;
                    const baseKey = routeBase(ref.id, ref, to, gate);
                    const count = counts.get(baseKey) ?? 0;
                    counts.set(baseKey, count + 1);
                    const key = routeKey(ref.id, ref, to, gate, count);
                    const source = out.cards[ref.id];
                    const shape = cleanShape(cards['id:' + ref.id]?.routes?.[key]);
                    if (!source || !shape) continue;
                    const selector = ref.field ? { field: ref.field } : typeof ref.state === 'string' ? { state: ref.state } : null;
                    if (!selector) continue;
                    out.routes.push({
                        from: ref.id, to, ...selector, gate, occurrence: count,
                        dots: shape.dots, segments: shape.segments,
                    });
                }
            }
        }
    }
    if (!out.routes.length) delete out.routes;
    return out;
}

/**
 * Builds an isolated candidate that promotes only the planned placed native entries and publishes the shared layout.
 * Native fields stay untouched; no other entry is written.
 */
export function promoteSharedLayout(data, plan, map, layout) {
    const candidate = structuredClone(data);
    for (const p of plan) {
        const entry = candidate.entries?.[p.uid];
        if (!entry) throw Error('An entry is no longer in the book.');
        if (rawConfig(entry) != null) throw Error('This entry already has Hero settings. Reopen the canvas before sharing.');
        const id = map.get(p.id);
        if (!id) throw Error('Missing stable Hero ID for ' + (p.label || p.id));
        writeConfig(candidate, p.uid, { id, logic: {} });
    }
    patchManifest(candidate, { layout });
    return candidate;
}
