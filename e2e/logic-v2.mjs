// Disposable ST profile and mock only. Reads the actual requests written by e2e/mock.mjs.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, swipeRight, browser, errors } from './lib.mjs';

const book = 'V2 Search ' + Date.now();
try {
    await start('WIHero-N1');
    const sample = JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url), 'utf8'));
    // Original Permanent must fall silent inside Search. A second alias grants
    // temporary access to an otherwise Waiting writer, including teaching.
    sample.entries[90] = {uid:90,comment:'Doorman',key:[],content:'DOORMAN_MARK',constant:true,disable:false,
        extensions:{wihero:{id:'doorman',logic:{aliases:[{pack:'search',keys:['password'],secondary:['ticket'],selectiveLogic:0}]}}}};
    sample.entries[91] = {uid:91,comment:'Bystander',key:[],content:'BYSTANDER_MARK',constant:false,disable:false,
        extensions:{wihero:{id:'bystander',logic:{
            when:[{id:'search',state:'closed'}],aliases:[{pack:'search',permanent:true}],
            fields:[{id:'coat',label:'Coat',prompt:'Update coat color'}],
        }}}};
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
    assert.match(lastPrompt(),/DOORMAN_MARK/);
    assert.doesNotMatch(lastPrompt(),/BYSTANDER_MARK|Update coat color/);
    assert.doesNotMatch(lastPrompt(), /Anouk kneels|search is underway|Report found|engraved address/);
    await fetch('http://127.0.0.1:' + (process.env.MOCK_PORT || 5001) + '/next', { method: 'POST', body: '[Outcome: found]' });
    await send('look for Pip under the bed, password');
    assert.doesNotMatch(lastPrompt(),/DOORMAN_MARK/);
    assert.match(lastPrompt(),/BYSTANDER_MARK/);
    assert.match(lastPrompt(),/Update coat color/);
    assert.equal(lastPrompt().split('Anouk kneels').length, 2);
    assert.match(lastPrompt(), /search is underway/);
    assert.match(lastPrompt(), /Report found/);
    assert.match(lastPrompt(), /scrap of red yarn/);
    assert.doesNotMatch(lastPrompt(), /engraved address|lives upstairs/);
    const status = () => ev(name => wihero.state.logic[name + '/success'].status, book);
    assert.equal(await status(), 'open');
    await send('and then');
    assert.match(lastPrompt(),/DOORMAN_MARK/);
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
