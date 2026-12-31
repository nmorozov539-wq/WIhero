// Book Manifest v1: discovery, validation, defaults and upgrades. Pure, no host imports.
// The manifest lives in extensions.wihero.logic.manifest of one hidden entry per book.
import { DEFAULT_SYNTAX } from './written.js';
import { isObject } from './util.js';
import { routeIdentity } from './route-key.js';

export const FIELD = 'wihero';
export const MANIFEST_VERSION = 1;
export const MANIFEST_ID = 'wihero-manifest';
export const MANIFEST_COMMENT = 'WI Hero book manifest. Keep this entry disabled.';
export const DEFAULT_NEW_FIELD = Object.freeze({ by: 'char', shape: 'line' });
export const DEFAULT_MANIFEST_TEACH = Object.freeze({ on: true, depth: 1 });
export const SIDES = Object.freeze(['left', 'right', 'top', 'bottom']);
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
const ROUTE_STATES = ['waiting', 'open', 'closed', 'happened', 'started'];
const SEGMENTS = ['curve', 'arc', 'straight', 'step'];
const V1_KEYS = ['version', 'syntax', 'teach', 'newField', 'layout'];
const LEGACY_KEYS = ['syntax', 'teach'];
const SIDE_KEYS = ['states', 'fields', 'gin', 'cin'];

/** The stored story logic of an entry, wherever it is: `extensions.wihero`, or the old top-level `wihero`. */
export function rawConfig(entry) {
    return entry?.extensions?.[FIELD] ?? entry?.[FIELD];
}

export const isValidId = id => typeof id === 'string' && ID.test(id);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const unknown = (o, allowed) => Object.keys(o).filter(k => !allowed.includes(k));

/** Whether an entry carries the manifest property, even if the value is malformed. */
export function manifestOf(entry) {
    const config = rawConfig(entry);
    if (!isObject(config) || !Object.prototype.hasOwnProperty.call(config, 'logic')) return null;
    const logic = config.logic;
    if (!isObject(logic) || !Object.prototype.hasOwnProperty.call(logic, 'manifest')) return null;
    return { config, logic, value: logic.manifest };
}
export const hasManifestProperty = entry => manifestOf(entry) !== null;

function syntaxGroup(value, complete) {
    if (!isObject(value)) return { ok: false, error: 'syntax must be an object' };
    const extra = unknown(value, ['line', 'open', 'close']);
    if (extra.length) return { ok: false, error: `syntax has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (complete) {
        if (!['line', 'open', 'close'].every(k => own(value, k) && typeof value[k] === 'string'))
            return { ok: false, error: 'syntax needs string line, open and close' };
    } else {
        for (const k of ['line', 'open', 'close']) {
            if (own(value, k) && typeof value[k] !== 'string')
                return { ok: false, error: `syntax ${k} must be a string` };
        }
    }
    return {
        ok: true,
        value: {
            line: typeof value.line === 'string' ? value.line : DEFAULT_SYNTAX.line,
            open: typeof value.open === 'string' ? value.open : DEFAULT_SYNTAX.open,
            close: typeof value.close === 'string' ? value.close : DEFAULT_SYNTAX.close,
        },
    };
}

function teachGroup(value, complete) {
    if (!isObject(value)) return { ok: false, error: 'teach must be an object' };
    const extra = unknown(value, ['on', 'depth']);
    if (extra.length) return { ok: false, error: `teach has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (complete) {
        if (!own(value, 'on') || typeof value.on !== 'boolean') return { ok: false, error: 'teach on must be true or false' };
        if (!own(value, 'depth') || !Number.isInteger(value.depth) || value.depth < 0 || value.depth > 100)
            return { ok: false, error: 'teach depth must be a whole number from 0 to 100' };
    } else {
        if (own(value, 'on') && typeof value.on !== 'boolean') return { ok: false, error: 'teach on must be true or false' };
        if (own(value, 'depth') && (!Number.isInteger(value.depth) || value.depth < 0 || value.depth > 100))
            return { ok: false, error: 'teach depth must be a whole number from 0 to 100' };
    }
    return {
        ok: true,
        value: {
            // The legacy reader treated an absent on as off, while an absent group was the v1 default.
            on: own(value, 'on') ? value.on : false,
            depth: own(value, 'depth') ? value.depth : 1,
        },
    };
}

function newFieldGroup(value) {
    if (!isObject(value)) return { ok: false, error: 'newField must be an object' };
    const extra = unknown(value, ['by', 'shape']);
    if (extra.length) return { ok: false, error: `newField has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!own(value, 'by') || !own(value, 'shape')) return { ok: false, error: 'newField needs both by and shape' };
    if (!['char', 'user', 'both'].includes(value.by)) return { ok: false, error: 'newField by must be char, user or both' };
    if (!['line', 'block'].includes(value.shape)) return { ok: false, error: 'newField shape must be line or block' };
    return { ok: true, value: { by: value.by, shape: value.shape } };
}

function number(v) {
    return typeof v === 'number' && Number.isFinite(v);
}

function validateOpening(value) {
    if (!isObject(value)) return { ok: false, error: 'opening must be an object' };
    const extra = unknown(value, ['char', 'greeting', 'fp']);
    if (extra.length) return { ok: false, error: `opening has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (typeof value.char !== 'string' || !value.char) return { ok: false, error: 'opening char must be a non-empty string' };
    if (!Number.isInteger(value.greeting) || value.greeting < 0) return { ok: false, error: 'opening greeting must be a whole number from 0' };
    if (own(value, 'fp') && (typeof value.fp !== 'string' || !value.fp)) return { ok: false, error: 'opening fp must be a non-empty string' };
    return { ok: true, value: { char: value.char, greeting: value.greeting, ...(own(value, 'fp') ? { fp: value.fp } : {}) } };
}

function validateFrame(value) {
    if (!isObject(value)) return { ok: false, error: 'frame must be an object' };
    const extra = unknown(value, ['w', 'h']);
    if (extra.length) return { ok: false, error: `frame has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!number(value.w) || value.w <= 0 || !number(value.h) || value.h <= 0)
        return { ok: false, error: 'frame w and h must be positive finite numbers' };
    return { ok: true, value: { w: value.w, h: value.h } };
}

function validateCard(value) {
    if (!isObject(value)) return { ok: false, error: 'card must be an object' };
    const extra = unknown(value, ['x', 'y', 'opening', 'frame', 'sides']);
    if (extra.length) return { ok: false, error: `card has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!number(value.x) || !number(value.y)) return { ok: false, error: 'card x and y must be finite numbers' };
    const out = { x: value.x, y: value.y };
    if (own(value, 'opening')) {
        const o = validateOpening(value.opening);
        if (!o.ok) return o;
        if (own(value, 'frame')) return { ok: false, error: 'an opening card cannot have a frame' };
        out.opening = o.value;
    }
    if (own(value, 'frame')) {
        const f = validateFrame(value.frame);
        if (!f.ok) return f;
        out.frame = f.value;
    }
    if (own(value, 'sides')) {
        if (!isObject(value.sides)) return { ok: false, error: 'sides must be an object' };
        const se = unknown(value.sides, SIDE_KEYS);
        if (se.length) return { ok: false, error: `sides has unknown key${se.length > 1 ? 's' : ''} ${se.join(', ')}` };
        const sides = {};
        for (const k of SIDE_KEYS) {
            if (!own(value.sides, k)) continue;
            if (!SIDES.includes(value.sides[k])) return { ok: false, error: `sides ${k} must be left, right, top or bottom` };
            sides[k] = value.sides[k];
        }
        out.sides = sides;
    }
    return { ok: true, value: out };
}

function validateShape(value) {
    if (!isObject(value)) return { ok: false, error: 'route shape must be an object' };
    const extra = unknown(value, ['dots', 'segments']);
    if (extra.length) return { ok: false, error: `route shape has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!Array.isArray(value.dots)) return { ok: false, error: 'route dots must be a list' };
    const dots = [];
    for (const d of value.dots) {
        if (!isObject(d) || unknown(d, ['u', 'v']).length || !number(d.u) || !number(d.v))
            return { ok: false, error: 'route dots need finite u and v' };
        dots.push({ u: d.u, v: d.v });
    }
    if (!Array.isArray(value.segments) || !value.segments.length)
        return { ok: false, error: 'route segments must be a non-empty list' };
    if (value.segments.length !== dots.length + 1)
        return { ok: false, error: 'route needs one more segment than dots' };
    const segments = [];
    for (const s of value.segments) {
        if (!isObject(s)) return { ok: false, error: 'route segment must be an object' };
        const se = unknown(s, ['type', 'flip', 'tension']);
        if (se.length) return { ok: false, error: `route segment has unknown key${se.length > 1 ? 's' : ''} ${se.join(', ')}` };
        if (!SEGMENTS.includes(s.type)) return { ok: false, error: 'route segment type must be curve, arc, straight or step' };
        if (own(s, 'flip') && typeof s.flip !== 'boolean') return { ok: false, error: 'route segment flip must be true or false' };
        if (own(s, 'tension') && (!number(s.tension) || s.tension < 0 || s.tension > 1))
            return { ok: false, error: 'route segment tension must be from 0 to 1' };
        const seg = { type: s.type };
        if (own(s, 'flip')) seg.flip = s.flip;
        if (own(s, 'tension')) seg.tension = s.tension;
        segments.push(seg);
    }
    return { ok: true, value: { dots, segments } };
}

function validateRoute(value) {
    if (!isObject(value)) return { ok: false, error: 'route must be an object' };
    const extra = unknown(value, ['from', 'to', 'field', 'state', 'gate', 'occurrence', 'dots', 'segments']);
    if (extra.length) return { ok: false, error: `route has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!isValidId(value.from) || !isValidId(value.to)) return { ok: false, error: 'route from and to need valid IDs' };
    const hasField = own(value, 'field'), hasState = own(value, 'state');
    if (hasField === hasState) return { ok: false, error: 'route needs exactly one of field or state' };
    if (hasField && !isValidId(value.field)) return { ok: false, error: 'route field needs a valid field ID' };
    if (hasState && !ROUTE_STATES.includes(value.state)) return { ok: false, error: 'route state is not valid' };
    if (!['when', 'until'].includes(value.gate)) return { ok: false, error: 'route gate must be when or until' };
    if (!Number.isInteger(value.occurrence) || value.occurrence < 0)
        return { ok: false, error: 'route occurrence must be a whole number from 0' };
    if (!Array.isArray(value.dots)) return { ok: false, error: 'route dots must be a list' };
    if (!Array.isArray(value.segments)) return { ok: false, error: 'route segments must be a non-empty list' };
    const shape = validateShape({ dots: value.dots, segments: value.segments });
    if (!shape.ok) return shape;
    return {
        ok: true,
        value: {
            from: value.from,
            to: value.to,
            ...(hasField ? { field: value.field } : { state: value.state }),
            gate: value.gate,
            occurrence: value.occurrence,
            ...shape.value,
        },
    };
}

/** Validate the v1 layout value against the frozen schema and route identity rules. */
export function validateLayout(value) {
    if (!isObject(value)) return { ok: false, error: 'layout must be an object' };
    const extra = unknown(value, ['cards', 'routes']);
    if (extra.length) return { ok: false, error: `layout has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    if (!own(value, 'cards') || !isObject(value.cards)) return { ok: false, error: 'layout needs a cards object' };
    const cards = {};
    for (const key of Object.keys(value.cards)) {
        if (!isValidId(key)) return { ok: false, error: `layout card key "${key}" is not a valid ID` };
        const card = validateCard(value.cards[key]);
        if (!card.ok) return { ok: false, error: `layout card "${key}": ${card.error}` };
        cards[key] = card.value;
    }
    const routes = [];
    if (own(value, 'routes')) {
        if (!Array.isArray(value.routes)) return { ok: false, error: 'layout routes must be a list' };
        const identities = new Set();
        for (const raw of value.routes) {
            const route = validateRoute(raw);
            if (!route.ok) return { ok: false, error: route.error };
            const id = routeIdentity(route.value);
            if (identities.has(id)) return { ok: false, error: `duplicate route identity ${id}` };
            identities.add(id);
            routes.push(route.value);
        }
    }
    const out = { cards };
    if (own(value, 'routes')) out.routes = routes;
    return { ok: true, value: out };
}

/** The pins compatible with one canvas card; automatic sides are never saved. */
export function compatibleSides(rule, sides, { opening = false } = {}) {
    const out = {};
    const problems = [];
    for (const [kind, side] of Object.entries(sides ?? {})) {
        if (!SIDES.includes(side)) { problems.push({ kind, reason: 'not a side' }); continue; }
        const gate = kind === 'gin' ? rule?.when : kind === 'cin' ? rule?.until : null;
        const packEdge = !(rule?.pack && side === 'bottom');
        const ok = packEdge && (kind === 'states' ||
            (kind === 'fields' && !opening && Array.isArray(rule?.fields) && rule.fields.length > 0) ||
            (['gin', 'cin'].includes(kind) && !opening && Array.isArray(gate) && gate.flat().length > 0));
        if (!ok) { problems.push({ kind, reason: 'incompatible with this card' }); continue; }
        out[kind] = side;
    }
    return { sides: Object.keys(out).length ? out : null, problems };
}

export function layoutReferenceError(layout, persistedIds, reservedIds = persistedIds) {
    for (const [key, card] of Object.entries(layout.cards)) {
        if (card.opening && reservedIds.has(key))
            return `layout greeting key "${key}" collides with a book ID`;
    }
    const greetingKeys = new Set(Object.entries(layout.cards).filter(([, c]) => c.opening).map(([k]) => k));
    for (const route of layout.routes ?? []) {
        if (!persistedIds.has(route.to) && !greetingKeys.has(route.to))
            return `route ${routeIdentity(route)} targets missing entry "${route.to}"`;
        if (!persistedIds.has(route.from) && !greetingKeys.has(route.from))
            return `route ${routeIdentity(route)} starts at missing entry "${route.from}"`;
        if (greetingKeys.has(route.to))
            return `route ${routeIdentity(route)} targets a greeting card`;
    }
    return null;
}

/** Check a v1 manifest value in full. Returns { ok, value?, error?, core?, layout? }. */
export function validateManifest(value) {
    if (!isObject(value)) return { ok: false, error: 'manifest must be an object' };
    if (!own(value, 'version')) return { ok: false, error: 'manifest needs version 1' };
    if (value.version !== 1) return { ok: false, error: own(value, 'version') && value.version === 0 ? 'manifest version 0 is not valid' : `unsupported manifest version ${String(value.version)}` };
    const extra = unknown(value, V1_KEYS);
    if (extra.length) return { ok: false, error: `manifest has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
    const core = { version: 1 };
    if (own(value, 'syntax')) {
        const s = syntaxGroup(value.syntax, true);
        if (!s.ok) return { ok: false, error: s.error };
        core.syntax = s.value;
    }
    if (own(value, 'teach')) {
        const t = teachGroup(value.teach, true);
        if (!t.ok) return { ok: false, error: t.error };
        core.teach = t.value;
    }
    if (own(value, 'newField')) {
        const n = newFieldGroup(value.newField);
        if (!n.ok) return { ok: false, error: n.error };
        core.newField = n.value;
    }
    let layout = null;
    if (own(value, 'layout')) {
        const l = validateLayout(value.layout);
        if (!l.ok) return { ok: false, error: l.error, core, layoutError: l.error };
        layout = l.value;
        core.layout = layout;
    }
    return { ok: true, value: core, layout };
}

function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        for (const v of Object.values(value)) freeze(v);
        Object.freeze(value);
    }
    return value;
}

/** Parse a raw manifest payload into its core classification and effective settings. */
export function parseManifest(raw, persistedIds = new Set(), reservedIds = persistedIds, { layout: includeLayout = true } = {}) {
    if (!isObject(raw)) return { status: 'invalid', error: 'manifest must be an object', problems: [] };
    const hasVersion = own(raw, 'version');
    if (!hasVersion) {
        const extra = unknown(raw, LEGACY_KEYS);
        if (extra.length) return { status: 'invalid', error: `legacy manifest has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}` };
        const upgrade = { version: 1 };
        let syntax = DEFAULT_SYNTAX;
        let teach = DEFAULT_MANIFEST_TEACH;
        if (own(raw, 'syntax')) {
            const s = syntaxGroup(raw.syntax, false);
            if (!s.ok) return { status: 'invalid', error: s.error };
            upgrade.syntax = s.value;
            syntax = s.value;
        }
        if (own(raw, 'teach')) {
            const t = teachGroup(raw.teach, false);
            if (!t.ok) return { status: 'invalid', error: t.error };
            upgrade.teach = t.value;
            teach = t.value;
        }
        const effective = freeze({
            version: 1,
            syntax: { ...syntax },
            teach: { ...teach },
            newField: { ...DEFAULT_NEW_FIELD },
        });
        return { status: 'legacy', effective, upgrade, problems: [] };
    }
    if (raw.version !== 1) {
        const v = raw.version;
        const error = v === 0 ? 'manifest version 0 is not valid' : `unsupported manifest version ${JSON.stringify(v)}`;
        return { status: 'invalid', error, problems: [] };
    }
    const extra = unknown(raw, V1_KEYS);
    if (extra.length) return { status: 'invalid', error: `manifest has unknown key${extra.length > 1 ? 's' : ''} ${extra.join(', ')}`, problems: [] };
    const core = { version: 1 };
    if (own(raw, 'syntax')) {
        const s = syntaxGroup(raw.syntax, true);
        if (!s.ok) return { status: 'invalid', error: s.error, problems: [] };
        core.syntax = s.value;
    }
    if (own(raw, 'teach')) {
        const t = teachGroup(raw.teach, true);
        if (!t.ok) return { status: 'invalid', error: t.error, problems: [] };
        core.teach = t.value;
    }
    if (own(raw, 'newField')) {
        const n = newFieldGroup(raw.newField);
        if (!n.ok) return { status: 'invalid', error: n.error, problems: [] };
        core.newField = n.value;
    }
    const effective = freeze({
        version: 1,
        syntax: { ...(core.syntax ?? DEFAULT_SYNTAX) },
        teach: { ...(core.teach ?? DEFAULT_MANIFEST_TEACH) },
        newField: { ...(core.newField ?? DEFAULT_NEW_FIELD) },
    });
    const result = { status: 'valid', effective, upgrade: structuredClone(core), problems: [] };
    if (!includeLayout) return result;
    if (own(raw, 'layout')) {
        const l = validateLayout(raw.layout);
        if (!l.ok) {
            result.layoutState = 'damaged';
            result.layoutError = l.error;
            result.layout = null;
            result.problems.push({ scope: 'layout', message: `Shared layout is damaged: ${l.error}.` });
        } else {
            const ref = layoutReferenceError(l.value, persistedIds, reservedIds);
            if (ref) {
                result.layoutState = 'damaged';
                result.layoutError = ref;
                result.layout = null;
                result.problems.push({ scope: 'layout', message: `Shared layout is damaged: ${ref}.` });
            } else {
                result.layoutState = 'valid';
                result.layout = freeze(structuredClone(l.value));
                result.rawLayout = structuredClone(raw.layout);
            }
        }
    } else result.layoutState = 'absent';
    return result;
}

const validWrapper = (config, logic) => isObject(config) && isObject(logic) &&
    Object.keys(logic).length === 1 && own(logic, 'manifest') &&
    unknown(config, ['id', 'logic']).length === 0;

/**
 * Inspect one book's entries before compiling fields. Finds candidates by the own property logic.manifest.
 * @param {object[]} entries entries of one book (world/book ignored)
 * @param {{ book?: string, layout?: boolean }} [options]
 */
export function analyzeManifest(entries, options = {}) {
    const list = entries ?? [];
    const candidates = list.filter(hasManifestProperty);
    const persistedIds = new Set();
    const v2 = [];
    for (const entry of list) {
        if (hasManifestProperty(entry)) continue;
        const c = rawConfig(entry);
        if (isObject(c) && isValidId(c.id)) persistedIds.add(c.id);
        if (isObject(c) && own(c, 'logic')) v2.push(entry);
    }
    const problems = [];
    let status, effective = null, upgrade = null, raw = null, entry = null, reason = null;
    let layoutState = 'absent', layout = null, rawLayout, layoutError = null;
    const safeguards = [];
    if (!candidates.length) {
        status = v2.length ? 'missing' : 'plain';
        if (status === 'missing') problems.push({ scope: 'missing', message: 'Missing book manifest metadata; using v1 defaults until the next V2 edit.' });
    } else if (candidates.length > 1) {
        status = 'invalid';
        entry = candidates[0];
        const uids = candidates.map(e => e.uid);
        reason = `book has duplicate manifests at uids ${uids.join(', ')}`;
        problems.push({ scope: 'core', message: `Book manifest is invalid: ${reason}.` });
    } else {
        entry = candidates[0];
        raw = manifestOf(entry).value;
        const wrapper = manifestOf(entry);
        if (!validWrapper(wrapper.config, wrapper.logic)) {
            status = 'invalid';
            reason = 'the manifest entry has invalid wrapper metadata';
            problems.push({ scope: 'core', message: `Book manifest is invalid: ${reason}.` });
        } else if (!isValidId(wrapper.config.id)) {
            status = 'invalid';
            reason = wrapper.config.id === undefined ? 'the manifest entry has no Hero ID' : `the manifest entry ID ${JSON.stringify(wrapper.config.id)} is not valid`;
            problems.push({ scope: 'core', message: `Book manifest is invalid: ${reason}.` });
        } else if (list.filter(e => e !== entry).some(e => rawConfig(e)?.id === wrapper.config.id)) {
            status = 'invalid';
            reason = `the manifest Hero ID "${wrapper.config.id}" is used by another entry`;
            problems.push({ scope: 'core', message: `Book manifest is invalid: ${reason}.` });
        } else {
            const parsed = parseManifest(raw, persistedIds, new Set([...persistedIds, wrapper.config.id]), { layout: options.layout !== false });
            if (parsed.status === 'invalid') {
                status = 'invalid';
                reason = parsed.error;
                problems.push({ scope: 'core', message: `Book manifest is invalid: ${parsed.error}.` });
            } else {
                status = parsed.status;
                effective = parsed.effective;
                upgrade = parsed.upgrade;
                layoutState = parsed.layoutState ?? 'absent';
                layout = parsed.layout ?? null;
                rawLayout = parsed.rawLayout;
                layoutError = parsed.layoutError ?? null;
                if (parsed.problems?.length) problems.push(...parsed.problems);
            }
        }
        // Native safeguards are checked even when the payload is damaged: the entry must stay inert.
        const damage = [];
        if (typeof entry.content === 'string' ? entry.content.length : entry.content != null) damage.push('has content');
        const keys = entry.key;
        if (Array.isArray(keys) ? keys.length : keys != null) damage.push('has primary keys');
        const secondary = entry.keysecondary;
        if (Array.isArray(secondary) ? secondary.length : secondary != null) damage.push('has secondary keys');
        if (entry.disable !== true) damage.push('is enabled');
        if (entry.constant === true) damage.push('is constant');
        if (entry.vectorized === true) damage.push('is vectorized');
        if (entry.comment !== MANIFEST_COMMENT) damage.push('has a different comment');
        if (damage.length) {
            safeguards.push(...damage);
            problems.push({
                scope: 'safeguard',
                message: `The manifest entry ${damage.join(', ')}. Keep it disabled, nonconstant and nonvectorized, with the comment "${MANIFEST_COMMENT}" and no content or keys.`,
            });
        }
    }
    if (status !== 'invalid' && !effective) {
        effective = freeze({
            version: 1,
            syntax: { ...DEFAULT_SYNTAX },
            teach: { ...DEFAULT_MANIFEST_TEACH },
            newField: { ...DEFAULT_NEW_FIELD },
        });
        upgrade = { version: 1 };
    }
    return {
        status,
        book: options.book ?? null,
        entry: entry ?? null,
        entryUid: entry?.uid ?? null,
        entryId: entry && isObject(rawConfig(entry)) ? rawConfig(entry).id ?? null : null,
        raw,
        rawLayout,
        effective,
        upgrade,
        layoutState,
        layout,
        layoutError,
        reason,
        problems,
        safeguards,
        persistedIds,
        v2,
        candidates,
        writable: status !== 'invalid',
    };
}

/** Why a book's manifest blocks writes, or null when it is absent or safe. Skips layout validation. */
export function manifestBlockReason(entries) {
    const list = entries ?? [];
    const candidates = list.filter(hasManifestProperty);
    if (!candidates.length) return null;
    if (candidates.length > 1) return `book has duplicate manifests at uids ${candidates.map(e => e.uid).join(', ')}`;
    const entry = candidates[0];
    const wrapper = manifestOf(entry);
    if (!validWrapper(wrapper.config, wrapper.logic)) return 'the manifest entry has invalid wrapper metadata';
    if (!isValidId(wrapper.config.id)) {
        return wrapper.config.id === undefined ? 'the manifest entry has no Hero ID' : `the manifest entry ID ${JSON.stringify(wrapper.config.id)} is not valid`;
    }
    if (list.some(e => e !== entry && rawConfig(e)?.id === wrapper.config.id))
        return `the manifest Hero ID "${wrapper.config.id}" is used by another entry`;
    const parsed = parseManifest(wrapper.value, undefined, undefined, { layout: false });
    return parsed.status === 'invalid' ? parsed.error : null;
}

/** Field settings copied once when the V2 note editor creates a new field. */
export function newFieldSettings(defaults = DEFAULT_NEW_FIELD) {
    const shape = defaults?.shape === 'block' ? 'block' : 'line';
    const by = defaults?.by === 'user' ? 'user' : defaults?.by === 'char' ? 'char' : null;
    return { shape, ...(by ? { by } : {}) };
}
