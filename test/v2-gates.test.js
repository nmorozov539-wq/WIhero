import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readV2Gate, writeV2Gate } from '../src/ui/v2-gates.js';
import { buildModel } from '../src/engine/model.js';
import { stateForScan } from '../src/engine/turn.js';
import { decision } from '../src/engine/logic.js';

const book = () => JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url)));
const reopen = data => JSON.parse(JSON.stringify(data));

test('Search pack keeps its Moment and a greeting alternative after reopening', () => {
    const data = book();
    const before = reopen(data);
    const rows = readV2Gate(data.entries[2], 'when');
    assert.deepEqual(rows, [[{ id: 'begin', state: 'happened', live: false }]]);
    const greeting = { char: 'Edith.png', greeting: 1, fp: 'original' };
    rows.push([{ id: 'canvas-start', state: 'started', live: false }]);
    writeV2Gate(data, 2, 'when', rows, id => id === 'canvas-start' && greeting);
    const saved = reopen(data);
    assert.deepEqual(readV2Gate(saved.entries[2], 'when', ref => {
        assert.deepEqual(ref, greeting);
        return 'canvas-start';
    }), rows);
    before.entries[0].extensions.wihero.logic.manifest.version = 1;
    before.entries[2].extensions.wihero.logic.when = [[{ moment: 'begin' }], [greeting]];
    assert.deepEqual(saved, before);
    const model = buildModel(Object.values(saved.entries).map(e => ({ ...e, world: 'Search' })),
        { activeAvatar: 'Edith.png', greetingFp: () => 'original' });
    const status = greeting => decision(model.nodes.get('Search/search'), stateForScan([], model, { greeting })).status;
    assert.equal(status('@Edith.png:1'), 'open');
    assert.equal(status('@Edith.png:0'), 'waiting');
});

test('V2 gate edits preserve flat and grouped rows and leave other book data intact', () => {
    const data = book(), before = reopen(data);
    before.entries[0].extensions.wihero.logic.manifest.version = 1;
    for (const kind of ['when', 'until']) writeV2Gate(data, 2, kind, readV2Gate(data.entries[2], kind));
    assert.deepEqual(data, before);
    writeV2Gate(data, 2, 'until', [[{ id: 'begin', state: 'closed' }]]);
    assert.deepEqual(readV2Gate(reopen(data).entries[2], 'until'), [[{ id: 'begin', state: 'closed', live: false }]]);
    writeV2Gate(data, 2, 'until', []);
    assert.deepEqual(readV2Gate(data.entries[2], 'until'), []);
});

test('unsupported edits leave the draft unchanged', () => {
    const data = book();
    data.entries[9] = { uid: 9, extensions: { wihero: { id: 'old', gate: [['begin']] } } };
    const before = reopen(data);
    const start = [[{ id: 'start', state: 'started' }]];
    assert.throws(() => writeV2Gate(data, 2, 'until', start, () => ({ char: 'A', greeting: 0 })), /only open/);
    assert.throws(() => writeV2Gate(data, 2, 'when', start, () => null), /Missing greeting/);
    assert.throws(() => writeV2Gate(data, 9, 'when', []), /V2 gate owner/);
    assert.throws(() => writeV2Gate(data, 2, 'when', [[{ id: 'a', live: true }, { id: 'b' }]]), /Mixed/);
    assert.deepEqual(data, before);
});

test('mixed groups reopen without creating extra entries', () => {
    const data = book();
    const rows = [[{ id: 'begin', state: 'happened', live: false }], [{ id: 'bed', state: 'open', live: true }]];
    writeV2Gate(data, 2, 'when', rows);
    assert.deepEqual(readV2Gate(reopen(data).entries[2], 'when'), rows);
    assert.deepEqual(Object.keys(data.entries), Object.keys(book().entries));
});

test('legacy firing report ignores V2 moments and functional entries', async () => {
    const { deadBranches } = await import('../src/engine/dead.js');
    const entries = Object.values(book().entries).map(e => ({ ...e, world: 'B' }));
    assert.deepEqual(deadBranches(buildModel(entries), entries), []);
});
