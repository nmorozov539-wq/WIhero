// Shared book-link resolution (0.49.1): the Current chat section uses the st-books links index, labels Main/Extra/Chat
// roles once, ignores globals and group-chat characters, and resolves linked characters fresh by avatar/file (never
// by display name). Also tests the library's character main/extra persistence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLibrary } from '../src/ui/st-books.js';
import { currentChatEntries, linkParts, linkedCharacters } from '../src/ui/book-links.js';

function setupLinks() {
    const chars = [
        { name: 'Ada', avatar: 'Ada.png', data: { extensions: { world: 'MainBook' } } },
        { name: 'Bob', avatar: 'Bob.png', data: { extensions: { world: 'BobMain' } } },
    ];
    const charLore = [
        { name: 'Ada', extraBooks: ['ExtraBook', 'MainBook'] },
        { name: 'Bob', extraBooks: ['ExtraBook'] },
    ];
    const state = { chatId: 'chat-1', characterId: 0, groupId: null, chatMetadata: { world_info: 'ChatBook' } };
    const ctx = () => ({ ...state, characters: chars, getWorldInfoNames: () => ['MainBook', 'ExtraBook', 'ChatBook', 'BobMain', 'GlobalOnly'], getRequestHeaders: () => ({}), saveMetadata: async () => {} });
    const WI = { METADATA_KEY: 'world_info', world_info: { charLore }, charSetAuxWorlds: (file, books) => { const l = charLore.find(x => x.name === file); if (l) l.extraBooks = books; else charLore.push({ name: file, extraBooks: books }); } };
    const library = createLibrary({ ctx, WI, settings: { books: {} }, saveSettings() {}, writeBook: async () => {} });
    return { library, ctx, state, chars, charLore };
}

test('Current chat: main and extra books of the open character plus the chat book, deduped and role-labelled', () => {
    const { library, ctx, state } = setupLinks();
    // The same book appears as main and extra; a global with no link must not appear.
    const names = ['MainBook', 'ExtraBook', 'ChatBook', 'BobMain', 'GlobalOnly'];
    assert.deepEqual(currentChatEntries(library, ctx, names), [
        { book: 'MainBook', roles: ['main'] },
        { book: 'ExtraBook', roles: ['extra'] },
        { book: 'ChatBook', roles: ['chat'] },
    ]);
    // Make ExtraBook the chat book as well: it appears once, with both roles.
    state.chatMetadata = { world_info: 'ExtraBook' };
    library.invalidateLinks();
    assert.deepEqual(currentChatEntries(library, ctx, names), [
        { book: 'MainBook', roles: ['main'] },
        { book: 'ExtraBook', roles: ['extra', 'chat'] },
    ]);
});

test('Current chat: chat change is not stale, group chats infer no character, no chat hides the section', () => {
    const { library, ctx, state } = setupLinks();
    const names = ['MainBook', 'ExtraBook', 'ChatBook', 'BobMain', 'GlobalOnly'];
    assert.equal(currentChatEntries(library, ctx, names).length, 3);
    // Same meta object mutated in place (a chat switch), without an explicit invalidateLinks call.
    state.chatMetadata.world_info = 'ChatBook';
    state.characterId = 1;
    assert.deepEqual(currentChatEntries(library, ctx, names), [
        { book: 'BobMain', roles: ['main'] },
        { book: 'ExtraBook', roles: ['extra'] },
        { book: 'ChatBook', roles: ['chat'] },
    ]);
    // Group chat: characterId still points at Bob, but no character is inferred; only the chat book remains.
    state.groupId = 'group-1';
    assert.deepEqual(currentChatEntries(library, ctx, names), [{ book: 'ChatBook', roles: ['chat'] }]);
    // No open chat: no section at all, even with links/global data around.
    state.chatId = null;
    assert.deepEqual(currentChatEntries(library, ctx, names), []);
});

test('linked characters resolve fresh by avatar/file, ignore display names and deleted characters, dedupe roles', () => {
    const { library, ctx, chars } = setupLinks();
    let linked = linkedCharacters(library, ctx, 'MainBook');
    assert.deepEqual(linked.map(x => [x.role, x.avatar, x.name]), [['main', 'Ada.png', 'Ada']]);
    // Aux by file name resolves even when the link's stored display name is stale; a renamed character shows fresh name.
    chars[1].name = 'Robert';
    linked = linkedCharacters(library, ctx, 'ExtraBook');
    assert.deepEqual(linked.map(x => [x.role, x.avatar, x.name]), [['extra', 'Ada.png', 'Ada'], ['extra', 'Bob.png', 'Robert']]);
    // Display-name-only match does not resolve a deleted/missing avatar.
    const staleLibrary = { links: () => [{ kind: 'char', name: 'Ada', avatar: 'Gone.png' }, { kind: 'aux', name: 'Ada', file: 'Gone' }] };
    assert.deepEqual(linkedCharacters(staleLibrary, ctx, 'Book'), []);
    assert.deepEqual(linkParts(library.links('ExtraBook')), { name: 'Ada', more: 1 });
    assert.equal(linkParts([]), null);
});

function setupMutations(context = {}) {
    const chars = [
        { name: 'Ada', avatar: 'Ada.png', data: { extensions: { world: 'OldMain' } } },
        { name: 'Bob', avatar: 'Bob.png', data: { extensions: { world: 'BobMain' } } },
    ];
    const charLore = [{ name: 'Ada', extraBooks: ['AdaExtra'] }];
    const calls = { merges: [], aux: [], worldInput: null, classes: [] };
    const ctx = () => ({
        characters: chars, characterId: 0, groupId: null, chatId: 'chat', chatMetadata: {},
        getWorldInfoNames: () => ['OldMain', 'AdaExtra', 'BobMain', 'NewMain', 'BookX'],
        getRequestHeaders: () => ({}), getOneCharacter: async () => {}, ...context,
    });
    const WI = {
        METADATA_KEY: 'world_info', world_info: { charLore },
        charSetAuxWorlds: (file, books) => {
            calls.aux.push([file, [...books]]);
            const l = charLore.find(x => x.name === file);
            if (l) l.extraBooks = [...books];
            else charLore.push({ name: file, extraBooks: [...books] });
        },
        setWorldInfoButtonClass: (...a) => calls.classes.push(a),
    };
    const jq = () => ({ val(v) { calls.worldInput = v; return this; } });
    const library = createLibrary({ ctx, WI, settings: { books: {} }, saveSettings() {}, writeBook: async () => {}, currentCharacterWorld: () => null, onChange: () => {} });
    return { library, calls, chars, charLore, jq };
}

test('assign main, replace main retaining the old main as extra, add extra without duplicates', async () => {
    const { library, calls, chars, charLore, jq } = setupMutations();
    const oldFetch = globalThis.fetch;
    const oldJq = globalThis.jQuery;
    globalThis.fetch = async (url, opts) => {
        if (url.includes('/api/characters/merge-attributes')) {
            const body = JSON.parse(opts.body);
            calls.merges.push({ avatar: body.avatar, world: body.data.extensions?.world });
            const c = chars.find(x => x.avatar === body.avatar);
            if (c) c.data.extensions.world = body.data.extensions.world;
            return { ok: true };
        }
        throw new Error('unexpected fetch');
    };
    globalThis.jQuery = jq;
    try {
        // Different main -> replace keeps the previous main as an extra by default and removes the new main from extras.
        charLore[0].extraBooks = ['AdaExtra', 'NewMain'];
        const res = await library.setCharacterMain('NewMain', 'Ada.png');
        assert.deepEqual(res, { changed: true, previous: 'OldMain', kept: true });
        assert.equal(chars[0].data.extensions.world, 'NewMain');
        assert.deepEqual(charLore[0].extraBooks, ['AdaExtra', 'OldMain']);
        assert.equal(calls.worldInput, 'NewMain');
        assert.deepEqual(calls.classes[0], [undefined, true]);
        assert.ok(library.links('OldMain').some(l => l.kind === 'aux' && l.file === 'Ada'));
        assert.ok(library.links('NewMain').some(l => l.kind === 'char' && l.avatar === 'Ada.png'));
        assert.ok(!library.links('NewMain').some(l => l.kind === 'aux' && l.file === 'Ada'));

        // Already main: no duplicate update.
        const beforeMerges = calls.merges.length;
        assert.equal((await library.setCharacterMain('NewMain', 'Ada.png')).changed, false);
        assert.equal(calls.merges.length, beforeMerges);

        // Add as extra; adding again changes nothing and does not append duplicates.
        assert.deepEqual(await library.addCharacterExtra('NewMain', 'Bob.png'), { changed: true, role: 'extra' });
        assert.deepEqual(charLore.find(l => l.name === 'Bob').extraBooks, ['NewMain']);
        const beforeAux = calls.aux.length;
        assert.deepEqual(await library.addCharacterExtra('NewMain', 'Bob.png'), { changed: false, role: 'extra' });
        assert.equal(calls.aux.length, beforeAux);
        // A character's own main book is never duplicated as an extra.
        assert.deepEqual(await library.addCharacterExtra('BobMain', 'Bob.png'), { changed: false, role: 'main' });
    } finally {
        globalThis.fetch = oldFetch;
        globalThis.jQuery = oldJq;
    }
});

test('replace main can drop the old main explicitly and a failed merge restores the auxiliary list', async () => {
    const { library, calls, chars, charLore } = setupMutations();
    const oldFetch = globalThis.fetch;
    const oldJq = globalThis.jQuery;
    globalThis.fetch = async (_url, opts) => {
        const body = JSON.parse(opts.body);
        calls.merges.push(body);
        const c = chars.find(x => x.avatar === body.avatar);
        if (c) c.data.extensions.world = body.data.extensions.world;
        return { ok: true };
    };
    globalThis.jQuery = undefined;
    try {
        // Promote an existing extra with no old main retained (explicit keepPrevious false).
        charLore[0].extraBooks = ['AdaExtra'];
        await library.setCharacterMain('AdaExtra', 'Ada.png', { keepPrevious: false });
        assert.equal(chars[0].data.extensions.world, 'AdaExtra');
        assert.deepEqual(charLore[0].extraBooks, []);

        // Failed card merge: the early retained old main is rolled back and nothing is lost.
        charLore[0].extraBooks = [];
        chars[0].data.extensions.world = 'OldMain';
        globalThis.fetch = async () => ({ ok: false });
        await assert.rejects(library.setCharacterMain('BookX', 'Ada.png'));
        assert.equal(chars[0].data.extensions.world, 'OldMain');
        assert.deepEqual(charLore[0].extraBooks, []);
        assert.ok(library.links('OldMain').some(l => l.kind === 'char' && l.avatar === 'Ada.png'));
    } finally {
        globalThis.fetch = oldFetch;
        globalThis.jQuery = oldJq;
    }
});

test('character creation cannot redirect links to the draft, and stale confirmations cannot overwrite a main book', async () => {
    const { library, calls } = setupMutations({ menuType: 'create' });
    await assert.rejects(library.addCharacterExtra('BookX', 'Ada.png'), /Finish creating/);
    await assert.rejects(library.setCharacterMain('AdaExtra', 'Ada.png'), /Finish creating/);
    await assert.rejects(library.setCharacterMain('BookX', 'Ada.png', { expectedMain: '' }), /main book changed/);
    assert.deepEqual(calls.aux, []);
});

test('a refresh error after a successful card write keeps the previous main in extras', async () => {
    const { library, charLore } = setupMutations({ getOneCharacter: async () => { throw new Error('refresh failed'); } });
    const oldFetch = globalThis.fetch;
    try {
        globalThis.fetch = async () => ({ ok: true });
        await assert.rejects(library.setCharacterMain('NewMain', 'Ada.png'), /refresh failed/);
        assert.deepEqual(charLore[0].extraBooks, ['AdaExtra', 'OldMain']);
    } finally { globalThis.fetch = oldFetch; }
});
