// Disposable mobile interaction study. Use the existing canvas, loose end and link router.
import { createLinkEngine } from '../../src/link-engine/index.js';
import { mountPieceBar, BAR } from '../../src/ui/piecebar.js';
import { mountCanvas } from '../../src/ui/canvas.js';
import { canvasBook, LR } from '../../src/ui/canvas-graph.js';
import { ic } from '../../src/ui/icons.js';
import { buildModel } from '../../src/engine/model.js';
import { stateForScan } from '../../src/engine/turn.js';
import { decision, advanceLogic, scanLogic } from '../../src/engine/logic.js';

// Shelved in Logic V2 (Glue, Switch, Lock), or replaced by a setting on the receiving entry (Wait, now Delay).
for (const k of ['glue', 'switch', 'lock', 'wait']) BAR.splice(BAR.findIndex(p => p.k === k), 1);
const $ = s => document.querySelector(s);
const sheet = $('#sheet');
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const names = { road: 'Road', mill: 'Mill', edith: 'Edith', inn: 'Inn', ferry: 'Ferry', warden: 'Warden', flood: 'Flood' };
const ids = Object.keys(names);
const upper = s => s[0].toUpperCase() + s.slice(1);
const key = k => k.replace(/^id:/, '');
const modes = { when: 'Opens when', until: 'Closes when' };
const tones = { when: 'var(--p-open)', until: 'var(--p-close)', field: 'var(--p-track)' };
const original = {
    road: { until: [{ id: 'edith', field: 'route', value: 'detour' }] },
    mill: { when: [[{ id: 'road', state: 'closed' }], [{ id: 'edith', field: 'trust', op: '>=', value: '60' }]] },
    inn: { when: [{ id: 'road', state: 'open' }] },
    ferry: { when: [{ id: 'mill', state: 'open' }], until: [{ id: 'flood', state: 'open' }] },
    warden: { when: [{ id: 'mill', state: 'open' }] },
    flood: {},
    edith: { fields: [{ id: 'route', label: 'Route', start: 'main road', prompt: 'Record which route Edith chooses.' },
        { id: 'outfit', label: 'Outfit', start: 'Blue coat', prompt: 'Record changes to her outfit.' },
        { id: 'trust', label: 'Trust', start: '40', numeric: true, prompt: 'Track trust from 0 to 100.' }] },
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
const gap = Math.round(worldHeight * .33);
const memory = { placed: true, camera: { x: Math.round(vp.clientWidth / 2 - 150), y: Math.max(55, Math.round((innerHeight - 116) / 2 - gap - 30)), zoom: 1 }, cards: {
    'id:road': { x: 10, y: 0, placed: true }, 'id:mill': { x: 124, y: gap * 2, placed: true },
    'id:edith': { x: 76, y: gap, placed: true }, 'id:inn': { x: 230, y: 20, placed: true },
    'id:ferry': { x: 260, y: gap * 2.6, placed: true }, 'id:warden': { x: 0, y: gap * 2.7, placed: true }, 'id:flood': { x: 270, y: gap * 1.4, placed: true },
} };
const fieldOf = ref => rules[ref.id].fields?.find(f => f.id === ref.field);
const caption = ref => ref.field ? fieldOf(ref).label + ' ' + ({ '>=': '≥', '<=': '≤' }[ref.op] ?? '=') + ' ' + (ref.value || '…') : upper(ref.state);
const describe = ref => names[ref.id] + (ref.field ? ' · ' : ' is ') + caption(ref);
let armed, source, selected, editingField, folded = false;
const keywords = { road: ['road', 'path'], mill: ['mill', 'waterwheel'], edith: ['Edith'], inn: ['inn'], ferry: ['ferry'], warden: ['warden'], flood: ['flood'] };
const lore = {
    road: 'The old road follows the river upstream. A faded sign points toward the mill.',
    mill: 'An abandoned waterwheel turns slowly in the shallows.',
    edith: 'Edith knows the paths along the river. She wears a blue coat and usually takes the main road.',
    inn: 'A roadside inn.', ferry: 'A flat ferry.', warden: 'The river warden.', flood: 'The river bursts its banks.',
};
for (const id of ids) rules[id].entry = { keys: keywords[id], text: lore[id] };
function entries(data, draw = false) {
    const helpers = [];
    const result = ids.map((id, uid) => {
        const { entry, off, ...logic } = data[id];
        const plain = gate => rows(gate).map(row => row.map(({ live, fresh, ...ref }) => ref));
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
        return { uid, world: 'Demo', comment: names[id], key: entry.keys,
            content: entry.text, disable: !!off, extensions: { wihero: draw ? drawing : { id, logic } } };
    });
    return result.concat(helpers);
}
for (const c of Object.values(memory.cards)) c.ports = { gin: 'left', cin: 'left', gout: 'right', cout: 'right' };
const canvas = mountCanvas(vp, {
    dir: LR,
    book: () => ({ m: graph, memory }), save() {}, explaining: () => false,
    open: k => inspect(key(k)), tapEmpty: home, holdEmpty: home, undo, toast() {},
    tapTarget(hit) {
        if (armed) {
            if (hit?.card) chooseCard(key(hit.card));
            return !!hit;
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
    graph = canvasBook({ entries: entries(rules, true) });
    canvas.render();
    decorate(); // wires must exist before a focus view moves a card
    $('#undo').disabled = history.length === 0;
}
function highlight() {
    for (const card of vp.querySelectorAll('.card')) {
        const id = key(card.dataset.id);
        card.toggleAttribute('data-current', !!target && id === target);
        card.toggleAttribute('data-pick', !!selected && id !== source);
        card.classList.toggle('unfolded', id === source && !selected);
        if (!card.querySelector('.sockets')) {
            const dots = document.createElement('span');
            dots.className = 'sockets';
            dots.innerHTML = '<span class="states"><i></i><i></i><i></i></span><span class="fields">' +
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
    return card.querySelectorAll('.states i')[states.indexOf(ref.state)];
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
                wires.push({ id: id + '-' + kind + '-' + slot, from: origin(ref), to: end, kind, slot });
                slot++;
            }
        });
    }
    router.layout(wires);
    for (const { id, from, to, kind, slot } of wires) {
        const index = canvas.view.links.push({ kind: kind === 'when' ? 'open' : 'close', from: from.card, to: to.card, id, slot }) - 1;
        const path = router.path(id).d;
        const color = tones[kind];
        svg.insertAdjacentHTML('beforeend', '<g data-of="' + from.card + ' ' + to.card + '">' +
            '<path stroke="' + color + '" d="' + path + '"/>' +
            '<path class="head" style="fill:' + color + '" d="M' + (to.x - 6) + ',' + to.y + 'l-8,-4v8Z"/>' +
            '<path class="lhit" data-link="' + index + '" d="' + path + '"/></g>');
    }
    world.prepend(svg);
}
function decorate() {
    if (!world.querySelector('.routed')) {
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
function save(next) {
    history.push(rules);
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
    rules = history.pop();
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
        const delay = kind === 'when' ? button('delay', r.delay ? delayLabel(r.delay) : 'Delay', 'delay') : '';
        return list.length || (kind === 'when' && r.delay) ? '<div class="sec" style="--c:' + tones[kind] + '"><div class="sechead">' + modes[kind] + delay + '</div>' +
            list.map((row, ri) => (ri ? '<em>or</em>' : '') + '<div class="gate">' +
                (kind === 'when' ? button('gatemode/' + ri, row[0].live ? 'While true' : 'Once met', 'gmode') : '') +
                row.map(ref => button('gate/' + kind + '/' + flat++, '<span>' + esc(describe(ref)) + '</span>' + ic('right', 's'), 'cond')).join('') + '</div>').join('') + '</div>' : '';
    };
    const fields = r.fields?.map(f => button('tracker/' + f.id,
        '<span>' + esc(f.label) + '</span><small>' + esc(f.start ?? '') + '</small>' + ic('right', 's'), 'cond field')).join('');
    const outgoing = [];
    for (const owner of ids) for (const kind of Object.keys(modes)) {
        refs(rules[owner][kind]).forEach((ref, index) => {
            if (ref.id !== id) return;
            outgoing.push(button(['out', owner, kind, index].join('/'),
                '<span>' + names[owner] + '<small>' + modes[kind] + ' ' + esc(describe(ref)) +
                '</small></span>' + ic('right', 's'), 'cond'));
        });
    }
    const owned = section('when') + section('until') +
        (fields ? '<div class="sec"><div class="sechead">Tracker fields</div>' + fields + '</div>' : '');
    const affects = outgoing.length ? '<details' + (expanded ? ' open' : '') + '><summary>Affects (' +
        outgoing.length + ')</summary>' + outgoing.join('') + '</details>' : '';
    show('inspect', names[id], '<small class="act">Keywords: ' + esc(r.entry.keys.join(', ') || 'None') + '</small>' +
        (owned || affects ? owned + affects : '<small>Add a connection on the canvas.</small>'), 'when', false);
    sheet.scrollTop = inspectorScroll;
    sheet.querySelector('.head h2').insertAdjacentHTML('afterend', button('content', ic('edit') + 'Edit', 'edit-content') +
        button('toggle', r.off ? 'Off' : 'On', 'sw' + (r.off ? '' : ' on')));
}
function openContent() {
    const entry = rules[target].entry;
    show('content', names[target], '<label>Keywords<input id="keywords" value="' + esc(entry.keys.join(', ')) +
        '"></label><label for="entry-text">Entry content</label><textarea id="entry-text">' + esc(entry.text) +
        '</textarea><div class="row actions">' + button('back', 'Cancel') + button('write', ic('check') + 'Save entry', 'commit') + '</div>');
}
function removeCondition(config, kind, index) {
    let n = Number(index);
    const list = structuredClone(rows(config[kind]));
    for (const row of list) { if (n >= 0 && n < row.length) { row.splice(n, 1); break; } n -= row.length; }
    const kept = list.filter(r => r.length);
    if (kept.length) config[kind] = kept; else delete config[kind];
}
const delayLabel = n => 'After ' + n + (n === 1 ? ' reply' : ' replies');
function editDelay() {
    show('delay', names[target] + ' · Delay',
        '<label>Completed replies after qualifying<input id="delay" inputmode="numeric" value="' +
        (rules[target].delay ?? 0) + '"></label><small>Zero opens immediately. If no group stays true, the count resets.</small>' +
        '<div class="notice" role="alert"></div><div class="row actions">' + button('setdelay', 'Save delay', 'commit') + '</div>');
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
            if (seen.has(ref.id)) return warn(seen.get(ref.id) === ref.state
                ? 'This group already checks ' + describe(ref) + '.'
                : names[ref.id] + ' cannot be in two states at once. Choose “On its own” to make an alternative.');
            seen.set(ref.id, ref.state);
        }
    }
    const model = buildModel(entries(next));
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
    const detail = field ? '<label for="value">' + esc(names[draft.id] + ' · ' + field.label) + (field.numeric ? '' : ' equals') + '</label><div class="row">' +
        (field.numeric ? choices('op', { '=': '=', '>=': '≥', '<=': '≤' }, draft.op ?? '=') : '') +
        '<input id="value" aria-label="Comparison value" placeholder="' + (field.numeric ? 'Type a number, e.g. 60' : 'Type a value, e.g. detour') + '" value="' + esc(draft.value) + '"></div>' :
        '<div class="setting">' + names[draft.id] + ' is' + choices('state', { waiting: 'Waiting', open: 'Open', closed: 'Closed' }, draft.state) + '</div>';
    const behavior = mode === 'when' && goes < 0 ? '<div class="setting">Opens' +
        choices('memory', { once: 'Once met', live: 'While true' }, live ? 'live' : 'once') + '</div>' : '';
    const scroll = page === 'condition' ? sheet.scrollTop : 0;
    show('condition', names[target] + ' · ' + modes[mode].toLowerCase(),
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
function tracker(id) {
    editingField = id;
    const f = rules[target].fields?.find(x => x.id === id);
    show('tracker', names[target] + ' · Tracker', '<label>Field name<input id="label" placeholder="Location" value="' + esc(f?.label ?? '') +
        '"></label><label>Starting value<input id="start" value="' + esc(f?.start ?? '') +
        '"></label><label>When should the writer update it?<textarea rows="2" id="prompt">' + esc(f?.prompt ?? '') +
        '</textarea></label><div class="notice" role="alert"></div><div class="row actions">' + button('field', 'Save field', 'commit') + '</div>', 'field');
}
const turns = [];
let simulation;
function restart() {
    const model = buildModel(entries(rules));
    simulation = { model, state: stateForScan([], model), chat: [] };
    for (const mes of turns) endTurn(mes);
}
function endTurn(mes) {
    const { model, state, chat } = simulation;
    chat.push({ is_user: true, mes });
    scanLogic(state, model, chat, chat.length - 2);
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
        scanLogic(state, model, chat, chat.length - 2);
        chat.pop();
    }
    $('#count').textContent = 'Completed replies: ' + turns.length;

    $('#results').innerHTML = ids.map(id => {
        const status = decision(model.nodes.get('Demo/' + id), state).status;
        const detail = Object.keys(modes).filter(m => rules[id][m]).map(m =>
            modes[m] + ' ' + rows(rules[id][m]).map(group => group.map(describe).join(' and ')).join(' or '));
        if (rules[id].delay) detail.push(delayLabel(rules[id].delay));
        return row('inspect/' + id, 'entry', names[id] + ' · ' + upper(status), detail.join(' · '));
    }).join('');
}
sheet.oninput = e => {
    if (e.target.id === 'message') { test = e.target.value; check(); }
    if (e.target.id === 'value') { draft.value = e.target.value; $('.notice').textContent = ''; ready(); }
};
// A drag on the canvas can suppress the next synthesized touch click in Chrome.
// Commit on a clean tap and leave mouse/keyboard activation to click.
let pressed, sheetPress;
// A destination tap can create the sheet before the browser dispatches
// its synthesized click. Only accept clicks that started on this sheet.
sheet.onpointerdown = e => {
    sheetPress = e.target.closest('[data-action]');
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
    if (e.detail && control !== sheetPress) return;
    sheetPress = null;
    const action = control?.dataset.action;
    if (!action) return;
    const [cmd, v, m, index] = action.split('/');
    if (page === 'inspect') {
        inspectorScroll = sheet.scrollTop;
        expanded = !!sheet.querySelector('details[open]');
    }
    const next = structuredClone(rules);
    switch (cmd) {
        case 'home': return home();
        case 'back': return inspect(returnTo ?? target, true);
        case 'content': returnTo = target; return openContent();
        case 'toggle': next[target].off = !next[target].off; returnTo = target; return save(next);
        case 'state': draft.state = v; return condition();
        case 'write':
            next[target].entry = { keys: $('#keywords').value.split(',').map(k => k.trim()).filter(Boolean), text: $('#entry-text').value };
            returnTo = target;
            return save(next);
        case 'delay': returnTo = target; return editDelay();
        case 'setdelay': {
            const raw = $('#delay').value.trim();
            if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) return warn('Enter a whole number of replies, zero or more.');
            if (Number(raw)) next[target].delay = Number(raw);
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
        case 'tracker': returnTo = target; return tracker(v);
        case 'field': {
            const label = $('#label').value.trim();
            if (!label || ids.some(id => rules[id].fields?.some(f => (id !== target || f.id !== editingField) && f.label.toLowerCase() === label.toLowerCase()))) {
                $('.notice').textContent = 'Give the field a unique name.'; return;
            }
            const list = next[target].fields ??= [];
            let f = list.find(x => x.id === editingField);
            if (!f) { let n = 0; while (list.some(item => item.id === 'custom' + n)) n++; f = { id: 'custom' + n }; list.push(f); }
            Object.assign(f, { label, start: $('#start').value, prompt: $('#prompt').value });
            if (f.numeric && !Number.isFinite(Number(f.start))) { $('.notice').textContent = 'Enter a number.'; return; }
            return save(next);
        }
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
        chip.disabled = !['opens', 'closes', 'tracker'].includes(chip.dataset.piece);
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
    banner(rules[id].fields ? 'Choose a state or tracker.' : 'Choose a state.');
    const choice = (type, name, label) => '<button data-' + type + '="' + name + '"><i></i><span>' + esc(label) + '</span></button>';
    lists.innerHTML = '<div class="state-list">' + ['waiting','open','closed'].map(s => choice('state', s, upper(s))).join('') +
        '</div><div class="tracker-list">' + (rules[id].fields ?? []).map(f => choice('field', f.id, f.label)).join('') + '</div>';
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
    const { state, field } = row.dataset;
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
        onLoose(hit) { if (hit?.card && hit.card !== from) chooseCard(key(hit.card)); } });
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
    if (armed === 'tracker') { home(); target = id; tracker(); return; }
    if (!selected) return unfold(id);
    if (source === id) return banner('Choose a different entry. A link needs two entries.');
    const ref = selected;
    const kind = armed === 'opens' ? 'when' : 'until';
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
    banner(piece === 'tracker' ? 'Choose an entry for the tracker.' : 'Choose a source, then a state or tracker.');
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
    const id = cardAt(x, y);
    const hover = !row && armed !== 'tracker' && id !== source ? id : undefined;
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
    } else if (d.row) selectRow(d.row);
    else if (d.id) chooseCard(d.id);
    else home();
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) strip.addEventListener(type, finish, true);
strip.addEventListener('click', e => {
    e.stopPropagation();
    const chip = e.target.closest('.pchip');
    if (e.detail === 0 && chip && !chip.disabled) arm(chip.dataset.piece);
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') home(); });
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
    if (!['inspect', 'condition', 'delay', 'tracker'].includes(page)) {
        if (leaving) for (const [id, from] of was) slide(cardOf(id), from);
        return;
    }
    const ins = [], outs = [];
    for (const kind of Object.keys(modes)) {
        const list = page === 'condition' && draft && kind === mode ? proposed() : rows(rules[target][kind]);
        list.forEach((row, group) => row.forEach(ref => ins.push({ id: ref.id, kind, group, fresh: !!ref.fresh })));
        for (const id of ids) if (refs(rules[id][kind]).some(ref => ref.id === target)) outs.push({ id, kind });
    }
    const width = vp.clientWidth;
    const height = sheet.getBoundingClientRect().top - vp.getBoundingClientRect().top;
    const mid = height / 2;
    vp.classList.add('focusing');
    savedTransform = world.style.transform;
    world.style.transform = 'none';
    const mixed = ins.some(a => ins.some(b => b.kind === a.kind && b.group !== a.group) &&
        ins.some(b => b !== a && b.kind === a.kind && b.group === a.group));
    const half = Math.max(43, Math.min(62, width / 2 - (mixed ? 134 : 100)));
    const side = Math.max(44, Math.min(66, width / 2 - half - (mixed ? 68 : 40)));
    const card = cardOf(target);
    parked = { card, css: card.style.cssText };
    card.classList.add('keep');
    Object.assign(card.style, { left: width / 2 - half + 'px', top: mid - 30 + 'px', width: half * 2 + 'px', height: '60px' });
    const wires = [], stubs = [], badges = [];
    const home_ = id => memory.cards['id:' + id];
    const left = width / 2 - half, right = width / 2 + half;
    const column = (list, incoming) => {
        // Side from the link, order from the author's layout; members of one gate stay together.
        const mean = l => l.reduce((n, v) => n + v, 0) / l.length;
        const weight = x => incoming ? mean(list.filter(o => o.kind === x.kind && o.group === x.group).map(o => home_(o.id).y)) : home_(x.id).y;
        const unique = [...new Set([...list].sort((p, q) => weight(p) - weight(q) || home_(p.id).y - home_(q.id).y).map(x => x.id))];
        const step = Math.min(66, (height - 12) / Math.max(unique.length, 1));
        const y = id => mid + (unique.indexOf(id) - (unique.length - 1) / 2) * step;
        const x = () => incoming ? 4 : width - side - 4;
        for (const id of unique) {
            const b = document.createElement('button');
            const mine = incoming && page === 'condition' && list.some(o => o.id === id && o.fresh);
            b.className = 'fx node' + (mine ? (slot === undefined ? ' hot new' : ' hot') : '');
            b.dataset.of = id;
            b.textContent = names[id];
            b.onclick = e => { if (page === 'inspect' && (!e.detail || downOn === b)) inspect(id); };
            Object.assign(b.style, { width: side + 'px', left: x() + 'px', top: y(id) - 17 + 'px' });
            world.append(b);
            slide(b, was.get(id));
        }
        const wire = (from, to, kind, fresh, head) => wires.push({ id: 'fx' + wires.length, from, to, kind, fresh, head });
        const port = (id, at) => ({ x: at, y: y(id), n: [1, 0], card: id });
        if (!incoming) {
            const rank = k => mean(list.filter(o => o.kind === k).map(o => y(o.id)));
            const upper = rank('until') < rank('when') ? 'until' : 'when';
            for (const { id, kind } of list) wire({ x: right, y: mid + (kind === upper ? -10 : 10), n: [1, 0], card: target },
                { x: x(), y: y(id), n: [-1, 0], card: id }, kind, false, true);
            return;
        }
        for (const kind of Object.keys(modes)) {
            const mineKind = list.filter(o => o.kind === kind);
            const groups = [...new Set(mineKind.map(o => o.group))].map(g => mineKind.filter(o => o.group === g));
            const cy = mid + (kind === 'when' ? -15 : 15);
            const inlet = { x: left, y: cy, n: [-1, 0], card: target };
            const many = groups.length > 1;
            const or = { x: left - 17, y: cy, n: [-1, 0], card: target };
            const next = many ? or : inlet;
            if (many) { badges.push([or.x, cy, kind, true]); stubs.push([or.x, cy, left, cy, kind, true]); }
            for (const group of groups) {
                if (group.length === 1) { wire(port(group[0].id, side + 4), next, kind, group[0].fresh, !many); continue; }
                const and = { x: left - (many ? 45 : 17), y: many ? mean(group.map(o => y(o.id))) : cy, n: [-1, 0], card: target };
                badges.push([and.x, and.y, kind, false]);
                for (const o of group) wire(port(o.id, side + 4), and, kind, o.fresh, false);
                if (many) wire({ x: and.x, y: and.y, n: [1, 0], card: target }, or, kind, false, false);
                else stubs.push([and.x, cy, left, cy, kind, true]);
            }
        }
    };
    column(ins, true);
    column(outs, false);
    focusRouter.setObstacles([]);
    focusRouter.layout(wires);
    slide(card, was.get(target));
    let svg = '';
    const head = (x, y, c) => '<path fill="' + c + '" d="M' + x + ' ' + y + 'l-7,-4v8Z"/>';
    for (const { id, to, kind, fresh, head: tip } of wires) {
        const c = fresh && page === 'condition' ? 'var(--gold)' : tones[kind], d = focusRouter.path(id).d;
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
    downOn = inFocus() && vp.contains(e.target) ? e.target : null;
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
