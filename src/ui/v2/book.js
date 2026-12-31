import { arrangeAliases } from './aliases.js';
import { assertBookWritable, bookIds, writeConfig } from '../../book.js';
import { rawConfig } from '../../engine/model.js';
import { hasManifestProperty, isValidId, validateLayout } from '../../engine/manifest.js';
import { routeKey } from '../../engine/route-key.js';
import { compatibleSides, resolveSharedGreeting } from './layout.js';
import { getStringHash } from '../../engine/util.js';
import { greetingsOf, greetingFingerprint } from '../../chat-state.js';
import { addEntry, titleOf } from '../data.js';
import { readV2Gate, writeV2Gate } from '../v2-gates.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function freshId(taken, prefix) {
    let n = 1;
    while (taken.has(prefix + n)) n++;
    const id = prefix + n;
    taken.add(id);
    return id;
}

export function catalogue(characters) {
    return characters.flatMap(c => !c?.avatar ? [] : greetingsOf(c).flatMap((text, greeting) =>
        text?.trim() ? [{ label: c.name + ' · ' + (greeting ? 'Alt ' + greeting : 'Main'), text,
            ref: { char: c.avatar, greeting, fp: greetingFingerprint(text, getStringHash) } }] : []));
}

// Only relationships require a card. Keeping the rest of the book in rules lets
// the drawer place a native entry without creating Hero metadata for it.
export function connected(rules) {
    const required = new Set();
    for (const [id, r] of Object.entries(rules)) {
        const link = other => { required.add(id); required.add(other); };
        if (r.parent) link(r.parent);
        for (const a of r.aliases ?? []) link(a.pack);
        for (const gate of [r.when, r.until, ...(r.aliases ?? []).map(a => a.when), ...(r.masks ?? []).map(m => m.when)]) {
            for (const ref of gate?.flat() ?? []) link(ref.id ?? ref.moment);
        }
    }
    return required;
}

// Plain native entries get a provisional ID. Only an edit or a reference
// promotes one into the book. Never reinterpret legacy pieces as V2.
export function readGraph(data, openings, layout, shared = null) {
    const taken = bookIds(data);
    const rules = Object.create(null);
    const cards = {};
    const diagnostics = [];
    const hasLocal = layout != null;
    let localLayout = hasLocal ? layout : {};
    let usingShared = !hasLocal && shared != null;
    if (usingShared) {
        const checked = validateLayout(shared);
        if (!checked.ok) {
            diagnostics.push(`Shared layout is damaged: ${checked.error}`);
            usingShared = false;
            localLayout = {};
        } else shared = checked.value;
    }
    const sameGreeting = (a, b) => !!a && !!b && a.char === b.char && a.greeting === b.greeting &&
        (a.fp ?? null) === (b.fp ?? null);
    const greetingId = (ref, saved) => {
        const existing = Object.keys(rules).find(k => sameGreeting(rules[k].opening?.ref, ref));
        if (existing) return existing;
        const id = saved ?? freshId(taken, 'opening');
        const g = (openings ?? []).find(o => o.ref.char === ref.char && o.ref.greeting === ref.greeting &&
            (ref.fp == null || String(ref.fp) === String(o.ref.fp)));
        const label = g?.label ?? (ref.char + ' · ' + ref.greeting);
        rules[id] = { label, opening: { label, ref, text: g?.text ?? '', missing: !g } };
        return id;
    };
    if (!usingShared) {
        for (const [index, ref] of (localLayout.openings ?? []).entries()) {
            const saved = localLayout.openingIds?.[index];
            if (saved && isValidId(saved) && !taken.has(saved)) {
                taken.add(saved);
                greetingId(ref, saved);
            } else greetingId(ref);
        }
    } else {
        for (const [key, card] of Object.entries(shared.cards)) {
            if (!card.opening) continue;
            if (!isValidId(key) || taken.has(key)) {
                diagnostics.push(`Shared layout greeting card "${key}" conflicts with a book ID and is ignored.`);
                continue;
            }
            const matched = resolveSharedGreeting(card.opening, openings);
            if (!matched.ok) {
                diagnostics.push(`Shared layout greeting card "${key}" has a ${matched.reason} and is ignored.`);
                continue;
            }
            taken.add(key);
            greetingId(matched.opening.ref, key);
        }
    }
    const persistedIds = new Set();
    for (const e of Object.values(data.entries ?? {})) {
        if (hasManifestProperty(e)) continue;
        const id = rawConfig(e)?.id;
        if (isValidId(id)) persistedIds.add(id);
    }
    const sharedFrames = new Map(usingShared
        ? Object.entries(shared.cards).filter(([, c]) => c.frame).map(([k, c]) => [k, c.frame])
        : []);
    for (const e of Object.values(data.entries ?? {})) {
        if (hasManifestProperty(e)) continue;
        const config = rawConfig(e);
        if (config && (typeof config !== 'object' || Array.isArray(config))) continue;
        if (config && config.logic === undefined && Object.keys(config).some(k => k !== 'id')) continue;
        const provisional = !config?.id;
        const id = config?.id ?? freshId(taken, 'native' + e.uid + '-');
        if (Object.hasOwn(rules, id) || !isValidId(id)) throw Error('Check entry ID ' + id);
        const logic = structuredClone(config?.logic ?? {});
        const label = titleOf(e);
        const { key, content, disable, extensions, wihero, comment, ...native } = e;
        const r = rules[id] = { ...logic, label, uid: e.uid, provisional,
            entry: { ...structuredClone(native), keys: key ?? [], text: content ?? '' },
            off: logic.moment || logic.pack ? logic.enabled === false : !!disable };
        if (logic.pack) {
            const frame = usingShared ? sharedFrames.get(id) : localLayout.frames?.[id];
            r.frame = { name: label, w: 240, h: 180, ...frame };
        }
        if (logic.fields) {
            r.text ??= content ?? '';
            for (const f of r.fields) f.start = f.list ? f.start ?? [] : String(f.start ?? '');
        }
        for (const kind of ['when', 'until']) if (logic[kind]) r[kind] = readV2Gate(e, kind, greetingId);
    }
    const ids = Object.keys(rules);
    const required = connected(rules);
    const aliasPacks = new Set(ids.flatMap(k => rules[k].aliases?.map(a => a.pack) ?? []));
    for (const id of aliasPacks) if (!rules[id]?.pack) throw Error('Missing alias pack ' + id);
    for (const id of ids) {
        const r = rules[id];
        if (r.parent && !rules[r.parent]?.pack) throw Error('Missing pack for ' + r.label);
        for (const ref of [r.when, r.until].flat(2).filter(Boolean)) {
            if (!Object.hasOwn(rules, ref.id) || (ref.field && !rules[ref.id].fields?.some(f => f.id === ref.field))) throw Error('Missing source for ' + r.label);
        }
    }
    let activeLayout = localLayout;
    if (usingShared) {
        const converted = { manual: true, cards: {}, frames: {}, openings: [], openingIds: [] };
        for (const [key, card] of Object.entries(shared.cards)) {
            if (card.opening) {
                if (!Object.hasOwn(rules, key) || !rules[key].opening) continue;
                const localCard = { x: card.x, y: card.y, placed: true };
                const pins = compatibleSides(rules[key], card.sides, { opening: true });
                for (const p of pins.problems) diagnostics.push(`Shared layout pin ${p.kind} on greeting card "${key}" is ${p.reason} and is ignored.`);
                if (pins.sides) localCard.sides = pins.sides;
                converted.cards['id:' + key] = localCard;
                continue;
            }
            if (!persistedIds.has(key) || !Object.hasOwn(rules, key)) {
                diagnostics.push(`Shared layout card "${key}" is not an entry ID in this book and is ignored.`);
                continue;
            }
            const localCard = { x: card.x, y: card.y, placed: true };
            const pins = compatibleSides(rules[key], card.sides);
            for (const p of pins.problems) diagnostics.push(`Shared layout pin ${p.kind} on "${key}" is ${p.reason} and is ignored.`);
            if (pins.sides) localCard.sides = pins.sides;
            if (card.frame) {
                if (rules[key].pack) {
                    rules[key].frame = { ...rules[key].frame, w: card.frame.w, h: card.frame.h };
                    converted.frames[key] = { w: card.frame.w, h: card.frame.h };
                } else diagnostics.push(`Shared layout frame on "${key}" is ignored because it is not a pack.`);
            }
            converted.cards['id:' + key] = localCard;
        }
        for (const route of shared.routes ?? []) {
            const target = rules[route.to];
            const sourceCard = converted.cards['id:' + route.from];
            if (!target || !sourceCard) {
                diagnostics.push(`Shared layout route from "${route.from}" to "${route.to}" has no placed card and is ignored.`);
                continue;
            }
            const rawGate = target[route.gate];
            if (!Array.isArray(rawGate) || !rawGate.length) {
                diagnostics.push(`Shared layout route from "${route.from}" to "${route.to}" no longer matches a ${route.gate} branch and is ignored.`);
                continue;
            }
            const groups = Array.isArray(rawGate[0]) ? rawGate : [rawGate];
            let occurrence = 0, matched = false;
            for (const row of groups) for (const ref of row) {
                if (!ref || ref.id !== route.from) continue;
                const hit = route.field ? ref.field === route.field : ref.state === route.state;
                if (!hit) continue;
                if (occurrence === route.occurrence) { matched = true; break; }
                occurrence++;
            }
            if (!matched) {
                diagnostics.push(`Shared layout route from "${route.from}" to "${route.to}" no longer matches its ${route.gate} branch and is ignored.`);
                continue;
            }
            const key = routeKey(route.from, { field: route.field, state: route.state }, route.to, route.gate, route.occurrence);
            (sourceCard.routes ??= {})[key] = { dots: structuredClone(route.dots), segments: structuredClone(route.segments) };
        }
        activeLayout = converted;
    }
    let y = 24;
    for (const [key, card] of Object.entries(activeLayout.cards ?? {})) {
        const height = activeLayout.frames?.[key.slice(3)]?.h ?? 60;
        if (!Number.isFinite(card?.x) || !Number.isFinite(card?.y)) continue;
        y = Math.max(y, Math.ceil((card.y + height + 48) / 12) * 12);
    }
    for (const id of ids) {
        const r = rules[id];
        if (r.parent) continue;
        if (!required.has(id) && !r.opening && !activeLayout.cards?.['id:' + id]?.placed &&
            (activeLayout.manual || !(r.pack || r.moment || r.fields?.length))) continue;
        const children = r.pack ? ids.filter(k => rules[k].parent === id) : [];
        const base = activeLayout.cards?.['id:' + id] ?? { x: 96, y, placed: true };
        cards['id:' + id] = structuredClone(base);
        children.forEach((k, i) => {
            cards['id:' + k] = structuredClone(activeLayout.cards?.['id:' + k] ?? { x: base.x, y: base.y + 84 + i * 84, placed: true });
        });
        if (r.pack && !activeLayout.frames?.[id]) r.frame.h = Math.max(180, 84 + children.length * 84);
        if (aliasPacks.has(id)) arrangeAliases(rules,id,k => cards['id:' + k],() => false);
        y = Math.max(y, base.y + (r.frame?.h ?? 60) + 48);
    }
    return { rules, cards, taken, diagnostics };
}

function syncNative(data, entry, patch, created) {
    Object.assign(entry, patch);
    const originals = data.originalData?.entries;
    if (!Array.isArray(originals)) return;
    let original = originals.find(x => x.uid == entry.uid || x.id == entry.uid);
    if (!original && created) originals.push(original = { id: entry.uid });
    if (!original) return;
    const names = { key: 'keys', keysecondary: 'secondary_keys', order: 'insertion_order', disable: 'enabled',
        comment: 'comment', content: 'content', constant: 'constant', selective: 'selective' };
    for (const [k, v] of Object.entries(created ? entry : patch)) {
        if (Object.hasOwn(names, k)) original[names[k]] = k === 'disable' ? !v : structuredClone(v);
        else if (!['extensions', 'uid', 'wihero'].includes(k)) {
            if (k === 'position') original.position = v === 0 ? 'before_char' : 'after_char';
            const key = ['useProbability', 'selectiveLogic', 'characterFilter'].includes(k) ? k :
                k.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
            (original.extensions ??= {})[key] = structuredClone(v);
        }
    }
}

// Prepare an isolated candidate before touching the library's working copy.
// Diff the projection so even a gate on a templated note leaves its fallback intact.
export function stageGraph(data, before, next, template, all = false) {
    assertBookWritable(data);
    const draft = structuredClone(data);
    const needed = new Set();
    for (const r of Object.values(next)) for (const ref of [r.when, r.until].flat(2).filter(Boolean)) needed.add(ref.id);
    for (const [id, r] of Object.entries(next)) {
        if (r.opening) continue;
        const prev = Object.hasOwn(before, id) ? before[id] : Object.values(before).find(x => r.uid != null && x.uid === r.uid);
        const created = r.uid == null;
        const e = created ? addEntry(draft, template) : draft.entries[r.uid];
        if (created && draft.originalData?.entries?.some(x => x.id == e.uid || x.uid == e.uid)) {
            delete draft.entries[e.uid];
            do { e.uid++; } while (draft.entries[e.uid] || draft.originalData.entries.some(x => x.id == e.uid || x.uid == e.uid));
            draft.entries[e.uid] = e;
        }
        const config = rawConfig(e);
        const functional = r.pack || r.moment;
        const patch = {};
        if (created || prev?.label !== r.label || prev?.frame?.name !== r.frame?.name) patch.comment = r.frame?.name ?? r.label;
        if (created || prev?.off !== r.off) patch.disable = functional ? true : !!r.off;
        if (functional && created) Object.assign(patch, { constant: false, vectorized: false, content: '', key: [] });
        for (const [k, v] of Object.entries(r.entry ?? {})) {
            if (['presets', 'uid'].includes(k) || same(prev?.entry?.[k], v)) continue;
            patch[k === 'keys' ? 'key' : k === 'text' ? 'content' : k] = structuredClone(v);
        }
        syncNative(draft, e, patch, created);
        const logic = { ...config?.logic };
        if (functional && (created || prev.off !== r.off)) logic.enabled = !r.off;
        for (const k of ['parent', 'moment', 'pack', 'pool', 'simultaneous', 'by', 'delay', 'fields', 'text', 'aliases']) {
            if (same(prev?.[k], r[k])) continue;
            if (r[k] === undefined) delete logic[k];
            else logic[k] = r[k];
        }
        const changes = ['when', 'until'].filter(k => !same(prev?.[k], r[k]) ||
            r[k]?.flat().some(ref => ref.state === 'started' && !same(before[ref.id]?.opening?.ref, next[ref.id].opening.ref)));
        if (!config && !all && !needed.has(id) && !created && !changes.length && !Object.keys(logic).length) continue;
        if (!config || !same(config.logic, logic)) writeConfig(draft, e.uid, { id, logic });
        for (const kind of changes) writeV2Gate(draft, e.uid, kind, r[kind] ?? [], k => next[k].opening.ref);
        if (created) r.uid = e.uid;
        if (r.provisional) r.provisional = false;
    }
    return draft;
}
