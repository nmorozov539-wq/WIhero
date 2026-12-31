// The ST wiring (src/st-hooks.js) against a stand-in for SillyTavern that emits the events of one generation
// in ST 1.19.0's order: GENERATION_STARTED, GENERATION_AFTER_COMMANDS, the user message, then the World Info
// scan (WORLDINFO_ENTRIES_LOADED, scan loops with WORLDINFO_SCAN_DONE, forced activations), WORLD_INFO_ACTIVATED,
// the reply, MESSAGE_RECEIVED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHooks } from '../src/st-hooks.js';
import { getStringHash } from '../src/engine/util.js';
import { e } from './sim.js';
import { createHealth } from '../src/compat.js';
import { bubbleData } from '../src/bubble.js';
import { initialState } from '../src/engine/state.js';
import { entryHash } from '../src/timers.js';

const scan_state = { NONE: 0, INITIAL: 1, RECURSION: 2, MIN_ACTIVATIONS: 3 };

class FakeST {
    constructor(entries, { character, characterFilterModern } = {}) {
        this.book = entries;
        this.chat = [{ is_user: false, mes: character?.first_mes ?? 'Hello.', name: 'Char' }];
        this.forced = new Map();
        this.prompts = [];
        /** world.uid keys this stand-in host rejects even when forced (budget, filters, inclusion groups). */
        this.reject = new Set();
        this.forceEvents = [];
        this.lastPasses = 0;
        this.character = character ?? { avatar: 'Char.png', first_mes: 'Hello.', data: { alternate_greetings: [] } };
        const context = {
            chat: this.chat,
            characters: [this.character],
            characterId: 0,
            groupId: null,
            chatId: 'chat',
            getCurrentChatId: () => 'chat',
            chatMetadata: {},
            substituteParams: text => text.replaceAll('{{char}}', 'Sera'),
            saveChat: async () => {},
            setExtensionPrompt: (key, value, position, depth) => { this.extensionPrompt = { key, depth, position }; this.extensionText = value; },
            eventTypes: { WORLDINFO_FORCE_ACTIVATE: 'force' },
            eventSource: { emit: async (type, list) => {
                if (type === 'force') {
                    this.forceEvents.push(list.map(x => `${x.world}.${x.uid}`));
                    for (const x of list) this.forced.set(`${x.world}.${x.uid}`, x);
                }
            } },
        };
        this.context = context;
        this.settings = { enabled: true };
        this.health = createHealth();
        this.hooks = createHooks({
            ctx: () => context,
            settings: this.settings,
            health: this.health,
            st: {
                getSortedEntries: async () => this.sorted(),
                getStringHash,
                parseRegexFromString: () => null,
                scan_state,
                ...(characterFilterModern === undefined ? {} : { characterFilterModern }),
                globals: () => ({ depth: 2, caseSensitive: false, matchWholeWords: true }),
            },
        });
    }

    sorted() {
        const lore = { globalLore: this.book.map(x => structuredClone(x)) };
        this.hooks.onEntriesLoaded(lore);
        return lore.globalLore.map(x => ({ ...x, hash: 1 }));
    }

    async send(text, reply = 'Reply.', type = 'normal') {
        this.forceEvents = [];
        this.lastPasses = 0;
        await this.hooks.onGenerationStarted(type, {}, false);
        await this.hooks.onAfterCommands(type, {}, false);
        if (type === 'normal') this.chat.push({ is_user: true, mes: text, name: 'User' });
        if (type === 'swipe') this.chat.pop();
        // getWorldInfoPrompt → checkWorldInfo
        const sortedEntries = this.sorted();
        const map = new Map();
        const text2 = this.chat.filter(m => !m.is_system).slice(-2).map(m => m.mes).join('\n').toLowerCase();
        let state = scan_state.INITIAL;
        for (let loop = 0; state !== scan_state.NONE && loop < 10; loop++) {
            this.lastPasses++;
            for (const entry of sortedEntries) {
                const k = `${entry.world}.${entry.uid}`;
                if (map.has(k) || entry.disable || this.reject.has(k)) continue;
                if (this.forced.has(k)) map.set(k, this.forced.get(k));
                else if (state !== scan_state.MIN_ACTIVATIONS && (entry.constant || entry.key.some(w => text2.includes(w.toLowerCase())))) map.set(k, entry);
            }
            const args = { state: { current: state, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
            await this.hooks.onScanDone(args);
            state = args.state.next;
        }
        this.forced.clear();
        this.prompts.push([...map.values()].map(x => x.content));
        this.hooks.onWorldInfoActivated([...map.values()]);
        this.chat.push({ is_user: false, mes: reply, name: 'Char' });
        this.hooks.onMessageReceived(this.chat.length - 1, type);
        return [...map.values()].map(x => x.uid).sort((a, b) => a - b);
    }

    get state() { return this.hooks.state(); }
}

test('a chain advances and the snapshot lands on the reply', async () => {
    const st = new FakeST([e(0, 'road', { id: 'road' }), e(1, 'mill', { id: 'mill', gate: [['road']], closesFor: ['road'] })]);
    assert.deepEqual(await st.send('mill'), []);
    assert.deepEqual(await st.send('road'), [0]);
    assert.equal(st.chat.at(-1).extra.wihero.fired['Book/road'], 1);
    assert.deepEqual(await st.send('mill road'), [1], 'the road closes as the mill fires (closing beats opening)');
    assert.deepEqual(await st.send('road'), []);
});

test('a hold is forced in every turn', async () => {
    const st = new FakeST([e(0, 'storm', { id: 'storm', glue: { mode: 'hold' }, closeGate: [[{ lock: ['storm passes'] }]] })]);
    await st.send('storm');
    assert.deepEqual(await st.send('quiet'), [0]);
    assert.deepEqual(await st.send('the storm passes'), [], 'the user\'s phrase closes it in the same reply');
});

test('a rider comes in through the extra pass, only with its host', async () => {
    const st = new FakeST([e(0, 'tunnel', { id: 'tunnel' }), e(1, 'echo', { id: 'echo', glue: { mode: 'ride', host: 'tunnel' } })]);
    assert.deepEqual(await st.send('echo'), []);
    assert.deepEqual(await st.send('tunnel'), [0, 1]);
    assert.equal(st.lastPasses, 2, 'the host, then one extra pass for the rider');
});

test('multiple riders all ride, and each is requested once', async () => {
    const entries = [
        e(0, 'tunnel', { id: 'tunnel' }),
        e(1, 'echo', { id: 'echo', glue: { mode: 'ride', host: 'tunnel' } }),
        e(2, 'light', { id: 'light', glue: { mode: 'ride', host: 'tunnel' } }),
    ];
    const st = new FakeST(entries);
    assert.deepEqual(await st.send('tunnel'), [0, 1, 2]);
    assert.equal(st.lastPasses, 2);
    assert.deepEqual(st.forceEvents, [['Book.1', 'Book.2']]);
});

test('a rejected rider is requested once, does not loop, is not recorded as fired, and can ride later', async () => {
    const entries = [
        e(0, 'tunnel', { id: 'tunnel' }),
        e(1, 'echo', { id: 'echo', glue: { mode: 'ride', host: 'tunnel' } }),
    ];
    const st = new FakeST(entries);
    st.reject.add('Book.1'); // host rejects it (budget, persona filter or a winning group)
    assert.deepEqual(await st.send('tunnel'), [0]);
    assert.equal(st.lastPasses, 2, 'one host pass and one rider request, then the host ends the scan');
    assert.deepEqual(st.forceEvents, [['Book.1']], 'the rejected rider was requested exactly once');
    assert.equal(st.state.fired['Book/echo'], undefined, 'rejected riders are not recorded as fired');
    assert.deepEqual(st.state.round, ['Book.0']);
    assert.deepEqual(st.prompts.at(-1), ['[0]']);
    assert.deepEqual(await st.send('quiet'), [], 'without its host the rejected rider still does not fire');
    assert.deepEqual(st.forceEvents, []);
    st.reject.clear();
    assert.deepEqual(await st.send('tunnel'), [0, 1], 'a later generation with room lets it ride');
    assert.equal(st.state.fired['Book/echo'], 1);
});

test('a different rider becoming eligible in the same scan still gets its own request', async () => {
    const entries = [
        e(0, 'tunnel', { id: 'tunnel' }),
        e(1, 'echo', { id: 'echo', glue: { mode: 'ride', host: 'tunnel' } }),
        e(2, 'tower', { id: 'tower' }),
        e(3, 'bell', { id: 'bell', glue: { mode: 'ride', host: 'tower' } }),
    ];
    const st = new FakeST(entries);
    await st.hooks.onGenerationStarted('normal', {}, false);
    const sortedEntries = st.sorted();
    const map = new Map([['Book.0', entries[0]]]);
    const calls = [];
    const original = st.context.eventSource.emit;
    st.context.eventSource.emit = async (type, list) => {
        if (type === 'force') calls.push(list.map(x => `${x.world}.${x.uid}`));
        return original(type, list);
    };
    let args = { state: { current: 1, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
    await st.hooks.onScanDone(args);
    assert.equal(args.state.next, scan_state.MIN_ACTIVATIONS);
    assert.deepEqual(calls, [['Book.1']]);
    // The host rejected rider 1, then its own recursion brought a second host in on the next pass.
    map.set('Book.2', entries[2]);
    args = { state: { current: 1, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
    await st.hooks.onScanDone(args);
    assert.equal(args.state.next, scan_state.MIN_ACTIVATIONS);
    assert.deepEqual(calls.at(-1), ['Book.3'], 'rider 1 is not requested again, rider 2 is');
    args = { state: { current: 1, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
    await st.hooks.onScanDone(args);
    assert.equal(args.state.next, scan_state.NONE, 'no new rider means the host decides whether to continue');
    assert.equal(calls.length, 2);
});

test('a dry run requests each rider at most once and writes no pending turn', async () => {
    const entries = [
        e(0, 'tunnel', { id: 'tunnel' }),
        e(1, 'echo', { id: 'echo', glue: { mode: 'ride', host: 'tunnel' } }),
    ];
    const st = new FakeST(entries);
    await st.hooks.onGenerationStarted('normal', {}, true);
    const sortedEntries = st.sorted();
    const map = new Map([['Book.0', structuredClone(entries[0])]]);
    let args = { state: { current: 1, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
    await st.hooks.onScanDone(args);
    assert.equal(args.state.next, scan_state.MIN_ACTIVATIONS);
    assert.deepEqual(st.forceEvents, [['Book.1']]);
    args = { state: { current: 1, next: scan_state.NONE }, activated: { entries: map }, sortedEntries };
    await st.hooks.onScanDone(args);
    assert.equal(args.state.next, scan_state.NONE);
    assert.equal(st.forceEvents.length, 1, 'the dry run is protected from endless riding too');
    assert.equal(st.hooks.pending, null);
});

test('a held entry that loses a budget competition stays holding, is not counted fired, and returns later', async () => {
    const entries = [e(0, 'storm', { id: 'storm', glue: { mode: 'hold' }, closeGate: [[{ lock: ['storm passes'] }]] })];
    const st = new FakeST(entries);
    assert.deepEqual(await st.send('storm'), [0]);
    assert.equal(st.state.fired['Book/storm'], 1);
    assert.ok(st.state.holding['Book/storm']);
    st.reject.add('Book.0'); // ST 1.20 keeps scan order/priority within its sticky groups; Wind can win
    assert.deepEqual(await st.send('quiet'), []);
    assert.ok(st.state.holding['Book/storm'], 'still marked as holding while ST omits it');
    assert.equal(st.state.fired['Book/storm'], 1, 'omitted holds are not counted as fired');
    assert.deepEqual(st.forceEvents, [['Book.0']], 'the hold was still offered to the host once');
    st.reject.clear();
    assert.deepEqual(await st.send('quiet'), [0], 'with room next generation the hold returns');
    assert.equal(st.state.fired['Book/storm'], 2);
});

test('a mask swaps the scan copy\'s content, with macros, and never the book', async () => {
    const st = new FakeST([e(0, 'storm', { id: 'storm' }), e(1, 'tower', { id: 'tower', masks: [{ name: 'ruined', content: '{{char}} sees ruins', gate: [['storm']] }] })]);
    await st.send('storm');
    await st.send('tower');
    assert.ok(st.prompts.at(-1).includes('Sera sees ruins'));
    assert.equal(st.book[1].content, '[1]');
});

test('who triggers drops an entry only the other side mentioned', async () => {
    const st = new FakeST([e(0, 'wolf', { id: 'wolf', by: 'user' })]);
    await st.send('hi', 'A wolf howls.');
    assert.deepEqual(await st.send('quiet'), [], 'only the reply said it');
    assert.deepEqual(await st.send('a wolf'), [0]);
});

test('a swipe rewinds and a quiet generation writes nothing', async () => {
    const st = new FakeST([e(0, 'road', { id: 'road', once: true })]);
    assert.deepEqual(await st.send('road'), [0]);
    assert.ok(st.state.closed['Book/road']);
    assert.deepEqual(await st.send(null, 'Swiped.', 'swipe'), [0], 'the swipe starts from before the replaced reply');
    await st.hooks.onGenerationStarted('quiet', {}, false);
    st.hooks.onWorldInfoActivated([st.book[0]]);
    st.hooks.onMessageReceived(st.chat.length - 1, 'quiet');
    assert.equal(st.chat.at(-1).extra.wihero.fired['Book/road'], 1);
});

test('Reopen is written on the latest message', async () => {
    const st = new FakeST([e(0, 'omen', { id: 'omen', once: true })]);
    await st.send('omen');
    await st.hooks.reopenEntry('Book/omen');
    assert.ok(!st.state.closed['Book/omen']);
    assert.deepEqual(await st.send('omen'), [0]);
});

test('greetings: the chat\'s opening greeting opens its scenario', async () => {
    const character = { avatar: 'Sera.png', first_mes: 'Main.', data: { alternate_greetings: ['Alt.'] } };
    const fp = String(getStringHash('Alt.'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Sera.png', name: 'Sera', fp }]] })], { character });
    st.chat[0] = { is_user: false, mes: 'Alt.', swipe_id: 1, swipes: ['Main.', 'Alt.'] };
    assert.deepEqual(await st.send('forest'), [0]);
    assert.deepEqual(st.hooks.model.issues, []);
});

test('greetings: no chat compiles no greeting refs, even with a character selected', async () => {
    const character = { avatar: 'Sera.png', first_mes: 'Main.', data: { alternate_greetings: ['Alt.'] } };
    const fp = String(getStringHash('Alt.'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Sera.png', name: 'Sera', fp }]] })], { character });
    st.context.chatId = null;
    st.context.getCurrentChatId = () => null;
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.greetings.size, 0, 'the editor pick has no runtime scope');
    assert.equal(st.hooks.model.nodes.get('Book/forest').opens.rows.length, 0, 'the greeting-only gate is gone');
    st.context.chatId = 'chat';
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.greetings.size, 1, 'opening a chat brings its scope back');
});

test('greetings: a greeting edited to the same length is seen as changed', async () => {
    const character = { avatar: 'Sera.png', first_mes: 'Main.', data: { alternate_greetings: ['AAAA'] } };
    const fp = String(getStringHash('AAAA'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Sera.png', name: 'Sera', fp }]] })], { character });
    st.chat[0] = { is_user: false, mes: 'AAAA', swipe_id: 1, swipes: ['Main.', 'AAAA'] };
    await st.send('hello');
    assert.equal(st.hooks.model.greetings.get('Book/@Sera.png:1').ok, true);
    character.data.alternate_greetings[0] = 'BBBB';
    await st.send('hello');
    assert.equal(st.hooks.model.greetings.get('Book/@Sera.png:1').ok, false, 'the model was rebuilt');
});

test('greetings: only the open chat character\'s rules are compiled, and a chat switch rebuilds', async () => {
    const alice = { avatar: 'Alice.png', first_mes: 'Alice main.', data: { alternate_greetings: ['Alice alt.'] } };
    const bob = { avatar: 'Bob.png', first_mes: 'Bob main.', data: { alternate_greetings: [] } };
    const fp = String(getStringHash('Alice alt.'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Alice.png', name: 'Alice', fp }]] })], { character: bob });
    st.context.characters = [alice, bob];
    st.context.characterId = 1;
    st.chat[0] = { is_user: false, mes: 'Bob main.' };
    assert.deepEqual(await st.send('forest'), [0], 'Bob\'s chat: Alice\'s only-greeting row is unwritten, so no gate');
    assert.equal(st.hooks.model.greetings.size, 0);
    assert.deepEqual(st.hooks.model.issues, [], 'no Alice problem in Bob\'s chat');

    st.context.characterId = 0;
    st.chat[0] = { is_user: false, mes: 'Alice main.', swipes: ['Alice main.', 'Alice alt.'] };
    assert.deepEqual(await st.send('forest'), [], 'Alice\'s chat: Alt 1 was not opened');
    assert.ok(st.hooks.model.greetings.has('Book/@Alice.png:1'), 'the model was rebuilt for Alice');
    assert.equal(st.hooks.model.greetings.has('Book/@Bob.png:1'), false);
});

test('greetings: a group chat compiles no greeting rules', async () => {
    const alice = { avatar: 'Alice.png', first_mes: 'Main.', data: { alternate_greetings: ['Alt.'] } };
    const fp = String(getStringHash('Alt.'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Alice.png', name: 'Alice', fp }]] })], { character: alice });
    st.chat[0] = { is_user: false, mes: 'Main.', swipes: ['Main.', 'Alt.'] };
    assert.deepEqual(await st.send('forest'), [], 'single chat: Alt 1 was not opened');
    st.context.groupId = 'group-1';
    assert.deepEqual(await st.send('forest'), [0], 'group chat: the row is unwritten, so no gate');
    assert.equal(st.hooks.model.greetings.size, 0);
});

test('greetings: no chat compiles no greeting refs, and opening a chat rebuilds', async () => {
    const alice = { avatar: 'Alice.png', first_mes: 'Main.', data: { alternate_greetings: ['Alt.'] } };
    const fp = String(getStringHash('Alt.'));
    const st = new FakeST([e(0, 'forest', { id: 'forest', gate: [[{ greeting: 1, char: 'Alice.png', name: 'Alice', fp }]] })], { character: alice });
    st.chat[0] = { is_user: false, mes: 'Main.', swipes: ['Main.', 'Alt.'] };
    st.context.characterId = null;
    await st.send('forest');
    assert.equal(st.hooks.model.greetings.size, 0, 'no active avatar');
    st.context.characterId = 0;
    await st.send('forest');
    assert.equal(st.hooks.model.greetings.size, 1, 'the chat switch is in the signature');
});

// ---- N6 (BUILD_SPEC 17)

const chain = () => [
    e(0, 'road', { id: 'road' }),
    e(1, 'mill', { id: 'mill', gate: [['road']], closesFor: ['road'] }),
    e(2, 'tunnel', { id: 'tunnel', gate: [['mill']], closesFor: ['mill'] }),
    e(3, 'storm', { id: 'storm', glue: { mode: 'hold' }, closeGate: [[{ lock: ['storm passes'] }]] }),
];
const play = [['road'], ['storm'], ['mill'], ['quiet'], ['tunnel'], ['the storm passes'], ['road mill']];

test('off for some turns, then Catch up replays them oldest first and lands where always-on play would', async () => {
    const on = new FakeST(chain());
    for (const [t] of play) await on.send(t);
    const off = new FakeST(chain());
    await off.send(play[0][0]);
    off.settings.enabled = false;
    for (const [t] of play.slice(1, 5)) await off.send(t);
    off.settings.enabled = true;
    const gap = off.hooks.gap();
    assert.deepEqual(gap.skipped, [4, 6, 8, 10], 'the four replies written with WI Hero off');
    assert.equal(gap.from, 2);
    assert.equal(await off.hooks.fixGap('catchUp'), 4);
    assert.equal(off.hooks.gap(), null);
    for (const [t] of play.slice(5)) await off.send(t);
    const strip = s => ({ ...s, round: [...s.round].sort() });
    assert.deepEqual(strip(off.state), strip(on.state));
});

test('Keep as is carries the old state on; Start from here starts it again', async () => {
    const st = new FakeST(chain());
    await st.send('road');
    st.settings.enabled = false;
    await st.send('mill');
    st.settings.enabled = true;
    await st.hooks.fixGap('keep');
    assert.equal(st.hooks.gap(), null);
    assert.equal(st.state.fired['Book/mill'], undefined, 'the skipped mill never counted');
    assert.equal(st.state.fired['Book/road'], 1);
    st.settings.enabled = false;
    await st.send('quiet');
    st.settings.enabled = true;
    await st.hooks.fixGap('fresh');
    assert.deepEqual(Object.keys(st.state.fired), [], 'no loaded book has a greeting ref for this chat\'s character');
});

test('what reached the model is stored on each reply, also with the engine off; a continue adds to it', async () => {
    const st = new FakeST(chain());
    assert.deepEqual(bubbleData(st.chat), { count: null, sent: null }, 'a greeting alone has nothing to show');
    await st.send('road and storm');
    assert.deepEqual(bubbleData(st.chat).sent.map(x => x.title), ['road', 'storm']);
    st.settings.enabled = false;
    await st.send('mill');
    assert.deepEqual(bubbleData(st.chat).sent.map(x => x.title), ['mill'], 'off: plain ST sends the mill, and the bubble says so');
});

test('a scan that no longer looks as expected stands the engine down: entries are left to plain ST', async () => {
    const st = new FakeST(chain());
    st.hooks.onEntriesLoaded('nonsense');
    assert.equal(st.health.ok, false);
    assert.match(st.health.problems[0], /WORLDINFO_ENTRIES_LOADED/);
    assert.deepEqual(await st.send('mill'), [1], 'the mill fires though its gate is shut: WI Hero stood down');
    assert.equal(st.chat.at(-1).extra.wihero, undefined, 'and writes no snapshot');
});

test('a loaded book under a name a rename left behind keeps its own state (review finding 2)', async () => {
    const st = new FakeST([e(0, 'road', { id: 'road' }), e(1, 'mill', { id: 'mill', gate: [['road']] })]);
    st.settings.renamed = { Book: 'Book v2', Other: 'Other v2' };
    await st.send('road');
    assert.deepEqual(st.settings.renamed, { Other: 'Other v2' });
    assert.equal(st.state.fired['Book/road'], 1);
    assert.deepEqual(await st.send('mill'), [1], 'the gate reads the road under its own book');
});

test('a generation\'s read during loadModel is still gated, and loadModel keeps every entry (review finding 4)', async () => {
    const st = new FakeST([e(0, 'road', { id: 'road' }), e(1, 'mill', { id: 'mill', gate: [['road']] })]);
    await st.hooks.onGenerationStarted('normal', {}, false);
    // The generation's own WORLDINFO_ENTRIES_LOADED lands while loadModel waits on its read.
    let generationLore = null;
    const real = st.sorted.bind(st);
    st.sorted = () => { const out = real(); generationLore = out; return out; };
    const entries = await st.hooks.loadModel();
    assert.deepEqual(entries.map(x => x.uid).sort(), [0, 1], 'loadModel sees the closed mill too');
    assert.deepEqual(generationLore.map(x => x.uid), [0], 'the read was gated: the mill waits for the road');
    assert.ok(st.hooks.pending.working, 'the turn has its working state, so its snapshot gets written');
    assert.equal(st.hooks.model.nodes.size, 2);
});

test('a reply WI Hero didn\'t run for loses a snapshot copied from the swipe before (review finding 13)', async () => {
    const st = new FakeST([e(0, 'road', { id: 'road' })]);
    await st.send('road');
    const reply = st.chat.at(-1);
    assert.ok(reply.extra.wihero);
    st.settings.enabled = false;
    // ST starts a new swipe as a copy of the current one's extra (script.js saveReply / swipe).
    reply.swipe_id = 1;
    reply.swipe_info = [{ extra: structuredClone(reply.extra) }, { extra: structuredClone(reply.extra) }];
    await st.hooks.onGenerationStarted('swipe', {}, false);
    st.hooks.onWorldInfoActivated([]);
    st.hooks.onMessageReceived(st.chat.length - 1, 'swipe');
    assert.equal(reply.extra.wihero, undefined);
    assert.equal(reply.swipe_info[1].extra.wihero, undefined);
    assert.ok(reply.swipe_info[0].extra.wihero, 'the other swipe keeps its own');
    assert.ok(st.hooks.gap(), 'the reply shows as one WI Hero missed');
});

test('trackers: the written value replaces the scan copy, the instruction is set, old lines are stripped from copies', async () => {
    const st = new FakeST([e(0, 'gold', { id: 'gold', glue: { mode: 'hold' }, written: { teach: { on: true, depth: 2 } } }, { comment: 'Gold', content: '10' })]);
    await st.send('gold', 'Found coins. [Gold: 7]');
    assert.deepEqual(st.prompts.at(-1), ['[Gold: 10]'], 'the start value, with its label');
    await st.send('more');
    assert.deepEqual(st.prompts.at(-1), ['[Gold: 7]'], 'the written value, on the scan copy');
    assert.equal(st.book[0].content, '10', 'never the book');
    const list = [...st.chat];
    const original = list[2];
    st.hooks.stripPrompt(list, 'normal');
    assert.equal(list[2].mes, 'Found coins.');
    assert.equal(original.mes, 'Found coins. [Gold: 7]', 'the chat\'s own message is untouched');
    assert.equal(st.chat.at(-1).extra.wiheroSent[0].written, true, 'the bubble marks it written');
    assert.deepEqual(st.extensionPrompt, { key: 'wihero_trackers', depth: 2, position: 1 }, 'set before the scan, at the book\'s depth');
    assert.match(st.extensionText, /\[Gold: \(value\)\]/);
    // A quiet generation or an impersonation lands nowhere in the chat: no instruction for it.
    for (const type of ['quiet', 'impersonate']) {
        await st.hooks.onAfterCommands(type, {}, false);
        assert.equal(st.extensionText, '', `no instruction for ${type}`);
    }
    await st.hooks.onAfterCommands('normal', {}, false);
    assert.match(st.extensionText, /Story trackers\./, 'back for the next reply');
});

test('model cache follows tracker enable, keywords, Permanent and start text without reload', async () => {
    const entry = e(0, 'gold', { id: 'gold', written: {} }, { disable: true, content: '10' });
    const st = new FakeST([entry]);
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.nodes.get('Book/gold').disabled, true);
    entry.disable = false;
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.nodes.get('Book/gold').disabled, false);
    entry.key = [];
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.nodes.get('Book/gold').hasTrigger, false);
    entry.constant = true;
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.nodes.get('Book/gold').hasTrigger, true);
    entry.content = '20';
    await st.hooks.loadModel();
    assert.equal(st.hooks.model.nodes.get('Book/gold').content, '20');
});

for (const type of ['swipe', 'continue', 'regenerate']) test(`${type}: sticky gating uses the host scan length, not the engine snapshot slice`, async () => {
    const { initialState } = await import('../src/engine/state.js');
    const { entryHash } = await import('../src/timers.js');
    const entry = e(0, 'road', { id: 'road' }, { sticky: 5 });
    const state = initialState(); state.at = 2; state.closed['Book/road'] = { at: 2, by: 'manual' };
    const chat = [{ is_user: false, mes: 'Hello' }, { is_user: true, mes: 'road' },
        { is_user: false, mes: 'Reply', extra: { wihero: state } }, { is_user: true, mes: 'again' },
        { is_user: false, mes: 'replaced' }];
    // ST pops a swipe's last reply for its scan; continue keeps it. Regenerate removes it from chat itself.
    if (type === 'regenerate') chat.pop();
    const length = type === 'continue' ? 5 : 4;
    for (const [start, end, kept] of [[3, 8, true], [length, length + 5, false], [1, length, false]]) {
        const hash = entryHash(entry, getStringHash);
        const hooks = createHooks({ ctx: () => ({ chat, characters: [], chatMetadata: { timedWorldInfo: {
            sticky: { 'Book.0': { hash, start, end, protected: false } },
        } } }), settings: { enabled: true }, st: { getStringHash } });
        hooks.onGenerationStarted(type);
        const lore = { globalLore: [structuredClone(entry)] }; hooks.onEntriesLoaded(lore);
        assert.equal(lore.globalLore.length, kept ? 1 : 0, `${start} < ${length} < ${end}`);
    }
});

/** Sticky-test context: a closed Once entry with a running sticky, and a visible chat of `visible` messages. */
function stickyHooks({ visible, start, end, stateAt = visible - 2, type = 'normal' }) {
    const entry = e(0, 'road', { id: 'road', once: true }, { sticky: 3 });
    const hash = entryHash(entry, getStringHash);
    const state = initialState();
    state.at = stateAt;
    state.closed['Book/road'] = { at: stateAt, by: 'once' };
    const chat = Array.from({ length: visible }, (_, i) => ({
        is_user: i % 2 === 0, mes: `m${i}`, ...(i === stateAt ? { extra: { wihero: state } } : {}),
    }));
    const timed = { sticky: { 'Book.0': { hash, start, end, protected: false } } };
    const hooks = createHooks({
        ctx: () => ({ chat, characters: [], chatMetadata: { timedWorldInfo: timed } }),
        settings: { enabled: true },
        st: { getStringHash, globals: () => ({ depth: 2, caseSensitive: false, matchWholeWords: false }) },
    });
    return { hooks, entry, chat, timed };
}

test('sticky gating uses the intercepted prompt length, including expanded tool-call history', () => {
    // Sticky starts at 14 and expires at 17. Visible chat has 16 messages, so the fallback would keep it;
    // ST's intercepted prompt list expands a tool call to 18 messages, matching ST's scan length.
    const { hooks, entry, chat } = stickyHooks({ visible: 16, start: 14, end: 17, stateAt: 14 });
    hooks.onGenerationStarted('normal');
    const intercepted = Array.from({ length: 18 }, (_, i) => ({ mes: `prompt${i}` }));
    hooks.stripPrompt(intercepted, 'normal');
    const lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 0, 'expired at the intercepted length (18 >= 17)');
    void chat;
});

test('sticky gating falls back to scanLength when no intercepted list is available', () => {
    const { hooks, entry } = stickyHooks({ visible: 16, start: 14, end: 17, stateAt: 14 });
    hooks.onGenerationStarted('normal');
    const lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 1, 'visible length 16 is still inside the sticky (14 < 16 < 17)');
});

test('sticky gating reads the intercepted list after other interceptors finish, not a stale length', () => {
    const { hooks, entry } = stickyHooks({ visible: 16, start: 14, end: 17, stateAt: 14 });
    hooks.onGenerationStarted('normal');
    const intercepted = Array.from({ length: 16 }, (_, i) => ({ mes: `prompt${i}` }));
    hooks.stripPrompt(intercepted, 'normal');
    intercepted.push({ mes: 'tool call' }, { mes: 'tool result' });
    const lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 0, 'another interceptor grew the prompt before the scan');
});

test('a swipe uses the intercepted length as it is and does not subtract the replaced reply twice', () => {
    // Visible chat has 5 messages; the swipe target is already gone from ST's prompt list (4 messages plus 1
    // expanded tool message = 5). End 5 means expired only at length 5; subtracting again would keep it at 4.
    const { hooks, entry } = stickyHooks({ visible: 5, start: 3, end: 5, stateAt: 2, type: 'swipe' });
    hooks.onGenerationStarted('swipe');
    const intercepted = Array.from({ length: 5 }, (_, i) => ({ mes: `swipe${i}` }));
    hooks.stripPrompt(intercepted, 'swipe');
    const lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 0, 'length 5 expires the sticky; no second swipe subtraction');
});

test('an intercepted list from one generation or type is not applied to another scan', () => {
    const { hooks, entry, timed } = stickyHooks({ visible: 16, start: 14, end: 17, stateAt: 14 });
    hooks.onGenerationStarted('normal');
    const other = Array.from({ length: 18 }, () => ({ mes: 'long' }));
    hooks.stripPrompt(other, 'continue'); // wrong type: ignored
    let lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 1, 'a mismatched interceptor type does not attach');
    hooks.dropPending();
    hooks.onGenerationStarted('normal');
    lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    assert.equal(lore.globalLore.length, 1, 'a fresh generation has no stale intercepted length');
    assert.deepEqual(timed, { sticky: { 'Book.0': { hash: entryHash(entry, getStringHash), start: 14, end: 17, protected: false } } },
        'dry runs / cancellations never consume timed effects');
});

test('dry runs do not consume timed effects', () => {
    const { hooks, entry, timed } = stickyHooks({ visible: 16, start: 14, end: 17, stateAt: 14 });
    const before = JSON.stringify(timed);
    hooks.onGenerationStarted('normal', {}, true);
    const lore = { globalLore: [structuredClone(entry)] };
    hooks.onEntriesLoaded(lore);
    hooks.onScanDone({ state: { current: scan_state.INITIAL, next: scan_state.NONE }, activated: { entries: new Map() }, sortedEntries: [] });
    assert.equal(JSON.stringify(timed), before);
    assert.equal(hooks.pending, null);
});

test('a catch-up action does not write into a chat switched during model loading', async () => {
    let release;
    const gate = new Promise(r => { release = r; });
    const original = [{ is_user: true, mes: 'road' }, { is_user: false, mes: 'Reply' }];
    const other = [{ is_user: false, mes: 'New greeting' }];
    const context = { chat: original, characters: [], chatMetadata: {}, saveChat: async () => { throw new Error('must not save'); } };
    const hooks = createHooks({ ctx: () => context, settings: { enabled: true }, st: {
        getSortedEntries: async () => { await gate; return []; }, getStringHash,
    } });
    const fixing = hooks.fixGap('fresh');
    context.chat = other;
    release();
    assert.equal(await fixing, 0);
    assert.equal(other[0].extra, undefined);
    assert.equal(original[1].extra, undefined);
});

test('Catch up refuses uncertain historical filter context, writes nothing and explains why; Keep still works', async () => {
    const st = new FakeST([
        e(0, 'hidden', { id: 'hidden' }, {
            constant: true, comment: 'Hidden',
            characterFilter: [{ type: 'persona', name: 'p1.png', state: 'required' }],
        }),
    ]);
    const chat = [
        { is_user: false, mes: 'Hello.' },
        { is_user: true, mes: 'One', force_avatar: '/thumbnail?type=persona&file=p1.png' },
        { is_user: false, mes: 'Reply one' },
        { is_user: true, mes: 'Two' }, // persona not recorded: cannot rebuild this turn's filter context
        { is_user: false, mes: 'Reply two' },
    ];
    st.chat = chat;
    st.context.chat = chat;
    await st.hooks.loadModel();
    assert.deepEqual(st.hooks.gap().skipped, [2, 4]);
    assert.equal(await st.hooks.fixGap('catchUp'), 0);
    assert.equal(chat[2].extra?.wihero, undefined, 'the resolvable earlier turn was not committed either');
    assert.equal(chat[4].extra?.wihero, undefined, 'no invented non-activation snapshot');
    assert.match(st.hooks.gapProblem(), /Couldn't catch up safely: "Hidden" needs the active persona/);
    assert.match(st.hooks.gapProblem(), /message #4/);
    assert.deepEqual(st.hooks.gap().skipped, [2, 4], 'the gap remains for another choice');
    assert.equal(await st.hooks.fixGap('keep'), 1);
    assert.equal(st.hooks.gapProblem(), null);
    assert.ok(chat[4].extra.wihero, 'Keep as is is still available');
});

test('index.js wires the host filter format into the runtime hooks used by Catch Up', async () => {
    const fs = await import('node:fs');
    const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const call = /const hooks = createHooks\(\{([\s\S]*?)\n\}\);/.exec(source);
    assert.ok(call, 'index.js creates the runtime hooks');
    assert.match(call[1], /st:\s*\{[\s\S]*\bcharacterFilterModern:\s*st\.characterFilterModern\b/,
        'Catch Up receives the host character-filter format from src/st.js');
});

test('Catch Up follows the wired host format for legacy tags and modern arrays', async () => {
    const legacyFilter = { isExclude: false, names: ['Char'], tags: ['red', 'blue'] };
    const legacyEntry = () => e(0, 'probe', { id: 'probe', once: true }, { constant: true, comment: 'Probe', characterFilter: structuredClone(legacyFilter) });
    const run = async characterFilterModern => {
        const st = new FakeST([legacyEntry()], { characterFilterModern });
        st.context.tagMap = { 'Char.png': ['red'] };
        const chat = [{ is_user: false, mes: 'Hello.' }, { is_user: true, mes: 'go' }, { is_user: false, mes: 'Reply' }];
        st.chat = chat;
        st.context.chat = chat;
        await st.hooks.loadModel();
        assert.deepEqual(st.hooks.gap().skipped, [2]);
        assert.equal(await st.hooks.fixGap('catchUp'), 1);
        return { fired: chat[2].extra.wihero.fired, closed: chat[2].extra.wihero.closed };
    };
    const legacyHost = await run(false);
    assert.equal(legacyHost.fired['Book/probe'], 1, '1.19 accepts the red tag intersection and fires the entry');
    assert.ok(legacyHost.closed['Book/probe'], 'Once closes it');
    const modernHost = await run(true);
    assert.equal(modernHost.fired['Book/probe'], undefined, '1.20 requires both migrated tag rules');
    assert.equal(modernHost.closed['Book/probe'], undefined);

    const runArray = async characterFilterModern => {
        const modernEntry = e(0, 'probe', { id: 'probe', once: true }, {
            constant: true, comment: 'Array probe',
            characterFilter: [{ type: 'character', name: 'Bob', state: 'required' }],
        });
        const st = new FakeST([modernEntry], { characterFilterModern });
        const chat = [{ is_user: false, mes: 'Hello.' }, { is_user: true, mes: 'go' }, { is_user: false, mes: 'Reply' }];
        st.chat = chat;
        st.context.chat = chat;
        await st.hooks.loadModel();
        assert.equal(await st.hooks.fixGap('catchUp'), 1);
        return chat[2].extra.wihero;
    };
    const onLegacy = await runArray(false);
    assert.equal(onLegacy.fired['Book/probe'], 1, '1.19 ignores a modern array, so the entry fires');
    assert.ok(onLegacy.closed['Book/probe']);
    const onModern = await runArray(true);
    assert.equal(onModern.fired['Book/probe'], undefined);
});

test('Logic V2 checks aliases and teaching after the user speaks, then replays an edited reply', async () => {
    const row = (uid, id, logic, extra = {}) => ({ uid, world: 'V2', key: [], content: '', disable: true, extensions: { wihero: { id, logic } }, ...extra });
    const st = new FakeST([
        row(1, 'manifest', { manifest: { teach: { on: true } } }),
        row(2, 'start', { moment: true }, { key: ['consult'] }),
        row(3, 'pack', { pack: true, when: [{ moment: 'start' }] }),
        row(4, 'doctor', {
            aliases: [{ pack: 'pack', permanent: true }],
            fields: [{ id: 'mood', label: 'Mood', start: 'calm', teachWhen: [{ id: 'pack', state: 'open' }] }],
        }, { disable: false, content: 'Doctor is {{field:mood}}' }),
    ]);
    await st.hooks.loadModel();
    assert.deepEqual(await st.send('consult', '[Mood: happy]'), [4]);
    assert.deepEqual(st.prompts[0], ['Doctor is calm']);
    assert.match(st.extensionText, /Mood/);
    st.chat.at(-1).mes = '[Mood: sad]';
    await st.hooks.onMessageEdited(st.chat.length - 1);
    await st.send('again');
    assert.deepEqual(st.prompts[1], ['Doctor is sad']);
    st.reject.add('V2.4');
    assert.deepEqual(await st.send('again'), []);
    assert.deepEqual(st.forceEvents, []); // Native matching handles the alias, even on rejection.
});

test('a continuation counts each V2 request but replays the combined reply only once', async () => {
    const st = new FakeST([{ ...e(0, 'road', { id: 'road', logic: {
        fields: [{ id: 'log', label: 'Log', append: true }],
    } }), constant: true }]);
    await st.send('road', '[Log: A]');
    for (const suffix of ['B', 'C']) {
        await st.hooks.onGenerationStarted('continue', {}, false);
        const entries = st.sorted();
        st.hooks.onWorldInfoActivated(entries);
        st.chat.at(-1).mes += '[Log: ' + suffix + ']';
        st.hooks.onMessageReceived(st.chat.length - 1);
    }
    assert.equal(st.state.fired['Book/road'], 3);
    assert.equal(st.state.logic['Book/road'].values['Book/road|f:log'], 'ABC');
});

test('a higher priority alias replaces both the original and the lower alias in ST scan copies', async () => {
    const row = (uid,id,logic) => ({world:'Book',uid,key:[id],content:id,disable:!!(logic.pack || logic.moment),extensions:{wihero:{id,logic}}});
    const actor = {...row(1,'actor',{aliases:[
        {pack:'small',permanent:true}, {pack:'big',priority:200,keys:['invite'],secondary:['ticket'],selectiveLogic:3,probability:42}
    ]}),constant:true};
    const st = new FakeST([actor,row(2,'small',{pack:true,until:[{moment:'finish'}]}),
        row(3,'big',{pack:true,until:[{moment:'leave'}]}),row(4,'leave',{moment:true}),row(5,'finish',{moment:true})]);
    assert.deepEqual(await st.send('actor'),[]);
    const effective = st.sorted()[0];
    assert.deepEqual(effective.key,['invite']);
    assert.deepEqual(effective.keysecondary,['ticket']);
    assert.equal(effective.selectiveLogic,3);
    assert.equal(effective.probability,42);
    assert.equal(effective.useProbability,true);
    assert.deepEqual(await st.send('leave'),[1]);
    assert.deepEqual(st.state.logic['Book/actor'].aliases,[0]);
    assert.deepEqual(await st.send('finish'),[1]);
    assert.deepEqual(st.state.logic['Book/actor'].aliases,[]);
    assert.deepEqual(actor.key,['actor']);
    assert.equal(actor.probability,undefined);
});

test('manifest diagnostics and same-length syntax edits refresh the cached model', async () => {
    const syntax = {line:'[{label}: {value}]',open:'<{label}>',close:'</{label}>'};
    const record = e(0, '', {id:'settings',logic:{manifest:{version:1,syntax}}}, {
        disable:true, comment:'WI Hero book manifest. Keep this entry disabled.',
        content:'', key:[], keysecondary:[], vectorized:false, constant:false,
    });
    const field = e(1, 'status', {id:'scene',logic:{fields:[{id:'status',label:'Status',start:'Ready'}]}});
    const st = new FakeST([record,field]);
    const refresh = async () => {
        await st.hooks.loadModel();
        return st.hooks.model;
    };
    const clean = await refresh();
    record.keysecondary = ['secret'];
    const keyed = await refresh();
    assert.ok(keyed.issues.length > clean.issues.length);
    record.keysecondary = [];
    assert.equal((await refresh()).issues.length, clean.issues.length);
    record.vectorized = true;
    assert.ok((await refresh()).issues.length > clean.issues.length);
    syntax.line = '[{label}= {value}]';
    assert.equal((await refresh()).writers.get('Book').syntax.line, syntax.line);
});

test('manual pool draw survives swipe, requests a keywordless entry once and respects native rejection', async () => {
    const st = new FakeST([
        e(0,'pool',{id:'pool',logic:{pack:true,pool:true}},{disable:true}),
        e(1,'letter',{id:'letter',logic:{parent:'pool'}},{key:[],content:'Sealed letter'}),
    ]);
    await st.hooks.loadModel();
    assert.equal(await st.hooks.requestDraw('Book/pool'),true);
    assert.deepEqual(await st.send('quiet'),[1]);
    assert.deepEqual(await st.send('','other','swipe'),[1]);
    assert.deepEqual(await st.send('quiet'),[]);
    assert.equal(await st.hooks.requestDraw('Book/pool'),false);
    st.chat.splice(1);
    st.reject.add('Book.1');
    assert.deepEqual(await st.send('quiet'),[]);
    assert.equal(st.hooks.poolInfo()[0].remaining,1);
    assert.match(st.hooks.poolInfo()[0].last.reason,/not sent/i);
});
