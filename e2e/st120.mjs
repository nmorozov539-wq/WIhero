// SillyTavern 1.20 host compatibility checks with the mock model (disposable profile and worlds):
// rejected Ride Along riders (budget, persona filter, inclusion group) stop after their one request; a hold that
// loses a 1.20 budget competition stays holding and returns later without being counted fired; Once + Sticky
// expiry uses the real intercepted prompt length with expanded swipe tool history, and a swipe still agrees.
// Run against a throwaway ST 1.20.1 profile with this repo linked as the st-wihero extension.
import assert from 'node:assert/strict';
import { ev, lastPrompt, send, start, swipeRight, browser } from './lib.mjs';

const started = Date.now();
const BOOK = `WI120 ${started}`;
const keys = prompt => prompt.match(/\[PROBE\d+/g) ?? [];
const markers = prompt => keys(prompt).map(x => x.replace('[', ''));
let step = 0;
function ok(message) { console.log(`ok ${++step} - ${message}`); }

try {
    await start('WIHero-N1');
    await ev(async name => {
        const W = await import('/scripts/world-info.js');
        const c = SillyTavern.getContext();
        // The fresh profile's default Seraphina card links Eldoria; keep the probe budget clear of it.
        const ch = c.characters?.[c.characterId];
        if (ch?.data?.extensions) ch.data.extensions.world = '';
        window.__wi120Book = name;
        window.__wi120Loops = [];
        window.__wi120Forces = [];
        window.__wi120Activations = [];
        window.__wi120Gens = [];
        window.__wi120GenSeq = 0;
        window.__wi120GenActive = null;
        window.__wi120Limit = false;
        window.__wi120StartGen = 0;
        const scanIds = new WeakMap();
        const lastScanByGen = new Map();
        let nextScan = 0;
        c.eventSource.on(c.eventTypes.GENERATION_STARTED, (type, _opts, dryRun) => {
            const gen = { id: ++window.__wi120GenSeq, type, dryRun: !!dryRun };
            window.__wi120Gens.push(gen);
            window.__wi120GenActive = gen;
        });
        c.eventSource.on(c.eventTypes.GENERATION_ENDED, () => { window.__wi120GenActive = null; });
        c.eventSource.on(c.eventTypes.WORLDINFO_FORCE_ACTIVATE, list => {
            const gen = window.__wi120GenActive;
            window.__wi120Forces.push({
                gen: gen?.id ?? null, dryRun: gen?.dryRun ?? null,
                entries: list.map(x => `${x.world}.${x.uid}`),
            });
        });
        c.eventSource.on(c.eventTypes.WORLDINFO_SCAN_DONE, a => {
            const map = a.activated.entries;
            let scan = scanIds.get(map);
            if (!scan) { scan = ++nextScan; scanIds.set(map, scan); }
            const gen = window.__wi120GenActive;
            if (gen) lastScanByGen.set(gen.id, scan);
            window.__wi120Loops.push({
                scan, gen: gen?.id ?? null, dryRun: gen?.dryRun ?? null,
                loop: a.state.loopCount, next: a.state.next, overflow: a.budget.overflowed,
                activated: [...map.keys()],
            });
            if (a.state.loopCount >= 8) { window.__wi120Limit = true; a.state.next = 0; }
        });
        c.eventSource.on(c.eventTypes.WORLD_INFO_ACTIVATED, list => {
            const gen = window.__wi120GenActive;
            window.__wi120Activations.push({
                gen: gen?.id ?? null, dryRun: gen?.dryRun ?? null,
                scan: gen ? lastScanByGen.get(gen.id) ?? null : null,
                entries: list.map(x => `${x.world}.${x.uid}`),
            });
        });
        await wihero.library.create(name);
        await wihero.library.get(name);
        window.__wi120Install = async (rows, tweak) => {
            wihero.library.change(name, d => {
                d.entries = {};
                rows.forEach(([key, order, config, extra], uid) => {
                    d.entries[uid] = {
                        ...structuredClone(W.newWorldInfoEntryTemplate), uid, constant: false, key: [key],
                        scanDepth: 1, order, disable: false,
                        content: `[PROBE${uid}]${' hello'.repeat(30)}`,
                        comment: key, extensions: { wihero: config }, ...extra,
                    };
                });
                tweak?.(d);
            });
            await wihero.library.flush();
        };
        window.__wi120Cap = value => $('#world_info_budget_cap').val(value).trigger('input');
        __wi120Cap(500);
    }, BOOK);
    await ev(name => {
        wihero.library.setGlobal('WIHero-N1', false);
        wihero.library.setGlobal(name, true);
    }, BOOK);

    async function play(text) {
        await ev(() => {
            window.__wi120Loops = []; window.__wi120Forces = []; window.__wi120Limit = false;
            window.__wi120StartGen = window.__wi120GenSeq;
        });
        if (text === 'SWIPE') await swipeRight(); else await send(text);
        const raw = await ev(() => ({
            loops: window.__wi120Loops,
            forces: window.__wi120Forces,
            activations: window.__wi120Activations,
            gens: window.__wi120Gens.filter(g => g.id > window.__wi120StartGen),
            limit: window.__wi120Limit,
        }));
        // Only the test's non-dry generation scan counts; background and dry-run scans have no/dry generation.
        const gen = raw.gens.filter(g => !g.dryRun).at(-1) ?? null;
        const genLoops = gen ? raw.loops.filter(l => l.gen === gen.id && !l.dryRun) : [];
        const byScan = new Map();
        for (const l of genLoops) {
            if (!byScan.has(l.scan)) byScan.set(l.scan, []);
            byScan.get(l.scan).push(l);
        }
        // A scan's loops share the host's activated-entries Map identity. If a separate scan happened to overlap the
        // same generation window, use the scan whose WORLD_INFO_ACTIVATED handoff belongs to this generation (never
        // pick whichever scan has the fewest loops).
        const activation = raw.activations.filter(a => a.gen === gen?.id && !a.dryRun && a.scan != null).at(-1);
        const loops = byScan.size <= 1
            ? (byScan.values().next().value ?? [])
            : (byScan.get(activation?.scan) ?? []);
        const forces = gen ? raw.forces.filter(f => f.gen === gen.id && !f.dryRun) : [];
        return {
            markers: markers(lastPrompt()),
            prompt: lastPrompt(),
            loops,
            forces,
            allLoops: raw.loops,
            generation: gen,
            limit: raw.limit,
            state: await ev(() => ({
                fired: wihero.state.fired, holding: wihero.state.holding,
                closed: wihero.state.closed, round: wihero.state.round,
            })),
            timed: await ev(() => structuredClone(SillyTavern.getContext().chatMetadata.timedWorldInfo ?? {})),
        };
    }
    const noRunaway = (turn, label) => {
        assert.ok(turn.generation, `${label}: the test generation started`);
        assert.equal(turn.limit, false, `${label}: scan must not hit the safety limit`);
        assert.ok(turn.loops.length <= 3, `${label}: ${turn.loops.length} scan passes (${JSON.stringify(turn.loops.map(l => l.loop))})`);
    };
    const riderRequests = (turn, uid) => turn.forces.reduce((n, f) => n + f.entries.filter(x => x === `${BOOK}.${uid}`).length, 0);

    // ── Hold loses a 1.20 budget competition, stays holding, and returns later ──
    await ev(async () => {
        await __wi120Install([
            ['rain', 20, { id: 'rain', glue: { mode: 'hold' } }],
            ['wind', 90, { id: 'wind' }],
            ['cloud', 80, { id: 'cloud' }],
            ['hidden', 10, { id: 'hidden', glue: { mode: 'ride', host: 'cloud' } }],
        ]);
    });
    let turn = await play('rain');
    assert.ok(turn.markers.includes('PROBE0'));
    assert.ok(turn.state.holding[`${BOOK}/rain`]);
    assert.equal(turn.state.fired[`${BOOK}/rain`], 1);
    await ev(() => __wi120Cap(60));
    turn = await play('wind');
    assert.ok(turn.markers.includes('PROBE1'), 'Wind wins the tight 1.20 budget');
    assert.equal(turn.markers.includes('PROBE0'), false, 'Rain is omitted by the tight budget');
    assert.ok(turn.state.holding[`${BOOK}/rain`], 'Rain remains holding after losing the budget');
    assert.equal(turn.state.fired[`${BOOK}/rain`], 1, 'an omitted hold is not counted as fired');
    assert.equal(turn.state.fired[`${BOOK}/wind`], 1);
    noRunaway(turn, 'hold priority');
    turn = await play('calm');
    assert.ok(turn.markers.includes('PROBE0'), 'the hold returns on the next quiet generation');
    assert.equal(turn.state.fired[`${BOOK}/rain`], 2);
    await ev(async () => {
        wihero.library.change(__wi120Book, d => { d.entries[0].disable = true; });
        await wihero.library.flush();
    });
    ok('a 1.20 hold loses a budget competition, stays holding, returns later and is not counted fired');

    // ── Rider rejected by budget and by a persona filter: one request, then the host ends the scan ──
    await ev(() => __wi120Cap(500));
    turn = await play('cloud');
    assert.ok(turn.markers.includes('PROBE2') && turn.markers.includes('PROBE3'), 'with room both host and rider fire');
    assert.equal(turn.state.fired[`${BOOK}/hidden`], 1);
    assert.equal(riderRequests(turn, 3), 1, 'the rider is requested once');
    noRunaway(turn, 'cloud first');

    await ev(async () => {
        await __wi120Install([
            ['cloud', 80, { id: 'cloud' }],
            ['hidden', 10, { id: 'hidden', glue: { mode: 'ride', host: 'cloud' } }],
        ]);
        __wi120Cap(60);
    });
    turn = await play('cloud');
    assert.ok(turn.markers.includes('PROBE0'), 'the host fits');
    assert.equal(turn.markers.includes('PROBE1'), false, 'the rider is rejected by the tight budget');
    assert.equal(turn.state.fired[`${BOOK}/hidden`], 1, 'rejected riders are not counted as fired');
    noRunaway(turn, 'budget-rejected rider');
    assert.equal(riderRequests(turn, 1), 1, 'budget-rejected rider is requested once');
    assert.ok(turn.loops.length <= 2, 'host plus one rider request');
    await ev(() => __wi120Cap(500));
    turn = await play('cloud');
    assert.ok(turn.markers.includes('PROBE0') && turn.markers.includes('PROBE1'), 'the roomy generation lets the rider in');
    assert.equal(turn.state.fired[`${BOOK}/hidden`], 2);

    await ev(async () => {
        await __wi120Install([
            ['cloud', 80, { id: 'cloud' }],
            ['hidden', 10, { id: 'hidden', glue: { mode: 'ride', host: 'cloud' } }],
        ]);
        wihero.library.change(__wi120Book, d => {
            d.entries[1].characterFilter = [{ type: 'persona', name: 'never.png', state: 'required' }];
        });
        await wihero.library.flush();
    });
    turn = await play('cloud');
    assert.ok(turn.markers.includes('PROBE0'));
    assert.equal(turn.markers.includes('PROBE1'), false, 'the persona filter rejects the rider');
    assert.equal(turn.state.fired[`${BOOK}/hidden`], 2, 'the filtered rider is not counted fired');
    assert.ok(turn.loops.length <= 2, 'persona-rejected rider is requested once');
    assert.equal(riderRequests(turn, 1), 1, 'the persona-rejected rider is requested once');
    noRunaway(turn, 'persona-rejected rider');
    ok('riders rejected by budget or persona filter are requested once, not fired, and stop the extra scan');

    // ── Rider rejected by an inclusion group ──
    await ev(async () => {
        await __wi120Install([
            ['cloud', 80, { id: 'cloud' }],
            ['hidden', 10, { id: 'hidden', glue: { mode: 'ride', host: 'cloud' } }, { group: 'g' }],
            ['cloud', 100, { id: 'high' }, { group: 'g', groupOverride: true }],
        ]);
    });
    turn = await play('cloud');
    assert.ok(turn.markers.includes('PROBE0'), 'the host reaches the prompt');
    assert.ok(turn.markers.includes('PROBE2'), 'the ordinary group winner reaches the prompt');
    assert.equal(turn.markers.includes('PROBE1'), false, 'the rider loses its inclusion group');
    assert.equal(turn.state.fired[`${BOOK}/hidden`], 2, 'the group-rejected rider is not counted fired');
    assert.ok(turn.loops.length <= 2, 'group-rejected rider is requested once');
    assert.equal(riderRequests(turn, 1), 1, 'the group-rejected rider is requested once');
    noRunaway(turn, 'group-rejected rider');
    ok('a rider blocked by an inclusion group does not keep requesting scan passes');

    // ── Once + Sticky expiry with expanded swipe tool history, then a swipe ──
    await ev(async () => {
        await __wi120Install([['lighthouse', 100, { id: 'beacon', once: true }, { sticky: 3 }]], d => {
            d.entries[0].content = '[PROBE0] Lighthouse keeper.';
        });
        $('#openai_function_calling').prop('checked', true).trigger('input');
    });
    turn = await play('lighthouse');
    assert.ok(turn.markers.includes('PROBE0'));
    assert.ok(turn.state.closed[`${BOOK}/beacon`], 'Once closed the entry after firing');
    const toolInfo = await ev(async () => {
        const c = SillyTavern.getContext();
        c.chat.at(-1).extra.swipe_tool_calls = [{
            text: 'TOOL PREAMBLE',
            tool_invocations: [{ id: 'call_demo', name: 'demo', parameters: '{}', result: 'clear' }],
            api: 'openai', model: 'mock',
        }];
        const { ToolManager } = await import('/scripts/tool-calling.js');
        return { supported: ToolManager.isToolCallingSupported(), length: c.chat.length };
    });
    assert.equal(toolInfo.supported, true, 'tool calling is enabled for the history check');
    turn = await play('lighthouse again');
    assert.equal(turn.prompt.includes('TOOL PREAMBLE'), true, 'ST expanded the swipe tool call into the prompt');
    assert.equal(turn.markers.includes('PROBE0'), false, 'the expired Once entry stays out after Sticky ends at 17');
    assert.ok(turn.state.closed[`${BOOK}/beacon`], 'the Once entry remains closed');
    noRunaway(turn, 'sticky with tool history');
    turn = await play('SWIPE');
    assert.equal(turn.markers.includes('PROBE0'), false, 'a swipe with tool history also leaves the expired entry out');
    ok('Once + Sticky expiry uses the intercepted length with expanded tool-call history, and a swipe agrees');

    console.log('\nst120 passed');
} catch (error) {
    console.log('not ok -', error.message);
    try { console.log('last prompt markers:', markers(lastPrompt())); } catch { /* no prompt */ }
    process.exitCode = 1;
} finally {
    try {
        await ev(async name => {
            const W = await import('/scripts/world-info.js');
            if (wihero.library.names().includes(name)) {
                wihero.library.setGlobal(name, false);
                await wihero.library.remove(name);
            }
            $('#world_info_budget_cap').val(0).trigger('input');
            delete SillyTavern.getContext().chatMetadata.timedWorldInfo;
            await SillyTavern.getContext().saveMetadata?.();
            try { const { saveSettings } = await import('/script.js'); await saveSettings(); } catch { /* best effort */ }
        }, BOOK);
    } catch { /* best effort cleanup on a disposable profile */ }
    await browser.close();
}
