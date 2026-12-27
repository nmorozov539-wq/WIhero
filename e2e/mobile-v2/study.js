// Disposable mobile interaction study. Use the existing canvas, loose end and link router.
import { createLinkEngine } from '../../src/link-engine/index.js';
import { mountPieceBar } from '../../src/ui/piecebar.js';
import { mountCanvas } from '../../src/ui/canvas.js';
import { canvasBook, LR } from '../../src/ui/canvas-graph.js';
import { ic } from '../../src/ui/icons.js';
import { buildModel } from '../../src/engine/model.js';
import { stateForScan } from '../../src/engine/turn.js';
import { decision } from '../../src/engine/logic.js';

const $ = s => document.querySelector(s);
const sheet = $('#sheet');
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const names = { road: 'Road', mill: 'Mill', edith: 'Edith' };
const ids = Object.keys(names);
const upper = s => s[0].toUpperCase() + s.slice(1);
const key = k => k.replace(/^id:/, '');
const modes = { when: 'Opens when', until: 'Closes when' };
const tones = { when: 'var(--p-open)', until: 'var(--p-close)', field: 'var(--p-track)' };
const original = {
    road: { until: [{ id: 'edith', field: 'route', value: 'detour' }] },
    mill: { when: [{ id: 'road', state: 'closed' }] },
    edith: { fields: [{ id: 'route', label: 'Route', start: 'main road', prompt: 'Record which route Edith chooses.' },
        { id: 'outfit', label: 'Outfit', start: 'Blue coat', prompt: 'Record changes to her outfit.' },
        { id: 'trust', label: 'Trust', start: '40', numeric: true, prompt: 'Track trust from 0 to 100.' }] },
};
// The study offers one AND row or one alternative per wire.
const refs = gate => gate?.flat() ?? [];
const isAny = gate => Array.isArray(gate?.[0]);
const combine = (items, any) => any && items.length > 1 ? items.map(item => [item]) : items;
let slot, any;
let rules = structuredClone(original);
let target = 'mill', mode = 'when', draft, live, page, test = '', graph;
const history = [];
const vp = $('.vp');
const worldHeight = Math.min(640, innerHeight - 130);
const gap = Math.round(worldHeight * .33);
const memory = { placed: true, camera: { x: Math.round(vp.clientWidth / 2 - 150), y: Math.max(55, Math.round((innerHeight - 116) / 2 - gap - 30)), zoom: 1 }, cards: {
    'id:road': { x: 10, y: 0, placed: true }, 'id:mill': { x: 124, y: gap * 2, placed: true },
    'id:edith': { x: 76, y: gap, placed: true },
} };
const fieldOf = ref => rules[ref.id].fields?.find(f => f.id === ref.field);
const caption = ref => ref.field ? fieldOf(ref).label + ' ' + ({ '>=': '≥', '<=': '≤' }[ref.op] ?? '=') + ' ' + (ref.value || '…') : upper(ref.state);
const describe = ref => names[ref.id] + (ref.field ? ' · ' : ' is ') + caption(ref);
let armed, source, selected, editingField, folded = false;
const keywords = { road: ['road', 'path'], mill: ['mill', 'waterwheel'], edith: ['Edith'] };
const lore = {
    road: 'The old road follows the river upstream. A faded sign points toward the mill.',
    mill: 'An abandoned waterwheel turns slowly in the shallows.',
    edith: 'Edith knows the paths along the river. She wears a blue coat and usually takes the main road.',
};
for (const id of ids) rules[id].entry = { keys: keywords[id], text: lore[id] };
function entries(data, draw = false) {
    return ids.map((id, uid) => {
        const { entry, ...logic } = data[id];
        // One placeholder per inlet keeps the native socket without
        // legacy junctions. wireCards draws every actual connection.
        const inlet = gate => gate && [[refs(gate)[0].id]];
        const drawing = { id, gate: inlet(logic.when), closeGate: inlet(logic.until) };
        return { uid, world: 'Demo', comment: names[id], key: entry.keys,
            content: entry.text, extensions: { wihero: draw ? drawing : { id, logic } } };
    });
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
        items.forEach((ref, slot) => wires.push({ id: id + '-' + kind + '-' + slot, from: origin(ref), to, kind, slot }));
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
    draw();
    home();
    if (reopen) inspect(reopen);
}
function undo() {
    if (!history.length) return;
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
    schemeSize.disconnect();
    const network = sheet.querySelector('.network');
    if (network) {
        drawScheme();
        schemeSize.observe(network);
    }
    highlight();
}
function home() {
    canvas.overlay(null);
    target = source = selected = armed = null;
    page = 'home';
    returnTo = null;
    delete sheet.dataset.view;
    sheet.hidden = true;
    sheet.replaceChildren();
    closeLists();
    banner('');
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
function scheme(editing = false) {
    const incoming = [], outgoing = [];
    function label(owner, kind, ref, input, active, join, index) {
        const name = names[input ? ref.id : owner];
        const pin = ref.field ? '.fields i:nth-child(' + (rules[ref.id].fields.findIndex(f => f.id === ref.field) + 1) + ')' :
            '.states i:nth-child(' + (states.indexOf(ref.state) + 1) + ')';
        const memory = input && kind === 'when' ?
            (editing && mode === kind ? live : rules[owner].live) ? 'While true' : 'Once met' : '';
        const signal = ref.field ? 'field' : ref.state;
        const marker = input ? '<b class="signal ' + signal + '" role="img" aria-label="' + (ref.field ? 'Tracker' : upper(signal)) + '"></b>' : '';
        const fresh = active && slot === undefined;
        const action = (input ? 'gate/' + kind : 'out/' + owner + '/' + kind) + '/' + index;
        const hit = editing ? '' : button(action, '', 'wire-hit', esc('Edit ' + names[owner] + ' ' + modes[kind].toLowerCase() + ' ' + describe(ref)));
        return '<div class="wire-label' + (active ? ' focus-wire' : '') + (fresh ? ' fresh' : '') +
            '" data-kind="' + kind + '" data-pin="' + pin + '" data-join="' + join + '" style="--wire:' + tones[kind] + '">' +
            '<div class="wire-name"><strong>' + marker + name + '</strong>' + (memory ? '<em>' + memory + '</em>' : '') + '</div><i></i>' +
            (input && ref.field ? '<span>' + esc(caption(ref)) + '</span>' : '') +
            (fresh ? '<small>New</small>' : '') + hit + '</div>';
    }
    for (const kind of Object.keys(modes)) {
        const items = refs(rules[target][kind]);
        const focus = editing && kind === mode ? slot ?? items.length : -1;
        if (focus >= 0) items[focus] = draft;
        const join = items.length < 2 ? '' : (focus >= 0 ? any : isAny(rules[target][kind])) ? 'OR' : 'AND';
        items.forEach((ref, i) => incoming.push(label(target, kind, ref, true, i === focus, join, i)));
        for (const owner of ids) {
            const gate = rules[owner][kind];
            const list = refs(gate);
            for (const [i, ref] of list.entries()) if (ref.id === target)
                outgoing.push({
                    order: ref.field ? states.length + rules[target].fields.length - rules[target].fields.findIndex(f => f.id === ref.field) : states.indexOf(ref.state),
                    html: label(owner, kind, ref, false, false, '', i),
                });
        }
    }
    return '<div class="network"><svg aria-hidden="true"></svg><div class="inputs">' + incoming.join('') +
        '</div><div class="miniature" inert></div><div class="outputs">' + outgoing.sort((a,b) => a.order - b.order).map(item => item.html).join('') + '</div></div>';
}
function drawScheme() {
    const network = sheet.querySelector('.network');
    if (!network) return;
    const frame = network.querySelector('.miniature');
    if (!frame.firstChild) {
        const copy = cardOf(target).cloneNode(true);
        copy.removeAttribute('data-id');
        copy.removeAttribute('data-pick');
        copy.classList.remove('moving','unfolded','lifted');
        copy.setAttribute('data-current', '');
        copy.style.cssText = 'left:0;top:0;width:168px;height:60px';
        frame.append(copy);
    }
    network.querySelectorAll('.junc').forEach(el => el.remove());
    const rect = network.getBoundingClientRect();
    const scale = frame.clientWidth / 168;
    frame.firstChild.style.transform = 'scale(' + scale + ')';
    const card = frame.firstChild.getBoundingClientRect();
    const left = card.left - rect.left;
    const centerY = card.top + card.height / 2 - rect.top;
    const paths = [], ports = new Set();
    const both = network.querySelector('.inputs [data-kind=when]') && network.querySelector('.inputs [data-kind=until]');
    for (const el of network.querySelectorAll('.wire-label')) {
        const { kind, join, pin } = el.dataset;
        const input = el.parentElement.classList.contains('inputs');
        const line = el.querySelector('i').getBoundingClientRect();
        const y = line.top - rect.top;
        const color = tones[kind];
        const width = el.classList.contains('focus-wire') ? 2.6 : 1.5;
        let path;
        if (input) {
            const cy = centerY + (both ? (kind === 'when' ? -1 : 1) * 10 * scale : 0);
            const end = left - (join ? 23 : 5);
            const bend = left - (join ? 39 : 20);
            path = 'M0 ' + y + ' H' + (bend-10) + ' C' + bend + ' ' + y + ' ' + bend + ' ' + cy + ' ' + end + ' ' + cy;
            if (!ports.has(kind)) {
                ports.add(kind);
                if (join) junction(network, end, cy, kind, join === 'OR');
                paths.push(`<g transform="translate(${left} ${cy}) scale(${scale})"><path d="M0 -7 A7 7 0 0 1 0 7" fill="var(--canvas)" stroke="${color}" stroke-width="2.2"/><path d="M${join ? -32 : -10} 0H-5" stroke="${color}" stroke-width="2"/><path d="M-3 0l-7 -4v8Z" fill="${color}"/></g>`);
            }
        } else {
            const dot = frame.querySelector(pin).getBoundingClientRect();
            const x = dot.left + dot.width/2 - rect.left, sy = dot.top + dot.height/2 - rect.top;
            const bend = card.right - rect.left + 21;
            const end = rect.width;
            path = 'M' + x + ' ' + sy + (pin.startsWith('.fields') ? ' v12 Q' + x + ' ' + (sy+19) + ' ' + (x+8) + ' ' + (sy+19) : '') +
                ' C' + bend + ' ' + (pin.startsWith('.fields') ? sy+19 : sy) + ' ' + (bend-8) + ' ' + y + ' ' + (bend+9) + ' ' + y + ' H' + end;
            paths.push(`<path d="M${end} ${y}l-6 -4v8Z" fill="${color}"/>`);

        }
        const hit = el.querySelector('.wire-hit');
        if (hit) paths.push(`<path class="wire-path" data-action="${hit.dataset.action}" d="${path}" fill="none" stroke="transparent" stroke-width="15"/>`);
        if (el.classList.contains('fresh')) paths.push(`<path d="${path}" stroke="${color}" stroke-width="9" opacity=".19" fill="none"/>`);
        paths.push(`<path d="${path}" stroke="${color}" stroke-width="${width}" fill="none"/>`);
    }
    network.querySelector('svg').innerHTML = paths.join('');
}
const schemeSize = new ResizeObserver(drawScheme);
let returnTo;
function inspect(id) {
    returnTo = null;
    target = id;
    const links = [];
    for (const owner of [id, ...ids.filter(other => other !== id)]) for (const kind of Object.keys(modes)) {
        refs(rules[owner][kind]).forEach((ref, i) => {
            if (owner !== id && ref.id !== id) return;
            const input = owner === id;
            const action = (input ? 'gate/' : 'out/' + owner + '/') + kind + '/' + i;
            const title = (kind === 'when' ? 'Opening gate' : 'Closing gate') +
                (input ? ' from ' + names[ref.id] : ' to ' + names[owner]);
            const detail = describe(ref);
            links.push('<div class="piece-row" style="--role-color:' + tones[kind] + '">' +
                row(action, kind === 'when' ? 'popen' : 'pclose', title, detail) +
                button('delete/' + owner + '/' + kind + '/' + i, ic('trash'), 'discard', esc('Delete ' + title + ' ' + detail)) + '</div>');
        });
    }
    show('inspect', names[id], scheme() + '<div class="piece-heading">Links</div>' +
        (links.join('') || '<small>No connections yet.</small>'), 'when', false);
    sheet.querySelector('.head h2').insertAdjacentHTML('afterend', button('content', ic('edit') + 'Edit content', 'edit-content'));
}
function openContent() {
    const entry = rules[target].entry;
    show('content', names[target], '<label>Keywords<input id="keywords" value="' + esc(entry.keys.join(', ')) +
        '"></label><label for="entry-text">Entry content</label><textarea id="entry-text">' + esc(entry.text) +
        '</textarea><div class="row actions">' + button('back', 'Cancel') + button('write', ic('check') + 'Save entry', 'commit') + '</div>');
}
function removeCondition(config, kind, index) {
    const items = refs(config[kind]);
    items.splice(index, 1);
    if (items.length) config[kind] = combine(items, isAny(config[kind]));
    else {
        delete config[kind];
        if (kind === 'when') delete config.live;
    }
}
function deleteLink(owner, kind, index, next) {
    if (page !== 'delete') {
        const ref = refs(next[owner][kind])[index];
        return show('delete', 'Delete link?',
            '<p>' + esc(names[owner] + ' ' + modes[kind].toLowerCase() + ' ' + describe(ref)) + '</p>' +
            '<div class="row actions">' + button('back', 'Cancel') +
            button('delete/' + owner + '/' + kind + '/' + index, ic('trash') + 'Delete link', 'commit') + '</div>', 'until', false);
    }
    removeCondition(next[owner], kind, Number(index));
    returnTo = target;
    save(next);
}
function begin(index) {
    slot = index;
    any = isAny(rules[target][mode]);
    live = !!rules[target].live;
    draft = structuredClone(refs(rules[target][mode])[slot]);
    if (draft) condition();
}
function condition() {
    const adding = slot === undefined;
    const multi = refs(rules[target][mode]).length + Number(adding) > 1;
    const join = multi ? '<div class="setting">Match inputs' + choices('join', { all: 'AND', any: 'OR' }, any ? 'any' : 'all') + '</div>' : '';
    const field = fieldOf(draft);
    const detail = field ? '<label>' + esc(field.label) + (field.numeric ? '' : ' equals') + '</label><div class="row">' +
        (field.numeric ? choices('op', { '=': '=', '>=': '≥', '<=': '≤' }, draft.op ?? '=') : '') +
        '<input id="value" aria-label="Comparison value" value="' + esc(draft.value) + '"></div>' : '';
    const behavior = mode === 'when' ? '<div class="setting">Opens' +
        choices('memory', { once: 'Once met', live: 'While true' }, live ? 'live' : 'once') + '</div>' +
        '<small>' + (live ? 'Returns to Waiting if the gate stops matching.' : 'Stays unlocked if the gate stops matching.') + '</small>' :
        '<small>Closing lasts for the rest of this branch.</small>';
    const scroll = page === 'condition' ? sheet.scrollTop : 0;
    show('condition', names[target] + ' · ' + (mode === 'when' ? 'Opening gate' : 'Closing gate'),
        scheme(true) + detail + join + behavior + '<div class="notice" role="alert"></div><div class="row actions">' +
        (!adding ? button('remove', ic('trash'), 'danger', 'Remove condition') : '') +
        button('apply', ic('check') + (adding ? 'Add condition' : 'Save condition'), 'commit') + '</div>', mode, !!returnTo);
    sheet.scrollTop = scroll;
}
function tracker(id) {
    editingField = id;
    const f = rules[target].fields?.find(x => x.id === id);
    show('tracker', names[target] + ' · Tracker', '<label>Field name<input id="label" placeholder="Location" value="' + esc(f?.label ?? '') +
        '"></label><label>Starting value<input id="start" value="' + esc(f?.start ?? '') +
        '"></label><label>When should the writer update it?<textarea rows="2" id="prompt">' + esc(f?.prompt ?? '') +
        '</textarea></label><div class="notice" role="alert"></div><div class="row actions">' + button('field', 'Save field', 'commit') + '</div>', 'field');
}
function preview() {
    target = null;
    show('preview', 'Test a message', '<small>Try Edith’s detour to see what happens to Road and Mill.</small><label>User message<input id="message" value="' + esc(test) +
        '"></label><div class="row">' + button('detour', 'Use detour', 'sub') + button('clear', 'Clear', 'sub') + '</div><div id="results"></div>', 'field', false);
    if (!rules.edith.fields?.some(f => f.id === 'route')) sheet.querySelector('[data-action="detour"]').remove();
    check();
}
function check() {
    const model = buildModel(entries(rules));
    const state = stateForScan(test ? [{ is_user: true, mes: test }] : [], model);
    $('#results').innerHTML = ids.map(id => {
        const status = decision(model.nodes.get('Demo/' + id), state).status;
        return row('inspect/' + id, 'entry', names[id] + ' · ' + upper(status), Object.keys(modes).filter(m => rules[id][m]).map(m => modes[m] + ' ' + refs(rules[id][m]).map(describe).join(isAny(rules[id][m]) ? ' or ' : ' and ')).join(' · '));
    }).join('');
}
sheet.oninput = e => {
    if (e.target.id === 'message') { test = e.target.value; check(); }
    if (e.target.id === 'value') { draft.value = e.target.value; $('.inputs .focus-wire span').textContent = caption(draft); }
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
    const next = structuredClone(rules);
    switch (cmd) {
        case 'home': return home();
        case 'back': return inspect(returnTo ?? target);
        case 'content': return openContent();
        case 'write':
            next[target].entry = { keys: $('#keywords').value.split(',').map(k => k.trim()).filter(Boolean), text: $('#entry-text').value };
            returnTo = target;
            return save(next);
        case 'delete': return deleteLink(v, m, index, next);
        case 'inspect': return inspect(v);
        case 'out': returnTo = target; target = v; mode = m; return begin(Number(index));
        case 'gate': returnTo = target; mode = v; return begin(Number(m));
        case 'join': any = v === 'any'; return condition();
        case 'memory': live = v === 'live'; return condition();
        case 'remove': removeCondition(next[target], mode, slot); return save(next);
        case 'apply': {
            if (draft.field && !draft.value.trim()) { $('.notice').textContent = 'Enter a value to compare.'; return; }
            if (draft.field && fieldOf(draft).numeric && !Number.isFinite(Number(draft.value))) { $('.notice').textContent = 'Enter a number.'; return; }
            const items = refs(next[target][mode]);
            items[slot ?? items.length] = draft;
            next[target][mode] = combine(items, any);
            if (mode === 'when') next[target].live = live;
            const issue = buildModel(entries(next)).issues.find(i => !i.warning);
            if (issue) { $('.notice').textContent = issue.message; return; }
            return save(next);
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
        case 'detour': case 'clear':
            test = cmd === 'clear' ? '' : '[' + rules.edith.fields.find(f => f.id === 'route').label + ': detour]';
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
lists.onclick = e => { const row = e.target.closest('button'); if (row) selectRow(row); };
function chooseCard(id) {
    if (armed === 'tracker') { home(); target = id; tracker(); return; }
    if (!selected) return unfold(id);
    if (source === id) { canvas.overlay(null); selected = null; unfold(id); return; }
    const ref = selected;
    const kind = armed === 'opens' ? 'when' : 'until';
    home();
    target = id;
    mode = kind;
    slot = undefined;
    any = isAny(rules[id][mode]);
    draft = ref;
    live = !!rules[id].live;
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
