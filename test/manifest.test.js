import test from 'node:test';
import assert from 'node:assert/strict';
import {
    analyzeManifest, hasManifestProperty, newFieldSettings, parseManifest, validateLayout, validateManifest,
} from '../src/engine/manifest.js';
import { buildModel, rawConfig } from '../src/engine/model.js';
import { advance, keepAtLoad, settleScan, stateForScan } from '../src/engine/turn.js';
import { runPreview } from '../src/ui/preview.js';
import { patchManifest, readBookManifest, writeConfig, ensureManifest } from '../src/book.js';
import { writeV2Gate, readV2Gate } from '../src/ui/v2-gates.js';
import { readGraph, stageGraph } from '../src/ui/v2/book.js';
import { buildSharedLayout, localLayoutOf, promotionPlan, remapCards, remapRules } from '../src/ui/v2/layout.js';
import { addMoment, duplicateEntry, moveEntry, removeEntry, search, setParam, entriesOf, PARAM_LIST } from '../src/ui/data.js';
import { buildBookCorpus, searchCorpus } from '../src/ui/search.js';
import { canvasBook } from '../src/ui/canvas-graph.js';
import { convertCharacterBook, convertWorldInfoToCharacterBook } from './fixtures/card-book.js';
import { createLibrary } from '../src/ui/st-books.js';
import { getStringHash } from '../src/engine/util.js';
import { greetingFingerprint } from '../src/chat-state.js';

const manifestEntry = (uid, value, extra = {}) => ({
    uid, world: 'B', comment: 'WI Hero book manifest. Keep this entry disabled.',
    key: [], keysecondary: [], constant: false, disable: true, content: '', ...extra,
    extensions: { wihero: { id: 'manifest', logic: { manifest: value } } },
});
const v2 = (uid, id, logic = {}, extra = {}) => ({
    uid, world: 'B', comment: id, key: [id], content: 'Lore ' + id, ...extra,
    extensions: { wihero: { id, logic } },
});
const book = entries => ({ entries: Object.fromEntries(entries.map(e => [e.uid, e])) });

test('manifest discovery is by own property, not ID, name, order or uid', () => {
    const odd = {
        uid: 4, world: 'B', comment: 'not the usual name', content: 'secret', key: [],
        extensions: { wihero: { id: 'something-else', logic: { manifest: { version: 1 } } } },
    };
    assert.equal(hasManifestProperty(odd), true);
    const a = analyzeManifest([v2(2, 'normal'), odd]);
    assert.equal(a.status, 'valid');
    assert.equal(a.entry, odd);
    assert.equal(a.entryUid, 4);
    assert.deepEqual(a.effective.teach, { on: true, depth: 1 });
    assert.deepEqual(a.effective.newField, { by: 'char', shape: 'line' });
    assert.ok(a.problems.some(p => p.scope === 'safeguard' && /content/.test(p.message)));
});

test('v1 defaults are complete, frozen and never mutate the raw payload', () => {
    const raw = { version: 1 };
    const entries = [manifestEntry(0, raw)];
    const a = analyzeManifest(entries);
    assert.equal(a.status, 'valid');
    assert.equal(a.layoutState, 'absent');
    assert.ok(Object.isFrozen(a.effective));
    assert.ok(Object.isFrozen(a.effective.syntax));
    assert.deepEqual(a.effective.syntax, { line: '[{label}: {value}]', open: '<{label}>', close: '</{label}>' });
    assert.deepEqual(raw, { version: 1 });
    assert.equal(entries[0].extensions.wihero.logic.manifest, raw);
    assert.deepEqual(a.upgrade, { version: 1 });
});

test('legacy manifests normalize, preserve empty vs absent teaching, and reject unknown or invalid data', () => {
    const empty = analyzeManifest([manifestEntry(0, {})]);
    assert.equal(empty.status, 'legacy');
    assert.deepEqual(empty.upgrade, { version: 1 });
    assert.equal(empty.effective.teach.on, true);

    const off = analyzeManifest([manifestEntry(0, { teach: { on: false } })]);
    assert.deepEqual(off.effective.teach, { on: false, depth: 1 });
    assert.deepEqual(off.upgrade, { version: 1, teach: { on: false, depth: 1 } });

    const emptyTeach = analyzeManifest([manifestEntry(0, { teach: {} })]);
    assert.deepEqual(emptyTeach.effective.teach, { on: false, depth: 1 });
    assert.deepEqual(emptyTeach.upgrade, { version: 1, teach: { on: false, depth: 1 } });

    const partial = analyzeManifest([manifestEntry(0, { syntax: { line: '{label}={value}' }, teach: { depth: 4 } })]);
    assert.deepEqual(partial.effective.syntax, { line: '{label}={value}', open: '<{label}>', close: '</{label}>' });
    assert.deepEqual(partial.upgrade.syntax, { line: '{label}={value}', open: '<{label}>', close: '</{label}>' });
    assert.equal(partial.effective.teach.on, false);

    for (const bad of [
        { version: 0 }, { version: '1' }, { version: null }, { version: 2 },
        { foo: true }, { syntax: null }, { syntax: { line: 3 } }, { teach: { on: 'yes' } },
        { version: 1, syntax: { line: 'x' } }, { version: 1, teach: { on: true } },
        { version: 1, newField: { by: 'both' } }, { version: 1, newField: { by: 'both', shape: 'line', extra: 1 } },
        { version: 1, teach: { on: true, depth: 101 } }, { version: 1, syntax: null },
    ]) {
        const a = analyzeManifest([manifestEntry(0, bad)]);
        assert.equal(a.status, 'invalid', JSON.stringify(bad));
        assert.deepEqual(analyzeManifest([manifestEntry(0, bad)]).raw, bad);
    }
    for (const malformed of [null, [], 'text', 4]) {
        const a = analyzeManifest([manifestEntry(0, malformed)]);
        assert.equal(a.status, 'invalid');
    }
});

test('duplicate, missing IDs and colliding IDs isolate their book and report affected UIDs', () => {
    const dup = analyzeManifest([manifestEntry(0, { version: 1 }), manifestEntry(1, { version: 1 }, {
        extensions: { wihero: { id: 'second', logic: { manifest: { version: 1 } } } },
    })]);
    assert.equal(dup.status, 'invalid');
    assert.match(dup.reason, /uids 0, 1/);

    const noId = manifestEntry(0, { version: 1 });
    delete noId.extensions.wihero.id;
    assert.equal(analyzeManifest([noId]).status, 'invalid');

    const collision = manifestEntry(0, { version: 1 });
    collision.extensions.wihero.id = 'same';
    assert.equal(analyzeManifest([collision, v2(1, 'same')]).status, 'invalid');
});

test('patchManifest patches one group, keeps identity, upgrades legacy and mirrors originalData', () => {
    const data = book([manifestEntry(0, { teach: { on: false, depth: 3 } }), v2(1, 'hero')]);
    data.entries[0].extensions.other = { keep: true };
    data.originalData = convertWorldInfoToCharacterBook('B', Object.values(data.entries));
    const id = data.entries[0].extensions.wihero.id;
    patchManifest(data, { newField: { by: 'both', shape: 'block' } });
    assert.equal(data.entries[0].uid, 0);
    assert.equal(data.entries[0].extensions.wihero.id, id);
    assert.equal(data.entries[0].extensions.other.keep, true);
    assert.deepEqual(data.entries[0].extensions.wihero.logic.manifest, {
        version: 1,
        teach: { on: false, depth: 3 },
        newField: { by: 'both', shape: 'block' },
    });
    assert.deepEqual(data.originalData.entries[0].extensions.wihero, data.entries[0].extensions.wihero);
    // Native safeguards are never erased by metadata repair.
    data.entries[0].content = 'unexpected lore';
    assert.equal(readBookManifest(data).problems.some(p => p.scope === 'safeguard'), true);
    patchManifest(data, { teach: { on: true, depth: 2 } });
    assert.equal(data.entries[0].content, 'unexpected lore');
});

test('missing manifests are created once on V2 writes and legacy manifests upgrade in the same transaction', () => {
    const data = convertCharacterBook(convertWorldInfoToCharacterBook('B', { 0: { id: 0, keys: ['a'], enabled: true, content: 'Lore', extensions: {} } }));
    assert.equal(readBookManifest(data).status, 'plain');
    writeConfig(data, 0, { id: 'hero', logic: {} });
    writeConfig(data, 0, { id: 'hero', logic: { delay: 1 } });
    assert.equal(Object.keys(data.entries).length, 2);
    const created = data.entries[1];
    assert.equal(created.extensions.wihero.logic.manifest.version, 1);
    assert.equal(created.disable, true);
    assert.equal(created.constant, false);
    assert.equal(created.vectorized, false);
    assert.equal(created.content, '');
    assert.deepEqual(created.key, []);
    assert.deepEqual(created.keysecondary, []);
    assert.equal(data.originalData.entries.at(-1).extensions.wihero.logic.manifest.version, 1);

    const legacy = book([manifestEntry(0, { teach: { on: false } }), v2(1, 'hero')]);
    writeConfig(legacy, 1, { id: 'hero', logic: { delay: 2 } });
    assert.deepEqual(legacy.entries[0].extensions.wihero.logic.manifest, {
        version: 1, teach: { on: false, depth: 1 },
    });
    assert.equal(legacy.entries[0].uid, 0);

    // A taken suggested ID gets a suffix and the manifest is inert.
    const taken = book([v2(0, 'wihero-manifest'), v2(1, 'entry', {})]);
    ensureManifest(taken);
    const m = Object.values(taken.entries).find(hasManifestProperty);
    assert.equal(rawConfig(m).id, 'wihero-manifest-2');
});

test('a damaged layout is ignored, preserves its raw bytes, and blocks settings writes until replaced or removed', () => {
    const damaged = { cards: { entry1: { x: 'nope', y: 0 } } };
    const data = book([manifestEntry(0, { version: 1, layout: damaged }), v2(1, 'entry1', { fields: [{ id: 'f', label: 'F' }] })]);
    const before = JSON.stringify(data);
    const info = readBookManifest(data);
    assert.equal(info.status, 'valid');
    assert.equal(info.layoutState, 'damaged');
    assert.match(info.layoutError, /x and y/);
    const model = buildModel(Object.values(data.entries));
    assert.equal(model.nodes.get('B/entry1').blocked, false);
    assert.equal(model.writers.get('B').reader !== null, true);
    assert.ok(model.issues.some(i => i.warning && /damaged/i.test(i.message)));

    assert.throws(() => patchManifest(data, { teach: { on: false, depth: 1 } }), /damaged/);
    assert.equal(JSON.stringify(data), before);

    // Ordinary story edits preserve the damaged layout raw.
    writeConfig(data, 1, { id: 'entry1', logic: { fields: [{ id: 'f', label: 'F' }], delay: 1 } });
    assert.deepEqual(rawConfig(data.entries[0]).logic.manifest.layout, damaged);
    // Explicit replacement and removal are allowed.
    patchManifest(data, { layout: { cards: { entry1: { x: 12, y: 24 } } } });
    assert.equal(readBookManifest(data).layoutState, 'valid');
    assert.deepEqual(readBookManifest(data).layout.cards.entry1, { x: 12, y: 24 });
    patchManifest(data, { layout: null });
    assert.equal(readBookManifest(data).layoutState, 'absent');
    assert.deepEqual(rawConfig(data.entries[0]).logic.manifest, { version: 1 });
});

test('unsafe manifests suspend only that book and block writes before mutation', () => {
    const messages = [];
    const bad = [manifestEntry(0, { version: 2 }), v2(1, 'v2')];
    const other = [v2(2, 'other', {}, { world: 'C' })];
    const plain = { uid: 3, world: 'B', comment: 'plain', key: ['p'], content: 'Native' };
    const model = buildModel([...bad, plain, ...other]);
    assert.equal(model.nodes.get('B/v2').blocked, true);
    assert.equal(model.writers.has('B'), false);
    assert.equal(model.nodes.get('C/other').blocked, false);
    assert.ok(model.issues.some(i => i.book === 'B' && /Affected entry UIDs: 0, 1/.test(i.message)));
    const state = stateForScan([], model);
    assert.equal(keepAtLoad(plain, model, state, [], new Set()), true);
    assert.equal(keepAtLoad(bad[1], model, state, [], new Set()), false);

    // The preview never includes a manifest as lore, even when enabled with text.
    const enabled = manifestEntry(0, { version: 1 }, { disable: false, content: 'manifest lore', key: ['manifest'] });
    const preview = runPreview({ entries: [enabled, v2(1, 'ok')], model: buildModel([enabled, v2(1, 'ok')]), user: 'manifest', reply: 'ok' });
    assert.equal(preview.results.has('B.0'), false);

    const data = book(bad);
    data.originalData = convertWorldInfoToCharacterBook('B', Object.values(data.entries));
    const frozen = JSON.stringify(data);
    for (const fn of [
        () => writeConfig(data, 1, { id: 'v2', logic: { delay: 1 } }),
        () => writeConfig(data, 0, { id: 'manifest', logic: { manifest: { version: 1 } } }),
        () => ensureManifest(data),
        () => patchManifest(data, { teach: { on: true, depth: 1 } }),
        () => writeV2Gate(data, 1, 'when', [[{ id: 'x', state: 'open' }]]),
        () => stageGraph(data, readGraph(data, []).rules, readGraph(data, []).rules, {}),
        () => duplicateEntry(data, 1),
        () => removeEntry(data, 1),
        () => setParam(data, 1, PARAM_LIST.find(p => p.field === 'order'), 5),
        () => addMoment(data, {}, 'Go'),
    ]) {
        assert.throws(fn, /manifest/i);
        assert.equal(JSON.stringify(data), frozen);
    }
    const from = book([v2(0, 'ok')]);
    const to = book(bad);
    assert.throws(() => moveEntry(from, 0, to), /manifest/i);
    assert.ok(from.entries[0]);
});

test('missing metadata is a warning on V2 books only; plain books stay quiet', () => {
    const plain = buildModel([{ uid: 0, world: 'B', comment: 'Lore', key: ['x'], content: 'Hi' }]);
    assert.deepEqual(plain.issues, []);
    const v2model = buildModel([v2(0, 'a')]);
    assert.equal(v2model.issues.length, 1);
    assert.equal(v2model.issues[0].warning, true);
    assert.match(v2model.issues[0].message, /manifest/i);
});

test('the manifest entry and its metadata stay out of Hero lists, counts, search, canvas and references', () => {
    const data = book([
        manifestEntry(0, { version: 1, newField: { by: 'user', shape: 'block' } }),
        { uid: 1, world: 'B', comment: 'Plain', key: ['plain'], content: 'Native' },
    ]);
    data.entries[0].content = 'leaked';
    data.entries[0].comment = 'Manifest title';
    assert.equal(search([{ name: 'B', entries: entriesOf(data), folderOf: () => '' }], 'Manifest').length, 0);
    assert.equal(searchCorpus([buildBookCorpus('B', '', entriesOf(data), () => '')], 'leaked').length, 0);
    const canvas = canvasBook(data);
    assert.equal(canvas.E.length, 1);
    assert.equal(canvas.E[0].title, 'Plain');
});

test('effective settings drive runtime writers and fail closed on bad V2 syntax', () => {
    const entries = [
        manifestEntry(0, { version: 1, teach: { on: false, depth: 7 }, syntax: { line: '{label}={value}', open: '<{label}>', close: '</{label}>' } }),
        v2(1, 'bag', { fields: [{ id: 'gold', label: 'Gold' }] }, { content: '{{field:gold}}' }),
    ];
    const model = buildModel(entries);
    const writer = model.writers.get('B');
    assert.deepEqual(writer.teach, { on: false, depth: 7 });
    assert.deepEqual(writer.syntax, { line: '{label}={value}', open: '<{label}>', close: '</{label}>' });
    const chat = [{ mes: 'Gold=12', is_user: true }];
    assert.equal(stateForScan(chat, model).fieldEvents[0].value, '12');

    const bad = buildModel([
        manifestEntry(0, { version: 1, syntax: { line: 'no value here', open: '<{label}>', close: '</{label}>' } }),
        v2(1, 'bag', { fields: [{ id: 'gold', label: 'Gold' }] }),
    ]);
    assert.equal(bad.writers.get('B').reader, null);
    assert.ok(bad.issues.some(i => i.warning && /invalid field syntax/.test(i.message)));
    assert.deepEqual(stateForScan([{ mes: 'no value here', is_user: true }], bad).fieldEvents, []);

    const duplicate = buildModel([
        manifestEntry(0, { version: 1 }),
        v2(1, 'a', { fields: [{ id: 'x', label: 'Twin' }, { id: 'y', label: 'twin' }, { id: 'z', label: 'Good' }] }),
    ]);
    assert.equal(duplicate.writers.get('B').reader.read('[Twin: 1][Good: 2]').has('B/a|f:z'), true);
    assert.equal(duplicate.writers.get('B').reader.read('[Twin: 1]').has('B/a|f:x'), false);

    // newField copies once, omits by for both, and stores block shape.
    assert.deepEqual(newFieldSettings({ by: 'both', shape: 'block' }), { shape: 'block' });
    assert.deepEqual(newFieldSettings({ by: 'char', shape: 'line' }), { shape: 'line', by: 'char' });

    // An existing field without a speaker still accepts both sides.
    const both = buildModel([manifestEntry(0, { version: 1 }), v2(1, 'note', { fields: [{ id: 'f', label: 'F' }] })]);
    const events = stateForScan([{ mes: '[F: hi]', is_user: true }], both).fieldEvents;
    assert.equal(events[0]?.value, 'hi');
});

const presentation = () => {
    const text = 'Hello there';
    const fp = greetingFingerprint(text, getStringHash);
    const layout = {
        cards: {
            opening1: { x: 48, y: 96, opening: { char: 'Presenter.png', greeting: 0, fp } },
            pack1: { x: 432, y: 96, frame: { w: 360, h: 336 } },
            entry1: { x: 408, y: 192, sides: { fields: 'right' } },
            moment1: { x: 408, y: 300 },
        },
        routes: [{
            from: 'entry1', field: 'status', to: 'pack1', gate: 'until', occurrence: 0,
            dots: [{ u: 0.5, v: 1.5 }],
            segments: [{ type: 'arc', tension: 0.3 }, { type: 'curve' }],
        }],
    };
    const data = book([
        manifestEntry(0, { version: 1, layout }),
        v2(1, 'entry1', { fields: [{ id: 'status', label: 'Status' }] }),
        v2(2, 'pack1', { pack: true, until: [{ id: 'entry1', field: 'status', value: 'done' }] }, { content: '', disable: true }),
        v2(3, 'moment1', { moment: true, by: 'user' }, { content: '', disable: true }),
    ]);
    const openings = [{ label: 'Presenter · Greeting', text, ref: { char: 'Presenter.png', greeting: 0, fp } }];
    return { data, layout, openings };
};

test('shared layout schema rejects bad coordinates, frames, sides, shapes and duplicate routes', () => {
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0 } } }).ok, true);
    assert.equal(validateLayout({ cards: { a: { x: Infinity, y: 0 } } }).ok, false);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0, frame: { w: 0, h: 10 } } } }).ok, false);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0, opening: { char: 'A', greeting: 0 }, frame: { w: 2, h: 2 } } } }).ok, false);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0, sides: { fields: 'middle' } } } }).ok, false);
    assert.equal(validateLayout({ cards: { 'bad key': { x: 0, y: 0 } } }).ok, false);
    const route = { from: 'a', to: 'b', state: 'open', gate: 'when', occurrence: 0, dots: [], segments: [{ type: 'curve' }] };
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0 } }, routes: [route] }).ok, true);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0 } }, routes: [route, route] }).ok, false);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0 } }, routes: [{ ...route, segments: [] }] }).ok, false);
    assert.equal(validateLayout({ cards: { a: { x: 0, y: 0 } }, routes: [{ ...route, dots: [{}], segments: [{ type: 'curve' }] }] }).ok, false);
});

test('readGraph uses shared layout only as fallback, validates refs, and restores connected cards', () => {
    const { data, layout, openings } = presentation();
    const shared = analyzeManifest(Object.values(data.entries)).layout;
    const local = readGraph(data, openings, undefined, shared);
    assert.deepEqual(local.diagnostics, []);
    assert.deepEqual(local.cards['id:pack1'].x, 432);
    assert.equal(local.rules.pack1.frame.w, 360);
    assert.deepEqual(local.cards['id:entry1'].sides, { fields: 'right' });
    assert.deepEqual(local.cards['id:entry1'].routes['entry1|field:status|pack1|until|0'].dots, [{ u: 0.5, v: 1.5 }]);
    assert.equal(local.rules.opening1.opening.ref.char, 'Presenter.png');
    assert.equal(buildSharedLayout(local.rules, local.cards).routes.length, 1);

    // An existing empty local arrangement wins as a whole.
    const empty = readGraph(data, openings, { manual: true, cards: {} }, shared);
    assert.deepEqual(Object.keys(empty.cards).sort(), ['id:entry1', 'id:pack1']);
    assert.notEqual(empty.cards['id:entry1'].x, 408);
    assert.equal(empty.cards['id:moment1'], undefined);

    // Stale greeting fingerprint is ignored, never rebound to another greeting.
    const stale = structuredClone(shared);
    stale.cards.opening1.opening.fp = 'old';
    const staleResult = readGraph(data, openings, undefined, stale);
    assert.equal(staleResult.rules.opening1, undefined);
    assert.ok(staleResult.diagnostics.some(d => /greeting/i.test(d)));
    assert.deepEqual(staleResult.cards['id:entry1'].routes['entry1|field:status|pack1|until|0'].dots, [{ u: 0.5, v: 1.5 }]);

    // Orphan cards, incompatible pins and stale shapes are ignored with diagnostics.
    const odd = structuredClone(shared);
    odd.cards.orphan = { x: 0, y: 0 };
    odd.cards.entry1.sides = { states: 'left', fields: 'bottom' };
    odd.cards.pack1.sides = { fields: 'right' };
    odd.routes = [{ from: 'entry1', to: 'pack1', state: 'open', gate: 'until', occurrence: 0, dots: [{ u: 0.5, v: 1.5 }], segments: [{ type: 'arc', tension: 0.3 }, { type: 'curve' }] }];
    const oddResult = readGraph(data, openings, undefined, odd);
    assert.equal(oddResult.cards['id:orphan'], undefined);
    assert.equal(oddResult.cards['id:pack1'].sides, undefined);
    assert.deepEqual(oddResult.cards['id:entry1'].sides, { states: 'left', fields: 'bottom' });
    assert.equal(Object.keys(oddResult.cards['id:entry1'].routes ?? {}).length, 0);
    assert.ok(oddResult.diagnostics.length >= 3);

    // Connected cards missing from the layout are restored by normal placement.
    const sparse = { cards: { entry1: { x: 300, y: 300 } } };
    const restored = readGraph(data, openings, undefined, sparse);
    assert.ok(restored.cards['id:pack1']);
    assert.notEqual(restored.cards['id:pack1'].x, 432);
    assert.equal(restored.cards['id:moment1'], undefined);

    // Damaged layout supplied directly is ignored.
    const broken = readGraph(data, openings, undefined, { cards: { entry1: { x: 'no', y: 1 } } });
    assert.ok(broken.diagnostics.some(d => /damaged/i.test(d)));
    assert.equal(broken.cards['id:entry1'].x, 96);
    assert.equal(broken.rules.pack1.frame.w, 240);
    assert.equal(broken.cards['id:entry1'].sides, undefined);
});

test('shared layout survives card embedding and changed native UIDs by Hero ID', () => {
    const { data, layout, openings } = presentation();
    data.originalData = convertWorldInfoToCharacterBook('B', Object.values(data.entries));
    const card = convertWorldInfoToCharacterBook('B', Object.values(data.entries));
    const back = convertCharacterBook(card);
    // A reimport under another book with different native UIDs keeps the Hero IDs.
    const moved = { entries: {} };
    let uid = 40;
    for (const entry of Object.values(back.entries)) {
        const copy = structuredClone(entry);
        copy.uid = uid++;
        moved.entries[copy.uid] = copy;
    }
    const info = analyzeManifest(Object.values(moved.entries));
    assert.equal(info.layoutState, 'valid');
    assert.deepEqual(info.layout, analyzeManifest(Object.values(data.entries)).layout);
    const result = readGraph(moved, openings, undefined, info.layout);
    assert.deepEqual(Object.keys(result.cards).sort(), ['id:entry1', 'id:moment1', 'id:opening1', 'id:pack1']);
    assert.equal(result.cards['id:pack1'].x, layout.cards.pack1.x);
    assert.equal(result.rules.entry1.uid, 41);
});

test('a staged manifest layout persists through the library save path', async () => {
    const { data, openings } = presentation();
    const books = { B: data };
    const writes = [];
    const ctx = {
        getWorldInfoNames: () => Object.keys(books), loadWorldInfo: async n => structuredClone(books[n]),
        reloadWorldInfoEditor: () => {},
    };
    const library = createLibrary({
        ctx: () => ctx, WI: {}, powerUser: null, settings: { books: {} }, saveSettings: () => {},
        writeBook: async (name, value) => { writes.push(structuredClone(value)); books[name] = value; },
    });
    await library.get('B');
    assert.equal(writes.length, 0);
    library.change('B', d => patchManifest(d, { layout: { cards: { entry1: { x: 1, y: 2 } } } }), { quiet: true });
    await library.flush('B');
    assert.equal(writes.length, 1);
    assert.deepEqual(rawConfig(writes[0].entries[0]).logic.manifest.layout, { cards: { entry1: { x: 1, y: 2 } } });
    const check = readGraph(writes[0], openings, undefined, analyzeManifest(Object.values(writes[0].entries)).layout);
    assert.equal(check.cards['id:entry1'].x, 1);
});

test('portable layout build excludes unplaced cards, camera and alias slots and plans promotion', () => {
    const rules = {
        entry: { label: 'Entry', uid: 1, entry: {} },
        native: { label: 'Native Entry', uid: 2, provisional: true, entry: {} },
        unplaced: { label: 'Unplaced', uid: 3, entry: {} },
        pack: { label: 'Pack', uid: 4, pack: true, frame: { name: 'Pack', w: 300, h: 240 }, entry: {} },
    };
    const cards = {
        'id:entry': { x: 10, y: 20, placed: true, sides: { states: 'left' }, aliasSlots: { 'entry|0': { x: 1, y: 2 } } },
        'id:native': { x: 30, y: 40, placed: true },
        'id:pack': { x: 50, y: 60, placed: true },
    };
    assert.deepEqual(promotionPlan(rules, cards), [{ id: 'native', uid: 2, label: 'Native Entry' }]);
    assert.throws(() => buildSharedLayout(rules, cards), /stable Hero ID/);
    const map = new Map([['native', 'native-entry']]);
    const nextRules = remapRules(rules, map);
    const nextCards = remapCards(cards, map);
    const layout = buildSharedLayout(nextRules, nextCards);
    assert.deepEqual(Object.keys(layout.cards).sort(), ['entry', 'native-entry', 'pack']);
    assert.equal(layout.cards.entry.aliasSlots, undefined);
    assert.deepEqual(layout.cards.entry.sides, { states: 'left' });
    assert.deepEqual(layout.cards.pack.frame, { w: 300, h: 240 });
    assert.equal(nextRules['native-entry'].provisional, false);
    const local = localLayoutOf(nextRules, nextCards);
    assert.equal(local.camera, undefined);
    assert.equal(local.cards['id:native-entry'].x, 30);

    // A layout with a dangling endpoint is damaged and cannot be written.
    const data = book([manifestEntry(0, { version: 1 }), v2(1, 'entry')]);
    assert.throws(() => patchManifest(data, { layout: { cards: { entry: { x: 0, y: 0 } }, routes: [{ from: 'entry', to: 'gone', state: 'open', gate: 'when', occurrence: 0, dots: [], segments: [{ type: 'curve' }] }] } }), /missing entry/);
});
