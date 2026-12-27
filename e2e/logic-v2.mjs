// Disposable ST profile and mock only. Reads the actual requests written by e2e/mock.mjs.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, swipeRight, browser, errors } from './lib.mjs';

const book = 'V2 Search ' + Date.now();
try {
    await start('WIHero-N1');
    const sample = JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url), 'utf8'));
    await ev(async ({ name, sample }) => {
        const W = await import('/scripts/world-info.js');
        await wihero.library.create(name);
        await wihero.library.get(name);
        wihero.library.change(name, d => {
            d.entries = sample.entries;
            for (const [uid, e] of Object.entries(d.entries)) d.entries[uid] = { ...structuredClone(W.newWorldInfoEntryTemplate), ...e };
        });
        await wihero.library.flush();
        wihero.library.setGlobal('WIHero-N1', false);
        wihero.library.setGlobal(name, true);
    }, { name: book, sample });
    await send('wait here');
    assert.doesNotMatch(lastPrompt(), /Anouk kneels|search is underway|Report found|engraved address/);
    await fetch('http://127.0.0.1:' + (process.env.MOCK_PORT || 5001) + '/next', { method: 'POST', body: '[Outcome: found]' });
    await send('look for Pip under the bed');
    assert.equal(lastPrompt().split('Anouk kneels').length, 2);
    assert.match(lastPrompt(), /search is underway/);
    assert.match(lastPrompt(), /Report found/);
    assert.match(lastPrompt(), /scrap of red yarn/);
    assert.doesNotMatch(lastPrompt(), /engraved address|lives upstairs/);
    const status = () => ev(name => wihero.state.logic[name + '/success'].status, book);
    assert.equal(await status(), 'open');
    await send('and then');
    assert.match(lastPrompt(), /engraved address/);
    assert.doesNotMatch(lastPrompt(), /Anouk kneels|search is underway|Report found/);
    await swipeRight();
    assert.match(lastPrompt(), /engraved address/);
    await ev(async () => {
        const c = SillyTavern.getContext();
        c.chat.splice(-2);
        await c.saveChat();
        await c.reloadCurrentChat();
    });
    await swipeRight();
    assert.equal(await status(), 'waiting');
    assert.match(lastPrompt(), /Anouk kneels/);
    assert.doesNotMatch(lastPrompt(), /engraved address/);
    console.log('Search, alias, teaching, outcome, deletion and swipe passed');
} catch (error) {
    console.error(errors.slice(-5));
    throw error;
} finally {
    await ev(async name => {
        if (!window.wihero?.library.names().includes(name)) return;
        wihero.library.setGlobal(name, false);
        await wihero.library.remove(name);
    }, book).catch(() => {});
    await browser.close();
}
