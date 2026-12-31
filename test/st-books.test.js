// The library's saves (src/ui/st-books.js) against a stand-in for ST's saveWorldInfo that can fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLibrary, mergeOutside } from '../src/ui/st-books.js';

function setup(fail) {
    const saved = [];
    const errors = [];
    const books = { Book: { entries: { 0: { uid: 0, key: ['a'], content: 'A' } } } };
    const ctx = {
        getWorldInfoNames: () => Object.keys(books),
        loadWorldInfo: async name => structuredClone(books[name]),
        saveWorldInfo: async (name, data) => { if (fail()) throw new Error('disk full'); saved.push(name); books[name] = data; },
    };
    const library = createLibrary({
        ctx: () => ctx, writeBook: (name, data) => ctx.saveWorldInfo(name, data), WI: {}, powerUser: null, settings: { books: {} }, saveSettings: () => {},
        onSaveError: (name, e, final, what) => errors.push({ name, message: e.message, final, what }),
    });
    return { library, saved, errors, books };
}

/** A library whose writeBook keeps every payload it received, for the save-cadence tests. */
function setupWrites() {
    const books = { Book: { entries: { 0: { uid: 0, key: ['a'], content: 'A' } } } };
    const settings = { books: {} };
    const writes = [];
    let settingsSaves = 0;
    const ctx = {
        getWorldInfoNames: () => Object.keys(books),
        loadWorldInfo: async name => structuredClone(books[name]),
        reloadWorldInfoEditor: () => {},
    };
    const library = createLibrary({
        ctx: () => ctx, WI: {}, powerUser: null, settings, saveSettings: () => { settingsSaves++; },
        writeBook: async (name, data) => { writes.push(structuredClone(data)); books[name] = data; },
    });
    return { library, books, settings, writes, settingsSaves: () => settingsSaves };
}

test('typing coalesces into one save with one settings save, and the final data is what writeBook got', async () => {
    const { library, settings, writes, settingsSaves } = setupWrites();
    await library.get('Book');
    const changes = 4;
    for (let i = 0; i < changes; i++) {
        library.change('Book', d => { d.entries[0].content += 'x'; }, { quiet: true });
        await new Promise(resolve => setTimeout(resolve, 60));
    }
    // The fourth change stretches the debounce to SAVE_DELAY_MAX (1000 ms).
    await new Promise(resolve => setTimeout(resolve, 1400));
    await library.flush();
    assert.equal(writes.length, 1, 'continuous changes coalesced into fewer saves than changes');
    assert.ok(writes.length < changes);
    assert.equal(writes[0].entries[0].content, 'Axxxx');
    assert.equal(library.peek('Book').entries[0].content, 'Axxxx');
    assert.equal(settingsSaves(), 1, 'edited and any adopted UI fields share one settings save');
    assert.equal(typeof settings.books.Book.edited, 'number');
});

test('a change after idle still saves after the short delay', async () => {
    const { library, writes } = setupWrites();
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'B'; }, { quiet: true });
    await new Promise(resolve => setTimeout(resolve, 500));
    await library.flush();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].entries[0].content, 'B');
});

test('adopted UI fields and the edited date are saved together once', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const books = { Book: { entries: { 0: { uid: 0, extensions: { wihero: { id: 'e', folder: 'Old' } } } } } };
    const settings = { books: {} };
    let settingsSaves = 0;
    const ctx = { getWorldInfoNames: () => Object.keys(books), loadWorldInfo: async name => structuredClone(books[name]) };
    const library = createLibrary({ ctx: () => ctx, WI: {}, settings, saveSettings: () => { settingsSaves++; },
        writeBook: async () => {} });
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'B'; }, { quiet: true });
    await library.flush();
    assert.equal(settingsSaves, 1);
    assert.equal(settings.books.Book.folders['id:e'], 'Old');
    assert.equal(typeof settings.books.Book.edited, 'number');
});

test('a pending native cache edit is merged before the save that follows', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const books = { Book: { entries: { 0: { uid: 0, key: ['a'], content: 'A' }, 1: { uid: 1, key: ['b'], content: 'B' } } } };
    const cache = new Map([['Book', structuredClone(books.Book)]]);
    const writes = [];
    const merged = [];
    const ctx = {
        getWorldInfoNames: () => Object.keys(books),
        loadWorldInfo: async name => structuredClone(books[name]),
        reloadWorldInfoEditor: () => {},
    };
    const library = createLibrary({
        ctx: () => ctx, WI: { worldInfoCache: cache }, settings: { books: {} }, saveSettings() {},
        writeBook: async (name, data) => { writes.push(structuredClone(data)); books[name] = data; cache.set(name, data); },
        onMerged: (name, n) => merged.push([name, n]),
    });
    await library.get('Book');
    // ST's debounced native save has updated its cache; its WORLDINFO_UPDATED event has not fired yet.
    cache.get('Book').entries[1].content = 'B native';
    cache.get('Book').entries[2] = { uid: 2, key: ['c'], content: 'C native' };
    library.change('Book', d => { d.entries[0].content = 'A mine'; }, { quiet: true });
    await library.flush();
    assert.deepEqual(merged, [['Book', 0]]);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].entries[0].content, 'A mine');
    assert.equal(writes[0].entries[1].content, 'B native');
    assert.equal(writes[0].entries[2].content, 'C native');
});

test('a failed save is reported and the edit is kept; flush rejects so a book action stops', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let failing = true;
    const { library, saved, errors, books } = setup(() => failing);
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'B'; }, { quiet: true });
    await assert.rejects(library.flush(), /could not be saved/);
    assert.deepEqual(errors.map(e => [e.name, e.message, e.final]), [['Book', 'disk full', false]]);
    assert.equal(library.peek('Book').entries[0].content, 'B', 'the working copy keeps the edit');
    failing = false;
    t.mock.timers.tick(5000); // the retry
    await new Promise(r => setImmediate(r));
    assert.deepEqual(saved, ['Book']);
    assert.equal(books.Book.entries[0].content, 'B');
});

test('after a few failures in a row, the save stops retrying and says so', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { library, errors } = setup(() => true);
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'B'; }, { quiet: true });
    await library.flush().catch(() => {});
    for (let i = 0; i < 2; i++) { t.mock.timers.tick(5000); await new Promise(r => setImmediate(r)); }
    assert.deepEqual(errors.map(e => e.final), [false, false, true]);
    await assert.rejects(library.flush(), /could not be saved/, 'a book left unsaved is tried again on flush');
});

test('a failed export is reported, not thrown', async () => {
    const { library, errors } = setup(() => false);
    assert.equal(await library.exportBook('Missing'), false);
    assert.deepEqual(errors.map(e => [e.name, e.what]), [['Missing', 'export']]);
});

// ---- review 2026-11-09: outside saves during a pending save (3), unsaved books (5), reused names (2)

function setupOutside() {
    const books = { Book: { entries: { 0: { uid: 0, key: ['a'], content: 'A' }, 1: { uid: 1, key: ['b'], content: 'B' } } } };
    const merged = [];
    let onUpdated = null;
    const ctx = {
        getWorldInfoNames: () => Object.keys(books),
        loadWorldInfo: async name => structuredClone(books[name]),
        saveWorldInfo: async (name, data) => { books[name] = data; onUpdated?.(name, data); },
    };
    const library = createLibrary({
        ctx: () => ctx, writeBook: (name, data) => ctx.saveWorldInfo(name, data), WI: {}, powerUser: null, settings: { books: {} }, saveSettings: () => {},
        onMerged: (name, n) => merged.push([name, n]),
    });
    onUpdated = library.onWorldInfoUpdated;
    /** A save from outside WI Hero (ST's editor, /setentryfield). */
    const outside = fn => { const d = structuredClone(books.Book); fn(d); books.Book = d; library.onWorldInfoUpdated('Book', d); };
    return { library, books, merged, outside };
}

test('an outside save during a pending save is merged per entry, not overwritten', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { library, books, merged, outside } = setupOutside();
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'A mine'; }, { quiet: true });
    outside(d => { d.entries[1].content = 'B outside'; d.entries[2] = { uid: 2, key: ['c'], content: 'C' }; });
    assert.deepEqual(merged, [['Book', 0]]);
    await library.flush();
    assert.equal(books.Book.entries[0].content, 'A mine');
    assert.equal(books.Book.entries[1].content, 'B outside', 'the outside edit survives WI Hero\'s save');
    assert.equal(books.Book.entries[2].content, 'C', 'an entry added outside survives too');
});

test('an entry changed on both sides keeps WI Hero\'s version, and says so', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { library, books, merged, outside } = setupOutside();
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'A mine'; }, { quiet: true });
    outside(d => { d.entries[0].content = 'A outside'; delete d.entries[1]; });
    assert.deepEqual(merged, [['Book', 1]]);
    await library.flush();
    assert.equal(books.Book.entries[0].content, 'A mine');
    assert.equal(books.Book.entries[1], undefined, 'an entry deleted outside stays deleted');
});

test('an outside save with nothing pending drops the working copy', async () => {
    const { library, merged, outside } = setupOutside();
    await library.get('Book');
    outside(d => { d.entries[0].content = 'A outside'; });
    assert.equal(library.peek('Book'), null);
    assert.equal((await library.get('Book')).entries[0].content, 'A outside');
    assert.deepEqual(merged, []);
});

test('mergeOutside: top-level fields follow the same rule', () => {
    const base = { entries: {}, name: 'x', extra: 1 };
    const mine = { entries: {}, name: 'x', extra: 2 };
    const outside = { entries: {}, name: 'y', extra: 3 };
    mergeOutside(mine, base, outside);
    assert.deepEqual(mine, { entries: {}, name: 'y', extra: 2 });
});

test('mergeOutside: a JSON-string base reads the same as the object it came from', () => {
    const base = { entries: { 0: { uid: 0, content: 'A' }, 1: { uid: 1, content: 'B' } }, name: 'x' };
    const mine = structuredClone(base);
    mine.entries[0].content = 'A mine';
    const outside = structuredClone(base);
    outside.entries[1].content = 'B outside';
    assert.equal(mergeOutside(mine, JSON.parse(JSON.stringify(base)), outside), 0);
    assert.equal(mine.entries[0].content, 'A mine');
    assert.equal(mine.entries[1].content, 'B outside');
});

test('a book whose save failed for good is marked unsaved until a save works; flush tries it again', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let failing = true;
    const { library } = setup(() => failing);
    await library.get('Book');
    library.change('Book', d => { d.entries[0].content = 'B'; }, { quiet: true });
    await library.flush().catch(() => {});
    for (let i = 0; i < 2; i++) { t.mock.timers.tick(5000); await new Promise(r => setImmediate(r)); }
    assert.equal(library.unsaved('Book'), true);
    failing = false;
    await library.flush();
    assert.equal(library.unsaved('Book'), false);
});

test('making a book under a name a rename left behind drops that rename', async () => {
    const books = {};
    const settings = { books: {}, renamed: { Kingdom: 'Kingdom v2', Other: 'Elsewhere' } };
    const ctx = {
        getWorldInfoNames: () => Object.keys(books),
        getRequestHeaders: () => ({}),
        saveWorldInfo: async (name, data) => { books[name] = data; },
        updateWorldInfoList: async () => {},
    };
    globalThis.fetch = async (_url, options) => ({ ok: true, json: async () => ({ fileName: JSON.parse(options.body).fileName }) });
    const library = createLibrary({ ctx: () => ctx, writeBook: (name, data) => ctx.saveWorldInfo(name, data), WI: {}, powerUser: null, settings, saveSettings: () => {} });
    assert.equal(await library.create('Kingdom'), 'Kingdom');
    assert.deepEqual(settings.renamed, { Other: 'Elsewhere' });
});

test('flush waits for active saves and serializes edits made during a request', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let release;
    let active = 0;
    let peak = 0;
    const writes = [];
    // Hold the host save, including its native editor reload.
    const held = new Promise(r => { release = r; });
    const ctx = {
        getWorldInfoNames: () => ['Book'], loadWorldInfo: async () => ({ entries: {} }),
        reloadWorldInfoEditor: () => { assert.equal(lib.busy(), true, 'native dropdown changes are suppressed'); },
    };
    const lib = createLibrary({ ctx: () => ctx, WI: {}, settings: { books: {} }, saveSettings() {},
        writeBook: async (_name, data) => {
            peak = Math.max(peak, ++active);
            writes.push(data.value);
            if (writes.length === 1) await held;
            active--;
        },
    });
    await lib.get('Book');
    lib.change('Book', d => { d.value = 1; });
    t.mock.timers.tick(350);
    let finished = false;
    const flushed = lib.flush().then(() => { finished = true; });
    await Promise.resolve();
    assert.equal(finished, false);
    lib.change('Book', d => { d.value = 2; });
    t.mock.timers.tick(350);
    release();
    await flushed;
    assert.deepEqual(writes, [1, 2]);
    assert.equal(peak, 1);
});

test('create, rename and duplicate reject sanitized collisions and empty names before writing', async t => {
    const books = { Book: { entries: { 0: { content: 'precious' } } }, Other: { entries: {} } };
    let writes = 0, deletes = 0;
    const ctx = { getWorldInfoNames: () => Object.keys(books), getRequestHeaders: () => ({}),
        loadWorldInfo: async n => structuredClone(books[n]) };
    let sanitized = 'Book';
    t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ fileName: sanitized }) }));
    const library = createLibrary({ ctx: () => ctx, WI: { deleteWorldInfo: async () => { deletes++; } },
        settings: { books: {} }, saveSettings() {}, writeBook: async () => { writes++; } });
    await assert.rejects(library.create('Book?'), /exists/);
    await assert.rejects(library.rename('Other', 'Book?'), /exists/);
    await assert.rejects(library.duplicate('Other'), /exists/);
    sanitized = '';
    await assert.rejects(library.create('???'), /Type a name/);
    await assert.rejects(library.rename('Other', '???'), /Type a name/);
    await assert.rejects(library.duplicate('Other'), /Type a name/);
    assert.equal(writes, 0);
    assert.equal(deletes, 0);
    assert.equal(books.Book.entries[0].content, 'precious');
});

test('delete waits for an active write before removing the book', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let release;
    const held = new Promise(resolve => { release = resolve; });
    const order = [];
    const ctx = { getWorldInfoNames: () => ['Book'], loadWorldInfo: async () => ({ entries: {} }) };
    const library = createLibrary({ ctx: () => ctx, WI: { deleteWorldInfo: async () => { order.push('delete'); } },
        settings: { books: {} }, saveSettings() {}, writeBook: async () => { await held; order.push('write'); } });
    await library.get('Book');
    library.change('Book', d => { d.value = 1; });
    t.mock.timers.tick(350);
    const removing = library.remove('Book');
    await Promise.resolve();
    assert.deepEqual(order, []);
    release();
    await removing;
    assert.deepEqual(order, ['write', 'delete']);
    assert.equal(library.peek('Book'), null);
});

// ---- links (C8): one index per pass, same order and shape as the per-book scan

function setupLinks(currentCharacterWorld = () => null) {
    const characters = [
        { name: 'Ada', avatar: 'Ada.png', data: { extensions: { world: 'Book' } } },
        { name: 'Bob', avatar: 'Bob.png', data: { extensions: { world: 'Other' } } },
        { name: 'Cid', avatar: 'Cid.png', data: { extensions: { world: 'Book' } } },
    ];
    const charLore = [
        { name: 'Ada', extraBooks: ['Book', 'Other'] },
        { name: 'Bob', extraBooks: ['Book'] },
        { name: 'Zed', extraBooks: ['Book'] },
    ];
    const chatMetadata = { world_info: 'Book' };
    const ctx = {
        characters, chatMetadata, getWorldInfoNames: () => [], getRequestHeaders: () => ({}),
        saveMetadata: async () => {},
    };
    const WI = {
        METADATA_KEY: 'world_info', world_info: { charLore },
        charSetAuxWorlds: (file, extraBooks) => { const l = charLore.find(x => x.name === file); if (l) l.extraBooks = extraBooks; },
    };
    const library = createLibrary({ ctx: () => ctx, WI, settings: { books: {} }, saveSettings() {}, writeBook: async () => {}, currentCharacterWorld });
    return { library, characters, charLore, chatMetadata };
}

test('links: characters, extra books and the open chat keep their order; a character link hides its aux duplicate', () => {
    const { library } = setupLinks();
    assert.deepEqual(library.links('Book'), [
        { kind: 'char', name: 'Ada', avatar: 'Ada.png' },
        { kind: 'char', name: 'Cid', avatar: 'Cid.png' },
        { kind: 'aux', name: 'Bob', file: 'Bob' },
        { kind: 'aux', name: 'Zed', file: 'Zed' },
        { kind: 'chat', name: 'This chat' },
    ]);
    assert.deepEqual(library.links('Other'), [
        { kind: 'char', name: 'Bob', avatar: 'Bob.png' },
        { kind: 'aux', name: 'Ada', file: 'Ada' },
    ]);
    assert.deepEqual(library.links('Missing'), []);
});

test('links: an in-place character edit is seen once the index is invalidated', () => {
    const { library, characters } = setupLinks();
    assert.ok(library.links('Book').some(l => l.kind === 'char' && l.name === 'Ada'));
    characters[0].data.extensions.world = 'Other';
    library.invalidateLinks();
    assert.deepEqual(library.links('Book'), [
        { kind: 'char', name: 'Cid', avatar: 'Cid.png' },
        { kind: 'aux', name: 'Ada', file: 'Ada' },
        { kind: 'aux', name: 'Bob', file: 'Bob' },
        { kind: 'aux', name: 'Zed', file: 'Zed' },
        { kind: 'chat', name: 'This chat' },
    ]);
    assert.deepEqual(library.links('Other'), [
        { kind: 'char', name: 'Ada', avatar: 'Ada.png' },
        { kind: 'char', name: 'Bob', avatar: 'Bob.png' },
    ]);
});

test('links: a character added by ST reloading the list in place is seen without an explicit invalidation', () => {
    const { library, characters } = setupLinks();
    assert.deepEqual(library.links('New'), []);
    // ST's getCharacters refills the same array after an import: identity stays, the length grows.
    characters.splice(0, characters.length,
        { name: 'Eve', avatar: 'Eve.png', data: { extensions: { world: 'New' } } },
        ...characters);
    assert.deepEqual(library.links('New'), [{ kind: 'char', name: 'Eve', avatar: 'Eve.png' }]);
});

test('links: a card import shows the selected world before ST saves the character', () => {
    let pending = null;
    const { library, characters } = setupLinks(() => pending);
    assert.deepEqual(library.links('Imported'), []);
    pending = { avatar: 'Ada.png', world: 'Imported' };
    assert.deepEqual(library.links('Imported'), [{ kind: 'char', name: 'Ada', avatar: 'Ada.png' }]);
    assert.ok(!library.links('Book').some(link => link.avatar === 'Ada.png'));
    characters[0].data.extensions.world = 'Imported';
    pending = null;
    library.invalidateLinks();
    assert.deepEqual(library.links('Imported'), [{ kind: 'char', name: 'Ada', avatar: 'Ada.png' }]);
});

test('links: linkChat and unlink invalidate the index', async () => {
    const { library, charLore, chatMetadata } = setupLinks();
    library.links('Other');
    await library.linkChat('Other');
    assert.equal(chatMetadata.world_info, 'Other');
    assert.deepEqual(library.links('Other').at(-1), { kind: 'chat', name: 'This chat' });

    assert.ok(library.links('Book').some(l => l.kind === 'aux' && l.name === 'Bob'));
    await library.unlink('Book', { kind: 'aux', name: 'Bob', file: 'Bob' });
    assert.deepEqual(charLore.find(l => l.name === 'Bob').extraBooks, []);
    assert.ok(!library.links('Book').some(l => l.kind === 'aux' && l.name === 'Bob'));

    await library.unlink('Other', { kind: 'chat', name: 'This chat' });
    assert.equal(chatMetadata.world_info, undefined);
    assert.ok(!library.links('Other').some(l => l.kind === 'chat'));
});


test('reconfirming identical native event data keeps a mounted book current and still rewrites the latest draft', async () => {
    const {library,books,writes} = setupWrites();
    await library.get('Book');
    library.change('Book',d => { d.entries[0].content = 'new draft'; });
    const revision = library.bookVersion('Book');
    library.onWorldInfoUpdated('Book',structuredClone(books.Book));
    await library.flush();
    assert.equal(writes.at(-1).entries[0].content,'new draft');
    assert.equal(library.bookVersion('Book'),revision);
    const changed = structuredClone(books.Book);
    changed.entries[0].content = 'outside';
    library.onWorldInfoUpdated('Book',changed);
    assert.notEqual(library.bookVersion('Book'),revision);
});
