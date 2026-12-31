import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from '../src/engine/model.js';
import { stateForScan, keepAtLoad, holdingKeys, advance } from '../src/engine/turn.js';
import { settleScan, rereadReply } from '../src/engine/turn.js';
import { simulateTurn } from '../src/ui/preview.js';
import { decision } from '../src/engine/logic.js';

const entry = (id, logic = {}, disable = false) => ({ world: 'B', uid: id, disable, key: [id], extensions: { wihero: { id, logic } } });
const open = id => ({ id, state: 'open' });
const run = entries => {
    const model = buildModel(entries);
    const state = stateForScan([], model);
    return { model, state, read: id => decision(model.nodes.get('B/' + id), state) };
};

test('a waiting entry can retire before firing, in either book order', () => {
    const entries = [entry('a'), entry('b', { when: [{ id: 'a', state: 'waiting' }], until: [open('a')] }), entry('c', { when: [{ id: 'b', state: 'closed' }] })];
    for (const list of [entries, [...entries].reverse()]) {
        const { read, state } = run(list);
        assert.equal(read('c').status, 'open');
        assert.equal(read('b').status, 'closed');
        assert.deepEqual(state.fired, {});
    }
});

test('a waiting parent withholds even Sticky and hides the member state', () => {
    const clue = entry('clue', { parent: 'search' });
    const { read, state, model } = run([entry('search', { pack: true, when: [open('night')] }, true), entry('night', {}, true), clue, entry('next', { when: [open('clue')] })]);
    assert.equal(read('next').status, 'waiting');
    assert.equal(keepAtLoad(clue, model, state, [], new Set(['B.clue'])), false);
    assert.deepEqual(holdingKeys(model, state), []);
});

test('cycles and missing references fail closed', () => {
    const { read } = run([entry('a', { when: [open('b')] }), entry('b', { when: [open('a')] }), entry('c', { when: [open('gone')] })]);
    for (const id of ['a','b','c']) assert.equal(read(id).status, 'blocked');
});

const user = mes => ({ mes, is_user: true });
function reply(model, chat, mes) {
    const working = stateForScan(chat, model);
    chat.push({ mes });
    const next = advance(working, {}, model, chat, chat.length - 1);
    chat.at(-1).extra = { wihero: next };
    return next;
}
const status = (model, state, id) => decision(model.nodes.get('B/' + id), state).status;
const found = { id: 'report', field: 'result', value: 'found' };

test('Search closes and remembers the outcome together, including after reload, edit and rewind', () => {
    const entries = [
        entry('search', { pack: true, until: [found] }, true),
        entry('report', { parent: 'search', fields: [{ id: 'result', label: 'Outcome' }] }),
        entry('success', { when: [found] }), entry('live', { when: [found], live: true }),
    ];
    for (const list of [entries, [...entries].reverse()]) {
        const { model } = run(list);
        const chat = [user('check')];
        const snapshot = reply(model, chat, '[Outcome: Found.]');
        const state = stateForScan(chat, model);
        assert.equal(status(model, state, 'search'), 'closed');
        assert.equal(status(model, state, 'report'), 'closed');
        assert.equal(state.closed['B/report'], undefined);
        assert.equal(status(model, state, 'success'), 'open');
        assert.equal(status(model, state, 'live'), 'waiting');
        chat[1].mes = 'no';
        const before = stateForScan(chat.slice(0, 1), model);
        assert.equal(status(model, before, 'success'), 'waiting');
        assert.equal(status(model, rereadReply(snapshot, before, model, chat, 1), 'search'), 'open');
    }
});

test('Moment opens a pack, activates one masked original through two aliases in Preview', () => {
    const entries = [
        entry('call', { moment: true, by: 'user' }, true),
        entry('visit', { pack: true, when: [{ moment: 'call' }] }, true),
        { ...entry('anouk', {
            aliases: [{ pack: 'visit', permanent: true }, { pack: 'visit', keys: ['call'] }],
            masks: [{ name: 'early', content: 'first', when: [open('visit')] }, { name: 'late', content: 'last', when: [open('visit')] }],
        }), key: [] },
    ];
    const model = buildModel(entries);
    const chat = [user('call')];
    const { state, fired, masks } = simulateTurn({ entries, model, chat });
    assert.equal(status(model, state, 'call'), 'closed');
    assert.deepEqual(fired, ['B.anouk']);
    assert.equal(masks.get('B.anouk'), 'late');
    assert.deepEqual(chat, [user('call')]);
});

test('delay chain opens after replies 2, 5 and 6, without firing', () => {
    const { model } = run([entry('go', { moment: true }, true), entry('a', { when: [{ moment: 'go' }], delay: 2 }),
        entry('b', { when: [open('a')], delay: 3 }), entry('c', { when: [open('b')], delay: 1 })]);
    const chat = [user('go'), user('extra')];
    for (let i = 1; i <= 6; i++) {
        const state = reply(model, chat, 'ok');
        for (const [id, at] of [['a', 2], ['b', 5], ['c', 6]]) assert.equal(status(model, state, id), i >= at ? 'open' : 'waiting');
    }
});

test('a Waiting writer ignores fields until Open, and renders final values once', () => {
    const note = { ...entry('note', { when: [{ moment: 'go' }], fields: [
        { id: 'gold', label: 'Gold', numeric: true }, { id: 'log', label: 'Log', append: true },
    ] }), content: 'Balance {{field:gold}}. {{field:log}}' };
    const { model } = run([note, entry('go', { moment: true }, true),
        entry('rich', { when: [{ id: 'note', field: 'gold', op: '>=', value: 100 }] })]);
    const chat = [user('[Gold: 120][Gold: 95][Log: a][Log: b]')];
    assert.equal(status(model, stateForScan(chat, model), 'rich'), 'waiting');
    reply(model, chat, 'go');
    chat.push(user('[Gold: 120][Gold: 95][Log: a][Log: b]'));
    const state = stateForScan(chat, model);
    assert.equal(status(model, state, 'rich'), 'waiting');
    assert.equal(settleScan(model, state, { activated: ['B.note'], chat }).text.get('B.note'), 'Balance 95. ab');
});

test('unmatched greetings stay in their row, a separate row can still qualify', () => {
    const ref = { char: 'Alice.png', greeting: 3, fp: 'yes' };
    const entries = [entry('ship', { pack: true, when: [[ref], [{ moment: 'go' }]] }, true), entry('go', { moment: true }, true)];
    for (const [avatar, fp, expected] of [['Alice.png', 'yes', 'open'], ['Alice.png', 'bad', 'waiting'], ['Bob.png', 'yes', 'waiting'], [null, 'yes', 'waiting']]) {
        const model = buildModel(entries, { activeAvatar: avatar, greetingFp: () => fp });
        const opts = { greeting: '@' + avatar + ':3' };
        assert.equal(status(model, stateForScan([], model, opts), 'ship'), expected);
        assert.equal(status(model, stateForScan([user('go')], model, opts), 'ship'), 'open');
    }
});

test('memory requires the whole row at once, live delays reset on loss of the pack', () => {
    const coat = { id: 'outfit', field: 'coat', value: 'red' };
    const badge = { id: 'outfit', field: 'badge', value: 'brass' };
    const { model } = run([entry('outfit', { fields: [{ id: 'coat', label: 'Coat' }, { id: 'badge', label: 'Badge' }] }),
        entry('guard', { when: [coat, badge] }), entry('town', { pack: true, when: [coat], live: true }, true),
        entry('bell', { parent: 'town', delay: 2 })]);
    const chat = [user('[Coat: red]')];
    reply(model, chat, 'one');
    chat.push(user('[Badge: brass][Coat: blue]'));
    assert.equal(status(model, reply(model, chat, 'two'), 'guard'), 'waiting');
    chat.push(user('[Coat: red]'));
    assert.equal(status(model, reply(model, chat, 'three'), 'bell'), 'waiting');
    assert.equal(status(model, reply(model, chat, '[Badge: none]'), 'bell'), 'open');
    assert.equal(status(model, stateForScan(chat, model), 'guard'), 'open');
});

test('independent rows can break a cycle, negative loops are blocked locally', () => {
    const { read, model } = run([entry('x'), entry('a', { when: [[open('b')], [open('x')]] }),
        entry('b', { when: [open('a')] }), entry('bad', { when: [{ id: 'bad', state: 'waiting' }], live: true })]);
    assert.equal(read('b').status, 'open');
    assert.equal(read('bad').status, 'blocked');
    assert.ok(model.issues.some(i => i.id === 'bad' && i.message.includes('bad')));
});

test('Off pack suppresses teaching, writes and state queries without changing member settings', () => {
    const owner = entry('owner', { parent: 'town', fields: [{ id: 'x', label: 'X' }] });
    const model = buildModel([owner, entry('town', { pack: true, enabled: false }, true),
        entry('observer', { when: [{ id: 'owner', state: 'waiting' }] })]);
    const state = stateForScan([user('[X: yes]')], model);
    assert.equal(status(model, state, 'owner'), 'off');
    assert.equal(status(model, state, 'observer'), 'waiting');
    assert.deepEqual(state.fieldEvents, []);
    assert.equal(owner.disable, false);
});

test('structured items, numeric repairs, collisions and explicit clears', () => {
    const sheet = { ...entry('bag', { fields: [
        { id: 'items', label: 'Inventory', list: true, start: ['Apple', 'Pear'] },
        { id: 'gold', label: 'Gold', numeric: true, start: 5 },
        { id: 'a', label: '{{user}} coins' }, { id: 'b', label: 'Riv coins' },
    ] }), content: '{{field:items}} / {{field:gold}} / {{field:a}}{{field:b}}' };
    const model = buildModel([sheet], { user: 'Riv' });
    const chat = [user('[Inventory: - Apple][Inventory: + a small, damaged compass][Gold: One hundred][Riv coins: 3]')];
    const render = () => settleScan(model, stateForScan(chat, model), { activated: ['B.bag'], chat }).text.get('B.bag');
    assert.equal(render(), 'Pear, a small, damaged compass / 100 / ');
    const snapshot = reply(model, chat, '[Gold: 90 or 100]');
    assert.equal(snapshot.fieldEvents.at(-1).rejected, true);
    assert.equal(render(), 'Pear, a small, damaged compass / 100 / ');
    chat.push(user('[Gold: ][Inventory: - a small, damaged compass]'));
    assert.equal(render(), 'Pear /  / ');
});

test('all fields are read together before a live owner returns to Waiting', () => {
    const { model } = run([
        entry('floor', { fields: [{ id: 'n', label: 'Floor', start: '7' }] }),
        entry('report', { live: true, when: [{ id: 'floor', field: 'n', value: '7' }], fields: [{ id: 'result', label: 'Outcome' }] }),
        entry('success', { when: [found] }),
    ]);
    for (const mes of ['[Floor: 8][Outcome: found]', '[Outcome: found][Floor: 8]']) {
        const state = stateForScan([user(mes)], model);
        assert.equal(status(model, state, 'report'), 'waiting');
        assert.equal(status(model, state, 'success'), 'open');
    }
});

test('bad configuration cannot stop unrelated lore', () => {
    for (const logic of [null, { parent: 'missing' }, { fields: [null] }, { pack: true, parent: 'pack' }, { until: [{ char: 'A.png', greeting: 1 }] }]) {
        const { read } = run([entry('ok'), entry('bad', logic)]);
        assert.equal(read('bad').status, 'blocked');
        assert.equal(read('ok').status, 'open');
    }
});

test('the portable Search book agrees in Preview, Catch up, reload and a losing swipe', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolveGap } = await import('../src/catch-up.js');
    const { runPreview } = await import('../src/ui/preview.js');
    const book = JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url), 'utf8'));
    const entries = Object.values(book.entries).map(e => ({ ...e, world: 'B' }));
    const model = buildModel(entries);
    assert.deepEqual(model.issues, []);
    const chat = [user('look for Pip under the bed'), { mes: '[Outcome: found]' }];
    const preview = runPreview({ entries, model, user: chat[0].mes, reply: chat[1].mes });
    assert.equal(preview.results.get('B.4').mask, 'Helping');
    assert.equal(preview.results.get('B.5').status, 'fires');
    assert.equal(resolveGap('catchUp', { model, entries, chat }), 1);
    assert.deepEqual(chat[1].extra.wihero.logic, preview.next.logic);
    const restored = stateForScan(JSON.parse(JSON.stringify(chat)), model);
    assert.equal(status(model, restored, 'success'), 'open');
    chat.pop();
    assert.equal(status(model, reply(model, chat, '[Outcome: gave up]'), 'success'), 'waiting');
});

test('a same-length persona change invalidates resolved field labels in the hook model', async () => {
    const { createHooks } = await import('../src/st-hooks.js');
    const context = { name1: 'Riv', chat: [user('[Riv coins: 3]')] };
    const entries = [entry('purse', { fields: [{ id: 'coins', label: '{{user}} coins' }] })];
    const hooks = createHooks({ ctx: () => context, settings: { enabled: true }, st: { getSortedEntries: async () => entries } });
    await hooks.loadModel();
    assert.equal(hooks.state().fieldEvents.length, 1);
    context.name1 = 'Tae';
    await hooks.loadModel();
    assert.equal(hooks.state().fieldEvents.length, 0);
});

test('Waiting pauses a packed tracker and reopening exposes the last Open value', () => {
    const model = buildModel([
        entry('control', { fields: [{ id: 's', label: 'Scene', start: 'on' }] }),
        entry('scene', { pack: true, live: true, when: [{ id: 'control', field: 's', value: 'on' }] }, true),
        entry('report', { parent: 'scene', fields: [{ id: 'result', label: 'Result' }] }),
        entry('read', { when: [found], live: true }),
    ]);
    const chat = [user('[Result: found]')];
    assert.equal(status(model, reply(model, chat, '[Scene: off]'), 'read'), 'waiting');
    const paused = reply(model, chat, '[Result: lost]');
    assert.deepEqual(paused.fieldEvents, []);
    assert.deepEqual(paused.logic['B/report'].teach, []);
    assert.equal(status(model, reply(model, chat, '[Scene: on]'), 'read'), 'open');
});

test('mixed alternatives share one delay and only the complete Once row latches', () => {
    const value = value => ({ ...found, value });
    const model = buildModel([entry('report', { fields: [{ id: 'result', label: 'Result' }] }),
        entry('next', { when: [[value('live')], [found]], live: [true, false], delay: 2 })]);
    const chat = [user('[Result: live]')];
    const turn = v => status(model, reply(model, chat, '[Result: ' + v + ']'), 'next');
    assert.equal(turn('live'), 'waiting');
    assert.equal(turn('lost'), 'waiting');
    assert.equal(turn('live'), 'waiting');
    assert.equal(turn('found'), 'waiting');
    assert.equal(turn('lost'), 'open');
    chat.splice(-2);
    assert.equal(turn('lost'), 'waiting');
});

test('V2 teaches by default and respects a book that explicitly opts out', () => {
    const field = entry('report', { fields: [{ id:'status', label:'Status', by:'char' }] });
    for (const manifest of [undefined, {}, {teach:{on:false,depth:3}}]) {
        const model = buildModel(manifest ? [entry('meta',{manifest},true),field] : [field]);
        assert.deepEqual(model.writers.get('B').teach, manifest?.teach ?? {on:true,depth:1});
        assert.deepEqual(stateForScan([user('[Status: Done]')], model).fieldEvents,[]);
    }
});

test('a closing Moment inside Presentation only listens while the pack is open', () => {
    const model = buildModel([
        entry('show',{pack:true,when:[{char:'PG.png',greeting:0}],until:[{moment:'done'}]},true),
        entry('done',{moment:true,parent:'show',by:'user'},true),
    ]);
    assert.deepEqual(model.issues.filter(i => !i.warning),[]);
    for (const greeting of [null,'@PG.png:0']) {
        const state = stateForScan([user('done')], model, {greeting});
        assert.equal(state.logic['B/show'].status,greeting ? 'closed' : 'waiting');
        assert.equal(state.logic['B/done'].status,greeting ? 'closed' : 'waiting');
    }
});

test('winning pack lends Open to a waiting member, links and trackers without changing its own gate', () => {
    const entries = [
        entry('home',{pack:true,when:[open('later')]},true), entry('later',{},true),
        entry('visit',{pack:true,until:[{moment:'leave'}]},true),
        entry('leave',{moment:true},true),
        entry('actor',{parent:'home',fields:[{id:'mood',label:'Mood',by:'char'}],aliases:[{pack:'visit'}]}),
        entry('audience',{when:[open('actor')],live:true}),
        entry('history',{when:[open('actor')]}),
    ];
    for (const list of [entries,[...entries].reverse()]) {
        const {model,state,read} = run(list);
        assert.deepEqual(model.issues.filter(i => !i.warning),[]);
        assert.equal(read('actor').status,'open');
        assert.equal(read('audience').status,'open');
        assert.deepEqual(state.logic['B/actor'].teach,['B/actor|f:mood']);
        const chat = [];
        reply(model,chat,'[Mood: calm]');
        const after = stateForScan([...chat,user('leave')],model);
        assert.equal(after.logic['B/actor'].status,'waiting');
        assert.deepEqual(after.logic['B/actor'].teach,[]);
        assert.equal(after.logic['B/actor'].values['B/actor|f:mood'],'calm');
        assert.equal(after.logic['B/audience'].status,'waiting');
        assert.equal(after.logic['B/history'].status,'open');
    }
});

test('aliases cannot bypass Off, Closed or a closed parent', () => {
    const alias = {aliases:[{pack:'visit',permanent:true}]};
    const {read,state} = run([entry('visit',{pack:true},true),entry('end'),
        entry('home',{pack:true,until:[open('end')]},true),entry('member',{...alias,parent:'home'}),
        entry('off',alias,true),entry('done',{...alias,until:[open('end')]})]);
    for (const id of ['member','off','done']) {
        assert.equal(read(id).status,id === 'off' ? 'off' : 'closed');
        assert.deepEqual(state.logic['B/'+id].aliases,[]);
    }
});

test('first alias wins a priority tie, and alias access does not latch the original delay', () => {
    const {model,state} = run([
        entry('one',{pack:true,until:[{moment:'stop'}]},true),
        entry('two',{pack:true,until:[{moment:'stop'}]},true),
        entry('stop',{moment:true},true),
        entry('actor',{delay:3,aliases:[{pack:'two',priority:100},{pack:'one'}]}),
    ]);
    assert.deepEqual(state.logic['B/actor'].aliases,[0]);
    const after = stateForScan([user('stop')],model);
    assert.equal(after.logic['B/actor'].status,'waiting');
    assert.equal(after.logic['B/actor'].elapsed,0);
});
