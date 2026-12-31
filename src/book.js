// Writing story logic onto a book's entries. No SillyTavern imports; the editor saves through src/ui/st-books.js.
// See BUILD_SPEC 2 and TECHNICAL_NOTES 9.
import { normalize } from './engine/model.js';
import {
    FIELD, MANIFEST_COMMENT, MANIFEST_ID, analyzeManifest, isValidId, layoutReferenceError,
    manifestBlockReason, rawConfig, validateManifest,
} from './engine/manifest.js';
import { slugify, uniqueId } from './engine/util.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The book's manifest analysis, read from the entries without changing them. */
export function readBookManifest(data, options) {
    return analyzeManifest(Object.values(data?.entries ?? {}), options);
}

/** Throws before mutating a book whose manifest is unsafe, without validating the whole book or its layout. */
export function assertBookWritable(data) {
    const reason = manifestBlockReason(Object.values(data?.entries ?? {}));
    if (reason) {
        throw new Error(`Book manifest is invalid (${reason}). Fix or remove it before editing this book.`);
    }
}

function setConfigRaw(data, uid, config) {
    const entry = data.entries[uid];
    const targets = [entry];
    const original = data.originalData?.entries?.find?.(x => x.uid == entry.uid || x.id == entry.uid);
    if (original) targets.push(original);
    for (const target of targets) {
        delete target[FIELD];
        if (config) {
            if (!target.extensions || typeof target.extensions !== 'object') target.extensions = {};
            target.extensions[FIELD] = structuredClone(config);
        } else if (target.extensions && typeof target.extensions === 'object') {
            delete target.extensions[FIELD];
        }
    }
}

function addManifestEntry(data, manifest) {
    let uid = 0;
    const originals = data.originalData?.entries;
    while (Object.hasOwn(data.entries, uid) || (Array.isArray(originals) && originals.some(e => e.id == uid || e.uid == uid))) uid++;
    const comment = MANIFEST_COMMENT;
    const taken = bookIds(data);
    for (const [key, card] of Object.entries(manifest?.layout?.cards ?? {})) if (card?.opening) taken.add(key);
    const id = uniqueId(MANIFEST_ID, taken);
    data.entries[uid] = {
        uid, comment, content: '', key: [], keysecondary: [], constant: false, vectorized: false,
        disable: true, order: 0, position: 0, displayIndex: uid, selective: true,
    };
    if (Array.isArray(originals)) originals.push({
        id: uid, comment, content: '', keys: [], secondary_keys: [], constant: false,
        enabled: false, insertion_order: 0, position: 'before_char', selective: true,
    });
    setConfigRaw(data, uid, { id, logic: { manifest: structuredClone(manifest) } });
    return uid;
}

/**
 * Sets (or with `config` null, removes) an entry's story logic at `extensions.wihero`, never replacing
 * `extensions`. The old top-level `wihero` is deleted. For a book imported from a card, `originalData` gets the
 * same, so ST's card export keeps it. Unsafe manifests block writes before anything changes.
 */
export function writeConfig(data, uid, config) {
    const analysis = readBookManifest(data);
    if (analysis.status === 'invalid') {
        throw new Error(`Book manifest is invalid (${analysis.reason}). Fix or remove it before editing this book.`);
    }
    const logical = isObject(config?.logic) ? config.logic : null;
    const isManifest = !!logical && own(logical, 'manifest');
    const manifestUid = analysis.entry ? Number(analysis.entryUid) : null;
    const targetUid = Number(uid);
    if (isManifest) {
        if (manifestUid !== null && targetUid !== manifestUid) {
            throw new Error('A book can only have one manifest.');
        }
        if (manifestUid === null && !data.entries?.[uid]) {
            throw new Error('An entry is needed for the book manifest.');
        }
        if (manifestUid !== null && config.id !== analysis.entryId) {
            throw new Error('The book manifest ID cannot be changed.');
        }
        if (Object.keys(logical).length !== 1 || !isObject(config) || Object.keys(config).some(k => k !== 'id' && k !== 'logic') || !isValidId(config.id))
            throw new Error('Invalid book manifest entry metadata');
        if (manifestUid === null && bookIds(data).has(config.id)) {
            throw new Error(`The manifest Hero ID "${config.id}" is used by another entry`);
        }
        if (analysis.layoutState === 'damaged') {
            throw new Error('The shared layout is damaged. Replace or remove it explicitly before changing the book manifest.');
        }
        const checked = validateManifest(logical.manifest);
        if (!checked.ok) throw new Error(`Invalid book manifest: ${checked.error}`);
        if (checked.layout) {
            const reserved = new Set(analysis.persistedIds);
            reserved.add(config.id);
            const ref = layoutReferenceError(checked.layout, analysis.persistedIds, reserved);
            if (ref) throw new Error(`Invalid book manifest: ${ref}`);
        }
    } else {
        if (manifestUid !== null && targetUid === manifestUid) {
            throw new Error('Use the manifest settings action to change the book manifest.');
        }
        if (analysis.entryId && config && isObject(config) && config.id === analysis.entryId) {
            throw new Error('That Hero ID belongs to the book manifest.');
        }
    }
    setConfigRaw(data, uid, config);
    if (logical && !isManifest) ensureManifest(data);
}

/** Portable book settings live in metadata only, even if the native disable switch is flipped. */
export function ensureManifest(data) {
    const analysis = readBookManifest(data);
    if (analysis.status === 'invalid') {
        throw new Error(`Book manifest is invalid (${analysis.reason}). Fix or remove it before editing this book.`);
    }
    if (analysis.status === 'valid') return analysis.entryUid;
    if (analysis.status === 'legacy') {
        const config = rawConfig(analysis.entry);
        setConfigRaw(data, analysis.entry.uid, {
            ...(config ?? {}), id: analysis.entryId, logic: { manifest: structuredClone(analysis.upgrade) },
        });
        return analysis.entryUid;
    }
    return addManifestEntry(data, { version: 1 });
}

function nextManifest(analysis, patch = {}, opts = {}) {
    if (analysis.status === 'invalid') {
        throw new Error(`Book manifest is invalid (${analysis.reason}). Fix or remove it before editing this book.`);
    }
    const touchesLayout = own(patch, 'layout') || opts.replaceLayout || opts.removeLayout;
    if (analysis.layoutState === 'damaged' && !touchesLayout) {
        throw new Error('The shared layout is damaged. Replace or remove it before changing book settings.');
    }
    const base = analysis.status === 'valid'
        ? structuredClone(analysis.raw)
        : analysis.status === 'legacy'
            ? structuredClone(analysis.upgrade)
            : { version: 1 };
    for (const key of ['syntax', 'teach', 'newField']) {
        if (!own(patch, key)) continue;
        if (patch[key] === null || patch[key] === undefined) delete base[key];
        else base[key] = structuredClone(patch[key]);
    }
    if (opts.removeLayout || (own(patch, 'layout') && patch.layout == null)) delete base.layout;
    else if (own(patch, 'layout')) base.layout = structuredClone(patch.layout);
    else if (opts.replaceLayout && patch.replaceLayout) base.layout = structuredClone(patch.replaceLayout);
    const checked = validateManifest(base);
    if (!checked.ok) throw new Error(`Invalid book manifest: ${checked.error}`);
    if (checked.layout) {
        const reserved = new Set(analysis.persistedIds);
        if (analysis.entryId) reserved.add(analysis.entryId);
        const ref = layoutReferenceError(checked.layout, analysis.persistedIds, reserved);
        if (ref) throw new Error(`Invalid book manifest: ${ref}`);
    }
    return checked.value;
}

/**
 * Patches only the named manifest groups. A valid v1 keeps its omitted groups and raw layout; a legacy manifest
 * upgrades to v1 in the same change. Explicit layout replacement/removal can recover a damaged layout.
 */
export function patchManifest(data, patch = {}, opts = {}) {
    const analysis = readBookManifest(data);
    const manifest = nextManifest(analysis, patch, opts);
    if (analysis.entry) {
        const config = rawConfig(analysis.entry) ?? {};
        setConfigRaw(data, analysis.entry.uid, {
            ...config, id: analysis.entryId, logic: { manifest },
        });
        return analysis.entryUid;
    }
    return addManifestEntry(data, manifest);
}

/**
 * Brings every entry of a book to the current shape (BUILD_SPEC 2.3), for a save from WI Hero.
 * @returns {{ changed: number[], ui: Record<number, object> }} uids rewritten, and the old UI fields (folder,
 *   color) per uid, which the caller moves to the extension settings.
 */
export function upgradeBook(data) {
    const analysis = readBookManifest(data);
    if (analysis.status === 'invalid') return { changed: [], ui: {} };
    const changed = [];
    const ui = {};
    for (const [uid, entry] of Object.entries(data.entries ?? {})) {
        const raw = rawConfig(entry);
        const topLevel = entry[FIELD] !== undefined;
        if (raw === undefined || raw === null) {
            if (topLevel) { setConfigRaw(data, uid, null); changed.push(Number(uid)); }
            continue;
        }
        const { config, ui: fields, legacy } = normalize(raw);
        if (!legacy && !topLevel) continue;
        if (Object.keys(fields).length) ui[uid] = fields;
        const empty = config && typeof config === 'object' && !Array.isArray(config) && !Object.keys(config).length;
        // A book with a legacy manifest keeps it until an intentional V2 edit or settings save.
        if (empty) setConfigRaw(data, uid, null);
        else setConfigRaw(data, uid, config);
        changed.push(Number(uid));
    }
    return { changed, ui };
}

/** A new id for an entry: a slug of its title (or first keyword), unique within the book (BUILD_SPEC 2.4). */
export function newId(entry, taken) {
    const base = slugify(entry.comment || entry.key?.[0]) || `entry-${entry.uid}`;
    return uniqueId(base, taken);
}

/** The ids used in a book. */
export const bookIds = data => new Set(Object.values(data.entries ?? {}).map(e => rawConfig(e)?.id).filter(id => typeof id === 'string'));
export { FIELD, isValidId };
