// Legacy SillyTavern 1.19.1 Catch Up regression (disposable profile and mock model): a legacy tag filter accepts an
// intersection with the selected tags, and a modern filter array is ignored by the legacy scan. Catch Up must use the
// same host format as native activation, so both entries fire and close through Once. Run against ST 1.19.1.
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, browser } from './lib.mjs';

const BOOK = `LegacyCatchUp ${Date.now()}`;
let setup = null;
let step = 0;
const ok = message => console.log(`ok ${++step} - ${message}`);

try {
    await start('WIHero-N1');
    setup = await ev(async name => {
        const W = await import('/scripts/world-info.js');
        if (W.CHARACTER_FILTER_TYPES) throw new Error('legacy-catchup.mjs needs a legacy SillyTavern 1.19.x host');
        const c = SillyTavern.getContext();
        const ch = c.characters[c.characterId];
        if (ch?.data?.extensions) ch.data.extensions.world = '';
        const tagsBefore = structuredClone(c.tags ?? []);
        const tagMapBefore = structuredClone(c.tagMap ?? {});
        const red = `legacy-red-${Date.now()}`;
        const blue = `legacy-blue-${Date.now()}`;
        c.tags.push({ id: red, name: 'Legacy red' }, { id: blue, name: 'Legacy blue' });
        c.tagMap[ch.avatar] = [red];
        await wihero.library.create(name);
        await wihero.library.get(name);
        const template = W.newWorldInfoEntryTemplate;
        wihero.library.change(name, d => {
            d.entries = {
                0: {
                    ...structuredClone(template), uid: 0, key: [], constant: true, disable: false,
                    comment: 'Legacy tag probe', content: '[LEGACYMARK]',
                    extensions: { wihero: { id: 'legacy-probe', once: true } },
                    characterFilter: {
                        names: [ch.avatar.replace(/\.[^/.]+$/, '')],
                        tags: [red, blue],
                        isExclude: false,
                    },
                },
                1: {
                    ...structuredClone(template), uid: 1, key: [], constant: true, disable: false,
                    comment: 'Modern array on legacy', content: '[ARRAYMARK]',
                    extensions: { wihero: { id: 'array-probe', once: true } },
                    characterFilter: [{ type: 'character', name: 'NotTheActiveCharacter', state: 'required' }],
                },
            };
        });
        await wihero.library.flush();
        wihero.library.setGlobal('WIHero-N1', false);
        wihero.library.setGlobal(name, true);
        wihero.settings.enabled = false;
        return { avatar: ch.avatar, tagsBefore, tagMapBefore };
    }, BOOK);
    await send('Testing legacy catch up.');
    assert.ok(lastPrompt().includes('[LEGACYMARK]'), 'native 1.19 scan accepts the matching red tag and sends the entry');
    assert.ok(lastPrompt().includes('[ARRAYMARK]'), 'native 1.19 scan ignores a modern filter array and sends that entry');
    ok('native 1.19 activation includes the legacy tag intersection and ignores the modern array');

    const result = await ev(async () => {
        wihero.settings.enabled = true;
        const c = SillyTavern.getContext();
        const n = await wihero.hooks.fixGap('catchUp');
        const snap = c.chat.at(-1).extra?.wihero;
        return { n, fired: snap?.fired ?? null, closed: snap?.closed ?? null, reason: wihero.hooks.gapProblem() };
    });
    assert.equal(result.reason, null);
    assert.equal(result.n, 1, 'Catch Up replays the skipped reply');
    assert.equal(result.fired?.[`${BOOK}/legacy-probe`], 1, 'legacy tag filter fires through the wired legacy host format');
    assert.ok(result.closed?.[`${BOOK}/legacy-probe`], 'Once closes the legacy entry');
    assert.equal(result.fired?.[`${BOOK}/array-probe`], 1, 'modern array is unrestricted on a legacy host');
    assert.ok(result.closed?.[`${BOOK}/array-probe`], 'Once closes the array entry');
    ok('Catch Up matches native 1.19 activation for both filters and writes the expected snapshot');

    console.log('\nlegacy-catchup passed');
} catch (error) {
    console.log('not ok -', error.message);
    try { console.log('last prompt:', lastPrompt().slice(-600)); } catch { /* no prompt */ }
    process.exitCode = 1;
} finally {
    try {
        await ev(async ([name, before]) => {
            const c = SillyTavern.getContext();
            wihero.settings.enabled = true;
            if (before) {
                if (Array.isArray(c.tags)) c.tags.splice(0, c.tags.length, ...before.tagsBefore);
                if (c.tagMap) {
                    for (const key of Object.keys(c.tagMap)) delete c.tagMap[key];
                    Object.assign(c.tagMap, before.tagMapBefore);
                }
            }
            if (wihero.library.names().includes(name)) {
                wihero.library.setGlobal(name, false);
                await wihero.library.remove(name);
            }
            await c.saveMetadata?.();
        }, [BOOK, setup]);
    } catch { /* best effort cleanup on a disposable profile */ }
    await browser.close();
}
