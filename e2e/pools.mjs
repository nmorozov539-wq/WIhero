// Disposable SillyTavern profile with WIHero-N1 and local mock only.
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, swipeRight, browser, page, errors } from './lib.mjs';

const book = 'V2 Pools ' + Date.now();
try {
    await start('WIHero-N1');
    await ev(async name => {
        const W = await import('/scripts/world-info.js');
        await wihero.library.create(name);
        await wihero.library.get(name);
        wihero.library.change(name, d => {
            const add = (uid,id,logic,content='',constant=false,key=[]) => {
                d.entries[uid] = {...structuredClone(W.newWorldInfoEntryTemplate),uid,comment:id,key,
                    content,constant,disable:!content,extensions:{wihero:{id,logic}}};
            };
            add(0,'Letters',{pack:true,pool:true});
            add(1,'Letter',{parent:'Letters'},'LETTER_DRAWN');
            add(2,'Visits',{pack:true,pool:true,when:[{moment:'arrival'}]});
            add(3,'arrival',{moment:true,by:'user'},'',false,['enter tavern']);
            add(4,'Episode',{pack:true,aliases:[{pack:'Visits'}]});
            add(5,'Visitor',{parent:'Episode'},'VISITOR_PRESENT',true);
            add(6,'manifest',{manifest:{version:1}});
        });
        await wihero.library.flush();
        wihero.library.setGlobal('WIHero-N1',false);
        wihero.library.setGlobal(name,true);
        wihero.settings.bubble=true;
    },book);
    await send('wait here');
    assert.doesNotMatch(lastPrompt(),/LETTER_DRAWN|VISITOR_PRESENT/);
    await page.locator('#wihero_bubble').click();
    await page.locator('.wihero-bubble-tabs button').filter({hasText:'Pools'}).click();
    const letters = page.locator('.wihero-pool').filter({hasText:'Letters'});
    await letters.locator('button').click();
    await letters.getByText(/Next reply/).waitFor();
    await send('stay still');
    assert.match(lastPrompt(),/LETTER_DRAWN/);
    assert.doesNotMatch(lastPrompt(),/VISITOR_PRESENT/);
    await swipeRight();
    assert.match(lastPrompt(),/LETTER_DRAWN/);
    await send('enter tavern');
    assert.match(lastPrompt(),/VISITOR_PRESENT/);
    assert.doesNotMatch(lastPrompt(),/LETTER_DRAWN/);
    assert.deepEqual(errors.filter(s => s.startsWith('pageerror')),[]);
    console.log('Pool manual draw, actual prompt delivery, swipe and gated pack passed');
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
