import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeManifest, manifestBlockReason } from '../src/engine/manifest.js';
import { buildModel } from '../src/engine/model.js';
import { readBookManifest, writeConfig, assertBookWritable } from '../src/book.js';
import { buildSharedLayout, promotionPlan, promoteSharedLayout, remapCards, remapRules } from '../src/ui/v2/layout.js';
import { readGraph } from '../src/ui/v2/book.js';
import { createLibrary } from '../src/ui/st-books.js';
import { convertWorldInfoToCharacterBook } from './fixtures/card-book.js';

const manifestEntry = (uid, value, extra = {}) => ({
    uid, world: 'B', comment: 'WI Hero book manifest. Keep this entry disabled.',
    key: [], keysecondary: [], constant: false, disable: true, content: '', ...extra,
    extensions: { wihero: { id: 'settings', logic: { manifest: value } } },
});
const v2Entry = (uid, id, logic = {}, extra = {}) => ({
    uid, world: 'B', comment: id, key: [id], content: 'Lore ' + id, ...extra,
    extensions: { wihero: { id, logic } },
});
const book = entries => ({ entries: Object.fromEntries(entries.map(e => [e.uid, e])) });

test('the safeguard message names the required comment instead of asking for an empty one', () => {
    const info = analyzeManifest([manifestEntry(0, { version: 1 }, { comment: 'changed' })]);
    assert.equal(info.status, 'valid');
    const problem = info.problems.find(p => p.scope === 'safeguard');
    assert.ok(problem);
    assert.doesNotMatch(problem.message, /empty comment/);
    assert.match(problem.message, /WI Hero book manifest/);
});

test('writeConfig refuses manifest misuse before changing data', () => {
    const fresh = () => {
        const data = book([
            manifestEntry(0, { version: 1 }),
            v2Entry(1, 'hero'),
            { uid: 9, world: 'B', comment: 'Native', key: ['n'], content: 'N' },
        ]);
        return data;
    };
    const cases = [
        ['second manifest', d => writeConfig(d, 9, { id: 'other', logic: { manifest: { version: 1 } } })],
        ['change manifest id', d => writeConfig(d, 0, { id: 'renamed', logic: { manifest: { version: 1 } } })],
        ['assign manifest id to V2 rule', d => writeConfig(d, 1, { id: 'settings', logic: {} })],
    ];
    for (const [name, run] of cases) {
        const data = fresh(), before = structuredClone(data);
        assert.throws(() => run(data), /manifest/i, name);
        assert.deepEqual(data, before, name + ' leaves data untouched');
    }
    const damaged = book([
        manifestEntry(0, { version: 1, layout: { cards: { hero: { x: 'bad', y: 0 } } } }),
        v2Entry(1, 'hero'),
    ]);
    const before = structuredClone(damaged);
    assert.throws(() => writeConfig(damaged, 0, { id: 'settings', logic: { manifest: { version: 1 } } }), /damaged/i);
    assert.deepEqual(damaged, before);
});

test('promotion writes only placed provisional entries, preserves native fields and round-trips through changed UIDs', () => {
    const entries = [
        { uid: 0, comment: 'Moonlit Keep', key: ['moonlit'], keysecondary: ['keep'], content: 'Stone walls', constant: false, disable: false, order: 77, position: 1, probability: 42, useProbability: true, extensions: { other: { keep: true } } },
        { uid: 3, comment: 'Unplaced', key: ['loose'], content: 'Loose', disable: false, order: 3, position: 0 },
    ];
    const data = { entries: Object.fromEntries(entries.map(e => [e.uid, e])) };
    data.originalData = convertWorldInfoToCharacterBook('Book', Object.values(data.entries));
    const before = structuredClone(data);
    const local = { manual: true, cards: { 'id:native0-1': { x: 120, y: 48, placed: true } }, frames: {}, openings: [], openingIds: [] };
    const { rules, cards } = readGraph(data, [], local);
    const plan = promotionPlan(rules, cards);
    assert.deepEqual(plan.map(p => [p.id, p.uid]), [['native0-1', 0]]);
    const map = new Map([['native0-1', 'moonlit-1']]);
    const nextRules = remapRules(rules, map);
    const nextCards = remapCards(cards, map);
    const layout = buildSharedLayout(nextRules, nextCards);
    const candidate = promoteSharedLayout(data, plan, map, layout);
    assert.deepEqual(data, before, 'the source book is not changed');
    assert.deepEqual(candidate.entries[0].extensions.other, { keep: true });
    assert.deepEqual(candidate.entries[0].extensions.wihero, { id: 'moonlit-1', logic: {} });
    for (const field of ['comment', 'key', 'keysecondary', 'content', 'constant', 'disable', 'order', 'position', 'probability', 'useProbability'])
        assert.deepEqual(candidate.entries[0][field], data.entries[0][field], field);
    assert.deepEqual(candidate.entries[3], data.entries[3], 'unplaced native entry is untouched');
    const originalBefore = data.originalData.entries.find(e => e.id === 3);
    assert.deepEqual(candidate.originalData.entries.find(e => e.id === 3), originalBefore);
    const original = candidate.originalData.entries.find(e => e.id === 0);
    assert.deepEqual(original.extensions.wihero, candidate.entries[0].extensions.wihero);
    assert.deepEqual(original.extensions.other, { keep: true });

    const info = readBookManifest(candidate);
    assert.equal(info.layoutState, 'valid');
    const reopened = readGraph(candidate, [], undefined, info.layout);
    assert.equal(reopened.rules['moonlit-1'].uid, 0);
    assert.equal(reopened.rules['moonlit-1'].provisional, false);
    assert.equal(reopened.cards['id:moonlit-1'].x, 120);
    assert.deepEqual(buildSharedLayout(reopened.rules, reopened.cards), layout);

    // A card import gives every native entry another UID; Hero IDs and the layout still resolve.
    const moved = { entries: {}, originalData: structuredClone(candidate.originalData) };
    for (const entry of Object.values(candidate.entries)) {
        const copy = structuredClone(entry);
        copy.uid += 40;
        moved.entries[copy.uid] = copy;
    }
    const movedInfo = readBookManifest(moved);
    assert.equal(movedInfo.layoutState, 'valid');
    const movedGraph = readGraph(moved, [], undefined, movedInfo.layout);
    assert.equal(movedGraph.rules['moonlit-1'].uid, 40);
    assert.equal(movedGraph.cards['id:moonlit-1'].x, 120);
    assert.equal(buildSharedLayout(movedGraph.rules, movedGraph.cards).cards['moonlit-1'].x, 120);
});

test('persisted native-like IDs are not provisional and an id-only config still reads as a rule', () => {
    const data = { entries: {
        2: { uid: 2, comment: 'Prefixed', key: ['p'], extensions: { wihero: { id: 'native2-1', logic: {} } } },
        4: { uid: 4, comment: 'Plain', key: ['q'], extensions: { other: true } },
        6: { uid: 6, comment: 'Keep', key: [], extensions: { wihero: { id: 'moonlit-1' } } },
    } };
    const graph = readGraph(data, [], { manual: true, cards: {
        'id:native2-1': { x: 1, y: 2, placed: true },
        'id:native4-1': { x: 3, y: 4, placed: true },
    } });
    assert.equal(graph.rules['native2-1'].provisional, false);
    assert.equal(graph.rules['moonlit-1'].uid, 6);
    assert.equal(graph.rules['moonlit-1'].provisional, false);
    assert.deepEqual(promotionPlan(graph.rules, graph.cards).map(p => p.id), ['native4-1']);
});

test('shared layout diagnostics match moment routes, exact occurrences and opening pins', () => {
    const layoutRoutes = {
        cards: { m: { x: 0, y: 0 }, a: { x: 50, y: 0 }, b: { x: 100, y: 0 } },
        routes: [
            { from: 'm', state: 'happened', to: 'b', gate: 'when', occurrence: 0, dots: [], segments: [{ type: 'curve' }] },
            { from: 'a', state: 'open', to: 'b', gate: 'when', occurrence: 1, dots: [], segments: [{ type: 'curve' }] },
        ],
    };
    const entries = [
        manifestEntry(0, { version: 1, layout: layoutRoutes }),
        { uid: 1, world: 'B', comment: 'M', key: ['hi'], content: '', disable: true, extensions: { wihero: { id: 'm', logic: { moment: true, by: 'user' } } } },
        v2Entry(2, 'a'),
        { uid: 3, world: 'B', comment: 'B', key: ['b'], content: 'B', extensions: { wihero: { id: 'b', logic: { when: [[{ moment: 'm' }, { id: 'a', state: 'open' }, { id: 'a', state: 'open' }]] } } } },
    ];
    const clean = buildModel(entries);
    assert.deepEqual(clean.issues.filter(i => /Shared layout route/.test(i.message)), []);
    const stale = structuredClone(entries);
    stale[0].extensions.wihero.logic.manifest.layout.routes[1].occurrence = 2;
    assert.ok(buildModel(stale).issues.some(i => /Shared layout route/.test(i.message)));

    const pinned = [
        manifestEntry(0, { version: 1, layout: { cards: {
            opening1: { x: 0, y: 0, opening: { char: 'A.png', greeting: 0 }, sides: { fields: 'right' } },
            plain: { x: 10, y: 10, sides: { fields: 'right' } },
            pack1: { x: 20, y: 20, frame: { w: 100, h: 100 }, sides: { states: 'bottom' } },
        } } }),
        v2Entry(1, 'plain'),
        { uid: 2, world: 'B', comment: 'Pack', key: [], content: '', disable: true, extensions: { wihero: { id: 'pack1', logic: { pack: true } } } },
    ];
    const issues = buildModel(pinned).issues.filter(i => /Shared layout pin/.test(i.message));
    assert.deepEqual(issues.map(i => i.message).sort(), [
        'Shared layout pin fields on "opening1" is not compatible with that card and is ignored.',
        'Shared layout pin fields on "plain" is not compatible with that card and is ignored.',
        'Shared layout pin states on "pack1" is not compatible with that card and is ignored.',
    ]);
});

test('a partially mutated edit that throws is still saved, while a blocked manifest blocks before the callback', async () => {
    const books = { Book: { entries: { 0: { uid: 0, content: 'A' } } } };
    const writes = [];
    const ctx = { getWorldInfoNames: () => Object.keys(books), loadWorldInfo: async n => structuredClone(books[n]), reloadWorldInfoEditor: () => {} };
    const library = createLibrary({
        ctx: () => ctx, WI: {}, powerUser: null, settings: { books: {} }, saveSettings() {},
        writeBook: async (n, d) => { writes.push(structuredClone(d)); books[n] = d; },
    });
    await library.get('Book');
    assert.throws(() => library.change('Book', d => { d.entries[0].content = 'partial'; throw Error('boom'); }, { quiet: true }), /boom/);
    assert.equal(library.peek('Book').entries[0].content, 'partial');
    await library.flush('Book');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].entries[0].content, 'partial');

    books.Bad = book([manifestEntry(0, { version: 2 }), v2Entry(1, 'hero')]);
    await library.get('Bad');
    let ran = false;
    assert.throws(() => library.change('Bad', d => { ran = true; d.entries[1].content = 'changed'; }), /manifest/i);
    assert.equal(ran, false);
    assert.equal(library.peek('Bad').entries[1].content, 'Lore hero');
    assert.equal(manifestBlockReason(Object.values(books.Bad.entries)), 'unsupported manifest version 2');
});

test('colliding tracker labels pause only the ambiguous fields', () => {
    const entries = [
        manifestEntry(0, { version: 1 }),
        { uid: 1, world: 'B', comment: 'A', key: ['a'], content: '', extensions: { wihero: { id: 'a', logic: { fields: [
            { id: 'x', label: 'Twin', start: '1' }, { id: 'y', label: 'twin', start: '2' }, { id: 'z', label: 'Good', start: '3' },
        ] } } } },
    ];
    const model = buildModel(entries);
    const reader = model.writers.get('B').reader;
    assert.ok(reader);
    assert.equal(reader.read('[Good: 9]').get('B/a|f:z'), '9');
    assert.equal(reader.read('[Twin: 9]').has('B/a|f:x'), false);
});
