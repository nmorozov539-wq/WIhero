// Disposable SillyTavern profile only. The test owns a unique copy of Search.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { browser, page, ev, errors, ST_URL, start, send, lastPrompt, swipeRight } from './lib.mjs';

const book = 'V2 editing ' + Date.now();
const sample = JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url)));
const read = () => ev(async name => (await fetch('/api/worldinfo/get', {
    method: 'POST', headers: SillyTavern.getContext().getRequestHeaders(), body: JSON.stringify({ name }), cache: 'no-store',
})).json(), book);
const ui = page.locator('#wihero-editor');
const tap = selector => ui.locator(selector).click();
const action = a => tap('[data-action="' + a + '"]');
async function open() {
    await page.goto(ST_URL);
    await page.waitForFunction(() => window.wihero?.library);
    const welcome = page.locator('.popup:has-text("Welcome to SillyTavern") .popup-button-ok');
    await welcome.waitFor({ timeout: 2500 }).then(() => welcome.click(), () => {});
    await ev(async ({book, sample}) => {
        if (!wihero.library.names().includes(book)) {
            const W = await import('/scripts/world-info.js');
            await wihero.library.create(book);
            await wihero.library.get(book);
            wihero.library.change(book, d => {
                for (const [k,e] of Object.entries(sample.entries)) d.entries[k] = { ...structuredClone(W.newWorldInfoEntryTemplate), ...e };
            });
            await wihero.library.flush(book);
        }
        await wihero.library.get(book);
        document.getElementById('WIDrawerIcon').click();
        await wihero.ready;
        window.toastr?.clear();
        wihero.app.openBook(book);
    }, {book, sample});
    await graph();
}
async function graph() {
    if (await ev(() => wihero.app.state.mode !== 'hero')) {
        await ui.locator('.tabbar .iconbtn').first().click();
        await tap('.modebtn');
        await tap('.modebtn');
    }
    await ui.locator('.vp').waitFor();
}
page.on('console', m => { if (/WI Hero graph/.test(m.text())) console.log(m.text()); });
page.on('pageerror', e => console.error(e.stack));
page.setDefaultTimeout(14000);
try {
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    const before = await read();
    await tap('.card[data-id="id:search"]');
    await action('gate/when/0');
    await action('state/closed');
    await page.route('**/api/worldinfo/edit', route => route.request().postDataJSON().name === book
        ? route.fulfill({ status: 500, body: 'Test failure' }) : route.continue());
    await action('apply');
    await assert.rejects(ev(name => wihero.library.flush(name), book));
    assert.deepEqual(await read(), before);
    assert.deepEqual(await ev(name => wihero.library.peek(name).entries[2].extensions.wihero.logic.when, book),
        [{ id: 'begin', state: 'closed' }]);
    await page.unroute('**/api/worldinfo/edit');
    await ev(book => wihero.library.flush(book), book);
    before.entries[0].extensions.wihero.logic.manifest.version = 1;
    before.entries[2].extensions.wihero.logic.when = [{ id: 'begin', state: 'closed' }];
    assert.deepEqual(await read(), before);
    await open();
    await tap('.card[data-id="id:search"]');
    assert.match(await ui.locator('#sheet').innerText(), /is Closed/);
    await action('alias/anouk/0');
    await ui.locator('#alias-priority').fill('270');
    await action('savealias');
    await ev(name => wihero.library.flush(name), book);
    assert.equal((await read()).entries[4].extensions.wihero.logic.aliases[0].priority,270);
    console.log('Search gate failed safely, retried, independently read and reopened. Alias priority persisted');
    const share = async () => {
        await ui.locator('.tabbar .iconbtn').first().click();
        await tap('.sheet .opt:has-text("Save shared layout")');
    };
    const beforeSharing = await read();
    await page.route('**/api/worldinfo/edit', route => route.request().postDataJSON().name === book
        ? route.fulfill({ status: 500, body: 'Test failure' }) : route.continue());
    await share();
    await ui.locator('.toast').filter({ hasText: /draft/ }).waitFor();
    assert.deepEqual(await read(), beforeSharing);
    const draft = await ev(name => wihero.library.peek(name).entries[0].extensions.wihero.logic.manifest, book);
    assert.ok(draft.layout.cards.search.frame);
    await page.unroute('**/api/worldinfo/edit');
    await ev(name => wihero.library.flush(name), book);
    const sharedBook = await read();
    assert.deepEqual(sharedBook.entries[0].extensions.wihero.logic.manifest, draft);
    assert.equal(Object.values(sharedBook.entries).filter(e => e.extensions?.wihero?.logic?.manifest).length,1);
    console.log('Shared layout survived failed save and retry, independently verified one manifest');
    await page.setViewportSize({ width: 1400, height: 1000 });
    await start('WIHero-N1');
    await ev(async name => {
        const W = await import('/scripts/world-info.js');
        if (!wihero.library.names().includes(name)) await wihero.library.create(name);
        const make = (uid, id, logic, content, key = []) => ({
            ...structuredClone(W.newWorldInfoEntryTemplate), uid, comment: id, content, key, constant: !!content,
            disable: !content, extensions: { wihero: { id, logic } },
        });
        await wihero.library.get(name);
        wihero.library.change(name, d => {
            d.entries = {
                0: make(0, 'manifest', { manifest: {} }, ''),
                1: make(1, 'Presentation', {pack: true}, ''),
                2: make(2, 'Invitation', {moment:true, by:'user'}, '', ['raise curtain']),
                3: make(3, 'Reveal', {moment:true, by:'user'}, '', ['unmask puppet']),
                4: make(4, 'Guest', {}, 'The puppet wears a scarlet sash.'),
                5: make(5, 'Report', { parent: 'Presentation' }, 'The stage is ready.'),
                6: make(6, 'Consultation', {}, 'The puppeteer enters the private salon.'),
            };
        });
        await wihero.library.flush(name);
        wihero.library.setGlobal('WIHero-N1', false);
        wihero.library.setGlobal(name, true);
        document.getElementById('WIDrawerIcon').click();
        await wihero.ready;
        await new Promise(resolve => setTimeout(resolve, 600));
        wihero.app.openBook(name);
        window.toastr?.clear();
    }, book);
    await graph();
    console.log('Puppet Game opened');
    const find = async id => { await ui.locator('.tabbar .iconbtn').first().click(); await ui.getByText('Find card',{exact:true}).click(); await action('find/' + id); };
    const wire = async (target, kind, source, value) => {
        await find(target);
        await action('source/' + kind);
        await action('link/' + source + '/' + kind + (value ? '/' + field : ''));
        if (value) await ui.locator('#value').fill(value);
        await action('apply');
        await ui.locator('#sheet[data-view=inspect]').waitFor();
    };
    await wire('Presentation', 'when', 'Invitation');
    await action('members');
    await action('join/Guest');
    await wire('Guest', 'when', 'Reveal');
    console.log('Member wired');
    await find('Report');
    await action('content');
    const note = ui.locator('.note-tab .en textarea').first();
    await note.evaluate(el => { el.focus(); el.setSelectionRange(13, 18); });
    await tap('.note-modes button:last-child');
    await tap('.add-tracker');
    await ui.locator('.field-label').fill('Outcome');
    await ui.getByText('Add prompt', {exact:true}).click();
    await ui.locator('[aria-label="Writer prompt"]').fill('Report finished when the show ends');
    await tap('.edit-actions .hot');
    await tap('.finish-note');
    const report = await ev(name => wihero.library.peek(name).entries[5], book);
    const field = report.extensions.wihero.logic.fields[0].id;
    assert.equal(report.extensions.wihero.logic.fields[0].by, 'char');
    assert.equal(report.content, 'The stage is ready.');
    assert.equal(report.extensions.wihero.logic.text, 'The stage is {{field:' + field + '}}.');
    await wire('Presentation', 'until', 'Report', 'finished');
    await wire('Consultation', 'when', 'Report', 'finished');
    console.log('Tracker wired');
    await action('home');
    await tap('.histbtns button:first-child');
    assert.equal(await ev(name => !!wihero.library.peek(name).entries[6].extensions.wihero.logic.when, book), false);
    await wire('Consultation', 'when', 'Report', 'finished');
    await ev(name => wihero.library.flush(name), book);
    const saved = (await read()).entries;
    assert.equal(saved[4].extensions.wihero.logic.parent, 'Presentation');
    assert.deepEqual(saved[1].extensions.wihero.logic.until, [{id:'Report',field,value:'finished'}]);
    assert.deepEqual(saved[6].extensions.wihero.logic.when, saved[1].extensions.wihero.logic.until);
    await tap('.tab[aria-label=Preview]');
    await tap('.tab[aria-label=Canvas]');
    await find('Consultation');
    assert.match(await ui.locator('#sheet').innerText(), /Outcome = finished/);
    await ev(() => wihero.app.hide());
    await send('wait in the hall');
    assert.doesNotMatch(lastPrompt(), /stage is ready|scarlet sash|private salon|Report finished/);
    await send('raise curtain');
    assert.match(lastPrompt(), /stage is ready/);
    assert.match(lastPrompt(), /Report finished/);
    assert.doesNotMatch(lastPrompt(), /scarlet sash|private salon/);
    await fetch('http://127.0.0.1:' + process.env.MOCK_PORT + '/next', { method:'POST', body:'[Outcome: finished]' });
    await send('unmask puppet');
    assert.match(lastPrompt(), /scarlet sash/);
    const status = () => ev(name => wihero.state.logic[name + '/Consultation'].status, book);
    assert.equal(await status(), 'open');
    await swipeRight();
    assert.equal(await status(), 'waiting');
    await fetch('http://127.0.0.1:' + process.env.MOCK_PORT + '/next', { method:'POST', body:'[Outcome: finished]' });
    await send('[Outcome: finished]');
    assert.match(lastPrompt(), /stage is ready/);
    assert.doesNotMatch(lastPrompt(), /private salon/);
    assert.equal(await status(), 'open');
    await send('enter the salon');
    assert.match(lastPrompt(), /private salon/);
    assert.doesNotMatch(lastPrompt(), /stage is ready|scarlet sash|Report finished/);
    console.log('Puppet Game graph, note, undo, persisted pack, prompts and swipe passed');
    assert.deepEqual(errors.filter(s => s.startsWith('pageerror')), []);
} catch (e) {
    console.error(errors.slice(-6));
    await page.screenshot({path:'/tmp/v2-failure.png'});
    throw e;
} finally {
    await page.unroute('**/api/worldinfo/edit');
    await ev(async book => { if (window.wihero?.library.names().includes(book)) { wihero.library.setGlobal(book, false); await wihero.library.remove(book); } }, book).catch(() => {});
    await browser.close();
}
