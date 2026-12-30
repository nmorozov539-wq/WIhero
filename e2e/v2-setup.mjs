// Synthetic Hero setup on an ordinary book, starting in the entry drawer.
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

const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text().slice(0, 300)); });
await page.goto(`${BASE}?reset`);
await page.locator('#wihero-editor .tab').first().waitFor();
const $ = sel => page.locator(`#wihero-editor ${sel}`);
page.setDefaultTimeout(4000);
const book = 'Moonlit Keep';
const row = uid => $('.prow[data-key="uid:' + uid + '"]');
const pack = $('.pchip[data-piece=pack]');
const action = a => $('[data-action="' + a + '"]').click();
const parent = uid => page.evaluate(({ book,uid }) => wihero.library.peek(book).entries[uid].extensions?.wihero?.logic?.parent, {book,uid});
const namePack = async name => {
    assert.equal(await $('#pack-name').getAttribute('placeholder'), 'Name');
    await $('#pack-name').fill(name);
    await action('packname');
    await $('#sheet[data-view=inspect]').waitFor();
    await action('home');
};
const select = async (...uids) => {
    await $('[aria-label="Select entries"]').click();
    for (const id of uids) await row(id).click();
};
const drag = async (x,y,x2,y2) => {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x2,y2,{steps:10});
    await page.mouse.up();
};
try {
    await page.evaluate(book => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    }, book);
    await $('.vp').waitFor();
    assert.equal(await $('.vp .card').count(),0);
    await row(0).locator('.dotc').click();
    const card = $('.card[data-strategy=perm]');
    await card.waitFor();
    assert.equal(await card.evaluate(c => getComputedStyle(c,'::before').width),'4px');
    await card.click();
    await action('takeoff');
    assert.equal(await $('.vp .card').count(),0);
    await $('.histbtns button').first().click();
    await card.waitFor();
    await card.click({button:'right'});
    await $('.sheet .opt:has-text("Take off canvas")').click();
    assert.equal(await $('.vp .card').count(),0);
    ok('empty canvas, stripe, take off, undo and context menu');

    await select(0,1,10);
    await $('.pselacts button:has-text("Place")').click();
    assert.equal(await $('.card.off[data-strategy=keys]').count(),1);
    const grid = () => $('.vp').evaluate(v => {
        const world = new DOMMatrix(getComputedStyle(v.querySelector('.world')).transform);
        const style = getComputedStyle(v);
        const step = parseFloat(style.backgroundSize);
        assertGrid(world.e,parseFloat(style.backgroundPositionX));
        assertGrid(world.f,parseFloat(style.backgroundPositionY));
        function assertGrid(translation, position) {
            if (Math.abs(position + step / 2 - translation) > .01) throw Error('Grid detached from camera');
        }
        return step;
    });
    const cdp = await page.context().newCDPSession(page);
    const trace = [];
    cdp.on('Tracing.dataCollected', ({value}) => trace.push(...value.filter(e => e.name === 'Paint' && e.dur)));
    await cdp.send('Performance.enable');
    const script = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'ScriptDuration').value;
    const start = await script();
    await cdp.send('Tracing.start', {categories:'devtools.timeline',transferMode:'ReportEvents'});
    const before = await grid();
    await $('.vp').hover();
    await page.mouse.wheel(0,120);
    await page.waitForTimeout(300);
    assert.notEqual(await grid(),before);
    const done = new Promise(resolve => cdp.once('Tracing.tracingComplete',resolve));
    await cdp.send('Tracing.end');
    await done;
    console.log('Three-card zoom, desktop Chrome, unthrottled', {
        scriptMs: Math.round((await script() - start) * 1000),
        paintEvents: trace.length, paintMs: trace.reduce((sum,e) => sum + e.dur,0) / 1000,
    });
    await cdp.detach();
    await page.keyboard.press('Delete');
    assert.equal(await $('.card').count(),0);
    await $('.histbtns button').first().click();
    assert.equal(await $('.card').count(),3);
    await $('.tabbar .iconbtn').first().click();
    await $('.sheet .opt:has-text("Take unconnected entries off canvas")').click();
    assert.equal(await $('.card').count(),0);
    assert.equal(await page.evaluate(book => Object.keys(wihero.library.peek(book).entries).length,book),11);
    ok('disabled stripe, grid zoom, Delete, undo and clearing loose cards');
    await select(0,1);
    await $('.pselacts button:has-text("Place")').click();
    await pack.click();
    await namePack('Presentation');
    assert.ok(await parent(0));
    assert.equal(await parent(0),await parent(1));
    ok('Place selection and tap Pack');
    await $('.histbtns button').first().click();
    assert.equal(await parent(0),undefined);
    assert.equal(await $('.card').count(),2);
    const v = await $('.vp').boundingBox();
    const boxes = await $('.card').evaluateAll(cards => cards.map(c => c.getBoundingClientRect()));
    await pack.click();
    await drag(boxes[0].x-10,boxes[0].y-10,boxes[1].right+10,boxes[1].bottom+10);
    await namePack('Drawn');
    assert.ok(await parent(0));
    assert.equal(await parent(0),await parent(1));
    ok('draw a zone around two cards');
    await $('.histbtns button').first().click();
    await pack.click();
    await page.mouse.click(v.x+v.width*.8,v.y+110);
    await namePack('Empty');
    await select(2,3);
    const from = await row(2).boundingBox();
    const body = await $('.pack-body').boundingBox();
    await drag(from.x+40, from.y+15,body.x+body.width/2,body.y+body.height/2);
    assert.ok(await parent(2));
    assert.equal(await parent(2),await parent(3));
    await $('.histbtns button').first().click();
    assert.equal(await parent(2),undefined);
    assert.equal(await parent(3),undefined);
    ok('whole drawer drop into empty pack and one-step undo');
    await $('.canvas-tools button').first().click();
    const pair = $('.card[data-strategy]');
    await pair.first().click({modifiers:['Shift']});
    await pair.last().click({modifiers:['Shift']});
    assert.equal(await $('.card.picked').count(),2);
    const a = await pair.first().boundingBox();
    const goal = await $('.pack-body').boundingBox();
    await drag(a.x+a.width/2,a.y+a.height/2,goal.x+goal.width/2,goal.y+goal.height/2);
    assert.ok(await parent(0));
    assert.equal(await parent(0),await parent(1));
    await $('.histbtns button').first().click();
    assert.equal(await parent(0),undefined);
    assert.equal(await parent(1),undefined);
    ok('canvas selection moves into a pack together');
    await select(4,5);
    await pack.click();
    await namePack('Direct');
    assert.ok(await parent(4));
    assert.equal(await parent(4),await parent(5));
    ok('Pack chip wraps unplaced drawer selection');
    assert.deepEqual(errors,[]);
} catch (error) {
    console.error(errors);
    await page.screenshot({path:'/tmp/wh502-setup.png'});
    throw error;
} finally {
    await browser.close();
    server.close();
}
