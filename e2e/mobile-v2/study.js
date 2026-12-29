// Disposable mobile interaction study. Use the existing canvas, loose end and link router.
import { createLinkEngine } from '../../src/link-engine/index.js';
import { mountPieceBar, BAR } from '../../src/ui/piecebar.js';
import { mountCanvas } from '../../src/ui/canvas.js';
import { canvasBook, LR, CW, CH } from '../../src/ui/canvas-graph.js';
import { createLayer, swEl } from '../../src/ui/dom.js';
import { editParam, paramRow } from '../../src/ui/entry-page.js';
import { openNote } from './note.js';
import { edith, layout } from './fields.js';
import { PARAMS, STRATEGY_NAME, filterChoices, paramChanged, paramText, paramValue, setParam, strategyOf } from '../../src/ui/data.js';
import { ic } from '../../src/ui/icons.js';
import { gateItems } from '../../src/ui/v2-gates.js';
import { buildModel } from '../../src/engine/model.js';
import { stateForScan } from '../../src/engine/turn.js';
import { decision, advanceLogic, scanLogic } from '../../src/engine/logic.js';

// Shelved in Logic V2 (Glue, Switch, Lock), or replaced by a setting on the receiving entry (Wait, now Delay).
for (const k of ['glue', 'switch', 'lock', 'wait', 'mask']) BAR.splice(BAR.findIndex(p => p.k === k), 1);
BAR.push({ k: 'greeting', label: 'Greeting', c: 'open' });
const $ = s => document.querySelector(s);
const sheet = $('#sheet');
const layer = createLayer($('.layer'));
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const names = { road: 'Road', mill: 'Mill', edith: 'Edith', inn: 'Inn', ferry: 'Ferry', warden: 'Warden', flood: 'Flood' };
let ids = Object.keys(names);
filterChoices.setProvider(() => ({ chars: [{ key: 'Edith', name: 'Edith' }, { key: 'Warden', name: 'Warden' }], tags: [] }));
const upper = s => s[0].toUpperCase() + s.slice(1);
const key = k => k.replace(/^(id|pack):/, '');
const modes = { when: 'Opens when', until: 'Closes when' };
const tones = { pack: 'var(--pack)', when: 'var(--p-open)', until: 'var(--p-close)', field: 'var(--p-track)' };
const original = {
    road: { until: [{ id: 'edith', field: 'route', value: 'detour' }] },
    mill: { when: [[{ id: 'road', state: 'closed' }], [{ id: 'edith', field: 'trust', op: '>=', value: '60' }]] },
    inn: { parent: 'wayside' },
    wayside: { pack: true, frame: { name: 'Wayside', w: 228, h: 180 },
        when: [{ id: 'road', state: 'open' }], until: [{ id: 'road', state: 'closed' }] },
    ferry: { when: [{ id: 'mill', state: 'open' }], until: [{ id: 'flood', state: 'open' }] },
    warden: { when: [{ id: 'mill', state: 'open' }] },
    flood: {},
    edith: edith(),
};
const refs = gate => gate?.flat() ?? [];
const isAny = gate => rows(gate).length > 1;
let slot, goes, homeRow, homeIndex;
// A gate is one alternative: a row of conditions judged together, with its own Once met / While true.
const rows = g => !g?.length ? [] : Array.isArray(g[0]) ? g : [g];
// The other gates, with the condition being edited taken out.
function others() {
    const list = structuredClone(rows(rules[target][mode]));
    let n = slot;
    if (n !== undefined) for (const row of list) { if (n < row.length) { row.splice(n, 1); break; } n -= row.length; }
    return list.filter(r => r.length);
}
function proposed() {
    const list = others();
    const ref = { ...draft, live, fresh: true };
    if (goes < 0 || !list[goes]) list.splice(Math.min(homeRow, list.length), 0, [ref]);
    else {
        const row = list[goes];
        const at = goes === homeRow && homeIndex !== undefined ? homeIndex : row.length;
        row.splice(at, 0, { ...ref, live: row[0].live });
    }
    return list;
}
let rules = structuredClone(original);
let target = 'mill', mode = 'when', draft, live, page, test = '', graph;
const history = [];
const vp = $('.vp');
const worldHeight = Math.min(640, innerHeight - 130);
const gap = Math.max(200, Math.round(worldHeight * .33));
const initialZoom = Math.min(.95, (vp.clientWidth - 46) / 480);
const memory = { placed: true, camera: { x: 24, y: Math.max(36, (vp.clientHeight - 80 - gap * 3 * initialZoom) / 2), zoom: initialZoom }, cards: {
    'id:road': { x: 10, y: 0, placed: true }, 'id:mill': { x: 124, y: gap * 2, placed: true },
    'id:edith': { x: 76, y: gap, placed: true }, 'id:inn': { x: 276, y: 72, placed: true },
    'id:wayside': { x: 282, y: -12, placed: true },
    'id:ferry': { x: 260, y: gap * 2.6, placed: true }, 'id:warden': { x: 0, y: gap * 2.7, placed: true }, 'id:flood': { x: 270, y: gap * 1.4, placed: true },
} };
const fieldOf = ref => rules[ref.id].fields?.find(f => f.id === ref.field);
const caption = ref => ref.field ? fieldOf(ref).label + ' ' + ({ '>=': '≥', '<=': '≤' }[ref.op] ?? '=') + ' ' + (ref.value || '…') : upper(ref.state);
const describe = ref => ref.state === 'started' ? 'Chat started with ' + names[ref.id] + (rules[ref.id].opening.missing ? ' (missing)' : '') :
    ref.state === 'happened' ? names[ref.id] + ' happened' : names[ref.id] + (ref.field ? ' · ' : ' is ') + caption(ref);
let armed, source, selected, folded = false;
const keywords = { road: ['road', 'path'], mill: ['mill', 'waterwheel'], edith: ['Edith'], inn: ['inn'], ferry: ['ferry'], warden: ['warden'], flood: ['flood'] };
const lore = {
    road: 'The old road follows the river upstream. A faded sign points toward the mill.',
    mill: 'An abandoned waterwheel turns slowly in the shallows.',
    edith: layout(rules.edith).text,
    inn: 'A roadside inn.', ferry: 'A flat ferry.', warden: 'The river warden.', flood: 'The river bursts its banks.',
};
for (const id of ids) rules[id].entry = { keys: keywords[id], text: lore[id] };
// The study draws events as cards. Only a receiver's greeting reference goes into V2.
function entries(data, draw = false) {
    const helpers = [];
    const result = Object.keys(data).filter(id => draw || !data[id].opening).map((id, uid) => {
        const { entry = { keys: [], text: '' }, label, opening, frame, off, ...logic } = data[id];
        if (logic.pack || logic.moment) logic.enabled = !off;
        const plain = gate => draw ? rows(gate) : gateItems(rows(gate), k => data[k].opening.ref);
        if (logic.when) {
            const groups = rows(logic.when);
            const once = groups.filter(row => !row[0].live);
            logic.live = once.length < groups.length;
            logic.when = plain(groups);
            // Preview only. A private entry remembers the OR of the one-shot rows.
            // Live alternatives stay on the receiver, which owns the single delay.
            if (!draw && logic.live && once.length) {
                const memoryId = 'once-' + id;
                helpers.push({ uid: ids.length + helpers.length, world: 'Demo', comment: names[id],
                    key: [], content: '', disable: !!off, extensions: { wihero: {
                        id: memoryId, logic: { when: plain(once) },
                    } } });
                logic.when = [...plain(groups.filter(row => row[0].live)), [{ id: memoryId, state: 'open' }]];
            }
        }
        if (logic.until) logic.until = plain(logic.until);
        // One placeholder per inlet keeps the native socket without
        // legacy junctions. wireCards draws every actual connection.
        const inlet = gate => gate && [[refs(gate)[0].id]];
        const drawing = { id, gate: inlet(logic.when), closeGate: inlet(logic.until) };
        return { ...entry, uid, world: 'Demo', comment: names[id], key: entry.keys,
            content: entry.text, disable: !!off || (!draw && !!(logic.pack || logic.moment)), extensions: { wihero: draw ? drawing : { id, logic } } };
    });
    return result.concat(helpers);
}
for (const c of Object.values(memory.cards)) c.ports = { gin: 'left', cin: 'left', gout: 'right', cout: 'right' };
const canvas = mountCanvas(vp, {
    dir: LR,
    book: () => ({ m: graph, memory }), save() {}, explaining: () => false,
    open: k => inspect(key(k)), tapEmpty: home, holdEmpty: home, undo, toast() {},
    tapTarget(hit, point) {
        if (eventPiece(armed) && point) {
            startEvent(armed, point, hit?.card ? key(hit.card) : packAt(point));
            return true;
        }
        if (armed === 'pack' && point) { newPack(point, hit?.card && key(hit.card)); return true; }
        if (armed) {
            const id = hit?.card ? key(hit.card) : point && packAt(point);
            if (id) chooseCard(id);
            return !!(id || hit);
        }
        if (hit?.card) {
            const id = key(hit.card);
            inspect(id);
            return true;
        }
        if (hit?.link) {
            returnTo = null;
            target = key(hit.link.to);
            mode = hit.link.kind === 'close' ? 'until' : 'when';
            begin(hit.link.slot);
            return true;
        }
        return false;
    },
});
function draw() {
    ids = Object.keys(rules);
    for (const id of packs()) names[id] = rules[id].frame.name;
    for (const id of ids) if (rules[id].label) names[id] = rules[id].label;
    graph = canvasBook({ entries: entries(rules, true) });
    for (const node of graph.E) {
        const r = rules[key(node.id)];
        if (r.moment) node.moment = { phrases: r.entry.keys, by: r.by };
        if (r.opening) Object.assign(node, { greeting: r.opening, text: r.opening.text });
    }
    canvas.render();
    decorate(); // wires must exist before a focus view moves a card
    $('#undo').disabled = history.length === 0;
}
function highlight() {
    for (const card of vp.querySelectorAll('.card')) {
        const id = key(card.dataset.id);
        card.toggleAttribute('data-current', !!target && id === target);
        card.toggleAttribute('data-pick', !!selected && id !== source && !rules[id].opening);
        card.classList.toggle('unfolded', id === source && !selected);
        if (!card.querySelector('.sockets')) {
            const dots = document.createElement('span');
            dots.className = 'sockets';
            const ports = rules[id].opening ? ['started'] : rules[id].moment ? [...states, 'happened'] : states;
            dots.innerHTML = '<span class="states">' + ports.map(s => '<i data-output="' + s + '"></i>').join('') + '</span><span class="fields">' +
                '<i></i>'.repeat(rules[id].fields?.length ?? 0) + '</span>';
            card.append(dots);
        }
    }
}
const world = $('.world');
const router = createLinkEngine({ tension: .22, scales: [1, .6], clearance: 10, stub: 14 });
const states = ['waiting', 'open', 'closed'];
function dot(ref) {
    const card = cardOf(ref.id);
    if (ref.field) return card.querySelectorAll('.fields i')[rules[ref.id].fields.findIndex(f => f.id === ref.field)];
    return card.querySelector('[data-output="' + ref.state + '"]');
}
function center(el) {
    const r = el.getBoundingClientRect();
    const w = world.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - w.left) / canvas.camera.scale, y: (r.top + r.height / 2 - w.top) / canvas.camera.scale };
}
function origin(ref) {
    return { ...center(dot(ref)), n: ref.field ? [0, 1] : [1, 0], card: 'id:' + ref.id };
}
function wireCards() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'lk routed');
    svg.setAttribute('width', 1);
    svg.setAttribute('height', 1);
    // Keep the existing semicircular input cutouts. The old output knobs
    // are superseded by the state and field dots in this study.
    for (const knob of world.querySelectorAll('svg.pt [data-port$="out"]')) {
        knob.previousElementSibling?.remove();
        knob.remove();
    }
    const wires = [];
    router.setObstacles([...canvas.view.R].map(([id, r]) => ({ ...r, id })));
    for (const id of ids) for (const kind of Object.keys(modes)) {
        const items = refs(rules[id][kind]);
        if (!items.length) continue;
        const inlet = canvas.view.P.get('id:' + id).get(kind === 'when' ? 'gin' : 'cin');
        const to = { x: inlet.x, y: inlet.y, n: inlet.n, card: 'id:' + id };
        if (items.length > 1) {
            to.x -= 36;
            junction(world, to.x, to.y, kind, isAny(rules[id][kind]));
            svg.insertAdjacentHTML('beforeend', `<path stroke="${tones[kind]}" d="M${to.x} ${to.y}h30"/><path class="head" style="fill:${tones[kind]}" d="M${to.x+30} ${to.y}l-8,-4v8Z"/>`);
        }
        let slot = 0;
        const groups = rows(rules[id][kind]);
        groups.forEach((group, i) => {
            let end = to;
            if (groups.length > 1 && group.length > 1) {
                end = { ...to, x: to.x - 50, y: to.y + (i - (groups.length - 1) / 2) * 40 };
                junction(world, end.x, end.y, kind, false);
                svg.insertAdjacentHTML('beforeend', `<path stroke="${tones[kind]}" d="M${end.x} ${end.y}L${to.x} ${to.y}"/>`);
            }
            for (const ref of group) {
                wires.push({ id: id + '-' + kind + '-' + slot, from: origin(ref), to: end, kind, slot, head: items.length === 1 });
                slot++;
            }
        });
    }
    router.layout(wires);
    for (const { id, from, to, kind, slot, head } of wires) {
        const index = canvas.view.links.push({ kind: kind === 'when' ? 'open' : 'close', from: from.card, to: to.card, id, slot }) - 1;
        const path = router.path(id).d;
        const color = tones[kind];
        svg.insertAdjacentHTML('beforeend', '<g data-of="' + from.card + ' ' + to.card + '">' +
            '<path stroke="' + color + '" d="' + path + '"/>' +
            (head ? '<path class="head" style="fill:' + color + '" d="M' + (to.x - 6) + ',' + to.y + 'l-8,-4v8Z"/>' : '') +
            '<path class="lhit" data-link="' + index + '" d="' + path + '"/></g>');
    }
    world.prepend(svg);
}
function decorate() {
    if (!world.querySelector('.routed')) {
        drawPacks();
        highlight();
        wireCards();
    }
    // The existing loose-end gesture recreates its guide on each pointer move.
    const guide = world.querySelector('svg.ov path');
    const handle = world.querySelector('.loosend');
    if (selected && guide && handle) {
        const start = origin(selected);
        const end = [parseFloat(handle.style.left), parseFloat(handle.style.top)];
        guide.setAttribute('d', 'M' + start.x + ',' + start.y + ' q' + start.n.map(v => v * 52).join(',') +
            ' ' + (end[0] - start.x) + ',' + (end[1] - start.y));
    }
}
new MutationObserver(decorate).observe(world, { childList: true });
new MutationObserver(positionLists).observe(world, { attributes: true, attributeFilter: ['style'] });
function save(next, cards = structuredClone(memory.cards)) {
    history.push({ rules, cards });
    rules = next;
    const reopen = returnTo;
    if (inFocus()) savedCentres = centres();
    unfocus();
    draw();
    if (reopen) inspect(reopen, true);
    else home();
}
function undo() {
    if (!history.length) return;
    unfocus();
    const previous = history.pop();
    rules = previous.rules;
    memory.cards = previous.cards;
    draw();
    home();
}
const button = (action, text, cls = '', label = '') => '<button style="--tone:' + (tones[action.split('/')[1]] ?? (action.startsWith('tracker') ? tones.field : 'inherit')) + '" data-action="' + action + '" class="' + cls + '"' + (label ? ' aria-label="' + label + '"' : '') + '>' + text + '</button>';
const row = (action, icon, title, detail = '') => button(action, ic(icon) + '<span>' + title + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>' + ic('right', 's'), 'wide');
const choices = (group, options, value) => '<div class="choice">' + Object.entries(options).map(([v, label]) =>
    '<button data-action="' + group + '/' + v + '" aria-pressed="' + (v === value) + '">' + esc(label) + '</button>').join('') + '</div>';
function show(view, title, body, tone = 'when', back = true) {
    sheet.hidden = false;
    page = view;
    vp.classList.toggle('testing', view === 'preview');
    sheet.dataset.view = view;
    sheetPress = null;
    sheet.style.setProperty('--tone', tones[tone]);
    sheet.innerHTML = '<div class="row head">' + (back ? button('back', ic('left'), '', 'Back') : '') + '<h2>' + title + '</h2>' +
        (view === 'home' ? '' : button('home', ic('x'), '', 'Close')) + '</div>' + body;
    sheet.scrollTop = 0;
    highlight();
    focusView();
}
function home() {
    canvas.overlay(null);
    target = source = selected = armed = null;
    page = 'home';
    vp.classList.remove('testing');
    expanded = false;
    inspectorScroll = 0;
    returnTo = null;
    delete sheet.dataset.view;
    sheet.hidden = true;
    sheet.replaceChildren();
    closeLists();
    banner('');
    focusView();
    highlight();
    bar();
}
function junction(parent, x, y, kind, alternative) {
    const badge = document.createElement('span');
    badge.className = 'junc';
    badge.textContent = alternative ? 'OR' : 'AND';
    Object.assign(badge.style, { left: x + 'px', top: y + 'px', color: tones[kind] });
    parent.append(badge);
}
let returnTo, inspectorScroll = 0, expanded = false;
function inspect(id, restore = false) {
    if (!restore) { expanded = false; inspectorScroll = 0; }
    returnTo = null;
    target = id;
    const r = rules[id];
    const section = kind => {
        let flat = 0;
        const list = rows(r[kind]);
        if (!list.length) return '';
        return '<div class="sec" style="--c:' + tones[kind] + '"><div class="sechead">' + modes[kind] + '</div>' +
            list.map((group, ri) => {
                const conditions = group.map((ref, i) => button('gate/' + kind + '/' + flat++,
                    '<span>' + (i ? '<em>and</em> ' : '') + esc(describe(ref)) + '</span>' + ic('right', 's'), 'cond')).join('');
                const memory = kind === 'when' ? button('gatemode/' + ri,
                    group[0].live ? 'While true' : 'Once met', 'gmode') : '';
                return (ri ? '<div class="alternative">or</div>' : '') +
                    '<div class="gate"><div>' + conditions + '</div>' + memory + '</div>';
            }).join('') + '</div>';
    };
    const fields = r.fields?.map(f => button('tracker/' + f.id,
        '<span>' + esc(f.label) + '</span>' + (f.prompt?.trim() ? '' : '<small>Needs prompt</small>') + ic('right', 's'), 'cond field')).join('');
    const outgoing = [];
    for (const owner of ids) for (const kind of Object.keys(modes)) {
        refs(rules[owner][kind]).forEach((ref, index) => {
            if (ref.id !== id) return;
            outgoing.push(button(['out', owner, kind, index].join('/'),
                '<span>' + esc(names[owner]) + '<small>' + modes[kind] + ' ' + esc(describe(ref)) +
                '</small></span>' + ic('right', 's'), 'cond'));
        });
    }
    const owned = section('when') + section('until') +
        (fields ? '<div class="sec"><div class="sechead">Tracker fields</div>' + fields + '</div>' : '');
    const affects = outgoing.length ? '<details' + (expanded ? ' open' : '') + '><summary>Affects (' +
        outgoing.length + ')</summary>' + outgoing.join('') + '</details>' : '';
    if (r.opening) {
        const g = r.opening;
        show('inspect', esc(names[id]), '<div class="activation"><small>Opening greeting</small></div>' +
            (g.missing ? '<div class="notice">Missing greeting. Its conditions stay unmet.</div>' :
                '<p class="note">' + esc(g.text) + '</p>') +
            button('repick', ic('chat') + 'Change greeting', 'sub') +
            '<div class="sec"><div class="sechead">Opens</div>' +
            (outgoing.join('') || '<small>No connections yet</small>') + '</div>', 'when', false);
        sheet.scrollTop = inspectorScroll;
        return;
    }
    const activation = r.moment ? 'Moment · ' + speakers[r.by ?? 'any'] : r.pack ? 'Pack' : r.entry.constant ? 'Permanent' : STRATEGY_NAME[strategyOf(r.entry)] + ' · ' + (r.entry.keys.join(', ') || 'None');
    const summary = r.pack || r.moment ? '' : [r.entry.sticky && 'Sticky ' + r.entry.sticky, r.entry.cooldown && 'Cooldown ' + r.entry.cooldown,
        r.entry.delay && 'Delay ' + r.entry.delay, r.delay && delayLabel(r.delay)].filter(Boolean).join(' · ');
    show('inspect', esc(names[id]), '<div class="activation"><small>' + esc(activation) + '</small><span>Enabled</span></div>' +
        (r.moment ? '<div class="sec"><div class="sechead">Phrases</div><div class="phrases">' +
            r.entry.keys.map(k => '<span>' + esc(k) + '</span>').join('') + '</div></div>' : '') +
        owned + membership(id) + affects + (r.pack || r.moment ? '' : button('params', '<span>Parameters</span><small>' + esc(summary || 'Sticky, delay…') + '</small>' +
        ic('right', 's'), 'cond params')), r.pack ? 'pack' : 'when', false);
    sheet.querySelector('.activation').append(swEl(!r.off, on => {
        rememberInspector();
        const next = structuredClone(rules);
        next[id].off = !on;
        returnTo = id;
        save(next);
    }, names[id] + ' enabled'));
    sheet.querySelector('.head h2').insertAdjacentHTML('afterend', r.pack ? button('rename', ic('edit') + 'Rename', 'edit-content') : button(r.moment ? 'editmoment' : 'content', ic('edit') + 'Edit', 'edit-content'));
    sheet.scrollTop = inspectorScroll;
}
function rememberInspector() {
    inspectorScroll = sheet.scrollTop;
    expanded = !!sheet.querySelector('details[open]');
}
function editNote(trackers, focus) {
    const id = target;
    openNote(main, rules[id], {
        name: names[id], trackers, focus,
        reserved: ids.filter(k => k !== id).flatMap(k => rules[k].fields?.map(f => f.label) ?? []),
        links: field => ids.filter(k => Object.keys(modes).some(kind =>
            refs(rules[k][kind]).some(ref => ref.id === id && ref.field === field))).map(k => names[k]),
        cancel() { if (page === 'home') home(); },
        done(note) {
            returnTo = id;
            save({ ...rules, [id]: note });
        },
    });
}
function removeCondition(config, kind, index) {
    let n = Number(index);
    const list = structuredClone(rows(config[kind]));
    for (const row of list) { if (n >= 0 && n < row.length) { row.splice(n, 1); break; } n -= row.length; }
    const kept = list.filter(r => r.length);
    if (kept.length) config[kind] = kept; else delete config[kind];
}
const delayLabel = n => 'After ' + n + (n === 1 ? ' reply' : ' replies');
// The entry draft keeps ST timing separate from the V2 opening clock.
let parameters;
function openParameters() {
    parameters = structuredClone(rules[target].entry);
    show('params', names[target] + ' · Parameters',
        '<small>Preview checks Hero logic. SillyTavern applies the other settings during play.</small>' +
        '<div id="groups"></div><div class="row actions">' + button('back', 'Cancel') +
        button('saveparams', 'Save parameters', 'commit') + '</div>');
    for (const [label, list] of PARAMS) {
        const timing = label === 'Chance and timing';
        const group = document.createElement('details');
        group.open = timing;
        group.innerHTML = '<summary>' + label + '</summary>';
        $('#groups').append(group);
        const drawGroup = () => {
            group.querySelectorAll('.prm').forEach(el => el.remove());
            for (const p of list) {
                if (p.logic || (p.when && !p.when(parameters))) continue;
                if (p.field === 'delay') {
                    if (!group.querySelector('.delays')) group.insertAdjacentHTML('beforeend',
                        '<details class="delays"><summary>Delay</summary>' +
                        '<label>Chat messages<input id="native-delay" inputmode="numeric" value="' + (parameters.delay ?? 0) + '"></label>' +
                        '<small>SillyTavern waits until the chat reaches this length.</small>' +
                        '<label>Hero · Replies after qualifying<input id="delay" inputmode="numeric" value="' + (rules[target].delay ?? 0) + '"></label>' +
                        '<small>One timer for the entire entry. It resets if no opening group qualifies. Zero skips the wait.</small>' +
                        '<div class="notice" role="alert"></div></details>');
                    continue;
                }
                const row = paramRow(p, paramText(parameters, p), paramChanged(parameters, p), () =>
                    editParam(layer, p, paramValue(parameters, p), value => {
                        setParam({ entries: [parameters] }, 0, p, value);
                        drawGroup();
                    }));
                row.dataset.param = p.field;
                group.insertBefore(row, group.querySelector('.delays'));
            }
        };
        drawGroup();
    }
    const delays = $('.delays');
    delays.ontoggle = () => {
        if (delays.open) delays.scrollIntoView({ block: 'nearest' });
    };
}
function warn(message) {
    const notice = $('.notice');
    notice.textContent = message;
    notice.scrollIntoView({ block: 'center' });
}
function saveConnection(next) {
    for (const group of rows(next[target][mode])) {
        const seen = new Map();
        for (const ref of group) {
            if (!ref.state) continue;
            const testKey = ref.state === 'happened' ? 'event:' + ref.id : ref.id;
            if (seen.has(testKey)) return warn(seen.get(testKey) === ref.state
                ? 'This group already checks ' + describe(ref) + '.'
                : names[ref.id] + ' cannot be in two states at once. Choose “On its own” to make an alternative.');
            seen.set(testKey, ref.state);
        }
    }
    const model = buildModel(entries(next), openingOptions);
    const issue = model.issues.find(i => !i.warning);
    const state = issue ? null : stateForScan([], model);
    const loop = model.logic.find(n => state?.logic[n.key].reason?.startsWith('unstable dependency'));
    const problem = issue?.message ?? (loop && state.logic[loop.key].reason);
    if (problem) {
        const path = problem.replace(/^(cannot open|unstable dependency): /, '').replace(/Demo\/(?:once-)?(\w+)/g, (_, id) => names[id] ?? id);
        return warn(/cannot open|unstable dependency/.test(problem) ? 'Circular dependency in ' + path + '. Give one entry an independent way to open.' : path);
    }
    save(next);
}
function begin(index) {
    slot = index;
    let n = index;
    const all = rows(rules[target][mode]);
    homeRow = all.findIndex(row => { if (n < row.length) return true; n -= row.length; return false; });
    homeIndex = n;
    draft = structuredClone(refs(rules[target][mode])[slot]);
    if (!draft) return;
    live = !!draft.live;
    goes = all[homeRow].length > 1 ? homeRow : -1;
    condition();
}
function condition() {
    const adding = slot === undefined;
    const groups = others();
    const join = groups.length ? '<div class="setting goes">Goes with' + choices('goes', Object.fromEntries([...groups.map((row, i) => [String(i), row.map(describe).join(' + ')]), ['-1', 'On its own']]), String(goes)) + '</div>' : '';
    const field = fieldOf(draft);
    const options = rules[draft.id].moment ? { happened: 'Happened', waiting: 'Waiting', open: 'Open', closed: 'Closed' } :
        { waiting: 'Waiting', open: 'Open', closed: 'Closed' };
    const detail = rules[draft.id].opening ? '<p class="summary">' + esc(describe(draft)) + '</p>' : field ? '<label for="value">' + esc(names[draft.id] + ' · ' + field.label) + (field.numeric ? '' : ' equals') + '</label><div class="row">' +
        (field.numeric ? choices('op', { '=': '=', '>=': '≥', '<=': '≤' }, draft.op ?? '=') : '') +
        '<input id="value" aria-label="Comparison value" placeholder="' + (field.numeric ? 'Type a number, e.g. 60' : 'Type a value, e.g. detour') + '" value="' + esc(draft.value) + '"></div>' :
        '<div class="setting">' + esc(names[draft.id]) + choices('state', options, draft.state) + '</div>';
    const behavior = mode === 'when' && goes < 0 ? '<div class="setting">Opens' +
        choices('memory', { once: 'Once met', live: 'While true' }, live ? 'live' : 'once') + '</div>' : '';
    const scroll = page === 'condition' ? sheet.scrollTop : 0;
    show('condition', esc(names[target]) + ' · ' + modes[mode].toLowerCase(),
        detail + join + behavior + '<div class="notice" role="alert"></div><div class="row actions">' +
        (!adding ? button('remove', ic('trash'), 'danger', 'Remove condition') : '') +
        button('apply', ic('check') + (adding ? 'Add condition' : 'Save condition'), 'commit') + '</div>', mode, !!returnTo);
    sheet.scrollTop = scroll;
    ready();
}
// The save button says what is missing, so a blank value can't fail out of sight.
function ready() {
    const b = sheet.querySelector('[data-action="apply"]');
    if (!b || !draft.field) return;
    const numeric = fieldOf(draft).numeric, v = String(draft.value ?? '').trim();
    const missing = !v ? (numeric ? 'Type a number first' : 'Type a value first') : numeric && !Number.isFinite(Number(v)) ? 'That needs to be a number' : '';
    b.dataset.label ??= b.innerHTML;
    b.disabled = !!missing;
    b.innerHTML = missing || b.dataset.label;
}
const turns = [];
let simulation;
function restart() {
    const model = buildModel(entries(rules), openingOptions);
    simulation = { model, state: stateForScan([], model, { greeting: demoStart }), chat: [] };
    for (const mes of turns) endTurn(mes);
}
function endTurn(mes) {
    const { model, state, chat } = simulation;
    chat.push({ is_user: true, mes });
    scanLogic(state, model, chat, chat.length - 2, demoStart);
    chat.push({ is_user: false, mes: '' });
    advanceLogic(state, model, chat.at(-1), chat.length - 1);
}
function preview() {
    target = null;
    restart();
    show('preview', 'Test a message', '<small>End turn counts one empty reply. Reset starts over.</small><label>User message<input id="message" value="' + esc(test) +
        '"></label><div class="row">' + button('detour', 'Use detour', 'sub') + button('step', 'End turn', 'sub') + button('clear', 'Reset', 'sub') + '</div><small id="count"></small><div id="results"></div>', 'field', false);
    if (!rules.edith.fields?.some(f => f.id === 'route')) sheet.querySelector('[data-action="detour"]').remove();
    check();
}
function check() {
    const { model, chat } = simulation;
    const state = structuredClone(simulation.state);
    if (test) {
        chat.push({ is_user: true, mes: test });
        scanLogic(state, model, chat, chat.length - 2, demoStart);
        chat.pop();
    }
    $('#count').textContent = 'Completed replies: ' + turns.length;

    $('#results').innerHTML = ids.filter(id => !rules[id].opening).map(id => {
        const status = decision(model.nodes.get('Demo/' + id), state).status;
        cardOf(id).dataset.preview = status;
        if (rules[id].pack) bodyOf(id).dataset.preview = status;
        const detail = Object.keys(modes).filter(m => rules[id][m]).map(m =>
            modes[m] + ' ' + rows(rules[id][m]).map(group => group.map(describe).join(' and ')).join(' or '));
        if (rules[id].delay) detail.push(delayLabel(rules[id].delay));
        const parent = rules[id].parent;
        if (parent) detail.unshift(names[parent] + ' · ' + upper(decision(model.nodes.get('Demo/' + parent), state).status));
        const happened = rules[id].moment && state.logic['Demo/' + id]?.occurred !== undefined;
        return row('inspect/' + id, rules[id].pack ? 'tag' : rules[id].moment ? 'spark' : 'entry', esc(names[id]) + ' · ' + (happened ? 'Happened' : upper(status)), detail.join(' · '));
    }).join('');
}
sheet.oninput = e => {
    if (e.target.id === 'message') { test = e.target.value; check(); }
    if (e.target.id === 'value') { draft.value = e.target.value; $('.notice').textContent = ''; ready(); }
};
// A drag on the canvas can suppress the next synthesized touch click in Chrome.
// Commit on a clean tap and leave mouse/keyboard activation to click.
let pressed, sheetPress;
// A touch commit can replace the entire sheet before Chrome sends its click.
// Guard native controls (details, switches and parameter rows) as well as actions.
sheet.addEventListener('click', e => {
    if (e.detail && !sheet.contains(sheetPress)) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }
}, true);
// A destination tap can create the sheet before the browser dispatches
// its synthesized click. Only accept clicks that started on this sheet.
sheet.onpointerdown = e => {
    sheetPress = e.target;
    pressed = e.pointerType === 'touch' && e.target.closest('.commit') ? e : null;
};
sheet.onpointerup = e => {
    const start = pressed;
    pressed = null;
    if (!start || start.pointerId !== e.pointerId || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 9) return;
    const commit = e.target.closest('.commit');
    if (commit && commit === start.target.closest('.commit')) commit.click();
};
sheet.onclick = e => {
    const control = e.target.closest('[data-action]');
    if (e.detail && control !== sheetPress?.closest('[data-action]')) return;
    sheetPress = null;
    const action = control?.dataset.action;
    if (!action) return;
    const [cmd, v, m, index] = action.split('/');
    if (page === 'inspect') rememberInspector();
    const next = structuredClone(rules);
    switch (cmd) {
        case 'home': return home();
        case 'back': return inspect(returnTo ?? target, true);
        case 'editmoment': return momentForm(target);
        case 'repick': return greetingForm(target);
        case 'opening': return commitGreeting(v);
        case 'savemoment': return commitMoment();
        case 'rename': return namePack(target);
        case 'packname': return commitName(next);
        case 'members': return pickMember();
        case 'join': return placeMember(v, target);
        case 'leave': return placeMember(target, null);
        case 'content': return editNote(false);
        case 'state': draft.state = v; return condition();
        case 'params': returnTo = target; return openParameters();
        case 'saveparams': {
            const native = $('#native-delay').value.trim(), hero = $('#delay').value.trim();
            if (![native, hero].every(raw => /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)))) {
                $('.delays').open = true;
                $('.delays').parentElement.open = true;
                return warn('Enter a whole number for each delay, zero or more.');
            }
            next[target].entry = { ...parameters, delay: Number(native) };
            if (Number(hero)) next[target].delay = Number(hero);
            else delete next[target].delay;
            return save(next);
        }
        case 'inspect': return inspect(v);
        case 'out': returnTo = target; target = v; mode = m; return begin(Number(index));
        case 'gate': returnTo = target; mode = v; return begin(Number(m));
        case 'goes': goes = Number(v); return condition();
        case 'gatemode': {
            const row = (next[target].when = structuredClone(rows(next[target].when)))[v];
            const on = !row[0].live;
            row.forEach(ref => ref.live = on);
            returnTo = target;
            return save(next);
        }
        case 'memory': live = v === 'live'; return condition();
        case 'remove':
            removeCondition(next[target], mode, slot);
            return saveConnection(next);
        case 'apply': {
            if (draft.field && !draft.value.trim()) { $('.notice').textContent = 'Enter a value to compare.'; return; }
            if (draft.field && fieldOf(draft).numeric && !Number.isFinite(Number(draft.value))) { $('.notice').textContent = 'Enter a number.'; return; }
            next[target][mode] = proposed().map(row => row.map(({ fresh, ...ref }) => ref));
            returnTo ??= target;
            return saveConnection(next);
        }
        case 'op': draft.op = v; return condition();
        case 'tracker': return editNote(true, v);
        case 'step': case 'detour': case 'clear':
            if (cmd === 'step') { turns.push(test); endTurn(test); }
            if (cmd === 'clear') { turns.length = 0; restart(); }
            test = cmd !== 'detour' ? '' : '[' + rules.edith.fields.find(f => f.id === 'route').label + ': detour]';
            $('#message').value = test;
            return check();
    }
};
$('#brand').innerHTML = ic('canvas');
$('#undo').innerHTML = ic('undo');
$('#undo').onclick = undo;
$('#preview').onclick = () => { home(); preview(); };

// Use the same scrollable, foldable chip strip as the editor. Only the V2
// interactions are active in this study.
const main = $('main');
const B = {};
function bar() {
    if (!B.pbar || B.pbar.node.classList.contains('folded') !== folded) mountPieceBar({ main, root: document, B, canvas, book: 'Demo', folded: () => folded,
        setFolded(v) { folded = v; }, render: home });
    for (const chip of main.querySelectorAll('.pchip')) {
        chip.disabled = !['opens', 'closes', 'tracker', 'pack', 'moment', 'greeting'].includes(chip.dataset.piece);
        if (chip.dataset.piece === 'greeting' && !chip.dataset.ready) {
            chip.style.setProperty('--c', tones.when);
            chip.innerHTML = ic('chat') + '<span>Greeting</span>';
            chip.dataset.ready = '1';
        }
        const on = chip.dataset.piece === armed;
        chip.classList.toggle('armed', on);
        chip.setAttribute('aria-pressed', String(on));
    }
}
const hint = document.createElement('div');
hint.className = 'wiring-hint';
main.append(hint);
function banner(text) {
    hint.hidden = !text;
    hint.innerHTML = '<span>' + esc(text) + '</span><button>Cancel</button>';
    hint.querySelector('button').onclick = home;
}
const lists = document.createElement('div');
lists.className = 'unfold';
main.append(lists);
const cardOf = id => vp.querySelector('.card[data-id="id:' + id + '"]');
function positionLists() {
    if (!source || selected || lists.hidden) return;
    const c = cardOf(source)?.getBoundingClientRect();
    if (!c) return;
    const r = main.getBoundingClientRect();
    Object.assign(lists.style, { left: c.left - r.left + 'px', top: c.top - r.top + 'px', width: c.width + 'px', height: c.height + 'px' });
}
function closeLists() {
    lists.hidden = true;
    lists.replaceChildren();
    vp.classList.remove('unfolding');
}
function unfold(id) {
    if (!lists.hidden && source === id) return;
    source = id;
    if (rules[id].opening || rules[id].moment) {
        if (rules[id].opening && armed === 'closes') {
            source = null;
            return banner('Greetings can only open things. Choose another source.');
        }
        return selectSource(rules[id].opening ? 'started' : 'happened');
    }
    banner(rules[id].fields ? 'Choose a state or tracker.' : 'Choose a state.');
    const choice = (type, name, label) => '<button data-' + type + '="' + name + '"><i></i><span>' + esc(label) + '</span></button>';
    lists.innerHTML = '<div class="state-list">' + ['waiting','open','closed'].map(s => choice('state', s, upper(s))).join('') +
        '</div><div class="tracker-list">' + (rules[id].fields ?? []).filter(f => !f.list).map(f => choice('field', f.id, f.label)).join('') + '</div>';
    lists.hidden = false;
    vp.classList.add('unfolding');
    positionLists();
    const bounds = vp.getBoundingClientRect();
    const states = lists.firstElementChild.getBoundingClientRect();
    const bottom = Math.max(states.bottom, lists.lastElementChild.getBoundingClientRect().bottom);
    const dx = Math.min(0, bounds.right - 4 - states.right);
    const dy = Math.max(0, bounds.top + 4 - states.top) || Math.min(0, hint.getBoundingClientRect().top - 4 - bottom);
    if (dx || dy) {
        canvas.camera.tx += dx;
        canvas.camera.ty += dy;
        canvas.zoomAt(1);
        positionLists();
    }
    highlight();
}
function selectRow(row) {
    selectSource(row.dataset.state, row.dataset.field);
}
function selectSource(state, field) {
    selected = state ? { id: source, state } : { id: source, field, value: '' };
    closeLists();
    banner(names[source] + ' · ' + (state ? upper(state) : fieldOf(selected).label) + ' · Drag the end to another entry.');
    highlight();
    const from = 'id:' + source;
    const start = origin(selected);
    const color = armed === 'opens' ? tones.when : tones.until;
    const view = canvas.camera;
    const nearRight = start.x * view.scale + view.tx > vp.clientWidth - 80;
    const nearTop = start.y * view.scale + view.ty < 90;
    const nearBottom = start.y * view.scale + view.ty > vp.clientHeight - 155;
    const dx = nearRight ? (field ? -64 : 8) : 64;
    const dy = field ? (nearBottom ? -74 : 74) : nearRight ? (nearTop ? 74 : -74) : 0;
    const at = [start.x + dx / view.scale, start.y + dy / view.scale];
    canvas.overlay({ sel: new Set([from]), loose: { from, at, color },
        onLoose(hit, [x, y]) {
            const id = hit?.card ? key(hit.card) : packAt({ x: x - CW / 2, y: y - CH / 2 });
            if (id && id !== source) chooseCard(id);
        } });
}
// Auto-pan can put a choice under the finger that just opened the list.
let listPress;
lists.onpointerdown = e => { listPress = e.target.closest('button'); };
lists.onclick = e => {
    const row = e.target.closest('button');
    if (row && (!e.detail || row === listPress)) selectRow(row);
    listPress = null;
};
function chooseCard(id) {
    if (armed === 'tracker' && !ordinary(id)) return banner('Choose an entry with a note.');
    if (selected && rules[id].opening) return banner('Greetings are starting points. Choose another destination.');
    if (armed === 'tracker') { home(); target = id; editNote(true); return; }
    if (!selected) return unfold(id);
    if (source === id) return banner('Choose a different entry. A link needs two entries.');
    connect(selected, id, armed === 'opens' ? 'when' : 'until');
}
function connect(ref, id, kind) {
    home();
    target = id;
    mode = kind;
    slot = homeIndex = undefined;
    draft = ref;
    live = false;
    goes = -1;
    homeRow = rows(rules[id][mode]).length;
    condition();
}
function arm(piece) {
    home();
    armed = piece;
    bar();
    if (eventPiece(piece)) return banner('Tap empty space or a card to connect the ' + piece + '.');
    banner(piece === 'pack' ? 'Tap empty space or an entry to start a pack.' : piece === 'tracker' ? 'Choose an entry to open in Trackers mode.' : 'Choose a source, then a state or tracker.');
}
bar();
const strip = $('.pchips');
let drag, frame, lastTime;
const ghost = document.createElement('div');
ghost.className = 'piece-ghost';
ghost.hidden = true;
main.append(ghost);
function cardAt(x, y) {
    return ids.find(id => {
        const r = cardOf(id).getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
}
function move() {
    const { x, y } = drag;
    const rect = main.getBoundingClientRect();
    const row = [...lists.querySelectorAll('button')].find(el => {
        const r = el.getBoundingClientRect();
        return x >= r.left - 10 && x <= r.right + 10 && y >= r.top && y < r.bottom;
    });
    const point = canvas.pointAt(x, y);
    const id = cardAt(x, y) ?? (point && ['opens', 'closes'].includes(armed) ? packAt(point) : undefined);
    const hover = !row && ['opens', 'closes'].includes(armed) && id !== source ? id : undefined;
    if (hover !== drag.hover) {
        drag.hover = hover;
        drag.hoverStart = performance.now();
    }
    for (const el of lists.querySelectorAll('button')) el.classList.toggle('over', el === row);
    drag.row = row;
    drag.id = id;
    ghost.hidden = !lists.hidden && !drag.hover && !row;
    ghost.textContent = row ? row.textContent : upper(armed);
    const list = (row?.parentElement ?? (!lists.hidden && !drag.hover && lists))?.getBoundingClientRect?.();
    const right = list && list.right + 12;
    const left = list && list.left - 12;
    const width = ghost.offsetWidth / 2;
    const cx = !list ? x : right + 2 * width <= rect.right ? right + width : left - width;
    const cy = !list ? y - 48 : y - 24;
    ghost.style.left = Math.max(width + 4, Math.min(rect.width - width - 4, cx - rect.left)) + 'px';
    ghost.style.top = Math.max(25, cy - rect.top) + 'px';
}
function autoPan(now) {
    if (!drag?.moving) return;
    if (drag.hover && now - drag.hoverStart >= 350) {
        unfold(drag.hover);
        move();
    }
    const r = vp.getBoundingClientRect();
    const speed = (p, min, max) => p < min + 36 ? 1 : p > max - 36 ? -1 : 0;
    const dx = speed(drag.x, r.left, r.right);
    const dy = speed(drag.y, r.top, r.bottom);
    const elapsed = Math.min(32, now - lastTime);
    lastTime = now;
    if (!drag.row && (dx || dy) && drag.y < r.bottom && drag.y > r.top && drag.x > r.left && drag.x < r.right) {
        drag.edge ??= now;
        if (now - drag.edge > 220) {
            canvas.camera.tx += dx * elapsed * .19;
            canvas.camera.ty += dy * elapsed * .19;
            canvas.zoomAt(1);
            positionLists();
            move();
        }
    } else drag.edge = null;
    frame = requestAnimationFrame(autoPan);
}
strip.addEventListener('pointerdown', e => {
    const chip = e.target.closest('.pchip');
    if (!chip || chip.disabled || !e.isPrimary || e.button) return;
    e.stopPropagation();
    chip.setPointerCapture(e.pointerId);
    drag = { startX: e.clientX, startY: e.clientY, piece: chip.dataset.piece, pointer: e.pointerId };
}, true);
strip.addEventListener('pointermove', e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    e.stopPropagation();
    if (!drag.moving) {
        if (drag.startY - e.clientY < 9) return;
        arm(drag.piece);
        drag.moving = true;
        lastTime = performance.now();
        frame = requestAnimationFrame(autoPan);
        ghost.hidden = false;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    move();
}, true);
function finish(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    e.stopPropagation();
    cancelAnimationFrame(frame);
    ghost.hidden = true;
    const d = drag;
    drag = null;
    if (e.type !== 'pointerup') { if (d.moving) home(); return; }
    if (!d.moving) {
        if (Math.abs(e.clientX - d.startX) < 10) armed === d.piece ? home() : arm(d.piece);
    } else if (eventPiece(d.piece)) {
        const point = canvas.pointAt(e.clientX, e.clientY);
        startEvent(d.piece, point, d.id ?? (point && packAt(point)));
    } else if (d.piece === 'pack') newPack(canvas.pointAt(e.clientX, e.clientY), d.id);
    else if (d.row) selectRow(d.row);
    else if (d.id) chooseCard(d.id);
    else home();
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) strip.addEventListener(type, finish, true);
strip.addEventListener('click', e => {
    e.stopPropagation();
    const chip = e.target.closest('.pchip');
    if (e.detail === 0 && chip && !chip.disabled) arm(chip.dataset.piece);
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('.note-tab')) layer.isOpen() ? layer.close() : home(); });
let parked = null, savedTransform, savedCentres;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const inFocus = () => vp.classList.contains('focusing');
const focusRouter = createLinkEngine({ tension: .22, scales: [1, .6], clearance: 6, stub: 7 });
// Screen centres of what is drawn now, so the next arrangement can slide from there.
function centres() {
    const at = new Map();
    for (const id of ids) {
        const el = inFocus() ? vp.querySelector('.node[data-of="' + id + '"], .keep[data-id="id:' + id + '"]') : cardOf(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        at.set(id, [r.left + r.width / 2, r.top + r.height / 2]);
    }
    return at;
}
function slide(el, from) {
    if (!from || reduced.matches || !el) return;
    el.getAnimations().forEach(animation => animation.cancel());
    const r = el.getBoundingClientRect();
    const k = inFocus() ? 1 : canvas.camera.scale;
    el.animate([{ transform: 'translate(' + (from[0] - r.left - r.width / 2) / k + 'px,' + (from[1] - r.top - r.height / 2) / k + 'px)' },
        { transform: 'none' }], { duration: 240, easing: 'ease-out' });
}
function unfocus() {
    if (!inFocus()) return;
    vp.classList.remove('focusing');
    for (const n of world.querySelectorAll('.fx')) n.remove();
    if (parked) { parked.card.style.cssText = parked.css; parked.card.classList.remove('keep'); parked = null; }
    world.style.transform = savedTransform;
}
// A temporary arrangement. Card memory and camera are never written, so closing restores the author's layout.
function focusView() {
    const was = savedCentres ?? centres();
    const leaving = inFocus() || !!savedCentres;
    savedCentres = null;
    unfocus();
    if (!['inspect', 'condition'].includes(page)) {
        if (leaving) for (const [id, from] of was) slide(cardOf(id), from);
        return;
    }
    const ins = [], outs = [];
    for (const kind of Object.keys(modes)) {
        const list = page === 'condition' && draft && kind === mode ? proposed() : rows(rules[target][kind]);
        list.forEach((row, group) => row.forEach(ref => ins.push({ id: ref.id, field: ref.field, kind, group, fresh: !!ref.fresh })));
        for (const id of ids) rows(rules[id][kind]).forEach((row, group) => {
            for (const ref of row) if (ref.id === target) outs.push({ id, kind, group, field: ref.field });
        });
    }
    const width = vp.clientWidth;
    const height = sheet.getBoundingClientRect().top - vp.getBoundingClientRect().top;
    const mid = height / 2;
    vp.classList.add('focusing');
    savedTransform = world.style.transform;
    world.style.transform = 'none';
    const feeds = new Map();
    for (const o of outs) {
        if (!feeds.has(o.id)) feeds.set(o.id, []);
        feeds.get(o.id).push(o);
    }
    const mixed = [ins, ...feeds.values()].some(list => list.some(a =>
        list.some(b => b.kind === a.kind && b.group !== a.group) &&
        list.some(b => b !== a && b.kind === a.kind && b.group === a.group)));
    const half = Math.max(43, Math.min(62, width / 2 - (mixed ? 144 : 106)));
    const side = Math.max(44, Math.min(66, width / 2 - half - (mixed ? 76 : 48)));
    const card = cardOf(target);
    parked = { card, css: card.style.cssText };
    card.classList.add('keep');
    Object.assign(card.style, { left: width / 2 - half + 'px', top: mid - 30 + 'px', width: half * 2 + 'px', height: '60px' });
    const wires = [], stubs = [], badges = [];
    const home_ = id => memory.cards['id:' + id];
    const left = width / 2 - half, right = width / 2 + half;
    const obstacles = [{ id: target, x: left, y: mid - 30, w: half * 2, h: 60 }];
    const ports = new Map();
    function diamonds(id, x, bottom, w) {
        const fields = rules[id].fields ?? [];
        const points = new Map();
        ports.set(id, points);
        fields.forEach((f, index) => {
            const cx = x + w * (index + 1) / (fields.length + 1);
            // Leave a separate lane below the card for each diamond.
            const lane = Math.min(20, (fields.length - 1 - index) * 7);
            points.set(f.id, { x: cx, y: bottom + lane, bottom, n: [0, 1], card: id });
            const dot = document.createElement('i');
            dot.className = 'fx diamond';
            dot.style.left = cx + 'px';
            dot.style.top = bottom + 'px';
            world.append(dot);
        });
    }
    diamonds(target, left, mid + 30, half * 2);
    const column = (list, incoming) => {
        // Put the rightmost diamond's destination first so the other wires can pass below it.
        const mean = l => l.reduce((n, v) => n + v, 0) / l.length;
        const weight = x => {
            if (incoming) return mean(list.filter(o => o.kind === x.kind && o.group === x.group).map(o => home_(o.id).y));
            if (x.field) return -ports.get(target).get(x.field).x;
            return -right;
        };
        const unique = [...new Set([...list].sort((p, q) => weight(p) - weight(q) || home_(p.id).y - home_(q.id).y).map(x => x.id))];
        const drop = !incoming && list.some(o => o.field) ? Math.min(20, height / 10) : 0;
        const step = Math.min(66, (height - 12 - 2 * drop) / Math.max(unique.length, 1));
        const y = id => mid + drop + (unique.indexOf(id) - (unique.length - 1) / 2) * step;
        const x = () => incoming ? 4 : width - side - 4;
        for (const id of unique) {
            const b = document.createElement('button');
            const mine = incoming && page === 'condition' && list.some(o => o.id === id && o.fresh);
            b.className = 'fx node' + (rules[id].pack ? ' mini-pack' : '') + (mine ? (slot === undefined ? ' hot new' : ' hot') : '');
            b.dataset.of = id;
            const label = document.createElement('span');
            label.textContent = names[id];
            b.append(label);
            b.onclick = e => { if (page === 'inspect' && (!e.detail || downOn === b)) inspect(id); };
            Object.assign(b.style, { width: side + 'px', left: x() + 'px', top: y(id) - 17 + 'px' });
            world.append(b);
            obstacles.push({ id, x: x(), y: y(id) - 17, w: side, h: 34 });
            if (incoming) diamonds(id, x(), y(id) + 17, side);
            slide(b, was.get(id));
        }
        const wire = (from, to, kind, fresh, head) => wires.push({ id: 'fx' + wires.length, from, to, kind, fresh, head });
        const rank = k => mean(list.filter(o => o.kind === k).map(o => y(o.id)));
        const upper = rank('until') < rank('when') ? 'until' : 'when';
        function port(o) {
            const id = incoming ? o.id : target;
            if (o.field) return ports.get(id).get(o.field);
            return { x: incoming ? side + 4 : right, y: incoming ? y(id) : mid + (o.kind === upper ? -10 : 10), n: [1, 0], card: id };
        }
        // Each visible receiver has one inlet per gate, regardless of the number of sources.
        for (const [id, links] of incoming ? [[target, ins]] : feeds) {
            for (const kind of Object.keys(modes)) {
                const conditions = links.filter(o => o.kind === kind);
                if (!conditions.length) continue;
                const groups = [...new Set(conditions.map(o => o.group))].map(g => conditions.filter(o => o.group === g));
                const split = conditions.length !== links.length;
                const offset = incoming ? 15 : split ? 10 : 0;
                const cy = (incoming ? mid : y(id)) + (kind === 'when' ? -offset : offset);
                const edge = incoming ? left : x();
                const many = groups.length > 1;
                const join = conditions.length > 1;
                const end = { x: edge - (join ? 21 : 0), y: cy, n: [-1, 0], card: id };
                if (join) {
                    badges.push([end.x, cy, kind, many]);
                    stubs.push([end.x, cy, edge, cy, kind]);
                }
                groups.forEach((group, i) => {
                    let to = end;
                    if (many && group.length > 1) {
                        to = { ...end, x: end.x - 32, y: cy + (i - (groups.length - 1) / 2) * 28 };
                        badges.push([to.x, to.y, kind, false]);
                        wire({ ...to, n: [1, 0] }, end, kind, false, false);
                    }
                    for (const o of group) wire(port(o), to, kind, o.fresh, !join);
                });
            }
        }
    };
    column(ins, true);
    column(outs, false);
    focusRouter.setObstacles(obstacles);
    focusRouter.layout(wires);
    slide(card, was.get(target));
    let svg = '';
    const head = (x, y, c) => '<path fill="' + c + '" d="M' + x + ' ' + y + 'l-7,-4v8Z"/>';
    for (const { id, from, to, kind, fresh, head: tip } of wires) {
        const c = fresh && page === 'condition' ? 'var(--gold)' : tones[kind];
        const stem = from.bottom == null ? '' : 'M' + from.x + ' ' + from.bottom + 'V' + from.y;
        const d = stem + focusRouter.path(id).d;
        if (fresh && page === 'condition') svg += '<path fill="none" stroke-width="9" opacity=".3" stroke="' + c + '" d="' + d + '"/>';
        svg += '<path fill="none" stroke-width="2" stroke="' + c + '" d="' + d + '"/>' + (tip ? head(to.x, to.y, c) : '');
    }
    for (const [x1, y1, x2, y2, kind] of stubs) svg += '<path stroke-width="2" stroke="' + tones[kind] + '" d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + '"/>' + head(x2, y2, tones[kind]);
    for (const [x, y, kind, alt] of badges) { junction(world, x, y, kind, alt); world.lastChild.classList.add('fx'); }
    world.insertAdjacentHTML('afterbegin', '<svg class="fx" width="' + width + '" height="' + height + '">' + svg + '</svg>');
    if (!leaving && !reduced.matches) world.firstChild.animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, { opacity: 1 }], 340);
}
// While focused the canvas does not pan: a tap on a name recenters, a tap on empty space closes.
// Only a press that STARTED in the focus view counts: the tap that opened it still has a click coming.
let downOn = null;
$('main').addEventListener('pointerdown', e => {
    downOn = inFocus() && vp.contains(e.target) ? e.target.closest('.node') ?? e.target : null;
    if (downOn) e.stopPropagation();
}, true);
vp.addEventListener('click', e => { const began = downOn;
    downOn = null;
    if (inFocus() && began && !e.target.closest('.node, .card')) home(); });
new ResizeObserver(() => {
    if (inFocus()) focusView();
}).observe(vp);
vp.addEventListener('wheel', e => {
    if (inFocus()) { e.stopImmediatePropagation(); e.preventDefault(); }
}, { capture: true, passive: false });
// The offline canvas has no host character picker. These samples include a
// stale opening so its conditions can be repaired without deleting a row.
const speakers = { any: 'Anyone', user: 'User', char: 'Character' };
const demoStart = '@Edith.png:0';
const openings = [
    { label: 'Edith · Main', ref: { char: 'Edith.png', greeting: 0, fp: 'main' }, text: 'Edith waves from the bridge. “The river is low today.”' },
    { label: 'Edith · Alt 1', ref: { char: 'Edith.png', greeting: 1, fp: 'inn' }, text: '“Get inside!” Edith pulls you through the inn door.' },
    { label: 'Edith · Alt 2', ref: { char: 'Edith.png', greeting: 2, fp: 'old' }, text: '', missing: true },
];
const openingOptions = {
    activeAvatar: 'Edith.png',
    greetingFp: (char, n) => openings.find(g => !g.missing && g.ref.char === char && g.ref.greeting === n)?.ref.fp,
};
const ordinary = id => !rules[id].pack && !rules[id].moment && !rules[id].opening;
const eventPiece = piece => piece === 'moment' || piece === 'greeting';
let pendingEvent, eventNumber = 0;
function startEvent(piece, point, receiver) {
    if (!point) return home();
    if (receiver && rules[receiver].opening) return banner('Choose a destination or empty space.');
    home();
    pendingEvent = { point, receiver };
    if (piece === 'moment') momentForm();
    else greetingForm();
}
function momentForm(id) {
    const r = rules[id];
    const dest = !id && pendingEvent.receiver;
    const speaker = r?.by ?? 'any';
    show('moment', id ? 'Edit Moment' : 'New Moment',
        '<label>Name<input id="moment-name" maxlength="48" placeholder="Bell rings"></label>' +
        '<label>Trigger phrases · one per line<textarea id="phrases" rows="3" placeholder="ring the bell&#10;sound the alarm"></textarea></label>' +
        '<label>Listen to<select id="speaker">' + Object.entries(speakers).map(([v, label]) =>
            '<option value="' + v + '">' + label + '</option>').join('') + '</select></label>' +
        (dest ? '<label>When it happens<select id="effect"><option value="when">Open ' + esc(names[dest]) +
            '</option><option value="until">Close ' + esc(names[dest]) + '</option></select></label>' : '') +
        '<div class="notice" role="alert"></div><div class="row actions">' +
        button('savemoment', id ? 'Save Moment' : dest ? 'Create and connect' : 'Create Moment', 'commit') + '</div>', 'field', !!id);
    $('#moment-name').value = r?.label ?? '';
    $('#phrases').value = r?.entry.keys.join('\n') ?? '';
    $('#speaker').value = speaker;
}
function commitMoment() {
    const label = $('#moment-name').value.trim();
    const keys = [...new Set($('#phrases').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean))];
    if (!label || !keys.length) return warn('Add a name and at least one phrase.');
    if (ids.some(id => id !== target && names[id].toLowerCase() === label.toLowerCase())) return warn('That name is taken.');
    const item = { ...rules[target], moment: true, label, entry: { keys, text: '' } };
    if ($('#speaker').value === 'any') delete item.by;
    else item.by = $('#speaker').value;
    commitEvent(item, $('#effect')?.value);
}
function greetingForm(id) {
    show('greetings', id ? 'Change greeting' : 'Choose greeting',
        '<small>' + (id ? 'This changes every connection from this greeting.' : 'Sample openings · Preview starts with Edith’s main greeting.') + '</small>' +
        openings.map((g, i) => button('opening/' + i, ic('chat') + '<span>' + esc(g.label) +
            '<small>' + (g.missing ? 'Missing · saved reference' : esc(g.text)) + '</small></span>', 'wide')).join('') +
        '<div class="notice" role="alert"></div>', 'when', !!id);
}
function commitGreeting(i) {
    const opening = openings[i];
    const existing = ids.find(k => rules[k].opening?.ref.char === opening.ref.char &&
        rules[k].opening.ref.greeting === opening.ref.greeting);
    if (existing && existing !== target) {
        if (target) return warn('That greeting is already on the canvas.');
        if (pendingEvent.receiver) return connect({ id: existing, state: 'started' }, pendingEvent.receiver, 'when');
        home();
        canvas.centerOn('id:' + existing, false);
        return inspect(existing);
    }
    commitEvent({ opening, label: opening.label }, 'when');
}
function commitEvent(item, effect) {
    if (target) {
        returnTo = target;
        return save({ ...rules, [target]: item });
    }
    const { point, receiver } = pendingEvent;
    const start = receiver ? { x: pos(receiver).x - CW - 84, y: pos(receiver).y } : point;
    const spot = nearby(start, p => !ids.some(k => overlaps(cardBox(p), rules[k].pack ? bounds(k) : cardBox(pos(k)))));
    if (!spot) return warn('No space here. Try a clearer part of the canvas.');
    const id = (item.moment ? 'moment' : 'start') + ++eventNumber;
    const cards = structuredClone(memory.cards);
    memory.cards['id:' + id] = { ...spot, placed: true, ports: { ...pos('road').ports } };
    save({ ...rules, [id]: item }, cards);
    canvas.centerOn('id:' + id, false);
    if (receiver) connect({ id, state: item.moment ? 'happened' : 'started' }, receiver, effect);
    else inspect(id);
}

// Treat a title as a regular card for ports, routing, gestures and focus.
// The body owns only layout. Its bounds stay fixed while an entry is lifted.
const packs = () => ids.filter(id => rules[id].pack);
const members = id => ids.filter(k => rules[k].parent === id);
const pos = id => memory.cards['id:' + id];
// The canvas stores the title position. Keep the left edge fixed when the zone grows.
const titleInset = w => (w - CW) / 2;
function bounds(id) {
    const { x, y } = pos(id);
    const { w, h } = sizing?.id === id && sizing.size ? sizing.size : rules[id].frame;
    return { x: x - titleInset(w), y, w, h };
}
const zone = r => ({ ...r, y: r.y + CH, h: r.h - CH });
const bodyOf = id => world.querySelector('[data-body="' + id + '"]');
const inside = (p, r) => p.x + CW / 2 >= r.x && p.x + CW / 2 <= r.x + r.w &&
    p.y + CH / 2 >= r.y && p.y + CH / 2 <= r.y + r.h;
const packAt = p => packs().find(id => inside(p, zone(bounds(id))));
const cardBox = p => ({ x: p.x, y: p.y, w: CW, h: CH });
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function blockedFrame(r, id, joining) {
    return ids.some(k => k !== id && k !== joining && (!id || rules[k].parent !== id) &&
        (rules[k].pack ? overlaps(r, bounds(k)) : overlaps(r, cardBox(pos(k)))));
}
function drawPacks() {
    for (const id of packs()) {
        const { x, y, w, h } = zone(bounds(id));
        // Fit and loose-end targeting need the full rectangle, even for empty packs.
        const list = members(id);
        const frameKey = 'pack:' + id;
        canvas.view.R.set(frameKey, { key: frameKey, pack: id, x, y, w, h, pass: 'members',
            members: [id, ...list].map(k => 'id:' + k) });
        const card = cardOf(id);
        const count = list.length;
        card.classList.add('pack-title');
        card.querySelector('.k').textContent = count + (count === 1 ? ' entry' : ' entries');
        const body = document.createElement('div');
        body.dataset.body = id;
        body.dataset.of = 'id:' + id;
        body.className = 'pack-body';
        Object.assign(body.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
        if (!count) body.textContent = 'Drop entries here';
        const grip = document.createElement('span');
        grip.className = 'pack-size';
        grip.title = 'Resize ' + names[id];
        body.append(grip);
        world.prepend(body);
    }
}
function membership(id) {
    const { pack, parent } = rules[id];
    if (!pack) return parent ? '<div class="sec pack-members">' +
        button('inspect/' + parent, ic('tag') + '<span>' + esc(names[parent]) + '</span>' + ic('right', 's'), 'cond') +
        button('leave', 'Leave pack', 'leave') + '</div>' : '';
    const list = members(id);
    return '<div class="sec pack-members"><div class="sechead">Members · ' + list.length + '</div>' +
        list.map(k => button('inspect/' + k, '<span>' + esc(names[k]) + '</span>' +
            (rules[k].off ? '<small>Off</small>' : '') + ic('right', 's'), 'cond')).join('') +
        button('members', ic('plus') + 'Add entry', 'add-member') +
        '<small>Members wait with the pack and close when it closes. Each keeps its own gates and switch.</small></div>';
}
function pickMember() {
    const list = ids.filter(k => ordinary(k) && rules[k].parent !== target);
    show('members', 'Add to ' + esc(names[target]), list.map(k => button('join/' + k,
        '<span>' + esc(names[k]) + (rules[k].parent ? '<small>Move from ' + esc(names[rules[k].parent]) + '</small>' : '') +
        '</span>' + ic('plus'), 'cond')).join('') || '<small>All entries belong to this pack.</small>', 'pack');
}
let pendingPack, packNumber = 0;
function newPack(point, member) {
    home();
    if (!point) return;
    if (member && !ordinary(member)) {
        arm('pack');
        return banner('Choose an ordinary entry or empty space.');
    }
    pendingPack = { point, member };
    namePack();
}
function namePack(id) {
    const member = id ? null : pendingPack.member;
    show('name', id ? 'Rename pack' : 'New pack', '<label>Pack name<input id="pack-name" maxlength="48" placeholder="Search"></label>' +
        (member ? '<small>Include ' + esc(names[member]) + (rules[member].parent ? ' from ' + esc(names[rules[member].parent]) : '') + '</small>' : '') +
        '<div class="notice" role="alert"></div><div class="row actions">' +
        button('packname', id ? 'Save name' : 'Create pack', 'commit') + '</div>', 'pack', !!id);
    const input = $('#pack-name');
    input.value = id ? names[id] : '';
    input.onkeydown = e => { if (e.key === 'Enter') sheet.querySelector('.commit').click(); };
    input.focus({ preventScroll: true });
    input.select();
}
function commitName(next) {
    const name = $('#pack-name').value.trim();
    if (!name) return warn('Enter a pack name.');
    if (ids.some(id => id !== target && names[id].toLowerCase() === name.toLowerCase())) return warn('That name is taken.');
    if (target) {
        next[target].frame.name = name;
        returnTo = target;
        return save(next);
    }
    const { point, member } = pendingPack;
    const frame = { name, w: 228, h: member ? 168 : 144 };
    const start = member ? { x: pos(member).x - 24, y: pos(member).y - 84 } : { x: point.x - titleInset(frame.w), y: point.y };
    // Search outwards from the drop instead of silently enclosing unrelated cards.
    const spot = nearby(start, p => !blockedFrame({ ...frame, ...p }, null, member));
    if (!spot) return warn('No space here. Try a clearer part of the canvas.');
    const cards = structuredClone(memory.cards);
    const id = 'pack' + ++packNumber;
    memory.cards['id:' + id] = { ...spot, x: spot.x + titleInset(frame.w), placed: true, ports: { ...pos('road').ports } };
    next[id] = { pack: true, frame };
    if (member) {
        next[member].parent = id;
        Object.assign(pos(member), { x: spot.x + 24, y: spot.y + 84 });
    }
    save(next, cards);
    canvas.centerOn('id:' + id, false);
    inspect(id);
}
function nearby(start, free) {
    if (free(start)) return start;
    for (let radius = 1; radius <= 40; radius++) {
        for (let j = 0; j <= 2 * radius; j++) {
            const i = j % 2 ? -(j + 1) / 2 : j / 2;
            for (const [dx, dy] of [[i, radius], [i, -radius], [radius, i], [-radius, i]]) {
                const p = { x: start.x + dx * 24, y: start.y + dy * 24 };
                if (free(p)) return p;
            }
        }
    }
}
function placeMember(id, parent) {
    const cards = structuredClone(memory.cards);
    const before = rules[id].parent;
    const r = bounds(parent || before);
    Object.assign(pos(id), { x: r.x + (parent ? 24 : r.w + 24), y: r.y + 84 });
    returnTo = parent || before;
    finishMove(id, cards, parent);
}
function rejectMove(cards, text) {
    memory.cards = cards;
    draw();
    home();
    banner(text);
    hint.querySelector('button').textContent = 'OK';
}
function finishMove(id, cards, parent) {
    const next = structuredClone(rules);
    const at = pos(id);
    if (rules[id].pack) {
        if (blockedFrame(bounds(id), id)) return rejectMove(cards, 'Move the pack clear of other cards.');
    } else if (parent) {
        const r = bounds(parent);
        const others = members(parent).filter(k => k !== id);
        const size = p => ({ w: Math.max(r.w, p.x - r.x + CW + 24), h: Math.max(r.h, p.y - r.y + CH + 24) });
        const spot = nearby({ x: Math.max(at.x, r.x + 24), y: Math.max(at.y, r.y + 84) }, p =>
            p.x >= r.x + 24 && p.y >= r.y + 84 &&
            !others.some(k => Math.abs(pos(k).x - p.x) < CW + 18 && Math.abs(pos(k).y - p.y) < CH + 18) &&
            !blockedFrame({ ...r, ...size(p) }, parent, id));
        if (!spot) return rejectMove(cards, 'Make room around the pack before adding this entry.');
        Object.assign(at, spot);
        Object.assign(next[parent].frame, size(spot));
        next[id].parent = parent;
        if (rules[id].parent !== parent) {
            const problem = buildModel(entries(next), openingOptions).issues.find(i => !i.warning);
            if (problem) return rejectMove(cards, problem.message.replace(/Demo\/(\w+)/g, (_, k) => names[k] || k));
        }
    } else {
        delete next[id].parent;
        const spot = nearby(at, p => !ids.some(k => k !== id &&
            overlaps(cardBox(p), rules[k].pack ? bounds(k) : cardBox(pos(k)))));
        if (!spot) return rejectMove(cards, 'No room for this entry here.');
        Object.assign(at, spot);
    }
    if (parent && !rules[id].pack) pos(parent).x = bounds(parent).x + titleInset(next[parent].frame.w);
    save(next, cards);
}

let movingCard, sizing;
function startMove(card, pointer) {
    const id = key(card.dataset.id);
    movingCard = { id, pointer, cards: structuredClone(memory.cards) };
    if (rules[id].pack) canvas.setPicked(new Set([id, ...members(id)].map(k => 'id:' + k)), true);
}
vp.addEventListener('pointermove', e => {
    if (movingCard?.pointer !== e.pointerId || rules[movingCard.id].pack) return;
    const over = ordinary(movingCard.id) && packAt(pos(movingCard.id));
    for (const id of packs()) bodyOf(id)?.classList.toggle('receiving', over === id);
});
for (const type of ['pointerup', 'pointercancel']) vp.addEventListener(type, e => {
    if (movingCard?.pointer !== e.pointerId) return;
    const { id, cards } = movingCard;
    movingCard = null;
    canvas.setPicked(new Set(), true);
    const start = cards['id:' + id];
    for (const body of world.querySelectorAll('.receiving')) body.classList.remove('receiving');
    if (pos(id).x === start.x && pos(id).y === start.y) return;
    if (type === 'pointercancel') { memory.cards = cards; draw(); return; }
    finishMove(id, cards, ordinary(id) && packAt(pos(id)));
});
vp.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.pack-size');
    if (!grip || armed || !sheet.hidden || !e.isPrimary) return;
    e.stopImmediatePropagation();
    const id = grip.parentElement.dataset.body;
    sizing = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, frame: bounds(id) };
    vp.setPointerCapture(e.pointerId);
}, true);
vp.addEventListener('pointermove', e => {
    if (sizing?.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const { id, x, y, frame } = sizing;
    const scale = canvas.camera.scale;
    const list = members(id);
    const w = Math.max(216, Math.round(frame.w + (e.clientX - x) / scale), ...list.map(k => pos(k).x - frame.x + CW + 24));
    const h = Math.max(132, Math.round(frame.h + (e.clientY - y) / scale), ...list.map(k => pos(k).y - frame.y + CH + 24));
    sizing.blocked = blockedFrame({ ...frame, w, h }, id);
    bodyOf(id).classList.toggle('blocked-size', sizing.blocked);
    if (sizing.blocked) return;
    sizing.size = { w, h };
    // The title owns the wire endpoints. Recompute them at most once per paint.
    sizing.paint ??= requestAnimationFrame(() => {
        sizing.paint = null;
        pos(id).x = frame.x + titleInset(sizing.size.w);
        canvas.render();
        decorate();
        bodyOf(id).classList.toggle('blocked-size', sizing.blocked);
    });
}, true);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) vp.addEventListener(type, e => {
    if (sizing?.pointer !== e.pointerId) return;
    e.stopImmediatePropagation();
    const { id, size, frame, paint } = sizing;
    cancelAnimationFrame(paint);
    sizing = null;
    pos(id).x = frame.x + titleInset(frame.w);
    if (type !== 'pointerup' || !size) return draw();
    const cards = structuredClone(memory.cards);
    const next = structuredClone(rules);
    Object.assign(next[id].frame, size);
    pos(id).x = frame.x + titleInset(size.w);
    save(next, cards);
}, true);
draw();
home();

// Mock-only handoff. Let the existing canvas own taps, immediate pans and
// pinches. After a stationary press, hand the pointer to its usual card drag.
let hold;
function clearHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    hold.card.classList.remove('lifted');
    hold = null;
}
vp.addEventListener('pointerdown', e => {
    if (!e.isTrusted) return;
    clearHold();
    const card = e.target.closest('.card');
    if (!card || !e.isPrimary || e.button || armed || !sheet.hidden) return;
    if (e.pointerType === 'mouse') {
        startMove(card, e.pointerId);
        // Expose the whole card as the native grip for this press only.
        card.dataset.grip = card.dataset.id;
        setTimeout(() => delete card.dataset.grip, 0);
        return;
    }
    hold = { card, pointer: e.pointerId, x: e.clientX, y: e.clientY };
    hold.timer = setTimeout(() => {
        hold.ready = true;
        card.classList.add('lifted');
        navigator.vibrate?.(10);
    }, 350);
}, true);
vp.addEventListener('pointermove', e => {
    if (!hold || e.pointerId !== hold.pointer) return;
    if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) <= 7) return;
    const { card, ready, x, y } = hold;
    clearHold();
    if (!ready) return;
    canvas.pause();
    canvas.resume();
    startMove(card, e.pointerId);
    card.querySelector('[data-grip]').dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true,
        clientX: x, clientY: y, buttons: 1,
    }));
}, true);
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) vp.addEventListener(type, e => {
    if (!hold || e.pointerId !== hold.pointer) return;
    if (hold.ready && type === 'pointerup') {
        e.stopPropagation();
        canvas.pause();
        canvas.resume();
    }
    clearHold();
}, true);
vp.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('blur', clearHold);
