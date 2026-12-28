// Standalone mockup, synthetic touch only. No SillyTavern profile or server.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    p.setDefaultTimeout(3000);
    const errors = [];
    p.on('pageerror', e => { errors.push(e.message); console.error(e); });
    const tap = selector => p.locator(selector).tap();
    const act = name => tap(`[data-action="${name}"]`);
    const card = id => tap(`[data-id="id:${id}"]`);
    const title = () => p.innerText('h2');
    const camera = () => p.locator('.world').evaluate(el => el.style.transform);
    const mill = async status => assert.match(await p.innerText('#results'), new RegExp('Mill · ' + status));
    await p.goto(new URL('WI-Hero-Links.html', import.meta.url).href);
    await tap('[aria-label="Zoom in"]');
    const before = await camera();
    await card('edith');
    assert.equal(await p.locator('details[open]').count(), 0);
    await tap('summary');
    await act('out/mill/when/1');
    assert.match(await title(), /Mill/);
    await p.fill('#value', 'no');
    assert.ok(await p.isDisabled('[data-action="apply"]'));
    await p.fill('#value', '65');
    await act('apply');
    assert.equal(await title(), 'Edith');
    assert.match(await p.innerText('details[open]'), /Trust ≥ 65/);
    await act('home');
    assert.equal(await camera(), before);

    await card('mill');
    await act('gatemode/1');
    await act('delay');
    await p.fill('#delay', '-1');
    await act('setdelay');
    assert.match(await p.innerText('.notice'), /whole number/);
    await p.fill('#delay', '2');
    await act('setdelay');
    await tap('#preview');
    await p.fill('#message', '[Trust: 70]');
    await act('step');
    await mill('Waiting');
    await act('step');
    await mill('Open');
    await p.fill('#message', '[Trust: 20]');
    await mill('Waiting');
    await act('clear');
    // Reverse the policies. A one-shot Trust alternative must now survive falling Trust.
    await act('home');
    await card('mill');
    await act('gatemode/1');
    await act('gatemode/0');
    await tap('#preview');
    await p.fill('#message', '[Trust: 70]');
    await act('step');
    await p.fill('#message', '[Trust: 20]');
    await act('step');
    await mill('Open');
    await act('clear');
    await mill('Waiting');

    await p.reload();
    await tap('[data-piece="opens"]');
    await p.touchscreen.tap(325, 210);
    await tap('[data-state="open"]');
    await p.touchscreen.tap(25, 210);
    await act('apply');
    assert.match(await p.innerText('.notice'), /Circular dependency.*Road.*Inn/);

    await p.reload();
    await tap('[data-piece="opens"]');
    await card('edith');
    await tap('[data-state="open"]');
    await card('mill');
    await act('goes/0');
    await act('apply');
    for (const selector of ['.fx.junc', '.junc:not(.fx)']) {
        assert.deepEqual((await p.locator(selector).allTextContents()).sort(), ['AND', 'OR']);
    }
    await act('home');
    await p.setViewportSize({ width: 320, height: 568 });
    await p.reload();
    await card('mill');
    const original = await p.locator('.keep').boundingBox();
    await p.setViewportSize({ width: 568, height: 320 });
    await p.waitForFunction(() => Math.abs(document.querySelector('.keep').getBoundingClientRect().left +
        document.querySelector('.keep').offsetWidth / 2 - innerWidth / 2) < 2);
    await p.setViewportSize({ width: 320, height: 568 });
    await p.waitForFunction(x => Math.abs(document.querySelector('.keep').getBoundingClientRect().left - x) < 2, original.x);
    await act('gate/when/1');
    const box = await p.locator('#value').boundingBox();
    assert.ok(box.width > 90 && box.x + box.width <= 320);
    await act('goes/0');
    await act('apply');
    assert.deepEqual(await p.locator('.fx.junc').allTextContents(), ['AND']);
    await tap('#preview');
    await act('detour');
    await mill('Waiting');
    await p.fill('#message', '[Route: detour] [Trust: 65]');
    await mill('Open');
    assert.deepEqual(errors, []);
    console.log('Mobile study passed');
} finally {
    await browser.close();
}
