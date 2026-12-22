// SillyTavern character filters: the legacy 1.19 object and the 1.20 array of typed, stated items.
// Pure: no SillyTavern or DOM imports, so the editor, Preview and tests share the same rules.

export const FILTER_TYPES = Object.freeze(['character', 'tag', 'persona']);
export const FILTER_STATES = Object.freeze(['oneOf', 'required', 'excluded']);
export const FILTER_STATE_TEXT = Object.freeze({ oneOf: 'One of', required: 'Required', excluded: 'Excluded' });

export const isModernFilter = value => Array.isArray(value);
export const isLegacyFilter = value => !!value && typeof value === 'object' && !Array.isArray(value);
export const isSupportedFilterItem = item => !!item && typeof item === 'object'
    && FILTER_TYPES.includes(item.type) && typeof item.name === 'string' && FILTER_STATES.includes(item.state);

/** Whether a stored filter places no restriction at all (an empty array, empty legacy object, or nothing). */
export function isEmptyFilter(value) {
    if (value === null || value === undefined) return true;
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') {
        const names = Array.isArray(value.names) ? value.names : [];
        const tags = Array.isArray(value.tags) ? value.tags : [];
        return names.length === 0 && tags.length === 0;
    }
    return true;
}

/** Legacy 1.19 object → modern items, following SillyTavern's own migration rules. */
export function legacyToModern(value) {
    if (!isLegacyFilter(value)) return [];
    const names = Array.isArray(value.names) ? value.names : [];
    const tags = Array.isArray(value.tags) ? value.tags : [];
    const items = [];
    if (value.isExclude) {
        for (const name of names) items.push({ type: 'character', name: String(name), state: 'excluded' });
        for (const tag of tags) items.push({ type: 'tag', name: String(tag), state: 'excluded' });
    } else if (names.length && tags.length) {
        // Matches ST 1.20's migration: names become oneOf, tags become required.
        for (const name of names) items.push({ type: 'character', name: String(name), state: 'oneOf' });
        for (const tag of tags) items.push({ type: 'tag', name: String(tag), state: 'required' });
    } else {
        for (const name of names) items.push({ type: 'character', name: String(name), state: 'oneOf' });
        for (const tag of tags) items.push({ type: 'tag', name: String(tag), state: 'oneOf' });
    }
    return items;
}

/** The items an editor works with, preserving every item and extra field as stored. */
export function filterItemsOf(value) {
    if (Array.isArray(value)) return structuredClone(value);
    if (isLegacyFilter(value)) return legacyToModern(value);
    return [];
}

/** Clones a modern filter array (or an empty array) without dropping unknown items/fields. */
export function cloneFilterItems(items) {
    return Array.isArray(items) ? structuredClone(items) : [];
}

/**
 * Applies a new state to one type/name item. `state` null removes matching supported items; otherwise the first
 * matching item changes state in place (keeping its position and any extra fields) and later duplicates do too.
 * Unsupported items are never touched.
 */
export function setFilterItemState(items, type, name, state) {
    const next = cloneFilterItems(items);
    const matches = i => isSupportedFilterItem(next[i]) && next[i].type === type && next[i].name === String(name);
    if (state === null) return next.filter((_, i) => !matches(i));
    let found = false;
    for (let i = 0; i < next.length; i++) {
        if (!matches(i)) continue;
        next[i] = { ...next[i], state };
        found = true;
    }
    if (!found) next.push({ type, name: String(name), state });
    return next;
}

/** The state of one item, or null when it isn't set. */
export function filterItemState(items, type, name) {
    const item = (Array.isArray(items) ? items : []).find(x => isSupportedFilterItem(x) && x.type === type && x.name === String(name));
    return item?.state ?? null;
}

/** Cycles off → oneOf → required → excluded → off. */
export function nextFilterState(state) {
    return state === 'oneOf' ? 'required' : state === 'required' ? 'excluded' : state === 'excluded' ? null : 'oneOf';
}

/** Unknown fields on a modern item, or on a legacy object, that the editors cannot change. */
const ITEM_FIELDS = new Set(['type', 'name', 'state']);
const LEGACY_FIELDS = new Set(['isExclude', 'names', 'tags']);
const hasExtraItemFields = item => !!item && typeof item === 'object' && Object.keys(item).some(k => !ITEM_FIELDS.has(k));
const hasExtraLegacyFields = value => isLegacyFilter(value) && Object.keys(value).some(k => !LEGACY_FIELDS.has(k));

/** Keeps unknown fields from an existing modern item when a write replaces its known fields. */
function mergeModernItem(oldItem, item) {
    if (!isSupportedFilterItem(item) || !isSupportedFilterItem(oldItem)
        || oldItem.type !== item.type || oldItem.name !== item.name) return item;
    const next = { ...item };
    for (const [k, v] of Object.entries(oldItem)) {
        if (ITEM_FIELDS.has(k) || k in next) continue;
        next[k] = structuredClone(v);
    }
    return next;
}

/**
 * A modern write over an existing modern array: keeps unsupported items and unknown item fields verbatim, while
 * still applying the incoming supported rules (so an ordinary clear can remove all of them).
 */
function preserveModernFilter(existing, incoming) {
    if (!Array.isArray(existing)) return incoming;
    const incomingKeys = new Set(incoming.filter(isSupportedFilterItem).map(item => `${item.type}\0${item.name}`));
    const result = incoming.map(item => {
        const old = existing.find(x => isSupportedFilterItem(x) && isSupportedFilterItem(item)
            && x.type === item.type && x.name === item.name);
        return old ? mergeModernItem(old, item) : item;
    });
    const seen = new Set(result.map(item => JSON.stringify(item)));
    existing.forEach((item, index) => {
        const supported = isSupportedFilterItem(item);
        // Unsupported rules always stay. A supported rule with unknown fields is protected too: dropping it would
        // silently discard those fields, so it stays unless the write still edits that same rule.
        if (supported) {
            if (incomingKeys.has(`${item.type}\0${item.name}`) || !hasExtraItemFields(item)) return;
        }
        const raw = JSON.stringify(item);
        if (seen.has(raw)) return;
        seen.add(raw);
        result.splice(Math.min(index, result.length), 0, structuredClone(item));
    });
    return result;
}

/** A value ready to store on an entry for the host's supported format. `existing` protects newer stored data. */
export function filterForWrite(value, modern, existing = undefined) {
    if (modern) {
        let next;
        if (Array.isArray(value)) next = cloneFilterItems(value);
        else if (value === null || value === undefined) next = [];
        else if (isLegacyFilter(value)) next = legacyToModern(value);
        else next = [];
        return Array.isArray(existing) ? preserveModernFilter(existing, next) : next;
    }
    // Never flatten a protected modern filter on a legacy host, whoever asks to write it.
    if (Array.isArray(existing) && existing.length) return null;
    const extras = isLegacyFilter(existing)
        ? Object.fromEntries(Object.entries(existing).filter(([k]) => !LEGACY_FIELDS.has(k)).map(([k, v]) => [k, structuredClone(v)]))
        : {};
    if (value === null || value === undefined) return { ...extras, isExclude: false, names: [], tags: [] };
    if (Array.isArray(value)) {
        // Never flatten a modern filter into the old object: an empty array clears; anything else is left alone.
        return value.length ? null : { ...extras, isExclude: false, names: [], tags: [] };
    }
    if (isLegacyFilter(value)) {
        return { ...extras, ...structuredClone(value), isExclude: !!value.isExclude, names: [...(value.names ?? [])], tags: [...(value.tags ?? [])] };
    }
    return { ...extras, isExclude: false, names: [], tags: [] };
}

/**
 * Why one of these selected entries cannot safely take part in a bulk filter replacement, or null when all can.
 * A bulk edit replaces the whole filter, so any protected/newer data would be lost or flattened.
 */
export function bulkFilterProblem(entries, modern) {
    for (const entry of entries ?? []) {
        const filter = entry?.characterFilter;
        if (!modern && Array.isArray(filter) && filter.length) {
            return 'A selected entry has a newer SillyTavern filter that this version cannot edit.';
        }
        if (Array.isArray(filter)) {
            if (filter.some(item => !isSupportedFilterItem(item))) {
                return 'A selected entry has filter rules this editor cannot change.';
            }
            if (filter.some(hasExtraItemFields)) {
                return 'A selected entry has extra filter fields that would be lost.';
            }
        } else if (hasExtraLegacyFields(filter)) {
            return 'A selected entry has extra filter fields that would be lost.';
        }
    }
    return null;
}

/** Looks up a choice by key, comparing the way ST stores names (strings). */
function findChoice(list, name) {
    const found = (list ?? []).find(x => String(x.key) === String(name));
    return found ? { name: found.name ?? String(name), known: true } : { name: String(name), known: false };
}

function itemLabel(item, choices) {
    if (!item || typeof item !== 'object') return 'unsupported rule';
    const name = item.name === undefined || item.name === null ? '' : String(item.name);
    if (item.type === 'character') {
        const c = findChoice(choices.chars, name);
        return `${c.name}${c.known ? '' : ' (missing)'}`;
    }
    if (item.type === 'tag') {
        const t = findChoice(choices.tags, name);
        return `#${t.name}${t.known ? '' : ' (missing)'}`;
    }
    if (item.type === 'persona') {
        const p = findChoice(choices.personas, name);
        return `persona ${p.name}${p.known ? '' : ' (missing)'}`;
    }
    return `${item.type ?? 'rule'} ${name}`.trim();
}

function rawItemText(item) {
    if (!item || typeof item !== 'object') return String(item);
    const type = item.type ?? 'rule';
    const name = item.name ?? '?';
    const state = item.state ?? '?';
    return `${type} ${name} (${state})`;
}

/** The character filter in words, for both formats. */
export function filterText(value, choices = {}) {
    if (isEmptyFilter(value)) return 'Any';
    if (Array.isArray(value)) {
        const groups = { oneOf: [], required: [], excluded: [] };
        const unsupported = [];
        for (const item of value) {
            if (isSupportedFilterItem(item)) groups[item.state].push(itemLabel(item, choices));
            else unsupported.push(rawItemText(item));
        }
        const parts = [];
        if (groups.oneOf.length) parts.push(`Only ${groups.oneOf.join(', ')}`);
        if (groups.required.length) parts.push(`Requires ${groups.required.join(', ')}`);
        if (groups.excluded.length) parts.push(`All but ${groups.excluded.join(', ')}`);
        if (unsupported.length) parts.push(`Unsupported: ${unsupported.join(', ')}`);
        return parts.length ? parts.join('; ') : 'Any';
    }
    const names = [];
    for (const n of Array.isArray(value?.names) ? value.names : []) {
        const c = findChoice(choices.chars, n);
        names.push(`${c.name}${c.known ? '' : ' (missing)'}`);
    }
    for (const t of Array.isArray(value?.tags) ? value.tags : []) {
        const c = findChoice(choices.tags, t);
        names.push(`#${c.name}${c.known ? '' : ' (missing)'}`);
    }
    if (!names.length) return 'Any';
    return `${value?.isExclude ? 'All but' : 'Only'} ${names.join(', ')}`;
}

// ---------------------------------------------------------------- evaluation

const unknown = missing => ({ verdict: 'unknown', missing });
const fail = reason => ({ verdict: 'fail', reason });
const pass = () => ({ verdict: 'pass', reason: '' });

/**
 * Non-destructive copy of ST's `migrateCharacterFilter` result for evaluation. Stored data is never changed:
 * legacy objects become typed items, invalid/missing states follow the old boolean `exclude` flag, and unknown
 * items/fields stay verbatim.
 */
export function migrateModernFilter(value) {
    if (isLegacyFilter(value)) return legacyToModern(value);
    if (!Array.isArray(value)) return [];
    return value.map(item => {
        if (!item || typeof item !== 'object') return structuredClone(item);
        if (!item.state || !FILTER_STATES.includes(item.state)) {
            const { exclude, ...rest } = structuredClone(item);
            return { ...rest, state: exclude ? 'excluded' : 'oneOf' };
        }
        return structuredClone(item);
    });
}

/** Matches one modern item against the known context; null means the context needed to decide is missing. */
function matchItem(item, context) {
    if (!item || typeof item !== 'object') return false;
    switch (item.type) {
        case 'character':
            if (!('character' in context) || context.character === undefined) return null;
            return Boolean(context.character) && item.name === context.character;
        case 'tag':
            if (!Array.isArray(context.tags)) return null;
            return context.tags.includes(item.name);
        case 'persona':
            if (!('persona' in context) || context.persona === undefined) return null;
            return Boolean(context.persona) && item.name === context.persona;
        default:
            // Native ST's matcher returns false for an unknown type, whatever the state.
            return false;
    }
}

function evaluateModern(filter, context) {
    // Match ST's grouping: state first, then the matcher (which returns false for unknown types). An unknown
    // type therefore cannot satisfy oneOf/required and does not veto as excluded, just like the host.
    const valid = item => !!item && typeof item === 'object';
    const excluded = filter.filter(item => valid(item) && item.state === 'excluded');
    const required = filter.filter(item => valid(item) && item.state === 'required');
    const oneOf = filter.filter(item => valid(item) && item.state === 'oneOf');

    const missing = new Set();
    let sawUnknown = false;
    const check = items => items.map(item => {
        const match = matchItem(item, context);
        if (match === null) { sawUnknown = true; missing.add(item.type); }
        return match;
    });

    // Native order: excluded vetoes, required must all pass, oneOf needs one match if any exist.
    if (check(excluded).some(x => x === true)) return fail('excluded item matched');
    if (check(required).some(x => x === false)) return fail('required item not matched');
    if (oneOf.length) {
        let oneMatched = false;
        const oneOfMissing = new Set();
        let noDecision = false;
        for (const item of oneOf) {
            const match = matchItem(item, context);
            if (match === true) oneMatched = true;
            else if (match === null) { oneOfMissing.add(item.type); noDecision = true; }
        }
        if (!oneMatched && !noDecision) return fail('no oneOf item matched');
        if (!oneMatched) { sawUnknown = true; for (const type of oneOfMissing) missing.add(type); }
    }
    return sawUnknown ? unknown([...missing]) : pass();
}

function evaluateLegacy(filter, context) {
    const names = Array.isArray(filter.names) ? filter.names : [];
    const tags = Array.isArray(filter.tags) ? filter.tags : [];
    if (!names.length && !tags.length) return pass();
    const missing = new Set();
    let unknownPart = false;

    if (names.length) {
        if (context.character === undefined) { missing.add('character'); unknownPart = true; }
        else {
            const included = names.map(String).includes(String(context.character));
            if (filter.isExclude ? included : !included) {
                return fail(filter.isExclude ? 'the character is excluded by the filter' : 'the character is not in the filter');
            }
        }
    }
    if (tags.length) {
        if (!Array.isArray(context.tags)) { missing.add('tags'); unknownPart = true; }
        else {
            const included = context.tags.some(t => tags.map(String).includes(String(t)));
            if (filter.isExclude ? included : !included) {
                return fail(filter.isExclude ? 'a selected tag is excluded by the filter' : 'no selected tag matches the filter');
            }
        }
    }
    return unknownPart ? unknown([...missing]) : pass();
}

/**
 * Evaluates a filter with the target host's semantics. Context fields that aren't known are omitted/undefined;
 * if the result depends on one, verdict is 'unknown' instead of guessing.
 * @param {object} filter Legacy object or modern array.
 * @param {{ character?: string, tags?: string[], persona?: string }} context
 * @param {{ host?: 'modern' | 'legacy' }} [options] host is the SillyTavern format ('modern' = 1.20+).
 * @returns {{ verdict: 'pass' | 'fail' | 'unknown', reason?: string, missing?: string[] }}
 */
export function evaluateFilter(filter, context = {}, { host = 'modern' } = {}) {
    if (isEmptyFilter(filter)) return pass();
    if (host !== 'modern') {
        // ST 1.19 ignores a modern array (its checks read .names/.tags on the object), and load normalizes it
        // to an empty legacy object, so it places no restriction on that host.
        if (Array.isArray(filter)) return pass();
        if (isLegacyFilter(filter)) return evaluateLegacy(filter, context);
        return pass();
    }
    const items = migrateModernFilter(filter);
    if (!items.length) return pass();
    return evaluateModern(items, context);
}

/** Human line for a Preview limitation: why a filter could not be checked. */
export function missingContextText(missing) {
    const names = [...new Set(missing ?? [])].map(m => m === 'tag' || m === 'tags' ? 'character tags' : m === 'persona' ? 'the active persona' : 'the active character');
    return names.length ? names.join(' and ') : 'the filter context';
}

/** Builds filter evaluation context from an ST-shaped context object, without importing ST. */
export function filterContextFromHost(host, { avatar = null, persona } = {}) {
    const context = {};
    if (avatar) {
        const name = String(avatar);
        context.character = name.replace(/\.[^/.]+$/, '');
        const chars = Array.isArray(host?.characters) ? host.characters : null;
        const known = chars?.some(c => c?.avatar === avatar);
        const tagMap = host?.tagMap;
        if (known && tagMap && typeof tagMap === 'object') {
            const tags = tagMap[avatar];
            context.tags = Array.isArray(tags) ? [...tags] : [];
        }
    }
    if (persona !== undefined && persona !== null) context.persona = String(persona);
    return context;
}

/** The persona avatar ID recorded on a user message, in either ST's current or older avatar URL forms. */
export function personaFromMessage(message) {
    if (!message || typeof message !== 'object' || !message.is_user || message.is_system) return null;
    const raw = message.force_avatar;
    if (typeof raw === 'string' && raw) {
        if (raw.startsWith('User Avatars/')) {
            const value = raw.slice('User Avatars/'.length);
            try { return decodeURIComponent(value); } catch { return value; }
        }
        if (raw.startsWith('/thumbnail?') || /^https?:\/\//.test(raw)) {
            try {
                const url = new URL(raw, 'http://local');
                if (url.searchParams.get('type') === 'persona') {
                    const file = url.searchParams.get('file');
                    if (file) return file;
                }
            } catch { /* not a URL */ }
        }
    }
    return null;
}

/** A reply's character avatar in a group chat, from ST's stored message metadata. */
function replyAvatar(message) {
    if (!message || typeof message !== 'object') return null;
    if (typeof message.original_avatar === 'string' && message.original_avatar) return message.original_avatar;
    const raw = message.force_avatar;
    if (typeof raw === 'string' && raw) {
        if (raw.startsWith('/thumbnail?') || /^https?:\/\//.test(raw)) {
            try {
                const url = new URL(raw, 'http://local');
                if (url.searchParams.get('type') === 'avatar') {
                    const file = url.searchParams.get('file');
                    if (file) return file;
                }
            } catch { /* not a URL */ }
        }
    }
    return null;
}

/**
 * The filter context for one historical turn of a chat: the reply's character (fixed for a single-character chat,
 * from the reply in a group chat) and the persona on its user message. Anything not recorded reliably stays absent
 * so evaluation returns 'unknown' instead of inventing story history.
 */
export function filterContextForTurn(host, chat, replyIndex, { avatar = null, group = false } = {}) {
    const reply = chat?.[replyIndex];
    const characterAvatar = group ? replyAvatar(reply) : avatar;
    let persona;
    for (let i = Math.min(replyIndex - 1, (chat?.length ?? 0) - 1); i >= 0; i--) {
        const message = chat[i];
        if (!message?.is_user || message.is_system) continue;
        const parsed = personaFromMessage(message);
        if (parsed) persona = parsed;
        else if (typeof message.original_avatar === 'string' && host?.powerUserSettings?.personas
            && Object.hasOwn(host.powerUserSettings.personas, message.original_avatar)) persona = message.original_avatar;
        break;
    }
    return filterContextFromHost(host, { avatar: characterAvatar, persona });
}

/** Whether an entry has a filter worth showing/evaluating (raw ST field). */
export const entryHasFilter = entry => !isEmptyFilter(entry?.characterFilter);
