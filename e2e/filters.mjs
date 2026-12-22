// Character filter editing and preservation in the browser harness (no SillyTavern): modern 1.20 filters at
// desktop and mobile widths, legacy 1.19 filters on a legacy host, missing/unsupported references, Undo/Redo,
// unrelated saves, duplication and Preview's limitation note.
// Run: CHROMIUM=/path/to/chrome node e2e/filters.mjs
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
const BOOK = 'Moonlit Keep';
const FILTER = [
    { type: 'character', name: 'Seraphina', state: 'oneOf' },
    { type: 'tag', name: 'tag-fantasy', state: 'required' },
    { type: 'persona', name: 'player.png', state: 'excluded' },
    { type: 'persona', name: 'missing.png', state: 'required' },
    { type: 'future', name: 'keep', state: 'oneOf', extra: { keep: true } },
];
const LEGACY = { isExclude: false, names: ['Seraphina'], tags: ['tag-fantasy'] };
const errors = [];

const opt = (page, label) => page.locator('#wihero-editor .sheet .opt')
    .filter({ has: page.locator('.lab', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });
const storedFilter = (page, book = BOOK, uid = 0) => page.evaluate(([b, u]) => {
    const e = wihero.library.peek(b).entries[u];
    return structuredClone(e.characterFilter);
}, [book, uid]);
const summary = page => page.evaluate(() => {
    const root = document.querySelector('#wihero-editor').shadowRoot;
    const row = root.querySelector('.prm');
    const find = [...root.querySelectorAll('.prm')].find(n => n.querySelector('span')?.textContent === 'Characters');
    return find?.querySelector('em')?.textContent ?? row?.textContent ?? '';
});

async function openEntry(page, uid = 0) {
    await page.evaluate(async ([b, u]) => {
        wihero.app.openBook(b);
        const S = wihero.app.state;
        const t = S.tabs.find(x => x.id === S.active) ?? S.tabs[0];
        if (S.desk) {
            const p = t.history.at(-1);
            if (p.type === 'book') Object.assign(p, { sel: u, anchor: u, pane: null, select: null, listOpen: false });
            else t.history.push({ type: 'entry', book: b, uid: u });
        } else {
            t.history.push({ type: 'entry', book: b, uid: u });
        }
        wihero.app.refresh();
    }, [BOOK, uid]);
    await page.locator('#wihero-editor [aria-label="Entry name"]').waitFor();
    const disc = page.locator('#wihero-editor .disc').filter({ hasText: 'Parameters' });
    if (await disc.count() && !(await disc.getAttribute('class'))?.includes('open')) await disc.click();
}

async function openCharacters(page) {
    const desk = await page.evaluate(() => wihero.app.state.desk);
    if (desk) {
        await page.locator('#wihero-editor #p-characterFilter').click();
    } else {
        const disc = page.locator('#wihero-editor .disc').filter({ hasText: 'Parameters' });
        if (await disc.count() && !(await disc.getAttribute('class'))?.includes('open')) await disc.click();
        await page.locator('#wihero-editor .prm').filter({ has: page.locator('span', { hasText: /^Characters$/ }) }).click();
    }
    await page.locator('#wihero-editor .sheet').waitFor();
}

const routeSanitize = page => page.route('**/api/files/sanitize-filename', route => route.fulfill({ json: { fileName: route.request().postDataJSON().fileName } }));

async function seedModern(page) {
    await routeSanitize(page);
    await page.goto(`${BASE}?reset&filter=v2&saves`);
    await page.waitForFunction(() => window.wihero);
    await page.evaluate(async ([b, filter]) => {
        wihero.library.change(b, d => { d.entries[0].characterFilter = structuredClone(filter); });
        await wihero.library.flush();
    }, [BOOK, FILTER]);
}

try {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    phone.on('pageerror', e => errors.push(`phone: ${e.message}`));
    await seedModern(phone);
    await openEntry(phone);
    assert.equal(await summary(phone), 'Only Seraphina; Requires #Fantasy, persona missing.png (missing); All but persona Player; Unsupported: future keep (oneOf)');
    await openCharacters(phone);
    assert.equal(await phone.locator('#wihero-editor .sheet .dynhelp').textContent(), 'Rules this editor can\'t change are kept: future keep (oneOf).');
    assert.equal(await opt(phone, 'Any character').count(), 0, 'unsupported rules are not silently cleared by Any');
    assert.equal(await opt(phone, 'Seraphina').locator('.val').textContent(), 'One of');
    assert.equal(await opt(phone, '#Fantasy').locator('.val').textContent(), 'Required');
    assert.equal(await opt(phone, 'Player').locator('.val').textContent(), 'Excluded');
    assert.equal(await opt(phone, 'missing.png (missing)').locator('.val').textContent(), 'Required');
    await opt(phone, 'Seraphina').click();
    assert.equal(await opt(phone, 'Seraphina').locator('.val').textContent(), 'Required');
    let filter = await storedFilter(phone);
    assert.deepEqual(filter.find(x => x.type === 'character'), { type: 'character', name: 'Seraphina', state: 'required' });
    assert.ok(filter.some(x => x.type === 'future' && x.extra?.keep), 'unsupported items and fields survive an edit');
    assert.ok(filter.some(x => x.type === 'persona' && x.name === 'missing.png' && x.state === 'required'), 'missing references survive an edit');
    await opt(phone, '#Fantasy').click();
    await opt(phone, 'Player').click();
    await phone.keyboard.press('Escape');
    const edited = await storedFilter(phone);
    assert.deepEqual(edited.find(x => x.type === 'tag'), { type: 'tag', name: 'tag-fantasy', state: 'excluded' });
    assert.equal(edited.some(x => x.type === 'persona' && x.name === 'player.png'), false, 'excluded persona cycled off');
    const beforeOrder = JSON.stringify(edited);
    await phone.evaluate(async b => {
        wihero.library.change(b, d => { d.entries[0].order = 120; d.entries[0].content = 'Changed text'; });
        await wihero.library.flush();
    }, BOOK);
    assert.equal(JSON.stringify(await storedFilter(phone)), beforeOrder, 'an unrelated edit keeps the filter as stored');
    assert.match(await summary(phone), /Requires Seraphina, persona missing\.png \(missing\); All but #Fantasy; Unsupported: future keep \(oneOf\)/);
    const dupCheck = await phone.evaluate(async ([b, expected]) => {
        const copy = await wihero.library.duplicate(b);
        const data = await wihero.library.get(copy);
        const same = JSON.stringify(data.entries[0].characterFilter) === expected;
        await wihero.library.remove(copy);
        return same;
    }, [BOOK, beforeOrder]);
    assert.equal(dupCheck, true, 'duplicating a book keeps its modern filters');
    ok('phone modern filter: mixed states, persona/missing/unsupported items, edits, unrelated save and duplication');

    // Preview uses the available persona/tags but clearly reports the missing character context (no chat/avatar).
    await phone.evaluate(b => {
        wihero.library.change(b, d => {
            d.entries[0].characterFilter = [{ type: 'character', name: 'Seraphina', state: 'required' }];
        });
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = b;
        S.hero.active = 'preview';
        S.hero.pv = { seed: 'fresh', user: 'word0', reply: '', edit: null, page: null };
        wihero.app.refresh();
    }, BOOK);
    await phone.locator('#wihero-editor .ppage .pvhead').waitFor();
    assert.match(await phone.locator('#wihero-editor .pnote').last().textContent(), /Some character filters can't be fully checked here:.*the active character/);
    await phone.locator('#wihero-editor .report').click();
    const report = await phone.locator('#wihero-editor .rbody').textContent();
    assert.match(report, /Maybe · 1/);
    assert.match(report, /can't be checked here/);
    ok('Preview states its character-filter limitation instead of silently firing or blocking');

    const desktop = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    desktop.on('pageerror', e => errors.push(`desktop: ${e.message}`));
    await seedModern(desktop);
    await openEntry(desktop);
    await openCharacters(desktop);
    await opt(desktop, 'Seraphina').click();
    await opt(desktop, 'Player').click();
    await desktop.keyboard.press('Escape');
    const afterEdit = JSON.stringify(await storedFilter(desktop));
    assert.ok(afterEdit.includes('"name":"missing.png"'), 'desktop edit kept the missing persona');
    const key = (shift) => desktop.evaluate(s => {
        const b = document.querySelector('#wihero-editor').shadowRoot.querySelector('.tab.active');
        b.dispatchEvent(new KeyboardEvent('keydown', { key: s ? 'Z' : 'z', ctrlKey: true, shiftKey: s, bubbles: true, composed: true, cancelable: true }));
    }, shift);
    await key(false);
    await desktop.waitForTimeout(250);
    const undone = JSON.stringify(await storedFilter(desktop));
    assert.notEqual(undone, afterEdit, 'Undo restores the previous filter state');
    assert.equal(JSON.parse(undone).find(x => x.type === 'persona' && x.name === 'player.png')?.state, 'excluded');
    await key(true);
    await desktop.waitForTimeout(250);
    assert.equal(JSON.stringify(await storedFilter(desktop)), afterEdit, 'Redo restores the edited filter');
    ok('desktop modern filter editing and Undo/Redo');

    // Bulk editing: inspect every selected entry. Compatible, fully supported filters can still be cleared and
    // Undo/Redo restores them exactly; a selection with unsupported rules disables that parameter.
    const bulk = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    bulk.on('pageerror', e => errors.push(`bulk: ${e.message}`));
    await routeSanitize(bulk);
    await bulk.goto(`${BASE}?reset&filter=v2&saves`);
    await bulk.waitForFunction(() => window.wihero);
    const bulkFilters = await bulk.evaluate(async b => {
        const a = [{ type: 'character', name: 'Seraphina', state: 'oneOf' }];
        const c = [{ type: 'character', name: 'Seraphina', state: 'required' }];
        const extra = [{ type: 'character', name: 'Seraphina', state: 'oneOf', note: 'keep-a' }];
        const unsupported = [
            { type: 'future', name: 'keep', state: 'oneOf', extra: { keep: true } },
            { type: 'tag', name: 'tag-fantasy', state: 'required' },
        ];
        wihero.library.change(b, d => {
            d.entries[0].characterFilter = structuredClone(a);
            d.entries[1].characterFilter = structuredClone(c);
            d.entries[2].characterFilter = structuredClone(extra);
            d.entries[3].characterFilter = structuredClone(unsupported);
        });
        await wihero.library.flush();
        return { a, c, extra, unsupported };
    }, BOOK);
    const selectBulk = async (uids) => {
        await bulk.evaluate(async ([b, list]) => {
            wihero.app.openBook(b);
            const S = wihero.app.state;
            const t = S.tabs.find(x => x.id === S.active) ?? S.tabs[0];
            const p = t.history.at(-1);
            Object.assign(p, { sel: list[0], anchor: list[0], pane: null, select: new Set(list), listOpen: true });
            wihero.app.refresh();
        }, [BOOK, uids]);
    };
    await selectBulk([0, 3]);
    assert.equal(await bulk.evaluate(() => wihero.app.state.desk), true, 'desktop bulk pane is active');
    const bulkCharsButton = bulk.locator('#wihero-editor #p-characterFilter');
    await bulkCharsButton.waitFor();
    assert.equal(await bulkCharsButton.isDisabled(), true, 'mixed selection with unsupported rules disables Characters');
    assert.match(await bulk.locator('#wihero-editor .pnote').last().textContent(), /filter rules this editor cannot change/);
    await selectBulk([0, 2]);
    assert.equal(await bulk.locator('#wihero-editor #p-characterFilter').isDisabled(), true, 'extra fields also disable bulk filter edits');
    assert.match(await bulk.locator('#wihero-editor .pnote').last().textContent(), /extra filter fields that would be lost/);
    assert.deepEqual(await bulk.evaluate(b => [0, 1, 2, 3].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK),
        [bulkFilters.a, bulkFilters.c, bulkFilters.extra, bulkFilters.unsupported], 'a disabled bulk filter parameter changes nothing');
    // The disabled control cannot be applied, and an apply of another row still leaves unsupported entries intact.
    await selectBulk([0, 1]);
    await bulk.locator('#wihero-editor #p-characterFilter').waitFor();
    assert.equal(await bulk.locator('#wihero-editor #p-characterFilter').isDisabled(), false, 'compatible supported filters stay editable');
    await bulk.locator('#wihero-editor #p-characterFilter').click();
    await opt(bulk, 'Any character').click();
    await bulk.keyboard.press('Escape');
    await bulk.locator('#wihero-editor .view.bulk button', { hasText: 'Apply to 2 entries' }).click();
    await bulk.waitForFunction(() => {
        const d = wihero.library.peek('Moonlit Keep');
        return d.entries[0].characterFilter.length === 0 && d.entries[1].characterFilter.length === 0;
    });
    const cleared = await bulk.evaluate(b => [0, 1, 2, 3].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK);
    assert.deepEqual(cleared, [[], [], bulkFilters.extra, bulkFilters.unsupported], 'compatible bulk clear clears ordinary filters and leaves unselected entries alone');
    const bulkKey = shift => bulk.evaluate(s => {
        const b = document.querySelector('#wihero-editor').shadowRoot.querySelector('.tab.active');
        b.dispatchEvent(new KeyboardEvent('keydown', { key: s ? 'Z' : 'z', ctrlKey: true, shiftKey: s, bubbles: true, composed: true, cancelable: true }));
    }, shift);
    await bulkKey(false);
    await bulk.waitForFunction(() => wihero.library.peek('Moonlit Keep').entries[0].characterFilter.length > 0);
    const undoneBulk = await bulk.evaluate(b => [0, 1].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK);
    assert.deepEqual(undoneBulk, [bulkFilters.a, bulkFilters.c], 'Undo restores both exact original filters including unknown fields');
    await bulkKey(true);
    await bulk.waitForFunction(() => wihero.library.peek('Moonlit Keep').entries[0].characterFilter.length === 0);
    const redoneBulk = await bulk.evaluate(b => [0, 1].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK);
    assert.deepEqual(redoneBulk, [[], []], 'Redo restores the bulk clear');
    ok('modern bulk editing disables mixed/protected selections, clears compatible filters, and Undo/Redo keep exact filters');
    // A draft prepared before an outside edit becomes unsafe: Apply must recheck the latest entries, reject the
    // whole operation with an explanation, and never report success or erase the newly protected field.
    await bulk.evaluate(async b => {
        wihero.library.change(b, d => {
            d.entries[0].characterFilter = [{ type: 'character', name: 'Seraphina', state: 'oneOf' }];
            d.entries[1].characterFilter = [{ type: 'character', name: 'Seraphina', state: 'required' }];
        });
        await wihero.library.flush();
    }, BOOK);
    await selectBulk([0, 1]);
    await bulk.locator('#wihero-editor #p-characterFilter').click();
    await opt(bulk, 'Any character').click();
    await bulk.keyboard.press('Escape');
    await bulk.evaluate(async b => {
        wihero.library.change(b, d => { d.entries[0].characterFilter[0].note = 'preserve me'; });
        await wihero.library.flush();
        wihero.app.refresh();
    }, BOOK);
    assert.equal(await bulk.locator('#wihero-editor #p-characterFilter').isDisabled(), true,
        'refresh disables Characters after the outside edit adds an unknown field');
    const protectedBefore = await bulk.evaluate(b => [0, 1].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK);
    await bulk.locator('#wihero-editor .view.bulk button', { hasText: 'Apply to 2 entries' }).click();
    await bulk.waitForFunction(() => document.querySelector('#wihero-editor').shadowRoot.querySelector('.toast')?.textContent?.startsWith('Not applied:'));
    const staleToast = await bulk.locator('#wihero-editor .toast').textContent();
    assert.match(staleToast, /Not applied: A selected entry has extra filter fields that would be lost\./);
    assert.equal(/Applied to/.test(staleToast), false, 'a rejected apply never shows the success message');
    const protectedAfter = await bulk.evaluate(async b => {
        await wihero.library.flush();
        return { filters: [0, 1].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), unsaved: wihero.library.unsaved(b) };
    }, BOOK);
    assert.deepEqual(protectedAfter.filters, protectedBefore, 'working book keeps both selected filters unchanged');
    assert.equal(protectedAfter.unsaved, false, 'nothing new is left pending after the rejected apply');
    assert.equal(await bulk.locator('#wihero-editor .view.bulk button', { hasText: 'Apply to 2 entries' }).isDisabled(), true,
        'the unsafe draft was discarded');
    await bulk.close();
    ok('a stale bulk draft is rechecked at Apply, rejected with an explanation, and cannot erase protected fields');

    // The phone's bulk editor validates the latest entries too, even though it applies each chosen option directly.
    const stalePhone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    stalePhone.on('pageerror', e => errors.push(`stale-phone: ${e.message}`));
    await routeSanitize(stalePhone);
    await stalePhone.goto(`${BASE}?reset&filter=v2&saves`);
    await stalePhone.waitForFunction(() => window.wihero);
    await stalePhone.evaluate(async b => {
        wihero.library.change(b, d => {
            d.entries[0].characterFilter = [{ type: 'character', name: 'Seraphina', state: 'oneOf' }];
            d.entries[1].characterFilter = [{ type: 'character', name: 'Seraphina', state: 'required' }];
        });
        await wihero.library.flush();
        wihero.app.openBook(b);
        const S = wihero.app.state;
        S.mode = 'normal';
        S.select = new Set([0, 1]);
        wihero.app.refresh();
    }, BOOK);
    await stalePhone.locator('#wihero-editor .selbar button', { hasText: 'Edit…' }).click();
    await stalePhone.locator('#wihero-editor .sheet .opt').filter({ has: stalePhone.locator('.lab', { hasText: /^Characters$/ }) }).click();
    await stalePhone.locator('#wihero-editor .sheet .opt').filter({ has: stalePhone.locator('.lab', { hasText: /^Any character$/ }) }).waitFor();
    await stalePhone.evaluate(async b => {
        wihero.library.change(b, d => { d.entries[0].characterFilter[0].note = 'preserve me'; });
        await wihero.library.flush();
        wihero.app.refresh();
    }, BOOK);
    await stalePhone.locator('#wihero-editor .sheet .opt').filter({ has: stalePhone.locator('.lab', { hasText: /^Any character$/ }) }).click();
    await stalePhone.waitForFunction(() => document.querySelector('#wihero-editor').shadowRoot.querySelector('.toast')?.textContent?.startsWith('Not applied:'));
    assert.match(await stalePhone.locator('#wihero-editor .toast').textContent(), /Not applied: A selected entry has extra filter fields that would be lost\./);
    const phoneAfter = await stalePhone.evaluate(b => [0, 1].map(u => structuredClone(wihero.library.peek(b).entries[u].characterFilter)), BOOK);
    assert.deepEqual(phoneAfter, protectedBefore, 'the phone bulk edit leaves the protected filters unchanged');
    await stalePhone.close();
    ok('the phone bulk editor rejects a stale option against the latest protected data');

    const legacy = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    legacy.on('pageerror', e => errors.push(`legacy: ${e.message}`));
    await routeSanitize(legacy);
    await legacy.goto(`${BASE}?reset&saves`);
    await legacy.waitForFunction(() => window.wihero);
    await legacy.evaluate(async ([b, old, modern]) => {
        wihero.library.change(b, d => {
            d.entries[0].characterFilter = structuredClone(old);
            d.entries[1].characterFilter = structuredClone(modern);
        });
        await wihero.library.flush();
    }, [BOOK, LEGACY, [{ type: 'character', name: 'Seraphina', state: 'oneOf' }, { type: 'persona', name: 'player.png', state: 'required' }]]);
    await openEntry(legacy, 0);
    assert.equal(await summary(legacy), 'Only Seraphina, #Fantasy');
    await openCharacters(legacy);
    assert.equal(await opt(legacy, 'Personas').count(), 0, 'legacy editor has no persona section');
    await opt(legacy, 'All but the ones picked').click();
    await legacy.keyboard.press('Escape');
    assert.deepEqual(await storedFilter(legacy, BOOK, 0), { isExclude: true, names: ['Seraphina'], tags: ['tag-fantasy'] });
    await openEntry(legacy, 1);
    assert.equal(await summary(legacy), 'Only Seraphina; Requires persona Player');
    const modernBefore = JSON.stringify(await storedFilter(legacy, BOOK, 1));
    await openCharacters(legacy);
    assert.match(await legacy.locator('#wihero-editor .sheet .dynhelp').textContent(), /newer SillyTavern filter/);
    assert.equal(await opt(legacy, 'Any character').count(), 0);
    await legacy.keyboard.press('Escape');
    assert.equal(JSON.stringify(await storedFilter(legacy, BOOK, 1)), modernBefore, 'legacy host leaves modern filters untouched');
    await legacy.evaluate(async b => {
        wihero.app.openBook(b);
        const S = wihero.app.state;
        S.mode = 'normal';
        S.select = new Set([0, 1]);
        wihero.app.refresh();
    }, BOOK);
    await legacy.locator('#wihero-editor .selbar').waitFor();
    await legacy.locator('#wihero-editor .selbar button', { hasText: 'Edit…' }).click();
    const legacyBulkChars = legacy.locator('#wihero-editor .sheet .opt').filter({ has: legacy.locator('.lab', { hasText: /^Characters$/ }) });
    assert.equal(await legacyBulkChars.isDisabled(), true, 'legacy bulk edit disables Characters when a modern entry is selected');
    assert.match(await legacyBulkChars.locator('small').textContent(), /newer SillyTavern filter/);
    await legacy.keyboard.press('Escape');
    assert.deepEqual(await storedFilter(legacy, BOOK, 0), { isExclude: true, names: ['Seraphina'], tags: ['tag-fantasy'] });
    assert.equal(JSON.stringify(await storedFilter(legacy, BOOK, 1)), modernBefore, 'the mixed bulk sheet did not flatten the modern entry');
    ok('legacy host keeps the simple object editor, never flattens modern filters, and blocks unsafe bulk edits');

    assert.deepEqual(errors, []);
    console.log(`\n${step} passed`);
} finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
}
