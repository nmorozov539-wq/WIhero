import { packLayout, packCrossings } from './pack-layout.mjs';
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
    // A Moment and a tracker close the same pack through different OR branches.
    await page.goto(BASE+'?reset');
    await $('.tab').first().waitFor();
    await page.evaluate(async book => {
        await wihero.library.get(book);
        wihero.library.change(book,d => {
            const set = (uid,id,logic) => {
                const e = d.entries[uid];
                e.extensions = {wihero:{id,logic}};
                e.disable = !!(logic.pack || logic.moment);
                e.key = logic.moment ? ['Finished'] : [];
                e.constant = false;
            };
            set(0,'stage',{pack:true,until:[[{moment:'end'}],[{id:'report',field:'state',op:'=',value:'done'}]]});
            set(1,'end',{moment:true,by:'user'});
            set(2,'report',{fields:[{id:'state',label:'Status'}],parent:'stage'});
            return true;
        },{quiet:true});
        const card = (x,y) => ({x,y,placed:true});
        const prefs = wihero.settings.books[book] ??= {defaults:{},folders:{}};
        prefs.v2 = {manual:true,frames:{stage:{w:264,h:396}},cards:{
            'id:stage':card(576,72),'id:end':card(60,108),'id:report':card(600,288),
            'id:native3-1':card(60,360),'id:native4-1':card(60,480),
        }};
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    },book);
    const node = id => $('.card[data-id="id:'+id+'"]');
    await node('stage').waitFor();
    for (const id of ['native3-1','native4-1']) await node(id).click({modifiers:['Shift']});
    await node('native3-1').click();
    await action('takeoff');
    assert.equal(await $('.vp .card').count(),3);
    ok('Inspector takes the entire selection off the canvas');
    const branch = $('.lhit[data-lid^="end|"]');
    assert.equal(await $('.routed .lhit').count(),2);
    // Click the lower branch where the tracker's wider hit area covers it.
    const overlap = await branch.evaluate(p => {
        const root = p.getRootNode();
        for (let i = 1; i < p.getTotalLength() - 12; i++) {
            const pt = p.getPointAtLength(i).matrixTransform(p.getScreenCTM());
            const hits = root.elementsFromPoint(pt.x,pt.y);
            if (hits[0]?.dataset.lid?.startsWith('report|') && hits.includes(p)) return {x:pt.x,y:pt.y};
        }
    });
    assert.ok(overlap);
    await page.mouse.click(overlap.x,overlap.y);
    await $('#sheet [data-action="state/happened"]').waitFor();
    await action('home');
    const pickBranch = async () => {
        await page.waitForTimeout(300);
        const {x,y} = await branch.evaluate(p => {
            const pt = p.getPointAtLength(p.getTotalLength()*.45).matrixTransform(p.getScreenCTM());
            return {x:pt.x,y:pt.y};
        });
        await page.mouse.click(x,y);
        await action('shape');
    };
    const layout = () => page.evaluate(book => wihero.settings.books[book].v2.cards['id:end'],book);
    const current = () => page.evaluate(book => wihero.library.peek(book),book);
    const original = await current();
    await pickBranch();
    await action('curve/step');
    await $('select[data-side=states]').selectOption('bottom');
    await page.waitForTimeout(300);
    const mid = await $('.hhit[data-ghost]').first().boundingBox();
    const x = mid.x+mid.width/2, y = mid.y+mid.height/2;
    await drag(x,y,x+12,y+48);
    await $('.hhit[data-dot]').waitFor();
    await action('saveroute');
    const saved = await layout();
    assert.equal(saved.sides.states,'bottom');
    assert.equal(Object.values(saved.routes)[0].dots.length,1);
    assert.deepEqual(await current(),original);
    await pickBranch();
    await action('resetroute');
    await $('.shape-tools [data-action=home]').click();
    assert.deepEqual(await layout(),saved);
    ok('Select and reshape an OR branch, save locally and cancel reset');
    await node('stage').click();
    await action('members');
    await action('join/end');
    assert.equal(await parent(1),'stage');
    assert.equal((await current()).entries[1].disable,true);
    assert.deepEqual((await layout()).routes,saved.routes);
    ok('A Moment can join the pack it closes without losing its route');
    await action('home');
    await $('[aria-label="Select entries"]').click();
    await $('.prow.moment[data-key="id:end"]').click();
    await row(3).click();
    assert.equal(await $('.pselhead .cnt').textContent(),'2 selected');
    await $('.pselacts button:has-text("Place")').click();
    await node('native3-1').waitFor();
    await $('[aria-label="Select entries"]').click();
    await $('.prow.moment[data-key="id:end"]').click();
    await row(3).click();
    await $('.pselacts button:has-text("Take off")').click();
    await $('.sheet .opt:has-text("Take off 1 unconnected")').click();
    assert.equal(await $('.vp .card').count(),3);
    assert.equal(await parent(1),'stage');
    ok('Mixed drawer selection protects connected Moments');
    await row(3).locator('.dotc').click();
    const alias = $('.alias-card[data-alias="native3-1"]');
    const originalCard = node('native3-1');
    const aliasPiece = $('.pchip[data-piece=alias]');
    await aliasPiece.click();
    await originalCard.click();
    await node('stage').click();
    await $('#alias-priority').fill('240');
    await $('#alias-mode').selectOption('keys');
    await $('#alias-keys').fill('invite\nMargaux');
    await $('#alias-secondary').fill('ticket');
    await $('#alias-logic').selectOption('3');
    await $('#alias-probability').fill('65');
    await action('savealias');
    await alias.waitFor();
    assert.equal(await alias.evaluate(el => getComputedStyle(el).borderTopStyle),'dashed');
    const aliasData = async () => (await current()).entries[3].extensions.wihero.logic.aliases;
    assert.deepEqual(await aliasData(),[{pack:'stage',priority:240,keys:['invite','Margaux'],secondary:['ticket'],selectiveLogic:3,probability:65}]);
    await $('.prow[data-key="id:native3-1"] + .alias-row').click();
    assert.equal(await $('#alias-priority').inputValue(),'240');
    await $('#alias-mode').selectOption('perm');
    await action('savealias');
    assert.equal(await alias.getAttribute('data-strategy'),'perm');
    await alias.click();
    await action('removealias');
    assert.equal(await aliasData(),undefined);
    await $('.histbtns button').first().click();
    await alias.waitFor();
    await alias.click();
    await action('removealias');
    ok('Alias strategy, priority, native overrides, drawer, removal and undo');
    const center = async el => {
        const r = await el.boundingBox();
        return [r.x+r.width/2,r.y+r.height/2];
    };
    await aliasPiece.click();
    const originPoint = await center(originalCard);
    await drag(...originPoint,...await center(node('stage')));
    await action('savealias');
    await alias.waitFor();
    assert.deepEqual(await center(originalCard),originPoint);
    assert.equal(await parent(3),undefined);
    ok('Drag an alias into a pack without moving the original');
    await alias.click();
    await action('removealias');
    await $('[aria-label="Fit to screen"]').click();
    for (const id of ['native3-1','report']) await node(id).click({modifiers:['Shift']});
    await aliasPiece.click();
    await node('stage').click();
    assert.equal(await $('.alias-card').count(),2);
    assert.equal(await parent(2),'stage');
    await $('.histbtns button').first().click();
    assert.equal(await $('.alias-card').count(),0);
    ok('Batch alias creation retains pack membership and undoes in one step');
    const movable = await packLayout(page);
    const beforeMove = await current();
    const [ax,ay] = await center(movable);
    await drag(ax,ay,ax,ay+84);
    assert.ok((await center(movable))[1] > ay+40, 'drag repositions the alias');
    assert.equal(await $('#sheet[data-view=alias]').count(),0);
    assert.deepEqual(await current(),beforeMove);
    const moved = await center(movable);
    await drag(...moved,...await center(node('member')));
    assert.deepEqual(await center(movable),moved,'occupied drops return to the last free position');
    await $('.histbtns button').first().click();
    assert.ok(Math.abs((await center(movable))[1]-ay)<2);
    assert.equal(await packCrossings(page),0,'an outgoing pack route must stay outside the pack body');
    ok('Move an alias, undo the layout only and route around the pack');

    await checkSharedLayout();
    await checkPools();
    assert.deepEqual(errors,[]);
} catch (error) {
    console.error(errors);
    await page.screenshot({path:'/tmp/wh502-setup.png'});
    throw error;
} finally {
    await browser.close();
    server.close();
}

async function checkSharedLayout() {
    // New synthetic book state for the native-to-shared-layout round trip.
    await page.goto(`${BASE}?reset`);
    await $('.tab').first().waitFor();
    await page.evaluate(book => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    }, book);
    await $('.vp').waitFor();
    assert.equal(await $('.vp .card').count(),0);
    const command = async name => {
        await $('.tabbar .iconbtn').first().click();
        await $('.sheet .opt:has-text("' + name + '")').click();
    };
    const read = () => page.evaluate(book => wihero.library.peek(book).entries, book);
    const metadata = entries => Object.values(entries).find(e => e.extensions?.wihero?.logic?.manifest)?.extensions.wihero.logic.manifest;
    const before = await read();
    await row(0).locator('.dotc').click();
    await command('Save shared layout');
    await $('.sheet:has-text("Assign IDs and save") button:has-text("Cancel")').click();
    assert.deepEqual(await read(), before);
    await command('Save shared layout');
    await $('.sheet button:has-text("Assign IDs and save")').click();
    const after = await read();
    const id = after[0].extensions?.wihero?.id;
    assert.ok(id && !id.startsWith('native'), JSON.stringify(await $('.toast').allTextContents()));
    assert.deepEqual(after[1],before[1]);
    assert.deepEqual(Object.keys(metadata(after).layout.cards), [id]);
    await command('Take unconnected entries off canvas');
    assert.equal(await $('.vp .card').count(),0);
    await command('Use shared layout');
    await $('.vp .card').first().waitFor();
    await $('.histbtns button').first().click();
    assert.equal(await $('.vp .card').count(),0);
    assert.deepEqual(await read(),after);
    ok('sharing asks before assigning a stable ID, leaves unplaced entries alone and undoes locally');
    await command('Tracker syntax and instructions');
    await $('[aria-label="Who can write new fields"]').selectOption('both');
    await $('[aria-label="New field format"]').selectOption('block');
    await $('.sheet button').filter({hasText:/^Save$/}).click();
    const settings = metadata(await read());
    assert.deepEqual(settings.newField, {by:'both',shape:'block'});
    assert.deepEqual(settings.layout, metadata(after).layout);
    ok('new field defaults can be saved before the first tracker without changing shared layout');
}

async function checkPools() {
    await page.goto(`${BASE}?reset`);
    await $('.tab').first().waitFor();
    await page.evaluate(book => {
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    }, book);
    await $('.vp').waitFor();
    const pool = $('.pchip[data-piece=pool]');
    const vp = await $('.vp').boundingBox();
    await pack.click();
    await page.mouse.click(vp.x+155,vp.y+120);
    await namePack('Episode');
    await pool.click();
    await page.mouse.click(vp.x+vp.width-300,vp.y+120);
    await namePack('Evening events');
    await $('.canvas-tools button').first().click();
    const title = $('.card.pool-title');
    const original = $('.card.pack-title:not(.pool-title)');
    await $('.pchip[data-piece=alias]').click();
    await original.click();
    await title.click();
    await $('.alias-card.pack-ref').waitFor();
    assert.match(await original.innerText(),/Evening events/);
    await title.click();
    await action('source/when');
    await action('home');
    await title.click();
    await $('[aria-label="Allow simultaneous episodes"]').click();
    const logic = () => page.evaluate(book => Object.values(wihero.library.peek(book).entries)
        .map(e=>e.extensions?.wihero?.logic).filter(l=>l?.pack),book);
    const all = await logic();
    assert.equal(all.find(l=>l.pool).simultaneous,true);
    assert.deepEqual(all.find(l=>!l.pool).aliases,[{pack:'pool1'}]);
    await action('home');
    await $('.alias-card.pack-ref').click();
    await action('removealias');
    assert.equal((await logic()).find(l=>!l.pool).aliases,undefined);
    await $('.pchip[data-piece=alias]').click();
    const a=await original.boundingBox(), b=await $('.pool-body').boundingBox();
    await drag(a.x+45,a.y+25,b.x+b.width/2,b.y+b.height/2);
    await $('.alias-card.pack-ref').waitFor();
    await $('.histbtns button').first().click();
    assert.equal((await logic()).find(l=>!l.pool).aliases,undefined);
    await $('.histbtns button').last().click();
    await $('.alias-card.pack-ref').waitFor();
    await title.click();
    await action('deletepool');
    await action('confirmdeletepool');
    assert.equal((await logic()).length,1);
    assert.equal((await logic())[0].aliases,undefined);
    await $('.histbtns button').first().click();
    await $('.alias-card.pack-ref').waitFor();
    ok('Pool creation, pack alias by tap and drag, simultaneous toggle, removal, deletion and undo');
}
