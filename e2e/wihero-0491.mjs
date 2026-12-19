// 0.49.1 browser-harness checks (synthetic localhost only, no SillyTavern):
// wide touch grips/drag, Hero Export book, Home Current chat section (phone/desktop), open linked character,
// link badges, book-page Links sheet/picker/promote/confirm, the simple Off note, and the phone Global label.
// Run: CHROMIUM=/path/to/chrome node e2e/wihero-0491.mjs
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
const $ = (page, sel) => page.locator(`#wihero-editor ${sel}`);
const R = 'document.querySelector("#wihero-editor").shadowRoot';
const centre = async loc => { const b = await loc.boundingBox(); assert.ok(b, 'element has a box'); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

const HARNESS_CTX = `const __wiheroCtxExtra = { chatId: null, getCurrentChatId: () => __wiheroCtxExtra.chatId, characterId: undefined, groupId: null, chatMetadata: {}, selectCharacterById: null, getThumbnailUrl: null };
const ctx = () => (perf
    ? { chat: perfChatLog, characters: [], getTokenCountAsync: countTokens, ...__wiheroCtxExtra }
    : { chat: [], characters: HARNESS_CHARACTERS, getTokenCountAsync: null, ...__wiheroCtxExtra });
globalThis.__wiheroCtxExtra = __wiheroCtxExtra;
globalThis.__wiheroHarnessCharacters = HARNESS_CHARACTERS;`;
const HARNESS_OLD_CTX = `const ctx = () => (perf
    ? { chat: perfChatLog, characters: [], getTokenCountAsync: countTokens }
    : { chat: [], characters: HARNESS_CHARACTERS, getTokenCountAsync: null });`;

async function open(viewport, opts = {}) {
    const context = await browser.newContext({ viewport, ...opts });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', e => errors.push(`${viewport.width}x${viewport.height}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(`${viewport.width}x${viewport.height}: ${m.text().slice(0, 300)}`); });
    await page.route('**/e2e/desktop/harness.js', async route => {
        const res = await route.fetch();
        let body = await res.text();
        assert.ok(body.includes(HARNESS_OLD_CTX), 'harness context block found for fixture injection');
        body = body.replace(HARNESS_OLD_CTX, HARNESS_CTX);
        const headers = { ...res.headers(), 'content-type': 'text/javascript' };
        delete headers['content-length'];
        await route.fulfill({ status: res.status(), headers, body });
    });
    await page.goto(`${BASE}?reset`);
    await page.locator('#wihero-editor .tab').first().waitFor();
    return page;
}

async function toHero(page, book = 'WIHero-Sample') {
    await page.evaluate(b => { const S = wihero.app.state; S.mode = 'hero'; S.hero.book = b; S.hero.active = 'canvas'; wihero.app.refresh(); }, book);
    await $(page, '.vp .card').first().waitFor();
    await page.waitForTimeout(250);
}
async function toHome(page) {
    await page.evaluate(() => {
        const S = wihero.app.state;
        S.mode = 'normal';
        S.active = S.tabs[0].id;
        S.tabs[0].history = [{ type: 'home' }];
        wihero.app.refresh();
    });
    await $(page, '.view').first().waitFor();
    await page.waitForTimeout(150);
}
async function liveCam(page, book = 'WIHero-Sample') {
    return page.evaluate(([R, b]) => {
        const t = eval(R).querySelector('.world').style.transform;
        const m = t.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/);
        return { x: +m[1], y: +m[2], zoom: +m[3] };
    }, [R, book]);
}
async function emptyAt(page, from = 0.1, to = 0.9) {
    const b = await $(page, '.vp').boundingBox();
    return page.evaluate(([R, b, from, to]) => {
        const root = eval(R);
        const free = (x, y) => { for (let dx = -12; dx <= 12; dx += 6) for (let dy = -12; dy <= 12; dy += 6) { const n = root.elementFromPoint(x + dx, y + dy); if (!(n?.classList.contains('vp') || n?.classList.contains('world'))) return false; } return true; };
        for (let y = b.y + b.height * from; y < b.y + b.height * to; y += 15) for (let x = b.x + b.width * from; x < b.x + b.width * to; x += 19) if (free(x, y)) return { x, y };
        return null;
    }, [R, b, from, to]);
}
async function touch(page) {
    const session = await page.context().newCDPSession(page);
    let down = new Map();
    return async points => {
        const pts = points.map(([x, y, id], i) => ({ x, y, id: id ?? i }));
        const now = new Map(pts.map(p => [p.id, p]));
        const lifted = [...down.values()].filter(p => !now.has(p.id));
        if (lifted.length) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        if (pts.length) {
            const moved = pts.some(p => down.has(p.id) && (down.get(p.id).x !== p.x || down.get(p.id).y !== p.y));
            const fresh = pts.some(p => !down.has(p.id));
            if (fresh) await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
            else if (moved || !lifted.length) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts });
        }
        down = now;
    };
}

async function installLinksFixture(page) {
    await page.evaluate(() => {
        const lib = wihero.library;
        const ex = window.__wiheroCtxExtra;
        const chars = window.__wiheroHarnessCharacters;
        chars[0].name = 'Seraphina'; chars[0].avatar = 'Seraphina.png'; chars[0].data.extensions = { world: 'WIHero-Sample' };
        chars[1].name = 'Bob'; chars[1].avatar = 'Bob.png'; chars[1].data.extensions = { world: 'Witch Hunt' };
        ex.chatId = 'chat-1'; ex.characterId = 0; ex.groupId = null; ex.chatMetadata = { world_info: 'Harbor Town' };
        ex.getThumbnailUrl = () => 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
        const state = window.__fixture = {
            lore: [{ name: 'Seraphina', extraBooks: ['Moonlit Keep'] }, { name: 'Bob', extraBooks: [] }],
            calls: { unlink: [], linkChat: [], setCharacterMain: [], addCharacterExtra: [], select: [] },
            fail: null,
        };
        const fileOf = a => String(a ?? '').replace(/\.[^/.]+$/, '');
        const findChar = avatar => chars.find(c => c.avatar === avatar);
        lib.links = name => {
            const out = [];
            for (const c of chars) if ((c.data?.extensions?.world ?? '') === name) out.push({ kind: 'char', name: c.name, avatar: c.avatar });
            for (const l of state.lore) for (const book of new Set(l.extraBooks ?? [])) {
                if (book !== name) continue;
                if (out.some(o => o.avatar && fileOf(o.avatar) === l.name)) continue;
                const c = chars.find(x => fileOf(x.avatar) === l.name);
                out.push({ kind: 'aux', name: c?.name ?? l.name, file: l.name });
            }
            if (ex.chatMetadata?.world_info === name) out.push({ kind: 'chat', name: 'This chat' });
            return out;
        };
        lib.chatOpen = () => !!ex.chatId;
        lib.chatBook = () => ex.chatMetadata?.world_info ?? null;
        lib.invalidateLinks = () => {};
        lib.flush = async () => { if (state.fail === 'flush') throw new Error('disk full'); };
        lib.unlink = async (name, link) => {
            if (state.fail === 'unlink') throw new Error('unlink failed');
            state.calls.unlink.push([name, link]);
            if (link.kind === 'chat') delete ex.chatMetadata.world_info;
            else if (link.kind === 'aux') {
                const l = state.lore.find(x => x.name === link.file);
                if (l) l.extraBooks = (l.extraBooks ?? []).filter(b => b !== name);
            } else if (link.kind === 'char') {
                const c = findChar(link.avatar);
                if (c) c.data.extensions.world = '';
            }
        };
        lib.linkChat = async name => {
            if (state.fail === 'linkChat') throw new Error('chat link failed');
            state.calls.linkChat.push(name);
            ex.chatMetadata.world_info = name;
        };
        lib.addCharacterExtra = async (name, avatar) => {
            if (state.fail === 'add') throw new Error('extra failed');
            state.calls.addCharacterExtra.push([name, avatar]);
            const c = findChar(avatar); if (!c) throw new Error('no char');
            if ((c.data?.extensions?.world ?? '') === name) return { changed: false, role: 'main' };
            const l = state.lore.find(x => x.name === fileOf(avatar));
            if (l.extraBooks.includes(name)) return { changed: false, role: 'extra' };
            l.extraBooks = [...l.extraBooks, name];
            return { changed: true, role: 'extra' };
        };
        lib.setCharacterMain = async (name, avatar, opts = {}) => {
            if (state.fail === 'main') throw new Error('main failed');
            state.calls.setCharacterMain.push([name, avatar, opts]);
            const c = findChar(avatar); if (!c) throw new Error('no char');
            const old = c.data?.extensions?.world ?? '';
            if (old === name) return { changed: false, previous: old, kept: false };
            const l = state.lore.find(x => x.name === fileOf(avatar));
            const set = new Set(l.extraBooks ?? []);
            set.delete(name);
            if (opts.keepPrevious !== false && old) set.add(old);
            if (opts.keepPrevious === false && old) set.delete(old);
            c.data.extensions.world = name;
            l.extraBooks = [...set];
            return { changed: true, previous: old, kept: opts.keepPrevious !== false && !!old };
        };
        ex.selectCharacterById = async (id, opts) => {
            state.calls.select.push([id, opts]);
            ex.characterId = id;
        };
    });
    await page.evaluate(() => wihero.app.refresh());
}

try {
    // ── 2. Wide touch tablet: six-dot grips, touch drag, pan elsewhere, rotation; mouse desktop intact ──
    const tablet = await open({ width: 1180, height: 820 }, { hasTouch: true });
    await toHero(tablet);
    const grip = $(tablet, '.vp .card:not(.greet):not(.moment) .grip:not(.gicon)').first();
    await grip.waitFor();
    const gripStyle = await grip.evaluate(n => {
        const cs = getComputedStyle(n);
        return { display: cs.display, pointer: cs.pointerEvents, dots: [...n.querySelectorAll('i')].map(i => getComputedStyle(i).display) };
    });
    assert.equal(gripStyle.display, 'grid', 'wide touch screen shows the six-dot grip grid');
    assert.notEqual(gripStyle.pointer, 'none', 'touch can hit the grip');
    assert.deepEqual(gripStyle.dots, ['block', 'block', 'block', 'block', 'block', 'block']);
    const T = await touch(tablet);
    const id = await grip.evaluate(n => n.dataset.grip);
    const p0 = await tablet.evaluate(([b, id]) => ({ ...wihero.settings.books[b].canvas.cards[id] }), ['WIHero-Sample', id]);
    const g = await centre(grip);
    await T([[g.x, g.y]]);
    for (let i = 1; i <= 5; i++) await T([[g.x + i * 8, g.y + i * 5]]);
    await T([]);
    await tablet.waitForTimeout(250);
    const p1 = await tablet.evaluate(([b, id]) => ({ ...wihero.settings.books[b].canvas.cards[id] }), ['WIHero-Sample', id]);
    assert.ok(p1.x !== p0.x || p1.y !== p0.y, 'touch drag moved the card by its grip');
    // One finger on the card body (away from the grip) pans the canvas, not the card.
    const bodyBox = await $(tablet, '.vp .card:not(.greet):not(.moment) .t').first().boundingBox();
    const e0 = { x: bodyBox.x + bodyBox.width - 4, y: bodyBox.y + bodyBox.height / 2 };
    const cam0 = await liveCam(tablet);
    const posBeforePan = await tablet.evaluate(([b, id]) => ({ ...wihero.settings.books[b].canvas.cards[id] }), ['WIHero-Sample', id]);
    await T([[e0.x, e0.y]]);
    for (let i = 1; i <= 5; i++) await T([[e0.x + i * 10, e0.y + i * 4]]);
    await T([]);
    await tablet.waitForTimeout(200);
    const cam1 = await liveCam(tablet);
    assert.ok(Math.abs(cam1.x - cam0.x - 50) < 4 && Math.abs(cam1.y - cam0.y - 20) < 4, 'one finger elsewhere still pans');
    assert.deepEqual(await tablet.evaluate(([b, id]) => ({ ...wihero.settings.books[b].canvas.cards[id] }), ['WIHero-Sample', id]), posBeforePan, 'panning did not move the card');
    // Rotation away and back keeps the grip touchable.
    await tablet.setViewportSize({ width: 820, height: 1180 });
    await tablet.waitForTimeout(250);
    await tablet.setViewportSize({ width: 1180, height: 820 });
    await tablet.waitForTimeout(250);
    const rotated = await $(tablet, '.vp .card:not(.greet):not(.moment) .grip:not(.gicon)').first().evaluate(n => ({ display: getComputedStyle(n).display, pointer: getComputedStyle(n).pointerEvents, dots: [...n.querySelectorAll('i')].map(i => getComputedStyle(i).display) }));
    assert.equal(rotated.display, 'grid');
    assert.notEqual(rotated.pointer, 'none');
    assert.deepEqual(rotated.dots, Array(6).fill('block'));
    ok('wide touch tablet: six-dot grips, grip drag, pan elsewhere, rotation');

    const mouseDesk = await open({ width: 1180, height: 820 });
    await toHero(mouseDesk);
    const stripe = await $(mouseDesk, '.vp .card:not(.greet):not(.moment) .grip:not(.gicon)').first().evaluate(n => ({ touch: document.querySelector('#wihero-editor').shadowRoot.querySelector('.wih').hasAttribute('data-touch'), display: getComputedStyle(n).display, pointer: getComputedStyle(n).pointerEvents, dots: [...n.querySelectorAll('i')].map(i => getComputedStyle(i).display) }));
    assert.equal(stripe.touch, false, 'mouse-only desktop is not marked touch');
    assert.equal(stripe.display, 'block', 'mouse desktop keeps its stripe grip');
    assert.equal(stripe.pointer, 'none');
    assert.deepEqual(stripe.dots, ['none', 'none', 'none', 'none', 'none', 'none']);
    ok('mouse-only wide desktop keeps its stripe grip');
    await tablet.close();
    await mouseDesk.close();

    // ── 3. Hero book menu Export book, phone + desktop, errors respected ──
    const heroDesk = await open({ width: 1366, height: 768 });
    await toHero(heroDesk);
    await heroDesk.evaluate(() => {
        window.__exports = [];
        const lib = wihero.library;
        lib.exportBook = async name => { window.__exports.push(name); return true; };
    });
    await $(heroDesk, '.panelmore').click();
    const exportRow = $(heroDesk, '.sheet .opt').filter({ hasText: 'Export book' }).first();
    await exportRow.waitFor();
    await exportRow.click();
    await heroDesk.waitForTimeout(100);
    assert.deepEqual(await heroDesk.evaluate(() => window.__exports), ['WIHero-Sample'], 'desktop Hero export used exportBook for the current book');
    await $(heroDesk, '.toast.show').filter({ hasText: 'WIHero-Sample.json exported' }).waitFor();
    await heroDesk.waitForTimeout(2400);
    // Failed export does not claim success.
    await heroDesk.evaluate(() => { wihero.library.exportBook = async () => false; });
    await $(heroDesk, '.panelmore').click();
    await $(heroDesk, '.sheet .opt').filter({ hasText: 'Export book' }).first().click();
    await heroDesk.waitForTimeout(100);
    assert.equal(await $(heroDesk, '.toast.show').filter({ hasText: 'WIHero-Sample.json exported' }).count(), 0, 'no success toast for a failed export');
    // Thrown export is reported.
    await heroDesk.evaluate(() => { wihero.library.exportBook = async () => { throw new Error('disk full'); }; });
    await $(heroDesk, '.panelmore').click();
    await $(heroDesk, '.sheet .opt').filter({ hasText: 'Export book' }).first().click();
    await $(heroDesk, '.toast').filter({ hasText: 'Could not export WIHero-Sample' }).waitFor();
    ok('desktop Hero Export book uses exportBook, respects false and thrown errors');

    const heroPhone = await open({ width: 390, height: 844 });
    await toHero(heroPhone);
    await heroPhone.evaluate(() => {
        window.__exports = [];
        wihero.library.exportBook = async name => { window.__exports.push(name); return undefined; };
    });
    await $(heroPhone, '.panelBtn').click();
    await heroPhone.waitForTimeout(250);
    await $(heroPhone, '.bookrow button[aria-label="Book actions"]').click();
    const phoneExport = $(heroPhone, '.sheet .opt').filter({ hasText: 'Export book' }).first();
    await phoneExport.waitFor();
    await phoneExport.click();
    await heroPhone.waitForTimeout(100);
    assert.deepEqual(await heroPhone.evaluate(() => window.__exports), ['WIHero-Sample'], 'phone Hero export used exportBook for the current book');
    ok('phone Hero Export book uses exportBook for the current book');
    await heroDesk.close();
    await heroPhone.close();

    // ── 4/6/9. Phone Home Current chat, link badge shape, and phone Global label ──
    const phone = await open({ width: 390, height: 844 });
    await installLinksFixture(phone);
    // Add an unrelated global book; it must not enter the Current chat shortcuts.
    await phone.evaluate(() => wihero.library.setGlobal('Sky Ruins', true));
    await toHome(phone);
    const chatHead = $(phone, '.section.chathead');
    await chatHead.waitFor();
    assert.match(await chatHead.textContent(), /Current chat/);
    const shortRows = $(phone, '.view .item.shortcut');
    assert.equal(await shortRows.count(), 3, 'current chat shortcuts: main, extra, chat book');
    assert.deepEqual(await shortRows.locator('.t').allTextContents(), ['WIHero-Sample', 'Moonlit Keep', 'Harbor Town']);
    assert.equal(await shortRows.filter({ hasText: 'WIHero-Sample' }).locator('.badge.role-main').textContent(), 'Main');
    assert.equal(await shortRows.filter({ hasText: 'Moonlit Keep' }).locator('.badge.role-extra').textContent(), 'Extra');
    assert.equal(await shortRows.filter({ hasText: 'Harbor Town' }).locator('.badge.role-chat').textContent(), 'Chat');
    assert.ok(!(await $(phone, '.view').textContent()).includes('Sky Ruins') || await $(phone, '.view .item.shortcut').filter({ hasText: 'Sky Ruins' }).count() === 0, 'unrelated global is not a shortcut');
    assert.equal(await $(phone, '.view .item.shortcut').filter({ hasText: 'Sky Ruins' }).count(), 0);
    // Keys are unique across shortcuts and regular rows; folders/regular library remain.
    const keys = await phone.evaluate(R => [...eval(R).querySelectorAll('.view [data-key]')].map(n => n.dataset.key), R);
    assert.equal(new Set(keys).size, keys.length, 'no duplicate keyed nodes on Home');
    assert.equal(await $(phone, '.view .item:not(.shortcut)').filter({ hasText: 'WIHero-Sample' }).count(), 1, 'regular library still has the book');
    assert.ok(await $(phone, '.section:not(.chathead)').filter({ hasText: 'Campaigns' }).count() >= 1, 'book folders stay');
    // Selection counts the book once even though it appears as shortcut and regular row.
    await $(phone, 'button[aria-label="Select"]').click();
    await shortRows.filter({ hasText: 'WIHero-Sample' }).click();
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.selhead .cnt').textContent(), '1 selected');
    await $(phone, '.selhead button[aria-label="Leave selection"]').click();
    // Collapse and expand.
    await chatHead.locator('button').click();
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.view .item.shortcut').count(), 0, 'Current chat collapses');
    await $(phone, '.section.chathead button').click();
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.view .item.shortcut').count(), 3);
    // Tiles view matches the current view choice.
    await phone.evaluate(() => { wihero.settings.homeView = 'tiles'; wihero.app.refresh(); });
    await $(phone, '.ptile.shortcut').first().waitFor();
    assert.equal(await $(phone, '.ptile.shortcut').count(), 3);
    assert.equal(await $(phone, '.ptile.shortcut').filter({ hasText: 'Moonlit Keep' }).locator('.badge.role-extra').textContent(), 'Extra');
    // Chat change removes stale shortcuts; group chat infers no character; no chat hides section.
    await phone.evaluate(() => { window.__wiheroCtxExtra.chatMetadata.world_info = 'Sky Ruins'; wihero.app.refresh(); });
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.ptile.shortcut').count(), 3);
    assert.equal(await $(phone, '.ptile.shortcut').filter({ hasText: 'Sky Ruins' }).locator('.badge.role-chat').count(), 1);
    assert.equal(await $(phone, '.ptile.shortcut').filter({ hasText: 'Harbor Town' }).count(), 0, 'old chat book is gone');
    await phone.evaluate(() => { window.__wiheroCtxExtra.groupId = 'group-1'; wihero.app.refresh(); });
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.ptile.shortcut').count(), 1, 'group chat has only the chat book');
    await phone.evaluate(() => { window.__wiheroCtxExtra.groupId = null; window.__wiheroCtxExtra.chatId = null; wihero.app.refresh(); });
    await phone.waitForTimeout(80);
    assert.equal(await $(phone, '.section.chathead').count(), 0, 'no chat hides the Current chat section');
    ok('phone Home: current-chat shortcuts, roles, dedupe keys, selection, collapse, tiles, chat change, group exclusion');

    // 6. Phone link badge: chain and +N stay visible; only the name ellipsizes.
    await phone.evaluate(() => {
        wihero.settings.homeView = 'list';
        wihero.library.links = name => name === 'Old Notes'
            ? [{ kind: 'char', name: 'A very long character name that should shorten cleanly', avatar: 'Seraphina.png' }, { kind: 'aux', name: 'Second', file: 'Bob' }, { kind: 'chat', name: 'This chat' }]
            : [];
    });
    await phone.evaluate(() => wihero.app.refresh());
    await phone.waitForTimeout(100);
    const oldRow = $(phone, '.view .item[data-book="Old Notes"]:not(.shortcut)');
    const oldBadge = oldRow.locator('.badge.l');
    await oldBadge.waitFor();
    assert.match((await oldBadge.textContent()).trim(), /^A very long character name.* \+2$/);
    assert.equal(await oldBadge.locator(':scope > svg.i').count(), 1);
    assert.equal(await oldBadge.locator(':scope > .link-count').textContent(), ' +2');
    const badgeStyle = await oldBadge.evaluate(n => {
        const nm = n.querySelector(':scope > .nm');
        const more = n.querySelector(':scope > .link-count');
        const svg = n.querySelector(':scope > svg.i');
        const cs = getComputedStyle(n);
        return {
            maxWidth: cs.maxWidth,
            nmOverflow: getComputedStyle(nm).overflow, nmEllipsis: getComputedStyle(nm).textOverflow,
            moreDisplay: getComputedStyle(more).display, moreWidth: more.getBoundingClientRect().width, svgWidth: svg.getBoundingClientRect().width,
            rowHeight: n.closest('.item').getBoundingClientRect().height,
        };
    });
    assert.notEqual(badgeStyle.maxWidth, '170px');
    assert.equal(badgeStyle.nmOverflow, 'hidden');
    assert.equal(badgeStyle.nmEllipsis, 'ellipsis');
    assert.notEqual(badgeStyle.moreDisplay, 'none');
    assert.ok(badgeStyle.moreWidth > 5 && badgeStyle.svgWidth > 5, 'chain and +N have room');
    assert.ok(badgeStyle.rowHeight <= 64, 'phone row height stays usable');
    // Tiles too.
    await phone.evaluate(() => { wihero.settings.homeView = 'tiles'; wihero.app.refresh(); });
    const oldTile = $(phone, '.view .ptile[data-book="Old Notes"]:not(.shortcut)');
    await oldTile.waitFor();
    const tileBadge = oldTile.locator('.badge.l');
    assert.equal(await tileBadge.locator(':scope > .link-count').textContent(), ' +2');
    const tileHeight = await oldTile.evaluate(n => n.getBoundingClientRect().height);
    assert.ok(tileHeight <= 135, 'phone tile height stays close to its current size');
    ok('phone Home link badge: clean name ellipsis, chain and +N always visible, sizes kept');

    // 9. Phone book page Global / Not global label and usable counts.
    await phone.evaluate(() => wihero.app.openBook('Moonlit Keep'));
    await $(phone, '.bkchips').waitFor();
    const globalChip = $(phone, '.bkchips .chip2').first();
    const size = $(phone, '.bkchips .bksize');
    await phone.waitForTimeout(100);
    assert.equal(await globalChip.textContent(), 'Not global', 'phone starts Not global');
    assert.match(await size.textContent(), /\d+ entries · .*tokens/);
    const sizeStyle = await size.evaluate(n => getComputedStyle(n).whiteSpace);
    assert.equal(sizeStyle, 'nowrap', 'count line stays whole');
    await globalChip.click();
    await phone.waitForTimeout(100);
    assert.equal(await $(phone, '.bkchips .chip2').first().textContent(), 'Global');
    assert.equal(await $(phone, '.bkchips .chip2').first().getAttribute('aria-pressed'), 'true');
    assert.match(await size.textContent(), /\d+ entries · .*tokens/);
    await $(phone, '.bkchips .chip2').first().click();
    await phone.waitForTimeout(100);
    assert.equal(await $(phone, '.bkchips .chip2').first().textContent(), 'Not global');
    ok('phone Global toggle: Not global / Global label, counts remain usable');
    await phone.close();

    // ── 8. Off note: simple text, no duplicate actions; Home Off badge remains ──
    const offPage = await open({ width: 390, height: 844 });
    await offPage.evaluate(() => wihero.app.openBook('Moonlit Keep'));
    await $(offPage, '.offhint').waitFor();
    assert.equal((await $(offPage, '.offhint').textContent()).trim(), 'Nothing uses this one.');
    assert.equal(await $(offPage, '.offhint button').count(), 0, 'Off note has no duplicate actions');
    await toHome(offPage);
    assert.equal(await $(offPage, '.view .item[data-book="Moonlit Keep"] .badge.o').textContent(), 'Off', 'Home Off badge remains');
    ok('book page Off note is only "Nothing uses this one."; Home Off badge kept');
    await offPage.close();

    // ── 4/5/6/7. Desktop + phone link fixture: Home desktop, character menus, badges, Links sheet ──
    const desk = await open({ width: 1366, height: 768 });
    await installLinksFixture(desk);
    await desk.evaluate(() => wihero.library.setGlobal('Sky Ruins', true));
    await toHome(desk);
    await $(desk, '.dfolder.chatfold').waitFor();
    assert.match(await $(desk, '.dfolder.chatfold').textContent(), /Current chat/);
    const deskShortTiles = $(desk, '.tile.shortcut');
    assert.equal(await deskShortTiles.count(), 3, 'desktop tiles Current chat matches tile view');
    assert.deepEqual(await deskShortTiles.locator('.tt b').allTextContents(), ['WIHero-Sample', 'Moonlit Keep', 'Harbor Town']);
    assert.equal(await deskShortTiles.filter({ hasText: 'Moonlit Keep' }).locator('.badge.role-extra').textContent(), 'Extra');
    // Collapse/expand and list view.
    await $(desk, '.dfolder.chatfold').click();
    await desk.waitForTimeout(80);
    assert.equal(await $(desk, '.tile.shortcut').count(), 0);
    await $(desk, '.dfolder.chatfold').click();
    await desk.waitForTimeout(80);
    assert.equal(await $(desk, '.tile.shortcut').count(), 3);
    await $(desk, '.dseg button[title=List]').click();
    await desk.waitForTimeout(100);
    const deskShortRows = $(desk, '.drow.dbook.shortcut');
    assert.equal(await deskShortRows.count(), 3, 'desktop list view has Current chat shortcut rows');
    assert.equal(await deskShortRows.filter({ hasText: 'Harbor Town' }).locator('.badge.role-chat').textContent(), 'Chat');
    // Regular folders/books stay, selection counts once.
    assert.ok(await $(desk, '.dfolder:not(.chatfold)').count() >= 1, 'folders preserved on desktop');
    await $(desk, '.drow.dbook.shortcut').first().focus();
    await desk.keyboard.press('Space');
    await desk.waitForTimeout(80);
    assert.equal(await $(desk, '.dhead .cnt').textContent(), '1 selected');
    await $(desk, '.dhead.selbar2 .iconbtn').click();
    // Desktop link badge uses width and ellipsizes only the name.
    await desk.evaluate(() => {
        wihero.library.links = name => name === 'Old Notes'
            ? [{ kind: 'char', name: 'A very long character name that should shorten cleanly', avatar: 'Seraphina.png' }, { kind: 'aux', name: 'Second', file: 'Bob' }, { kind: 'chat', name: 'This chat' }]
            : [];
        wihero.app.refresh();
    });
    await desk.waitForTimeout(100);
    const deskBadge = $(desk, '.drow.dbook[data-book="Old Notes"] .badge.l');
    await deskBadge.waitFor();
    const deskBadgeInfo = await deskBadge.evaluate(n => {
        const cs = getComputedStyle(n); const nm = n.querySelector(':scope > .nm');
        return { maxWidth: cs.maxWidth, nmOverflow: getComputedStyle(nm).overflow, nmTextOverflow: getComputedStyle(nm).textOverflow, nmClipped: nm.scrollWidth > nm.clientWidth, width: n.getBoundingClientRect().width, more: n.querySelector(':scope > .link-count').textContent, chain: !!n.querySelector(':scope > svg.i') };
    });
    assert.notEqual(deskBadgeInfo.maxWidth, '170px');
    assert.equal(deskBadgeInfo.nmOverflow, 'hidden');
    assert.equal(deskBadgeInfo.nmTextOverflow, 'ellipsis');
    assert.equal(deskBadgeInfo.more, ' +2');
    assert.ok(deskBadgeInfo.chain);
    ok('desktop Home: Current chat in tiles/list, collapse, selection, folders, badge ellipsis');

    // Restore real links fixture for character-menu/Links sheet flows.
    await installLinksFixture(desk);
    await desk.evaluate(() => { wihero.settings.desk.homeView = 'tiles'; wihero.app.refresh(); });
    // First item in book three-dot menus: one linked character = Open <name>, multiple = picker with portraits/badges.
    await toHome(desk);
    await $(desk, '.tile[data-book="Old Notes"]').click({ button: 'right' });
    await $(desk, '.sheet.pop').waitFor();
    assert.equal(await $(desk, '.sheet.pop .opt').filter({ hasText: /^Open (character|Bob|Seraphina)/ }).count(), 0);
    await desk.keyboard.press('Escape');
    await $(desk, '.tile[data-book="Witch Hunt"]').click({ button: 'right' });
    const menuOne = $(desk, '.sheet.pop').last();
    await menuOne.waitFor();
    const firstOne = menuOne.locator('.opt').first();
    assert.match(await firstOne.textContent(), /^Open Bob/);
    assert.equal(await firstOne.locator('.badge.role-main').count(), 1, 'single open row shows a noninteractive role badge');
    assert.equal(await firstOne.locator('.badge.role-main').evaluate(n => n.tagName), 'SPAN');
    await desk.keyboard.press('Escape');
    // Bob also gets Moonlit Keep as an extra, so that book has two linked characters.
    await desk.evaluate(() => { window.__fixture.lore.find(l => l.name === 'Bob').extraBooks = ['Moonlit Keep']; wihero.app.refresh(); });
    await desk.waitForTimeout(100);
    await $(desk, '.tile:not(.shortcut)[data-book="Moonlit Keep"]').click({ button: 'right' });
    const menuMany = $(desk, '.sheet.pop').last();
    await menuMany.waitFor();
    const firstMany = menuMany.locator('.opt').first();
    assert.match(await firstMany.textContent(), /^Open character…/);
    await firstMany.click();
    await $(desk, '.sheet .gopt').first().waitFor();
    const pickRows = $(desk, '.sheet .gopt');
    assert.equal(await pickRows.count(), 2, 'both linked characters offered');
    assert.equal(await pickRows.locator('.gav img').count(), 2, 'portraits when possible');
    assert.equal(await pickRows.first().locator('.badge.role-extra').evaluate(n => n.tagName), 'SPAN', 'role badges are noninteractive');
    // Current character (Seraphina) just returns to chat, no selectCharacterById call.
    await desk.evaluate(() => { window.__wiheroCtxExtra.characterId = 0; window.__fixture.calls.select.length = 0; });
    await pickRows.filter({ hasText: 'Seraphina' }).click();
    await desk.waitForTimeout(150);
    assert.equal(await desk.evaluate(() => window.__fixture.calls.select.length), 0, 'current character did not call selectCharacterById');
    assert.equal(await desk.evaluate(() => document.getElementById('wihero-editor').hidden), true, 'current character returns to chat');
    // Show again and test silent decline / error / success for Bob.
    await desk.evaluate(() => wihero.app.show());
    await desk.waitForTimeout(100);
    await desk.evaluate(() => { window.__wiheroCtxExtra.selectCharacterById = async (id, opts) => { window.__fixture.calls.select.push([id, opts]); }; window.__fixture.calls.select.length = 0; });
    await $(desk, '.tile[data-book="Witch Hunt"]').click({ button: 'right' });
    await $(desk, '.sheet .opt').filter({ hasText: 'Open Bob' }).click();
    await desk.waitForTimeout(150);
    assert.equal(await desk.evaluate(() => document.getElementById('wihero-editor').hidden), false, 'silent decline keeps WI Hero open');
    await $(desk, '.toast').filter({ hasText: 'Could not open Bob' }).waitFor();
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.select[0]), [1, { switchMenu: false }], 'called with fresh id and switchMenu false');
    // Thrown error stays open and reports.
    await desk.evaluate(() => { window.__wiheroCtxExtra.selectCharacterById = async () => { throw new Error('generation running'); }; });
    await $(desk, '.tile[data-book="Witch Hunt"]').click({ button: 'right' });
    await $(desk, '.sheet .opt').filter({ hasText: 'Open Bob' }).click();
    await desk.waitForTimeout(150);
    assert.equal(await desk.evaluate(() => document.getElementById('wihero-editor').hidden), false);
    await $(desk, '.toast').filter({ hasText: 'generation running' }).waitFor();
    // Flush failure preserves edits and keeps the editor open.
    await desk.evaluate(() => { window.__fixture.fail = 'flush'; window.__wiheroCtxExtra.selectCharacterById = async (id) => { window.__fixture.calls.select.push(['ok', id]); window.__wiheroCtxExtra.characterId = id; }; });
    await $(desk, '.tile[data-book="Witch Hunt"]').click({ button: 'right' });
    await $(desk, '.sheet .opt').filter({ hasText: 'Open Bob' }).click();
    await desk.waitForTimeout(150);
    assert.equal(await desk.evaluate(() => document.getElementById('wihero-editor').hidden), false, 'save failure keeps editor open');
    assert.equal(await desk.evaluate(() => window.__fixture.calls.select.some(x => x[0] === 'ok')), false, 'did not switch after save failure');
    await $(desk, '.toast').filter({ hasText: 'Could not save your edits' }).waitFor();
    // Success switches and verifies via fresh context, then closes WI Hero.
    await desk.evaluate(() => { window.__fixture.fail = null; window.__wiheroCtxExtra.selectCharacterById = async (id, opts) => { window.__fixture.calls.select.push([id, opts]); window.__wiheroCtxExtra.characterId = id; }; });
    await $(desk, '.tile[data-book="Witch Hunt"]').click({ button: 'right' });
    await $(desk, '.sheet .opt').filter({ hasText: 'Open Bob' }).click();
    await desk.waitForTimeout(200);
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.select.at(-1)), [1, { switchMenu: false }]);
    assert.equal(await desk.evaluate(() => window.__wiheroCtxExtra.characterId), 1);
    assert.equal(await desk.evaluate(() => document.getElementById('wihero-editor').hidden), true, 'verified switch closes WI Hero');
    ok('book menu Open <name>/picker with portraits and noninteractive badges; fresh switch/decline/error/pagehide-safe close');

    // ── 7. Shared links sheet: roles, unlink, chat warning, searchable picker, extra/promote/replace flows ──
    await desk.evaluate(() => { wihero.app.show(); wihero.app.openBook('Old Notes'); });
    await desk.waitForTimeout(150);
    // Open links chip.
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    await $(desk, '.sheet').filter({ hasText: 'Linked to' }).waitFor();
    assert.match(await $(desk, '.sheet').last().textContent(), /Not linked to any character or chat/);
    assert.ok(await $(desk, '.sheet .opt').filter({ hasText: 'Link to this chat' }).locator('small').filter({ hasText: 'Instead of Harbor Town' }).count(), 'chat replacement warning preserved');
    await $(desk, '.sheet .opt').filter({ hasText: 'Link to a character…' }).click();
    const search = $(desk, '.sheet .kin');
    await search.waitFor();
    await search.fill('ser');
    await desk.waitForTimeout(80);
    const pick = $(desk, '.sheet .gopt');
    assert.equal(await pick.count(), 1, 'picker is searchable');
    assert.ok((await pick.first().textContent()).includes('Main book: WIHero-Sample'));
    await pick.first().click();
    const choose = $(desk, '.sheet').filter({ hasText: 'Add as extra book' }).last();
    await choose.waitFor();
    const opts = await choose.locator('.opt .lab').allTextContents();
    assert.deepEqual(opts, ['Add as extra book', 'Replace main book…', 'Cancel'], 'different main offers extra first, replace and cancel');
    await choose.locator('.opt').filter({ hasText: 'Cancel' }).click();
    await desk.waitForTimeout(80);
    assert.equal(await desk.evaluate(() => window.__fixture.calls.addCharacterExtra.length), 0, 'Cancel does nothing');
    // Choose again and Add as extra.
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Link to a character…' }).click();
    await $(desk, '.sheet .gopt').filter({ hasText: 'Seraphina' }).click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Add as extra book' }).click();
    await desk.waitForTimeout(150);
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.addCharacterExtra), [['Old Notes', 'Seraphina.png']]);
    // Reopen sheet: listed with Extra role + Unlink; then link to chat and unlink.
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    const listed = $(desk, '.sheet .opt').filter({ hasText: 'Seraphina' });
    await listed.waitFor();
    assert.equal(await listed.locator('.badge.role-extra').textContent(), 'Extra');
    assert.equal(await listed.locator('.val').textContent(), 'Unlink');
    await $(desk, '.sheet .opt').filter({ hasText: 'Link to this chat' }).click();
    await desk.waitForTimeout(150);
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.linkChat), ['Old Notes']);
    assert.equal(await desk.evaluate(() => window.__wiheroCtxExtra.chatMetadata.world_info), 'Old Notes');
    // Open again: chat row has Chat role; no Link to this chat because it is already the chat book.
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    const chatRow = $(desk, '.sheet .opt').filter({ hasText: 'This chat' });
    await chatRow.waitFor();
    assert.equal(await chatRow.locator('.badge.role-chat').textContent(), 'Chat');
    assert.equal(await $(desk, '.sheet .opt').filter({ hasText: 'Link to this chat' }).count(), 0);
    await chatRow.click();
    await desk.waitForTimeout(150);
    assert.equal(await desk.evaluate(() => window.__fixture.calls.unlink.length), 1);
    // Extra can promote to main, with confirmation retaining the previous main by default.
    await desk.evaluate(() => { window.__fixture.lore.find(l => l.name === 'Seraphina').extraBooks = ['Old Notes']; wihero.app.openBook('Old Notes'); });
    await desk.waitForTimeout(150);
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Link to a character…' }).click();
    const extraState = $(desk, '.sheet .gopt').filter({ hasText: 'Seraphina' });
    assert.match(await extraState.locator('small').textContent(), /Already linked as an extra book/);
    assert.equal(await extraState.locator('.badge.role-extra').count(), 1);
    await extraState.click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Make main book…' }).click();
    const confirm = $(desk, '.sheet').filter({ hasText: 'Replace main book' }).last();
    await confirm.waitFor();
    assert.match(await confirm.textContent(), /kept as an extra book by default/);
    assert.equal(await confirm.locator('.switch').evaluate(n => n.classList.contains('on')), true, 'keep previous main is on by default');
    await confirm.locator('.opt').filter({ hasText: 'Replace main book' }).click();
    await desk.waitForTimeout(150);
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.setCharacterMain.at(-1)), ['Old Notes', 'Seraphina.png', { keepPrevious: true, expectedMain: 'WIHero-Sample' }]);
    assert.equal(await desk.evaluate(() => window.__wiheroHarnessCharacters[0].data.extensions.world), 'Old Notes');
    assert.ok(await desk.evaluate(() => window.__fixture.lore.find(l => l.name === 'Seraphina').extraBooks.includes('WIHero-Sample')), 'previous main retained as extra');
    // No main -> assign main directly; error reports and keeps state.
    await desk.evaluate(() => {
        const bob = window.__wiheroHarnessCharacters[1];
        bob.data.extensions.world = '';
        window.__fixture.lore.find(l => l.name === 'Bob').extraBooks = [];
        wihero.app.openBook('Old Notes');
    });
    await desk.waitForTimeout(150);
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Link to a character…' }).click();
    await $(desk, '.sheet .kin').fill('bob');
    await $(desk, '.sheet .gopt').filter({ hasText: 'Bob' }).click();
    await desk.waitForTimeout(150);
    assert.deepEqual(await desk.evaluate(() => window.__fixture.calls.setCharacterMain.at(-1)), ['Old Notes', 'Bob.png', { expectedMain: '' }]);
    assert.equal(await desk.evaluate(() => window.__wiheroHarnessCharacters[1].data.extensions.world), 'Old Notes');
    // Failed action reports.
    await desk.evaluate(() => { window.__fixture.fail = 'unlink'; });
    await $(desk, '.bl .blstat .chip2.sm').nth(1).click();
    await $(desk, '.sheet .opt').filter({ hasText: 'Bob' }).click();
    await desk.waitForTimeout(150);
    await $(desk, '.toast').filter({ hasText: 'unlink failed' }).waitFor();
    await desk.evaluate(() => { window.__fixture.fail = null; });
    ok('shared links sheet: roles, unlink, chat warning, searchable picker, extra/or replace/confirm, promote/no-main, errors');
    await desk.close();

    // Phone links chip opens the same shared sheet.
    const phoneSheet = await open({ width: 390, height: 844 });
    await installLinksFixture(phoneSheet);
    await phoneSheet.evaluate(() => wihero.app.openBook('Old Notes'));
    await $(phoneSheet, '.bkchips .chip2').nth(1).click();
    await $(phoneSheet, '.sheet').filter({ hasText: 'Linked to' }).waitFor();
    await $(phoneSheet, '.sheet .opt').filter({ hasText: 'Link to a character…' }).waitFor();
    ok('phone book links chip opens the shared links sheet');
    await phoneSheet.close();

    assert.deepEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    ok('no page errors');
} catch (e) {
    console.log('not ok -', e.stack || e.message);
    process.exitCode = 1;
} finally {
    await browser.close();
    await new Promise(r => server.close(r));
}
