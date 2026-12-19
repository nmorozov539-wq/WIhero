// 0.49.1 focused checks in the browser harness (synthetic localhost only):
// - Android Back/pagehide commits an unfinished primary or secondary keyword draft once, and unchanged/exit paths do not double-save.
// - Bracket pairing in keyword/content editors (phone Hero, desktop Normal and Hero inspector).
// Run: CHROMIUM=/path/to/chrome node e2e/wihero-0491-back.mjs
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/e2e/desktop/harness.html`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
let step = 0;
const ok = msg => console.log(`ok ${++step} - ${msg}`);
const errors = [];
const watch = page => {
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text().slice(0, 300)); });
};

const BOOK = 'WIHero-Sample';
const UID = 90;
try {
    // ── 1. Android Back while editing keywords on a Hero (canvas) entry ──
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(4000);
    watch(page);
    await page.goto(`${BASE}?reset`);
    await page.locator('#wihero-editor .tab').first().waitFor();
    const host = page.locator('#wihero-editor');
    const $ = sel => host.locator(sel);
    await page.evaluate(({ book, uid }) => {
        const data = wihero.library.peek(book);
        data.entries[uid] = {
            uid, key: ['old'], keysecondary: ['second'], comment: 'Back draft entry', content: '', constant: false, vectorized: false, selective: true, selectiveLogic: 0,
            disable: false, order: 100, position: 0, probability: 100, useProbability: true, depth: 4,
        };
        wihero.library.invalidateSummary?.(book);
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.tabs = [{ book, uid }];
        S.hero.active = 0;
        wihero.app.refresh();
        window.__keyChanges = [];
        const lib = wihero.library;
        if (!lib.__spied) {
            const orig = lib.change.bind(lib);
            lib.change = (name, fn, opts) => { if (name === book) window.__keyChanges.push({ name, op: opts }); return orig(name, fn, opts); };
            lib.__spied = true;
        }
    }, { book: BOOK, uid: UID });
    await $('.en h1').waitFor();
    ok('phone Hero entry tab open for a new draft');

    // Primary keyword draft, Android Back (popstate) while the input is still focused; no blur/Done first.
    await $('.en .kbox').first().click();
    const primary = $('input.kbox').first();
    await primary.waitFor();
    await primary.fill('alpha, beta');
    await page.evaluate(() => history.back());
    await page.waitForTimeout(350);
    assert.equal(await $('.en h1').count(), 0, 'Back closed the entry tab');
    assert.equal((await page.evaluate(({ book, uid }) => wihero.library.peek(book).entries[uid].key, { book: BOOK, uid: UID })).join(','), 'alpha,beta', 'primary keyword draft was saved');
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 1, 'the back committed the primary draft once');
    // A late teardown/blur must not save it a second time.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.waitForTimeout(50);
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 1, 'no duplicate save after back/pagehide');

    // Secondary keyword draft: reopen the entry tab and do the same on the second keyword box.
    await page.evaluate(({ book, uid }) => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.tabs = [{ book, uid }];
        S.hero.active = 0;
        wihero.app.refresh();
    }, { book: BOOK, uid: UID });
    await $('.en h1').waitFor();
    await page.evaluate(() => { window.__keyChanges = []; });
    await $('.en .kbox').nth(1).click();
    const secondary = $('input.kbox').first();
    await secondary.waitFor();
    await secondary.fill('gamma');
    await page.evaluate(() => history.back());
    await page.waitForTimeout(350);
    assert.equal((await page.evaluate(({ book, uid }) => wihero.library.peek(book).entries[uid].keysecondary, { book: BOOK, uid: UID })).join(','), 'gamma', 'secondary keyword draft was saved');
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 1, 'secondary draft saved once');

    // Page teardown: an unfinished draft is saved on pagehide too (before blur/Done).
    await page.evaluate(({ book, uid }) => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.tabs = [{ book, uid }];
        S.hero.active = 0;
        wihero.app.refresh();
    }, { book: BOOK, uid: UID });
    await $('.en h1').waitFor();
    await page.evaluate(() => { window.__keyChanges = []; });
    await $('.en .kbox').first().click();
    await $('input.kbox').first().fill('teardown');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal((await page.evaluate(({ book, uid }) => wihero.library.peek(book).entries[uid].key, { book: BOOK, uid: UID })).join(','), 'teardown', 'pagehide saved the draft');
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 1, 'pagehide saved once');

    // Explicit cancellation stays put: opening a box without typing then Back saves nothing, and a layer Back only closes the layer.
    await page.evaluate(() => { window.__keyChanges = []; });
    await page.evaluate(() => history.back());
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 0, 'the committed draft is not saved again on leaving');
    await page.evaluate(({ book, uid }) => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.tabs = [{ book, uid }];
        S.hero.active = 0;
        wihero.app.refresh();
    }, { book: BOOK, uid: UID });
    await $('.en h1').waitFor();
    await page.evaluate(() => { window.__keyChanges = []; });
    await $('.en .kbox').first().click();
    await page.evaluate(() => history.back());
    await page.waitForTimeout(350);
    assert.equal(await $('.en h1').count(), 0, 'Back still leaves the entry when nothing was typed');
    assert.equal(await page.evaluate(() => window.__keyChanges.length), 0, 'an unchanged draft saves nothing');
    ok('Android Back and pagehide commit primary/secondary drafts once; unchanged/exit paths do not double-save');

    // ── 10a. Bracket pairing on phone (Hero entry tab) ──
    await page.evaluate(({ book, uid }) => {
        const e = wihero.library.peek(book).entries[uid];
        e.key = []; e.keysecondary = ['second']; e.content = '';
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.tabs = [{ book, uid }];
        S.hero.active = 0;
        wihero.app.refresh();
    }, { book: BOOK, uid: UID });
    await $('.en h1').waitFor();
    await $('.en .kbox').first().click();
    const kw = $('input.kbox').first();
    await kw.waitFor();
    await kw.fill('');
    await kw.evaluate(el => el.dispatchEvent(new InputEvent('beforeinput', { cancelable: true, inputType: 'insertText', data: '[' })));
    assert.equal(await kw.inputValue(), '[]', 'mobile keyboard without a printable keydown');
    await kw.evaluate(el => el.dispatchEvent(new InputEvent('beforeinput', { cancelable: true, inputType: 'deleteContentBackward' })));
    assert.equal(await kw.inputValue(), '', 'mobile Backspace removes the pair');
    await kw.fill('');
    await kw.focus();
    await page.keyboard.type('(x');
    assert.equal(await kw.inputValue(), '(x)', 'typing an opener inserted its pair with the caret inside');
    assert.equal(await kw.evaluate(el => el.selectionStart), 2);
    await page.keyboard.type(')');
    assert.equal(await kw.inputValue(), '(x)', 'typing the closer skipped over it');
    assert.equal(await kw.evaluate(el => el.selectionStart), 3);
    await kw.fill('');
    await page.keyboard.type('[');
    await page.keyboard.press('Backspace');
    assert.equal(await kw.inputValue(), '', 'Backspace removed the empty pair');
    await kw.fill('old mill');
    await kw.evaluate(el => el.setSelectionRange(4, 8));
    await page.keyboard.type('{');
    assert.equal(await kw.inputValue(), 'old {mill}', 'selection wrapped in the matching pair');
    await kw.fill('abcdef');
    await kw.evaluate(el => el.setSelectionRange(0, 2));
    await page.keyboard.type('z');
    assert.equal(await kw.inputValue(), 'zcdef', 'ordinary selection replacement still works');
    await kw.fill('');
    await page.keyboard.insertText('regex (keep');
    assert.equal(await kw.inputValue(), 'regex (keep', 'pasted/inserted text is not paired');
    // Secondary keyword box too.
    await kw.blur(); await page.waitForTimeout(140);
    await $('.en .kbox').nth(1).click();
    const kw2 = $("input.kbox");
    await kw2.waitFor();
    await kw2.fill('');
    await page.keyboard.type('[');
    assert.equal(await kw2.inputValue(), '[]');
    // Content textarea: pairing fires exactly one input event (existing save path) and native undo works.
    await kw2.blur(); await page.waitForTimeout(140);
    const content = $('.en textarea').first();
    await content.waitFor();
    await content.fill('');
    await content.evaluate(el => {
        window.__contentInputs = 0;
        el.addEventListener('input', () => { window.__contentInputs++; });
        el.focus();
    });
    await page.keyboard.type('{');
    assert.equal(await content.inputValue(), '{}');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(({ book, uid }) => wihero.library.peek(book).entries[uid].content, { book: BOOK, uid: UID }), '{}', 'content saved from the bracket edit');
    assert.equal(await content.evaluate(() => window.__contentInputs), 1, 'one input event per bracket edit');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await content.inputValue(), '', 'undo removed the inserted pair');
    assert.equal(await page.evaluate(({ book, uid }) => wihero.library.peek(book).entries[uid].content, { book: BOOK, uid: UID }), '', 'undo reached the saved content');
    ok('phone Hero: bracket insert/skip/backspace/wrap/selection/paste + content input/save/undo');

    // ── 10b. Desktop Normal entry (keyChips input + content textarea) ──
    const desk = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    watch(desk);
    desk.setDefaultTimeout(4000);
    await desk.goto(`${BASE}?reset`);
    await desk.locator('#wihero-editor .tab').first().waitFor();
    const dhost = desk.locator('#wihero-editor');
    const d$ = sel => dhost.locator(sel);
    await desk.evaluate(({ book, uid }) => {
        const data = wihero.library.peek(book);
        data.entries[uid] = { uid, key: ['old'], keysecondary: ['second'], comment: 'Desk keys', content: '', constant: false, vectorized: false, selective: true, selectiveLogic: 0, disable: false, order: 100, position: 0, probability: 100, useProbability: true, depth: 4 };
        wihero.app.openBook(book);
    }, { book: BOOK, uid: UID });
    await d$('.brow').filter({ hasText: 'Desk keys' }).click();
    const kin = d$('.br .kchips input').first();
    await kin.waitFor();
    await kin.fill('');
    await kin.focus();
    await desk.keyboard.type('(');
    assert.equal(await kin.inputValue(), '()');
    await desk.keyboard.type('ab');
    assert.equal(await kin.inputValue(), '(ab)');
    await kin.fill('');
    await desk.keyboard.type('{');
    await desk.keyboard.press('Backspace');
    assert.equal(await kin.inputValue(), '', 'desktop keyChips empty pair Backspace does not remove a chip');
    await kin.fill('foo');
    await kin.evaluate(el => el.setSelectionRange(0, 3));
    await desk.keyboard.type(')');
    assert.equal(await kin.inputValue(), ')', 'a closer with a selection replaces it normally');
    // Secondary keyword field exists on the right page.
    assert.equal(await d$('.br .kchips').count(), 2, 'both primary and secondary keyword chips editors exist');
    const dcontent = d$('.br .en textarea').first();
    await dcontent.fill('');
    await dcontent.focus();
    await desk.keyboard.type('[');
    assert.equal(await dcontent.inputValue(), '[]');
    await desk.keyboard.type('item');
    assert.equal(await dcontent.inputValue(), '[item]');
    await desk.keyboard.type(']');
    assert.equal(await dcontent.inputValue(), '[item]');
    ok('desktop Normal: bracket pairing in primary/secondary keyword inputs and content');

    // ── 10c. Desktop Hero inspector text box ──
    await dcontent.blur();
    await desk.evaluate(book => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    }, BOOK);
    await d$('.vp .card').first().waitFor();
    await d$('.vp .card').first().click();
    await d$('.hinsp .itabs button').filter({ hasText: 'Text' }).click();
    await d$('.hinsp .itext').waitFor({ timeout: 10000 });
    const itext = d$('.hinsp .itext');
    await itext.fill('');
    await itext.focus();
    await desk.keyboard.type('(');
    assert.equal(await itext.inputValue(), '()');
    await desk.keyboard.type(')');
    assert.equal(await itext.inputValue(), '()', 'closer skipped');
    await itext.evaluate(el => { el.setSelectionRange(1, 1); });
    await desk.keyboard.press('Backspace');
    assert.equal(await itext.inputValue(), '', 'empty pair removed with Backspace');
    ok('desktop Hero inspector content supports bracket pairing, skip and Backspace');

    await page.close();
    await desk.close();
    assert.deepEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    ok('no page errors');
} catch (e) {
    console.log('not ok -', e.message);
    process.exitCode = 1;
} finally {
    await browser.close();
    await new Promise(r => server.close(r));
}
