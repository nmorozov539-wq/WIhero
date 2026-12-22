// Preview (src/ui/preview.js) on the sample book: every block reason in CONCEPTS 7 shows up, the reply counts
// from the next message (D1), and Preview agrees with a chat played through the engine (BUILD_SPEC 16, N5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildModel } from '../src/engine/model.js';
import { explain, keyHits, runPreview } from '../src/ui/preview.js';
import { Sim } from './sim.js';

const book = JSON.parse(fs.readFileSync(new URL('../examples/WIHero-Sample.json', import.meta.url), 'utf8'));
const entries = () => Object.values(structuredClone(book.entries)).map(e => ({ ...e, world: 'Book' }));
const uidOf = comment => Number(Object.values(book.entries).find(e => e.comment.startsWith(comment)).uid);
const stKey = comment => `Book.${uidOf(comment)}`;

/** A pretend chat: each exchange's snapshot comes from the one before, as in a real chat. */
function chatOf(turns) {
    const list = entries();
    const model = buildModel(list);
    let base = [];
    let last = null;
    for (const [user, reply] of turns) {
        last = runPreview({ entries: list, model, base, user, reply });
        base = [...base, { is_user: true, mes: user }, { is_user: false, mes: reply, extra: { wihero: last.next } }];
    }
    return { list, model, base, run: (user, reply = '') => runPreview({ entries: list, model, base, user, reply }) };
}
const why = (run, comment) => run.results.get(stKey(comment))?.why;
const status = (run, comment) => run.results.get(stKey(comment))?.status;

test('waiting on an entry, wrong side, turned off; Also active lists the permanent entry', () => {
    const { run } = chatOf([]);
    const p = run('The mill, a shrine, a storm.', 'You hear a whisper.');
    assert.equal(why(p, 'Mill: arrival'), 'its gate is waiting for Road: leaving the village');
    assert.equal(why(p, 'Shrine'), 'the entry is turned off');
    assert.equal(status(p, 'Storm'), 'fires');
    assert.deepEqual(p.also, [stKey('Sky')]);
    const whisper = p.hits.reply.find(h => h.stKey === stKey('Whisper'));
    assert.equal(whisper.ok, false);
    assert.equal(whisper.next.why, 'only your messages trigger it, and this was in the reply');
    assert.match(explain(whisper.next, 'whisper', { next: true }), /^"whisper": it is in the reply, so it counts from the next message/);
    assert.ok(p.hits.user.some(h => h.stKey === stKey('Shrine') && !h.ok), 'a turned off entry\'s phrase is struck');
});

test('lock not armed, then armed and waiting; a lock phrase in the reply opens it from the next message (D1)', () => {
    let p = chatOf([]).run('', 'A guard with a red beard.');
    const lock = p.hits.reply.find(h => h.lock === 'red beard');
    assert.match(lock.why, /isn't armed yet: it arms once Mill: arrival has fired/);
    const c = chatOf([['road', 'ok'], ['mill', 'ok']]);
    p = c.run('the cave');
    assert.equal(why(p, 'Cave'), 'its lock is armed and waiting for "red beard"');
    p = c.run('the cave', 'A guard with a red beard.');
    const hit = p.hits.reply.find(h => h.lock === 'red beard');
    assert.ok(hit.ok);
    assert.equal(`"red beard": ${hit.why}.`, '"red beard": opens the lock on Cave (lock: "red beard", after the mill) from the next message.');
    assert.equal(status(p, 'Cave'), 'blocked', 'not in this reply');
    assert.ok(p.changes.some(x => x.text.startsWith('The lock on Cave') && x.when === 'From the next message'));
    // In the user's own message it opens for this reply.
    p = c.run('the cave, and a red beard');
    assert.equal(status(p, 'Cave'), 'fires');
});

test('a wait that hasn\'t run out', () => {
    const p = chatOf([['road', 'ok']]).run('the bridge');
    assert.equal(why(p, 'Bridge'), 'its wait hasn\'t run out: 1 more message');
    assert.ok(p.changes.some(x => x.text === 'Bridge (two messages after the road) opens from the next message'));
});

test('closed earlier, Once, closed this turn by another entry, and the switch already picked', () => {
    const c = chatOf([['road', 'ok'], ['mill fork omen', 'ok']]);
    const p = c.run('road mill left right omen');
    assert.equal(why(p, 'Road'), 'it was closed earlier in the chat, by Mill: arrival');
    assert.equal(why(p, 'Omen'), 'it fires once, and it already fired');
    assert.equal(why(p, 'Mill: arrival'), 'Mill: the secret closes it this turn, and closing beats opening');
    assert.equal(why(p, 'Right path'), 'Fork (switch: left or right)\'s switch already picked Left path');
    assert.equal(status(p, 'Left path'), 'fires');
    assert.ok(p.changes.some(x => x.when === 'This turn' && x.text.startsWith('Right path closes')));
    assert.deepEqual(p.start.closed, ['Road: leaving the village', 'Omen (once)']);
});

test('close gate met: the storm passes in your message', () => {
    const c = chatOf([['storm', 'ok']]);
    let p = c.run('quiet');
    assert.equal(status(p, 'Storm'), 'fires');
    assert.ok(p.also.includes(stKey('Storm')), 'a hold is Also active');
    p = c.run('the storm passes');
    assert.equal(why(p, 'Storm'), 'its Closes when is met ("storm passes" is said)');
});

test('what would change: closes, holds, masks, and key words in the reply from the next message', () => {
    const p = chatOf([]).run('road and storm', 'The mill wheel turns.');
    const texts = p.changes.map(x => x.text);
    assert.ok(texts.some(t => t.startsWith('Storm (glued until it passes) holds: it stays on until "storm passes" is said')));
    assert.ok(texts.includes('Tower (masks: ruined after the storm, lit when selected) switches to its "ruined" mask'));
    assert.ok(texts.includes('Mill: arrival fires on the next message: key word "mill" is in the reply'));
    assert.ok(p.results.get(stKey('Storm')).changes.some(x => x.text.includes('holds')), 'an entry explains its own changes');
});

test('key words follow ST\'s matching: case, whole words, regex', () => {
    const e = { key: ['Red', '/b[ae]ll/i'] };
    assert.deepEqual(keyHits(e, 'red bell', {}).map(h => [h.a, h.b]), [[0, 3], [4, 8]]);
    assert.deepEqual(keyHits(e, 'red', { caseSensitive: true }), []);
    assert.deepEqual(keyHits({ key: ['red'] }, 'reddish', { matchWholeWords: true }), []);
});

test('Preview respects modern and legacy character filters when their context is available', () => {
    const entries = [
        { uid: 0, world: 'Book', comment: 'Alice only', constant: true, key: [], content: 'A',
            characterFilter: [{ type: 'character', name: 'Alice', state: 'required' }] },
        { uid: 1, world: 'Book', comment: 'Persona', constant: true, key: [], content: 'P',
            characterFilter: [{ type: 'persona', name: 'player.png', state: 'required' }] },
        { uid: 2, world: 'Book', comment: 'Not blue', constant: true, key: [], content: 'B',
            characterFilter: [{ type: 'tag', name: 'blue-id', state: 'excluded' }] },
        { uid: 3, world: 'Book', comment: 'Legacy Alice red', constant: true, key: [], content: 'L',
            characterFilter: { isExclude: false, names: ['Alice'], tags: ['red-id'] } },
    ];
    const model = buildModel(entries);
    const ctx = { character: 'Alice', tags: ['red-id'], persona: 'player.png' };
    let r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: ctx });
    for (const uid of [0, 1, 2, 3]) assert.equal(r.results.get(`Book.${uid}`).status, 'fires', `uid ${uid}`);
    assert.deepEqual(r.limitations, []);

    r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: { character: 'Bob', tags: ['red-id', 'blue-id'], persona: 'other.png' } });
    assert.equal(r.results.get('Book.0').status, 'blocked');
    assert.match(r.results.get('Book.0').why, /character filter doesn't match \(required item not matched\)/);
    assert.equal(r.results.get('Book.1').status, 'blocked');
    assert.equal(r.results.get('Book.2').status, 'blocked', 'excluded tag vetoes');
    assert.match(r.results.get('Book.2').why, /excluded item matched/);
    assert.equal(r.results.get('Book.3').status, 'blocked', 'legacy inclusive name and tag fail');

    // With no tags known, the legacy tag rule and a modern tag rule cannot be checked accurately.
    const unknownEntries = [
        { uid: 0, world: 'Book', comment: 'Legacy tag', constant: true, key: [], content: 'L',
            characterFilter: { isExclude: false, names: [], tags: ['red-id'] } },
        { uid: 1, world: 'Book', comment: 'Modern tag', constant: true, key: [], content: 'M',
            characterFilter: [{ type: 'tag', name: 'red-id', state: 'oneOf' }] },
    ];
    const unknownModel = buildModel(unknownEntries);
    r = runPreview({ entries: unknownEntries, model: unknownModel, user: 'go', reply: 'ok', filterContext: { character: 'Alice' } });
    assert.equal(r.results.get('Book.0').status, 'maybe');
    assert.equal(r.results.get('Book.1').status, 'maybe');
    assert.match(r.results.get('Book.1').why, /character tags is not known to Preview|character tags .* not known/);
    assert.equal(r.limitations.length, 2);
    assert.deepEqual(r.next.round, [], 'uncertain filters are not counted as fired');
});

test('Preview filters riders and holds too, not just keyword matches', () => {
    const entries = [
        { uid: 0, world: 'Book', comment: 'Host', key: ['tunnel'], content: 'H',
            extensions: { wihero: { id: 'host' } } },
        { uid: 1, world: 'Book', comment: 'Rider', key: [], content: 'R',
            characterFilter: [{ type: 'persona', name: 'player.png', state: 'required' }],
            extensions: { wihero: { id: 'rider', glue: { mode: 'ride', host: 'host' } } } },
        { uid: 2, world: 'Book', comment: 'Held', key: [], content: 'W',
            characterFilter: [{ type: 'character', name: 'Alice', state: 'required' }],
            extensions: { wihero: { id: 'held', glue: { mode: 'hold' } } } },
    ];
    const model = buildModel(entries);
    let r = runPreview({ entries, model, user: 'tunnel', reply: 'ok', filterContext: { character: 'Bob', persona: 'player.png' } });
    assert.equal(r.results.get('Book.0').status, 'fires');
    assert.equal(r.results.get('Book.1').status, 'fires', 'rider passes persona filter');
    r = runPreview({ entries, model, user: 'tunnel', reply: 'ok', filterContext: { character: 'Bob' } });
    assert.equal(r.results.get('Book.1').status, 'maybe', 'rider filter cannot be checked without persona');
    assert.deepEqual(r.next.round, ['Book.0'], 'the unverifiable rider is not recorded as fired');
    const held = { uid: 2, world: 'Book', comment: 'Held', key: [], content: 'W',
        characterFilter: [{ type: 'character', name: 'Alice', state: 'excluded' }],
        extensions: { wihero: { id: 'held', glue: { mode: 'hold' } } } };
    const heldEntries = [entries[0], held];
    const heldModel = buildModel(heldEntries);
    const base = [{ is_user: true, mes: 'tunnel' }, { is_user: false, mes: 'ok', extra: { wihero: {
        v: 2, at: 0, fired: {}, firstAt: {}, lastAt: {}, closed: {}, holding: { 'Book/held': { since: 0 } },
        latches: {}, baseline: {}, masks: { closed: {}, pick: {} }, round: [], rolls: {}, written: {}, wrote: {}, byHand: {},
    } } }];
    r = runPreview({ entries: heldEntries, model: heldModel, base, user: 'quiet', reply: 'ok', filterContext: { character: 'Alice' } });
    assert.equal(r.results.get('Book.2').status, 'blocked', 'an excluded hold does not force through its filter');
    assert.equal(r.results.get('Book.2').why, 'its character filter doesn\'t match (excluded item matched)');
});

test('Preview and a chat played through the engine agree, turn by turn', () => {
    const turns = [['road', 'The road.'], ['mill and a bridge', 'A guard with a red beard.'], ['the cave, the fork', 'The left path.'], ['left and right, the bridge', 'ok'], ['wheel, the storm', 'ok'], ['tower', 'ok']];
    const sim = new Sim(entries());
    sim.chat = [];
    const list = entries();
    const model = buildModel(list);
    let base = [];
    for (const [user, reply] of turns) {
        const p = runPreview({ entries: list, model, base, user, reply, globals: { depth: 2 } });
        const fired = sim.send(user, reply).sort((a, b) => a - b);
        const said = [...p.results.values()].filter(r => r.status === 'fires').map(r => r.uid).sort((a, b) => a - b);
        assert.deepEqual(said, fired, `after "${user}"`);
        const sorted = st => ({ ...st, round: [...st.round].sort() }); // ST's activation order isn't ours to copy
        assert.deepEqual(sorted(p.next), sorted(sim.chat.at(-1).extra.wihero), `the state after "${user}"`);
        base = [...base, { is_user: true, mes: user }, { is_user: false, mes: reply, extra: { wihero: p.next } }];
    }
});

test('Preview uses host-aware native filter evaluation, including unknown-type required items', () => {
    const entries = [
        { uid: 0, world: 'Book', comment: 'Future required', constant: true, key: [], content: 'F',
            characterFilter: [{ type: 'future', name: 'X', state: 'required' }] },
        { uid: 1, world: 'Book', comment: 'Newer', constant: true, key: [], content: 'N',
            characterFilter: [{ type: 'character', name: 'Bob', state: 'required' }] },
    ];
    const model = buildModel(entries);
    let r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: { character: 'Alice', tags: [], persona: 'p.png' } });
    assert.equal(r.results.get('Book.0').status, 'blocked', 'unknown type required blocks like the host');
    assert.equal(r.results.get('Book.1').status, 'blocked');
    r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: { character: 'Alice' }, filterHost: 'legacy' });
    assert.equal(r.results.get('Book.0').status, 'fires', '1.19 ignores modern arrays');
    assert.equal(r.results.get('Book.1').status, 'fires');
});

test('Preview checks deterministic blocks before treating missing filter context as uncertain', () => {
    const persona = [{ type: 'persona', name: 'p.png', state: 'required' }];
    const entries = [
        { uid: 0, world: 'Book', comment: 'Secondary', constant: false, key: ['hi'], selective: true, keysecondary: ['absent'],
            content: 'S', characterFilter: persona },
        { uid: 1, world: 'Book', comment: 'Disabled', constant: false, key: ['hi'], content: 'D', disable: true,
            characterFilter: persona },
        { uid: 2, world: 'Book', comment: 'Host', constant: false, key: ['hostword'], content: 'H',
            extensions: { wihero: { id: 'host' } } },
        { uid: 3, world: 'Book', comment: 'Rider', constant: false, key: ['hi'], content: 'R',
            characterFilter: persona, extensions: { wihero: { id: 'rider', glue: { mode: 'ride', host: 'host' } } } },
    ];
    const model = buildModel(entries);
    const r = runPreview({ entries, model, user: 'hi', reply: 'ok', filterContext: { character: 'Alice' } });
    assert.equal(r.results.get('Book.0').status, 'blocked', 'missing secondary keyword is deterministic');
    assert.match(r.results.get('Book.0').why, /secondary keywords aren't met/);
    assert.equal(r.results.get('Book.1').why, 'the entry is turned off');
    assert.equal(r.results.get('Book.3').status, 'blocked', 'host cannot fire, so the rider cannot either');
    assert.match(r.results.get('Book.3').why, /only rides along with Host, and that doesn't fire/);
    assert.deepEqual(r.limitations, [], 'none of these blocks depends on the missing persona');
    assert.equal(r.counts.maybe, 0);

    const consequential = [
        { uid: 0, world: 'Book', comment: 'Needs persona', constant: false, key: ['hi'], content: 'P', characterFilter: persona },
    ];
    const cm = buildModel(consequential);
    const maybe = runPreview({ entries: consequential, model: cm, user: 'hi', reply: 'ok', filterContext: { character: 'Alice' } });
    assert.equal(maybe.results.get('Book.0').status, 'maybe');
    assert.equal(maybe.limitations.length, 1, 'a potentially activating entry still reports the missing persona');
});

test('Preview evaluates legacy objects by the host filter format', () => {
    const entries = [
        { uid: 0, world: 'Book', comment: 'Legacy tags', constant: true, key: [], content: 'L',
            characterFilter: { isExclude: false, names: ['Alice'], tags: ['red', 'blue'] } },
    ];
    const model = buildModel(entries);
    const context = { character: 'Alice', tags: ['red'] };
    let r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: context, filterHost: 'legacy' });
    assert.equal(r.results.get('Book.0').status, 'fires', '1.19 accepts one matching tag');
    r = runPreview({ entries, model, user: 'go', reply: 'ok', filterContext: context, filterHost: 'modern' });
    assert.equal(r.results.get('Book.0').status, 'blocked', '1.20 migration requires both tags');
});
