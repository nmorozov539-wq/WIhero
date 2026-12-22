// SillyTavern 1.20 character filters against a disposable host and the mock model: native evaluation of modern
// character/tag/persona states, WI Hero's format detection and display, editing/persisting mixed filters without
// dropping missing/unsupported items, unrelated saves, and cache eviction + fresh load from disk.
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, browser } from './lib.mjs';

const BOOK = `WI120Filters${Date.now()}`;
const present = (prompt, tags) => tags.filter(tag => prompt.includes(`[${tag}]`));
const disk = name => ev(async n => {
    const r = await fetch('/api/worldinfo/get', {
        method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(),
        body: JSON.stringify({ name: n }), cache: 'no-store',
    });
    if (!r.ok) throw new Error(`disk read failed: ${r.status}`);
    return r.json();
}, name);
const freshLoad = name => ev(async n => {
    const W = await import('/scripts/world-info.js');
    W.worldInfoCache.delete(n);
    return W.loadWorldInfo(n);
}, name);
let step = 0;
const ok = message => console.log(`ok ${++step} - ${message}`);

try {
    await start('WIHero-N1');
    const setup = await ev(async name => {
        const W = await import('/scripts/world-info.js');
        const P = await import('/scripts/personas.js');
        const U = await import('/scripts/utils.js');
        const c = SillyTavern.getContext();
        const ch = c.characters?.[c.characterId];
        if (ch?.data?.extensions) ch.data.extensions.world = '';
        const persona = P.user_avatar;
        const character = U.getCharaFilename();
        const tagId = `wi120-tag-${Date.now()}`;
        c.tags.push({ id: tagId, name: 'WI120 Tag' });
        c.tagMap[ch.avatar] = [tagId];
        await wihero.library.create(name);
        await wihero.library.get(name);
        const filters = [
            [{ type: 'persona', name: persona, state: 'required' }],
            [{ type: 'persona', name: 'missing-persona.png', state: 'required' }],
            [{ type: 'character', name: character, state: 'excluded' }],
            [{ type: 'tag', name: tagId, state: 'required' }],
            [{ type: 'character', name: character, state: 'oneOf' }, { type: 'character', name: 'SomeoneElse', state: 'oneOf' }],
            [{ type: 'character', name: 'SomeoneElse', state: 'oneOf' }],
        ];
        wihero.library.change(name, d => {
            d.entries = {};
            filters.forEach((filter, uid) => {
                d.entries[uid] = {
                    ...structuredClone(W.newWorldInfoEntryTemplate), uid, constant: true, disable: false,
                    comment: `Filter ${uid}`, content: `[FM${uid}]`, characterFilter: structuredClone(filter),
                };
            });
        });
        await wihero.library.flush();
        wihero.library.setGlobal('WIHero-N1', false);
        wihero.library.setGlobal(name, true);
        const { filterSupport, paramText } = await import('/scripts/extensions/third-party/st-wihero/src/ui/data.js');
        return { persona, character, tagId, support: filterSupport.get(), text: paramText((await W.loadWorldInfo(name)).entries[1], { field: 'characterFilter', type: 'chars' }) };
    }, BOOK);
    assert.equal(setup.support, 'modern', 'the host format was detected');
    assert.equal(setup.text, 'Requires persona missing-persona.png (missing)');
    await send('A quiet day.');
    let prompt = lastPrompt();
    assert.deepEqual(present(prompt, ['FM0', 'FM1', 'FM2', 'FM3', 'FM4', 'FM5']), ['FM0', 'FM3', 'FM4']);
    ok('native scan respects required/excluded/oneOf character, tag and persona filters (and WI Hero displays the missing persona)');

    // Edit to a mixed filter with a missing persona and an unsupported item, save, and inspect disk directly.
    const edited = [
        { type: 'persona', name: 'missing-persona.png', state: 'required' },
        { type: 'tag', name: setup.tagId, state: 'excluded' },
        { type: 'future', name: 'kept', state: 'oneOf', extra: { keep: true } },
    ];
    const wrote = await ev(async ([name, filter]) => {
        const { setParam, filterSupport } = await import('/scripts/extensions/third-party/st-wihero/src/ui/data.js');
        wihero.library.change(name, d => setParam(d, 0, { field: 'characterFilter', type: 'chars' }, filter));
        await wihero.library.flush();
        return { support: filterSupport.get(), written: structuredClone(wihero.library.peek(name).entries[0].characterFilter) };
    }, [BOOK, edited]);
    assert.equal(wrote.support, 'modern');
    assert.deepEqual(wrote.written, edited, 'the editor writes the modern array');
    let onDisk = await disk(BOOK);
    assert.deepEqual(onDisk.entries[0].characterFilter, edited, 'disk has the edited mixed/unsupported filter verbatim');
    let loaded = await freshLoad(BOOK);
    assert.deepEqual(loaded.entries[0].characterFilter, edited, 'evicting the cache and reloading keeps it verbatim');
    await send('Another quiet day.');
    assert.equal(lastPrompt().includes('[FM0]'), false, 'the missing required persona still blocks the entry');
    ok('editing writes a modern array; mixed states, missing and unsupported items persist on disk and after cache reload');

    // An unrelated edit keeps the mixed filter, checked on disk and after a fresh load before any further filter edit.
    await ev(async name => {
        wihero.library.change(name, d => {
            d.entries[0].content = '[FM0] changed text';
        });
        await wihero.library.flush();
    }, BOOK);
    onDisk = await disk(BOOK);
    assert.deepEqual(onDisk.entries[0].characterFilter, edited, 'unrelated save keeps the mixed/unsupported filter verbatim on disk');
    assert.equal(onDisk.entries[0].content, '[FM0] changed text');
    loaded = await freshLoad(BOOK);
    assert.deepEqual(loaded.entries[0].characterFilter, edited, 'a fresh load after the unrelated save still has the exact filter');
    assert.equal(loaded.entries[0].content, '[FM0] changed text');
    // Changing it back lets the native scan include the entry again.
    const good = [{ type: 'persona', name: setup.persona, state: 'required' }];
    await ev(async ([name, filter]) => {
        wihero.library.change(name, d => {
            d.entries[0].characterFilter = structuredClone(filter);
        });
        await wihero.library.flush();
    }, [BOOK, good]);
    onDisk = await disk(BOOK);
    assert.deepEqual(onDisk.entries[0].characterFilter, good);
    assert.equal(onDisk.entries[0].content, '[FM0] changed text');
    loaded = await freshLoad(BOOK);
    assert.deepEqual(loaded.entries[0].characterFilter, good);
    await send('A third day.');
    assert.ok(lastPrompt().includes('[FM0]') && lastPrompt().includes('changed text'), 'the reloaded book reaches the model');
    ok('persisted modern edits survive unrelated saves and a fresh load, and native evaluation uses the saved rule');

    console.log('\nfilters-st passed');
} catch (error) {
    console.log('not ok -', error.message);
    try { console.log('last prompt:', lastPrompt().slice(-800)); } catch { /* no prompt */ }
    process.exitCode = 1;
} finally {
    try {
        await ev(async name => {
            if (wihero.library.names().includes(name)) {
                wihero.library.setGlobal(name, false);
                await wihero.library.remove(name);
            }
        }, BOOK);
    } catch { /* disposable profile cleanup */ }
    await browser.close();
}
