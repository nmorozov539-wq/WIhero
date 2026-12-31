// Pure helpers over a book's data ({ entries: { uid: entry } }) and WI Hero's own settings (BUILD_SPEC 8.2).
// No DOM, no SillyTavern imports, so they are tested with node --test.
import { FIELD, normalize, rawConfig } from '../engine/model.js';
import { hasManifestProperty } from '../engine/manifest.js';
import { slugify, uniqueId } from '../engine/util.js';
import { assertBookWritable, writeConfig } from '../book.js';
import { filterForWrite, filterText, isEmptyFilter } from '../filters.js';
import { perf } from './perf.js';

// ---------------------------------------------------------------- entries

/** keys · perm · vec · off (VISUAL 6.1). */
export const strategyOf = e => e.disable ? 'off' : e.constant ? 'perm' : e.vectorized ? 'vec' : 'keys';
export const STRATEGY_NAME = { keys: 'Keywords', perm: 'Permanent', vec: 'Vectorized', off: 'Off' };
export const STRATEGY_HELP = { keys: 'Fires when a key word appears', perm: 'Always in the prompt (ST: Constant)', vec: 'Fires on a match in meaning, and on key words' };

export function setStrategy(entry, strategy) {
    entry.constant = strategy === 'perm';
    entry.vectorized = strategy === 'vec';
}

/** ST's selectiveLogic values with LAYOUT's words. */
export const LOGIC = [[0, 'And any of'], [3, 'And all of'], [2, 'But none of'], [1, 'But not all of']];
export const logicName = v => (LOGIC.find(([k]) => k === Number(v)) ?? LOGIC[0])[1];

export const entriesOf = data => Object.values(data?.entries ?? {});
export const titleOf = e => e?.comment || (Array.isArray(e?.key) && e.key[0]) || 'Untitled';
export const idOf = e => rawConfig(e)?.id;
/** The story logic in the current shape, or null. Manifests are book metadata, not entries. */
export const configOf = e => { if (hasManifestProperty(e)) return null; const raw = rawConfig(e); return raw ? normalize(raw).config : null; };

/** Where WI Hero files an entry in its settings: `id:<wihero id>`, or `uid:<n>` for one without an id. */
export const cardKey = e => idOf(e) ? `id:${idOf(e)}` : `uid:${e.uid}`;

/** A rough token estimate, shown until ST's own count arrives. */
export const tokenGuess = text => Math.round(String(text ?? '').length / 3.8);
/** The book's size (review 2026-11-11): the rough tokens of every entry that is on, as if all of them were sent. */
export const bookTokens = entries => entries.reduce((n, e) => n + (e.disable ? 0 : tokenGuess(e.content)), 0);
/** "about 1,240 tokens" */
export const tokensText = n => `about ${n.toLocaleString('en-US')} tokens`;

export function freeUid(data) {
    for (let uid = 0; uid < 1_000_000; uid++) if (!(uid in data.entries)) return uid;
    return null;
}

/**
 * Adds a new entry from ST's template, with the book's New entry defaults on top.
 * @returns {object} the entry
 */
export function addEntry(data, template, defaults = {}, fields = {}) {
    assertBookWritable(data);
    const uid = freeUid(data);
    const entry = { uid, ...structuredClone(template), ...structuredClone(defaults), ...fields, uid };
    entry.displayIndex ??= uid;
    data.entries[uid] = entry;
    return entry;
}

/**
 * A new Moment (CONCEPTS 3.13): stored as an entry with no content, switched off so ST never activates it,
 * titled "Moment: <name>", its phrases as key words, flagged `moment: true` in its story logic.
 */
export function addMoment(data, template, name, phrases = []) {
    const entry = addEntry(data, template, {}, { comment: `Moment: ${name}`, key: [...phrases], keysecondary: [], content: '', disable: true, constant: false, vectorized: false });
    writeConfig(data, entry.uid, { id: uniqueId(slugify(name) || `moment-${entry.uid}`, idsIn(data)), moment: true });
    return data.entries[entry.uid];
}

/** The ids used in a book's entries. */
export const idsIn = data => new Set(entriesOf(data).map(idOf).filter(Boolean));

/** A copy of an entry in the same book: a new uid and, if it has story logic, a fresh id (BUILD_SPEC 2.4). */
export function duplicateEntry(data, uid) {
    assertBookWritable(data);
    const source = data.entries[uid];
    const copy = structuredClone(source);
    copy.uid = freeUid(data);
    copy.comment = `${titleOf(source)} copy`;
    data.entries[copy.uid] = copy;
    const config = configOf(source);
    if (config?.id) writeConfig(data, copy.uid, { ...config, id: uniqueId(slugify(copy.comment) || `entry-${copy.uid}`, idsIn(data)) });
    return copy;
}

/**
 * Moves an entry to another book. Its id stays unless the target book has it already. Links to other entries
 * of the old book don't travel (refs are per book), and are left as they are, so the target reports them.
 * @returns {object} the entry in the target book
 */
export function moveEntry(from, uid, to) {
    assertBookWritable(from);
    assertBookWritable(to);
    const entry = structuredClone(from.entries[uid]);
    removeEntry(from, uid);
    entry.uid = freeUid(to);
    to.entries[entry.uid] = entry;
    const config = configOf(entry);
    if (config?.id && idsIn({ entries: Object.fromEntries(Object.entries(to.entries).filter(([k]) => Number(k) !== entry.uid)) }).has(config.id)) {
        writeConfig(to, entry.uid, { ...config, id: uniqueId(config.id, idsIn(to)) });
    }
    return entry;
}

/**
 * Deletes an entry. For a book imported from a card, its `originalData` entry goes too, like ST's own delete
 * (world-info.js deleteWIOriginalDataValue), so a later entry given the same uid doesn't pick up the old one.
 */
export function removeEntry(data, uid) {
    assertBookWritable(data);
    delete data.entries[uid];
    const original = data.originalData?.entries;
    if (!Array.isArray(original)) return;
    // Loose equality like ST's: card uids can be strings.
    const i = original.findIndex(x => x?.uid == uid);
    if (i >= 0) original.splice(i, 1);
}

/** "Copy as text": the name, the key words and the content. */
export function entryAsText(e) {
    const keys = (e.key ?? []).join(', ');
    return [titleOf(e), keys && `Key words: ${keys}`, '', e.content ?? ''].filter(x => x !== false && x !== undefined).join('\n').trim();
}

/** An entry that was never filled in: discarded when its new page is left (LAYOUT "+ New"). */
export const isBlank = e => !e.comment && !(e.key ?? []).length && !(e.content ?? '').trim() && !rawConfig(e);

// ---------------------------------------------------------------- parameters

const POSITIONS = [[0, 'Before character'], [1, 'After character'], [5, 'Before examples'], [6, 'After examples'], [2, 'Top of Author\'s Note'], [3, 'Bottom of Author\'s Note'], [4, 'At depth'], [7, 'Outlet']];
const ROLES = [[0, 'System'], [1, 'User'], [2, 'Assistant']];
const TRI = [[null, 'Use global'], [true, 'Yes'], [false, 'No']];
const BY = [[null, 'Anyone'], ['user', 'Your messages'], ['char', 'Character\'s replies']];
/** ST's generation types (an entry's `triggers`); none picked means all of them. */
export const GEN_TYPES = [['normal', 'Normal'], ['continue', 'Continue'], ['impersonate', 'Impersonate'], ['swipe', 'Swipe'], ['regenerate', 'Regenerate'], ['quiet', 'Quiet']];
const hasGroup = e => !!String(e.group ?? '').trim();

/**
 * Where the character filter gets its choices: the app installs a provider that reads ST's characters and tags
 * ({ chars: [{ key, name }], tags: [{ key, name }] }). Its result is cached until `invalidate()`, which the app
 * calls when a character or the chat changes. `get` stays plain, so tests can replace it.
 */
const NO_CHOICES = () => ({ chars: [], tags: [], personas: [] });
let choicesProvider = NO_CHOICES;
let choices = null;
export const filterChoices = {
    get: () => (choices ??= choicesProvider()),
    setProvider: fn => { choicesProvider = fn ?? NO_CHOICES; choices = null; },
    invalidate: () => { choices = null; },
};
/** Which character filter shape the host supports: 'legacy' (object) or 'modern' (typed items array). */
let filterFormat = 'legacy';
export const filterSupport = {
    get: () => filterFormat,
    set: value => { filterFormat = value === 'modern' ? 'modern' : 'legacy'; },
};

/**
 * The entry page's Parameters (LAYOUT "Entry page"), in groups. Each: { field, label, type, options?, def, unit?, when? }.
 * `by` is WI Hero's own (Who triggers), stored in the story logic.
 */
export const PARAMS = [
    ['Placement', [
        { field: 'position', label: 'Position', type: 'enum', options: POSITIONS, def: 0 },
        { field: 'depth', label: 'Depth', type: 'int', def: 4, min: 0, when: e => Number(e.position) === 4 },
        { field: 'role', label: 'Role', type: 'enum', options: ROLES, def: 0, when: e => Number(e.position) === 4 },
        { field: 'outletName', label: 'Outlet name', type: 'text', def: '', when: e => Number(e.position) === 7 },
        { field: 'order', label: 'Order', type: 'int', def: 100 },
    ]],
    ['Chance and timing', [
        { field: 'probability', label: 'Probability', type: 'int', def: 100, min: 0, max: 100, unit: '%' },
        { field: 'sticky', label: 'Sticky', type: 'int', def: 0, min: 0, unit: ' messages' },
        { field: 'cooldown', label: 'Cooldown', type: 'int', def: 0, min: 0, unit: ' messages' },
        { field: 'delay', label: 'Delay', type: 'int', def: 0, min: 0, unit: ' messages' },
    ]],
    ['Matching', [
        { field: 'scanDepth', label: 'Scan depth', type: 'int', def: null, min: 0, optional: true },
        { field: 'caseSensitive', label: 'Case-sensitive', type: 'enum', options: TRI, def: null },
        { field: 'matchWholeWords', label: 'Whole words', type: 'enum', options: TRI, def: null },
        { field: 'excludeRecursion', label: 'Can\'t be triggered by other entries', type: 'bool', def: false },
        { field: 'preventRecursion', label: 'Doesn\'t trigger other entries', type: 'bool', def: false },
        { field: 'delayUntilRecursion', label: 'Only triggered by other entries', type: 'int', def: 0, min: 0, zero: 'No', unit: '', hint: 'A number is the recursion level it waits for' },
        { field: 'matchPersonaDescription', label: 'Also match the persona description', type: 'bool', def: false },
        { field: 'matchCharacterDescription', label: 'Also match the character description', type: 'bool', def: false },
        { field: 'matchCharacterPersonality', label: 'Also match the character personality', type: 'bool', def: false },
        { field: 'matchCharacterDepthPrompt', label: 'Also match the character\'s note', type: 'bool', def: false },
        { field: 'matchScenario', label: 'Also match the scenario', type: 'bool', def: false },
        { field: 'matchCreatorNotes', label: 'Also match the creator\'s notes', type: 'bool', def: false },
        { field: 'by', label: 'Who triggers', type: 'enum', options: BY, def: null, logic: true },
    ]],
    ['Limits', [
        { field: 'group', label: 'Inclusion group', type: 'text', def: '' },
        { field: 'groupOverride', label: 'Prioritize in its group', type: 'bool', def: false, when: hasGroup },
        { field: 'groupWeight', label: 'Group weight', type: 'int', def: 100, min: 1, when: hasGroup },
        { field: 'useGroupScoring', label: 'Group scoring', type: 'enum', options: TRI, def: null, when: hasGroup },
        { field: 'ignoreBudget', label: 'Ignore budget', type: 'bool', def: false },
        { field: 'characterFilter', label: 'Characters', type: 'chars', def: null },
        { field: 'triggers', label: 'Generation types', type: 'multi', options: GEN_TYPES, def: [], none: 'All' },
        { field: 'automationId', label: 'Automation ID', type: 'text', def: '' },
    ]],
];
export const PARAM_LIST = PARAMS.flatMap(([, list]) => list);

export function paramValue(e, p) {
    if (p.logic) return configOf(e)?.[p.field] ?? p.def;
    const v = e[p.field];
    if (p.field === 'delayUntilRecursion') return v === true ? 1 : Number(v) || 0; // ST stores true for level 1
    if (p.type === 'multi') return Array.isArray(v) ? v : [];
    if (p.type === 'chars') return isEmptyFilter(v) ? null : v;
    return v === undefined || (v === null && p.def !== null) ? p.def : v;
}

export function paramText(e, p) {
    const v = paramValue(e, p);
    if (p.type === 'enum') return (p.options.find(([k]) => k === v || (k !== null && v !== null && String(k) === String(v))) ?? p.options[0])[1];
    if (p.type === 'bool') return v ? 'Yes' : 'No';
    if (p.type === 'multi') return v.length ? p.options.filter(([k]) => v.includes(k)).map(([, l]) => l).join(', ') || p.none : p.none;
    if (p.type === 'chars') return charsText(v);
    if (p.zero && !v) return p.zero;
    if (v === null || v === '' || v === undefined) return p.optional ? 'Use global' : p.type === 'text' ? 'None' : String(p.def);
    return `${v}${p.unit ?? ''}`;
}

/** The character filter in words, for legacy objects and modern typed items. */
export function charsText(v) {
    if (isEmptyFilter(v)) return 'Any';
    return filterText(v, filterChoices.get());
}

export const paramChanged = (e, p) => !isDefault(e, p);
const isDefault = (e, p) => {
    const v = paramValue(e, p);
    if (p.type === 'multi') return !v.length;
    if (p.type === 'chars') return v === null;
    return v === p.def || (v === undefined) || (p.def === null && v === null) || (p.type === 'text' && !v && !p.def) || (p.type === 'bool' && !v && !p.def);
};

/**
 * ST settings WI Hero has no control for. A value that isn't the default is still named in the Parameters summary
 * ("Also set: …"), so nothing is ever hidden.
 */
const UNSHOWN = [
    { field: 'useProbability', def: true, text: v => (v === false ? 'probability off' : null) },
    { field: 'addMemo', def: false, text: () => null }, // ST's own "show the title" switch: nothing to say
];

/** The folded Parameters header: what isn't default, or "Defaults"; then "Also set: …" for anything it can't show. */
export function paramSummary(e) {
    const changed = PARAM_LIST.filter(p => (!p.when || p.when(e)) && !isDefault(e, p));
    const parts = changed.map(p => `${p.label} ${paramText(e, p)}`);
    const also = UNSHOWN.map(u => (e[u.field] === undefined || e[u.field] === u.def ? null : u.text(e[u.field]))).filter(Boolean);
    if (also.length) parts.push(`Also set: ${also.join(', ')}`);
    return parts.length ? parts.join(', ') : 'Defaults';
}

/** Sets a parameter on an entry. `by` goes into the story logic; probability also turns useProbability on, like ST. */
export function setParam(data, uid, p, value) {
    assertBookWritable(data);
    const e = data.entries[uid];
    if (p.logic) {
        const config = { ...(configOf(e) ?? {}) };
        if (value === null) delete config[p.field]; else config[p.field] = value;
        if (!config.id && Object.keys(config).length) config.id = uniqueId(slugify(titleOf(e)) || `entry-${uid}`, idsIn(data));
        writeConfig(data, uid, Object.keys(config).filter(k => k !== 'id').length ? config : (config.id && rawConfig(e) ? config : null));
        return;
    }
    if (p.type === 'chars') {
        const next = filterForWrite(value, filterSupport.get() === 'modern', e.characterFilter);
        // A legacy host editing a modern filter must not flatten it; leave the stored value untouched.
        if (next !== null) e.characterFilter = next;
        return;
    }
    e[p.field] = value;
    if (p.field === 'probability') e.useProbability = true;
}

// ---------------------------------------------------------------- settings (BUILD_SPEC 8.2)

export const DEFAULT_UI = Object.freeze({ openInHero: false, contentFont: 'serif', colorMode: 'standard', bookFolders: {}, books: {}, renamed: {} });

/** Fills in WI Hero's settings in place. */
export function ensureSettings(s) {
    for (const [k, v] of Object.entries(DEFAULT_UI)) if (s[k] === undefined) s[k] = structuredClone(v);
    return s;
}

export const bookSettings = (s, book) => (s.books[book] ??= { defaults: {}, folders: {} });

// ---------------------------------------------------------------- greeting nicknames

/** "Greeting" or "Alt n", the label a greeting has without a nickname. */
const greetingCanonical = n => (n === 0 ? 'Greeting' : `Alt ${n}`);

/**
 * The nickname stored for one greeting, or null. Reads only: it never creates a settings object.
 * @returns {{ name: string, fp: string } | null}
 */
export function storedGreetingName(s, book, avatar, n) {
    if (!avatar) return null;
    const stored = s?.books?.[book]?.greetingNames?.[avatar]?.[n];
    return stored && typeof stored === 'object' ? stored : null;
}

/**
 * How a greeting is named in the UI: the stored nickname while its fingerprint still matches the greeting,
 * otherwise the canonical label. `review` says a nickname exists but the greeting's text has changed since.
 * @returns {{ label: string, canonical: string, review: boolean, stored: { name: string, fp: string } | null }}
 */
export function greetingLabel(s, book, avatar, n, fp) {
    const canonical = greetingCanonical(n);
    const stored = storedGreetingName(s, book, avatar, n);
    const match = !!stored && stored.fp === fp;
    const name = match && typeof stored.name === 'string' ? stored.name.trim() : '';
    return { label: name || canonical, canonical, review: !!stored && !match, stored };
}

/**
 * Saves a greeting nickname (trimmed, at most 40 characters) under `settings.books[book].greetingNames`.
 * Empty or whitespace-only text deletes it. Empty avatar and number maps are pruned; settings are only
 * created when a name is saved.
 * @returns {boolean} whether anything changed
 */
export function setGreetingName(s, book, avatar, n, name, fp) {
    const text = String(name ?? '').trim().slice(0, 40);
    const current = storedGreetingName(s, book, avatar, n);
    if (!text) {
        if (!current) return false;
        const names = s.books[book].greetingNames;
        delete names[avatar][n];
        if (!Object.keys(names[avatar]).length) delete names[avatar];
        if (!Object.keys(names).length) delete s.books[book].greetingNames;
        return true;
    }
    if (!avatar) return false;
    if (current && current.name === text && current.fp === fp) return false;
    const names = (bookSettings(s, book).greetingNames ??= {});
    (names[avatar] ??= {})[n] = { name: text, fp };
    return true;
}

export const folderOf = (s, book, e) => s.books?.[book]?.folders?.[cardKey(e)] ?? '';

export function setFolder(s, book, e, folder) {
    const folders = bookSettings(s, book).folders;
    const f = String(folder ?? '').split('/').map(x => x.trim()).filter(Boolean).join('/');
    if (f) folders[cardKey(e)] = f; else delete folders[cardKey(e)];
}

/** Moves the old build's folder and color (from upgradeBook) into the settings. Colors are dropped (D22). */
export function adoptUiFields(s, book, data, ui) {
    for (const [uid, fields] of Object.entries(ui ?? {})) {
        const e = data.entries[uid];
        if (e && typeof fields.folder === 'string' && fields.folder && !folderOf(s, book, e)) setFolder(s, book, e, fields.folder);
    }
}

/** When an entry gets its first id, its settings move from `uid:` to `id:`. */
export function rekeyEntry(s, book, uid, id) {
    const b = s.books?.[book];
    if (!b) return;
    for (const map of [b.folders, b.canvas?.cards].filter(Boolean)) {
        if (map[`uid:${uid}`] !== undefined && map[`id:${id}`] === undefined) map[`id:${id}`] = map[`uid:${uid}`];
        delete map[`uid:${uid}`];
    }
}

export const bookFolderOf = (s, name) => Object.entries(s.bookFolders).find(([, list]) => list.includes(name))?.[0] ?? '';

export function setBookFolder(s, name, folder) {
    for (const [f, list] of Object.entries(s.bookFolders)) {
        s.bookFolders[f] = list.filter(n => n !== name);
        if (!s.bookFolders[f].length) delete s.bookFolders[f];
    }
    const f = String(folder ?? '').trim();
    if (f) (s.bookFolders[f] ??= []).push(name);
}

/** A book renamed: its settings move, chats keep their state through `renamed` (BUILD_SPEC 4.2, 8.2). */
export function renameBookSettings(s, from, to) {
    if (s.books[from]) { s.books[to] = s.books[from]; delete s.books[from]; }
    const folder = bookFolderOf(s, from);
    if (folder) { setBookFolder(s, from, ''); setBookFolder(s, to, folder); }
    for (const [old, now] of Object.entries(s.renamed)) if (now === from) s.renamed[old] = to;
    s.renamed[from] = to;
    delete s.renamed[to];
}

/**
 * Books that exist under a name a rename left behind: that name is a new book now, so chats stop reading its state
 * as the renamed book's (review 2026-11-09, finding 2). Returns whether anything was dropped.
 */
export function forgetReusedNames(s, names) {
    let dropped = false;
    for (const name of names ?? []) {
        if (s?.renamed && Object.hasOwn(s.renamed, name)) { delete s.renamed[name]; dropped = true; }
    }
    return dropped;
}

export function deleteBookSettings(s, name) {
    delete s.books[name];
    setBookFolder(s, name, '');
}

export function copyBookSettings(s, from, to) {
    if (s.books[from]) s.books[to] = structuredClone({ ...s.books[from], snapshots: [] });
    const folder = bookFolderOf(s, from);
    if (folder) setBookFolder(s, to, folder);
}

// ---------------------------------------------------------------- lists

/**
 * Groups a book's entries for the book page: by folder (nested names kept whole, "" first), by strategy, or none.
 * @returns {[string, object[]][]}
 */
/** The orders entries can be sorted in, inside each folder (LAYOUT "Book page"). */
// `order` is ST's list position (displayIndex, what drag changes); `prompt` is the Order parameter, which places
// the entry in the prompt (higher goes in later, closer to the chat).
export const SORT_NAMES = { order: 'List order', prompt: 'Prompt order', az: 'A–Z', size: 'Largest first', keys: 'Key words first', perm: 'Permanent first', vec: 'Vectorized first' };

/**
 * Sorts entries: ST's list order (displayIndex), prompt order (the Order parameter, then list order), A–Z, or one
 * strategy first (then the rest in list order, off entries last).
 */
/** The Order parameter as ST reads it (100 when unset). */
export const promptOrder = e => (Number.isFinite(Number(e.order)) && e.order !== null && e.order !== '' ? Number(e.order) : 100);

// A shared collator: passing options to localeCompare inside a comparator builds a collation per call.
const HAS_COLLATOR = typeof Intl !== 'undefined' && typeof Intl.Collator === 'function';
const AZ = HAS_COLLATOR ? new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }) : null;
const PLAIN = HAS_COLLATOR ? new Intl.Collator() : null;
const azCompare = (a, b) => AZ ? AZ.compare(a, b) : String(a).localeCompare(String(b), undefined, { sensitivity: 'base', numeric: true });
/** Locale order for folder and group names, with one shared collator. */
export const compareText = (a, b) => PLAIN ? PLAIN.compare(a, b) : String(a).localeCompare(String(b));

export function sortEntries(entries, by = 'order') {
    const started = perf.begin('sort');
    try {
        const order = (a, b) => (a.displayIndex ?? a.uid) - (b.displayIndex ?? b.uid) || a.uid - b.uid;
        const rank = e => { const s = strategyOf(e); return s === by ? 0 : s === 'off' ? 2 : 1; };
        // Decorate-sort-undecorate: titleOf runs once per entry, not twice per comparison.
        if (by === 'az') {
            const keyed = entries.map(e => [titleOf(e), e]);
            keyed.sort(([ta, a], [tb, b]) => azCompare(ta, tb) || order(a, b));
            return keyed.map(([, e]) => e);
        }
        const cmp = by === 'prompt' ? (a, b) => promptOrder(a) - promptOrder(b) || order(a, b)
            : by === 'size' ? (a, b) => tokenGuess(b.content) - tokenGuess(a.content) || order(a, b)
            : SORT_NAMES[by] && by !== 'order' ? (a, b) => rank(a) - rank(b) || order(a, b)
            : order;
        return [...entries].sort(cmp);
    } finally {
        perf.end(started);
    }
}

/**
 * Drag to reorder (book list, "Order" sort only): puts `uids` just before `target`, or just after it, in ST's order,
 * keeping their own order. Only `displayIndex` is written, renumbered 0, 1, 2… over the whole book like ST's own
 * drag in its editor; the Order parameter (`order`, the prompt position) is never touched.
 * @returns {Map<number, number|undefined>|null} each changed entry's old displayIndex (for Undo), or null when
 *   nothing moved.
 */
export function reorderEntries(data, uids, target, after = false) {
    assertBookWritable(data);
    const moving = new Set(uids.map(Number));
    if (moving.has(Number(target))) return null;
    const all = sortEntries(Object.values(data.entries ?? {}).filter(e => !hasManifestProperty(e)), 'order').map(e => e.uid);
    const rest = all.filter(u => !moving.has(Number(u)));
    let at = rest.findIndex(u => Number(u) === Number(target));
    if (at < 0 || !all.some(u => moving.has(Number(u)))) return null;
    if (after) at++;
    rest.splice(at, 0, ...all.filter(u => moving.has(Number(u))));
    const old = new Map();
    rest.forEach((u, i) => { const e = data.entries[u]; if (e.displayIndex !== i) { old.set(u, e.displayIndex); e.displayIndex = i; } });
    return old.size ? old : null;
}

/**
 * Folders are containers: entries are grouped by folder (no folder first, then folders A–Z) and sorted inside each.
 * @returns {[string, object[]][]}
 */
export function groupEntries(entries, by, folder) {
    const groups = new Map();
    for (const e of sortEntries(entries, by)) {
        const k = folder(e);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(e);
    }
    return [...groups.entries()].sort(([a], [b]) => (a !== '') - (b !== '') || compareText(a, b));
}

/**
 * Search (LAYOUT "Search overlay"): book names, folder names, entry names and key words in every book.
 * @param {{ name: string, folder: string, entries: object[], folderOf: (e) => string }[]} books
 * @returns {{ kind: 'entry' | 'book' | 'folder', book?: string, entry?: object, folder?: string, current?: boolean }[]}
 *   the current book's entries first, then other books' entries, then books, then folders.
 */
export function search(books, query, currentBook) {
    const q = String(query ?? '').trim().toLowerCase();
    if (!q) return [];
    const has = t => String(t ?? '').toLowerCase().includes(q);
    const mine = [];
    const others = [];
    const bookHits = [];
    const folders = new Map();
    for (const b of books) {
        if (has(b.name)) bookHits.push({ kind: 'book', book: b.name });
        if (b.folder && has(b.folder)) folders.set(`b:${b.folder}`, { kind: 'folder', folder: b.folder });
        for (const e of b.entries) {
            if (hasManifestProperty(e)) continue;
            const f = b.folderOf(e);
            if (f && has(f)) folders.set(`${b.name}:${f}`, { kind: 'folder', book: b.name, folder: f });
            if (has(titleOf(e)) || (e.key ?? []).some(has)) (b.name === currentBook ? mine : others).push({ kind: 'entry', book: b.name, entry: e, current: b.name === currentBook });
        }
    }
    // In a book, its entries come first; with no book open, the books do.
    if (!currentBook) return [...bookHits, ...folders.values(), ...others];
    return [...mine, ...others, ...bookHits, ...folders.values()];
}

/** Values of the selected entries for bulk Edit…: the value, or MIXED when they differ. */
export const MIXED = Symbol('mixed');
export function commonValue(entries, p) {
    const values = entries.map(e => JSON.stringify(paramValue(e, p) ?? null));
    return new Set(values).size === 1 ? paramValue(entries[0], p) : MIXED;
}

export { FIELD };
