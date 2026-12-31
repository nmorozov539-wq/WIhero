import { aliasBoxes, aliasControls, aliasForm, aliasStrategy, arrangeAliases, packAliases } from './aliases.js';
import { stateForScan } from '../../engine/turn.js';
import { readBookManifest, patchManifest } from '../../book.js';
import { manifestBlockReason } from '../../engine/manifest.js';
import { localLayoutOf, promotionPlan, buildSharedLayout, remapRules, remapCards, resolveSharedGreeting, promoteSharedLayout } from './layout.js';
import { slugify, uniqueId } from '../../engine/util.js';
import { createLinkEngine } from '../../link-engine/index.js';
import { mountPieceBar, disposePieceBar, BAR } from '../piecebar.js';
import { mountCanvas } from '../canvas.js';
import { canvasBook, LR, CW, CH, snap } from '../canvas-graph.js';
import { btn, el, swEl } from '../dom.js';
import { editParam, paramRow } from '../entry-page.js';
import { drawRoutes, endpoint, inputKey, outputKey, routeGates, socketEdges, socketSides } from './wires.js';
import { batchOffset, nearby, overlaps, cardBox, envelope, wrap, shift, fitPack } from './placement.js';
import { connected, catalogue, readGraph, stageGraph, freshId } from './book.js';
import { PARAMS, STRATEGY_NAME, paramChanged, paramText, paramValue, setParam, strategyOf } from '../data.js';
import { openBuilder } from '../tracker-ui.js';
import { ic } from '../icons.js';
import { buildModel } from '../../engine/model.js';

const pieces = ['opens', 'closes', 'pack', 'moment', 'tracker'].map(k => BAR.find(p => p.k === k));
pieces.splice(3,0,{ k:'alias', label:'Alias', c:'pack' }, { k:'pool', label:'Pool', c:'pack' });
const zonePiece = k => k === 'pack' || k === 'pool';


export function mountGraph(root, { book, library, history, prefs, template, saveSettings, ctx, active, greetingFp, layer, changed, undo, noteTab, greetings, drawerSelection, explaining, wheel }) {
    const $ = s => root.querySelector(s);
    const main = root;
    main.toggleAttribute('data-touch', navigator.maxTouchPoints > 0);
    const openingOptions = { get activeAvatar() { return active()?.avatar ?? null; }, greetingFp, get user() { return ctx().name1; } };

    let openings = catalogue(ctx().characters ?? []);
    const data = library.peek(book);
    let version = library.bookVersion(book);
    const initialInfo = readBookManifest(data);
    let layoutState = initialInfo.layoutState;
    const localLayout = prefs().v2;
    const sharedLayout = localLayout == null && initialInfo.layoutState === 'valid' ? initialInfo.layout : null;
    let { rules, taken, cards } = readGraph(data, openings, localLayout, sharedLayout);
    let ids = [];
    const names = Object.create(null);
    const byUid = new Map();
    function greetingTitle(r) {
        const ref = r.opening.ref;
        const nick = prefs().greetingNames?.[ref.char]?.[ref.greeting];
        return nick && nick.fp === ref.fp ? nick.name : r.opening.label;
    }
    function refreshTitles() {
        if (ids.some(id => rules[id].opening && names[id] !== greetingTitle(rules[id]))) {
            home();
            draw();
        }
    }
    const memory = { placed: true, cards, camera: prefs().v2Camera ?? { x: 12, y: 20, zoom: Math.min(1, main.clientWidth / 360) } };
    let savedLayout = prefs().v2;
    const stale = () => data !== library.peek(book) || version !== library.bookVersion(book) || savedLayout !== prefs().v2;
    function entries(next) {
        const draft = stageGraph(data, rules, structuredClone(next), template, true);
        return Object.values(draft.entries).map(e => ({ ...e, world: book }));
    }
    function drawingEntries() {
        // The canvas supplies the inlet geometry. V2 routes its own AND and OR wires.
        return ids.map((id, uid) => {
            const r = rules[id];
            const inlet = gate => gate && [[refs(gate)[0].id === id ? 'self-inlet' : refs(gate)[0].id]];
            return { uid, comment: names[id], key: r.entry?.keys ?? [], content: r.entry?.text ?? '',
                disable: !!r.off, constant: r.entry?.constant, vectorized: r.entry?.vectorized,
                extensions: { wihero: { id, gate: inlet(r.when), closeGate: inlet(r.until) } } };
        });
    }
    const sheet = $('#sheet');
    const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
    const upper = s => s[0].toUpperCase() + s.slice(1);
    const key = k => k.replace(/^(id|pack):/, '');
    const modes = { when: 'Opens when', until: 'Closes when' };
    const tones = { pack: 'var(--pack)', when: 'var(--p-open)', until: 'var(--p-close)', field: 'var(--p-track)' };
    const refs = gate => gate?.flat() ?? [];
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
    let target, mode = 'when', draft, live, page, graph;
    const vp = $('.vp');
    const fieldOf = ref => rules[ref.id].fields?.find(f => f.id === ref.field);
    const caption = ref => ref.field ? fieldOf(ref).label + ' ' + ({ '>=': '≥', '<=': '≤' }[ref.op] ?? ref.op ?? '=') + ' ' + (ref.value ?? '…') : upper(ref.state);
    const describe = ref => ref.state === 'started' ? 'Chat started with ' + names[ref.id] + (rules[ref.id].opening.missing ? ' (missing)' : '') :
        ref.state === 'happened' ? names[ref.id] + ' happened' : names[ref.id] + (ref.field ? ' · ' : ' is ') + caption(ref);
    let armed, source, selected, folded = false;
    // Leave a traversable grid row between the Closed socket and the pack body.
    const router = createLinkEngine({ clearance: 10 });
    let shaping;
    const canvas = mountCanvas(vp, {
        dir: LR, grid: true, router, routeLinks: decorate,
        shaping: () => shaping?.selection,
        shapeSet(selection, changed) {
            if (!shaping) return;
            Object.assign(shaping.selection, selection);
            if (changed) draw();
            else canvas.refreshShaping();
            shapeControls();
        },
        book: () => ({ m: graph, memory }), save() { prefs().v2Camera = memory.camera; saveSettings(); }, explaining, wheel,
        open: k => inspect(key(k)), tapEmpty: home, holdEmpty: placeHere, undo, toast() {},
        tapTarget(hit, point, element) {
            if (shaping) return true;
            const alias = element?.closest('.alias-card');
            if (alias) {
                if (armed === 'alias' && aliasSources.length) aliasDestination(key(alias.dataset.of));
                else if (!armed) editAlias(alias.dataset.alias,Number(alias.dataset.index),null,null,false);
                return true;
            }
            if (eventPiece(armed) && point) {
                startEvent(armed, point, hit?.card ? key(hit.card) : packAt(point));
                return true;
            }
            if (armed === 'alias' && aliasSources.length) {
                const id = hit?.card && key(hit.card);
                aliasDestination(rules[id]?.pack ? id : point && packAt(point));
                return true;
            }
            if (zonePiece(armed) && point) { newPack(point, hit?.card && key(hit.card)); return true; }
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
        ids = Object.keys(rules).filter(id => pos(id)?.placed);
        byUid.clear();
        for (const id of Object.keys(rules)) {
            const r = rules[id];
            if (r.uid != null) byUid.set(String(r.uid), id);
            names[id] = r.opening ? greetingTitle(r) : r.pack ? r.frame.name : r.label;
        }
        socketSides(ids, rules, pos, packs().flatMap(boxes));
        graph = canvasBook({ entries: drawingEntries() });
        for (const node of graph.E) {
            const r = rules[key(node.id)];
            if (r.moment) node.moment = { phrases: r.entry.keys, by: r.by };
            if (r.opening) Object.assign(node, { greeting: { ...r.opening, canonical: r.opening.label, nickname: names[key(node.id)] !== r.opening.label }, text: r.opening.text });
        }
        canvas.render();
        const empty = vp.querySelector('.cv-empty p');
        if (empty) empty.textContent = 'Open the entry panel to add a note or greeting, or place a pack or Moment below.';
        decorate(); // wires must exist before a focus view moves a card
    }
    function highlight() {
        for (const card of vp.querySelectorAll('.card')) {
            const id = key(card.dataset.id);
            if (ordinary(id)) card.dataset.strategy = strategyOf(rules[id].entry);
            card.toggleAttribute('data-current', !!target && id === target);
            card.toggleAttribute('data-pick', !!selected && id !== source && !rules[id].opening);
            card.classList.toggle('unfolded', id === source && !selected);
            if (!card.querySelector('.sockets')) {
                const dots = document.createElement('span');
                dots.className = 'sockets';
                const ports = rules[id].opening ? ['started'] : rules[id].moment ? [...states, 'happened'] : states;
                dots.innerHTML = '<span class="states">' + ports.map(s => '<i data-output="' + s + '"></i>').join('') + '</span><span class="fields">' +
                    '<i></i>'.repeat(rules[id].fields?.length ?? 0) + '</span>';
                for (const group of dots.children) group.dataset.side = pos(id).ports[group.className] ?? 'bottom';
                card.append(dots);
            }
        }
    }
    const world = $('.world');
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
        return endpoint(ref.id, center(dot(ref)), pos(ref.id).ports[outputKey(ref)]);
    }
    function wireCards() {
        for (const knob of world.querySelectorAll('svg.pt [data-port$="out"]')) {
            knob.previousElementSibling?.remove();
            knob.remove();
        }
        const wires = routeGates(ids, rules, pos, canvas.view, origin,
            (p, kind, alt) => junction(world, p.x, p.y, kind, alt));
        drawRoutes(world, canvas.view, wires, router, tones);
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
    const redraw = new MutationObserver(decorate);
    const reposition = new MutationObserver(positionLists);
    redraw.observe(world, { childList: true });
    reposition.observe(world, { attributes: true, attributeFilter: ['style'] });
    function save(next, cards = structuredClone(memory.cards), configure) {
        if (stale()) {
            memory.cards = cards;
            layer.toast('The book changed elsewhere. Return to the canvas to reload it.');
            return false;
        }
        const config = prefs();
        const layout = localLayoutOf(next, memory.cards);
        try {
            const candidate = next === rules && !configure ? null : stageGraph(data, rules, next, template);
            configure?.(candidate);
            const changed = candidate && JSON.stringify(candidate) !== JSON.stringify(data);
            history.touch(book);
            if (changed) {
                const result = library.change(book, d => { Object.assign(d, candidate); return true; }, { quiet: true });
                if (!result) throw Error('Book no longer loaded');
                version = library.bookVersion(book);
            }
            savedLayout = config.v2 = layout;
            saveSettings();
            history.touch(book);
        } catch (e) {
            return rejectMove(cards, e.message);
        }
        rules = next;
        const reopen = returnTo;
        if (inFocus()) savedCentres = centres();
        unfocus();
        draw();
        if (reopen) inspect(reopen, true);
        else home();
        changed();
        return true;
    }
    const button = (action, text, cls = '', label = '') => '<button style="--tone:' + (tones[action.split('/')[1]] ?? (action.startsWith('tracker') ? tones.field : 'inherit')) + '" data-action="' + esc(action) + '" class="' + cls + '"' + (label ? ' aria-label="' + label + '"' : '') + '>' + text + '</button>';
    const row = (action, icon, title, detail = '') => button(action, ic(icon) + '<span>' + title + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>' + ic('right', 's'), 'wide');
    const choices = (group, options, value) => '<div class="choice">' + Object.entries(options).map(([v, label]) =>
        '<button data-action="' + group + '/' + esc(v) + '" aria-pressed="' + (v === value) + '">' + esc(label) + '</button>').join('') + '</div>';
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
        if (armed === 'alias') {
            canvas.setPicked(new Set(),true);
            aliasDrag?.copy?.remove();
            aliasDrag = null;
            for (const body of world.querySelectorAll('.receiving')) body.classList.remove('receiving');
        }
        aliasSources = [];
        editingAlias = null;
        world.querySelector('.alias-card.current')?.classList.remove('current');
        if (shaping) {
            memory.cards = shaping.before;
            shaping = null;
            draw();
        }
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
    let inspectionBatch = [];
    function inspect(id, restore = false) {
        if (!restore) {
            const picked = rules[id].pack ? [] : canvas.picked().map(key);
            inspectionBatch = picked.includes(id) ? picked : [id];
        }
        if (!restore) { expanded = false; inspectorScroll = 0; }
        returnTo = null;
        target = id;
        const r = rules[id];
        const section = kind => {
            let flat = 0;
            const list = rows(r[kind]);
            if (!list.length) return '';
            return '<div class="sec" style="--c:' + tones[kind] + '"><div class="sechead">' + (r.pool && kind === 'when' ? 'Draw when' : modes[kind]) + '</div>' +
                list.map((group, ri) => {
                    const conditions = group.map((ref, i) => button('gate/' + kind + '/' + flat++,
                        '<span>' + (i ? '<em>and</em> ' : '') + esc(describe(ref)) + '</span>' + ic('right', 's'), 'cond')).join('');
                    const memory = kind === 'when' && !r.pool ? button('gatemode/' + ri,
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
        const removeCard = button('takeoff', ic('x') + 'Take off canvas' +
            (inspectionBatch.length > 1 ? ' (' + inspectionBatch.length + ')' : ''), 'sub');
        const affects = outgoing.length ? '<details' + (expanded ? ' open' : '') + '><summary>Affects (' +
            outgoing.length + ')</summary>' + outgoing.join('') + '</details>' : '';
        if (r.opening) {
            const g = r.opening;
            show('inspect', esc(names[id]), '<div class="activation"><small>Opening greeting</small></div>' +
                (g.missing ? '<div class="notice">Missing greeting. Its conditions stay unmet.</div>' :
                    '<p class="note">' + esc(g.text) + '</p>') +
                button('repick', ic('chat') + 'Change greeting', 'sub') +
                '<div class="sec"><div class="sechead">Opens</div>' +
                (outgoing.join('') || '<small>No connections yet</small>') + '</div>' + removeCard, 'when', false);
            sheet.scrollTop = inspectorScroll;
            return;
        }
        const activation = r.moment ? 'Moment · ' + speakers[r.by ?? 'any'] : r.pool ? 'Pool' : r.pack ? 'Pack' : r.entry.constant ? 'Permanent' : STRATEGY_NAME[strategyOf(r.entry)] + ' · ' + (r.entry.keys.join(', ') || 'None');
        const summary = r.pack || r.moment ? '' : [r.entry.sticky && 'Sticky ' + r.entry.sticky, r.entry.cooldown && 'Cooldown ' + r.entry.cooldown,
            r.entry.delay && 'Delay ' + r.entry.delay, r.delay && delayLabel(r.delay)].filter(Boolean).join(' · ');
        show('inspect', esc(names[id]), '<div class="activation"><small>' + esc(activation) + '</small><span>Enabled</span></div>' +
            (r.moment ? '<div class="sec"><div class="sechead">Phrases</div><div class="phrases">' +
                r.entry.keys.map(k => '<span>' + esc(k) + '</span>').join('') + '</div></div>' : '') +
            owned + '<div class="row sources">' + button('source/when', r.pool ? '+ Draw when' : '+ Opens when') + button('source/until', '+ Closes when') + '</div>' +
            (r.pool ? '<div class="setting pool-switch">Allow simultaneous episodes</div>' : '') +
            membership(id) + aliasSection(id) + affects + (r.pool ? '' : r.pack || r.moment ? button('timer', 'Delay · ' + (r.delay ? delayLabel(r.delay) : 'None'), 'cond params') : button('params', '<span>Parameters</span><small>' + esc(summary || 'Sticky, delay…') + '</small>' +
            ic('right', 's'), 'cond params')) + removeCard, r.pack ? 'pack' : 'when', false);
        if (r.pool) sheet.querySelector('.pool-switch').append(swEl(!!r.simultaneous, on => {
            const next = structuredClone(rules);
            next[id].simultaneous = on;
            returnTo = id;
            save(next);
        }, 'Allow simultaneous episodes'));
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
    function pickSource(kind) {
        const list = ids.filter(k => k !== target && !(kind === 'until' && rules[k].opening));
        show('sources', esc(names[target]) + ' · ' + modes[kind], list.map(k => {
            const r = rules[k];
            return row('link/' + k + '/' + kind, r.opening ? 'chat' : r.moment ? 'spark' : r.pack ? 'tag' : 'entry',
                esc(names[k]), r.opening ? 'Greeting' : r.moment ? 'Happened or state' : 'State') +
                (r.fields ?? []).filter(f => !f.list).map(f => row('link/' + k + '/' + kind + '/' + f.id, 'ptrack',
                    esc(names[k] + ' · ' + f.label))).join('');
        }).join('') || '<small>Place another card on the canvas first.</small>', kind);
    }
    function directory() {
        home();
        show('directory', esc(book), '<input id="filter" placeholder="Find a card" aria-label="Find a card">' +
            Object.keys(rules).map(k => row('find/' + k, rules[k].opening ? 'chat' : rules[k].moment ? 'spark' : rules[k].pack ? 'tag' : 'entry', esc(names[k]))).join(''), 'when', false);
        $('#filter').oninput = e => {
            for (const b of sheet.querySelectorAll('[data-action^="find/"]')) b.hidden = !b.textContent.toLowerCase().includes(e.target.value.toLowerCase());
        };
    }
    const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    function syntaxSettings() {
        const info = readBookManifest(library.peek(book), { layout: false });
        if (info.status === 'invalid') return layer.toast(`Book manifest is invalid (${info.reason}). Fix or remove it before changing book settings.`);
        const effective = info.effective;
        const slots = Object.entries(rules).flatMap(([id, r]) => (r.fields ?? []).map(f => ({
            key: id + '|f:' + f.id, label: f.label, shape: f.shape === 'block' ? 'block' : 'line', describe: f.prompt ?? '',
        })));
        openBuilder(layer, {
            book, slots, syntax: effective.syntax, teach: effective.teach, newField: effective.newField,
            texts: (ctx().chat ?? []).filter(m => !m.is_user && !m.is_system).slice(-5).map(m => m.mes),
            values: new Map(),
            save(syntax, teach, newField) {
                const patch = {};
                if (!sameValue(syntax, effective.syntax)) patch.syntax = syntax;
                if (!sameValue(teach, effective.teach)) patch.teach = teach;
                if (newField && !sameValue(newField, effective.newField)) patch.newField = newField;
                try {
                    const current = library.peek(book);
                    if (!current || stale()) throw Error('The book changed elsewhere. Reopen it and try again.');
                    const candidate = structuredClone(current);
                    patchManifest(candidate, patch);
                    history.touch(book);
                    if (JSON.stringify(candidate) !== JSON.stringify(current)) {
                        const result = library.change(book, d => { Object.assign(d, candidate); return true; }, { quiet: true });
                        if (!result) throw Error('Book no longer loaded');
                        version = library.bookVersion(book);
                    }
                    history.touch(book);
                    changed();
                } catch (e) {
                    layer.toast(e.message || 'Could not save book settings.');
                }
            },
        });
    }
    function stableId(rule, used) {
        const base = slugify(rule.label || rule.frame?.name) || 'entry';
        return uniqueId(base, used);
    }
    function remapLocalLayout(layout, map) {
        if (!layout || typeof layout !== 'object') return layout;
        const next = structuredClone(layout);
        next.cards = remapCards(next.cards ?? {}, map);
        if (next.frames) next.frames = Object.fromEntries(Object.entries(next.frames).map(([k, v]) => [map.get(k) ?? k, v]));
        return next;
    }
    async function commitSharedLayout(plan) {
        if (stale()) return layer.toast('The book changed elsewhere. Reopen the canvas and try again.');
        const source = library.peek(book);
        if (!source || source !== data || version !== library.bookVersion(book))
            return layer.toast('The book changed elsewhere. Reopen the canvas and try again.');
        const map = new Map();
        const used = new Set([...taken, ...Object.keys(rules)]);
        for (const p of plan) {
            const id = stableId(rules[p.id], used);
            used.add(id);
            map.set(p.id, id);
        }
        try {
            const nextRules = map.size ? remapRules(rules, map) : rules;
            const nextCards = map.size ? remapCards(memory.cards, map) : memory.cards;
            const layout = buildSharedLayout(nextRules, nextCards);
            const freshOpenings = catalogue(ctx().characters ?? []);
            for (const [key, card] of Object.entries(layout.cards)) {
                if (!card.opening) continue;
                if (!resolveSharedGreeting(card.opening, freshOpenings).ok)
                    throw Error(`Greeting card "${key}" does not match a current character greeting. Re-pick it before sharing.`);
            }
            const candidate = promoteSharedLayout(source, plan, map, layout);
            const remappedLocal = map.size && prefs().v2 != null ? remapLocalLayout(prefs().v2, map) : null;
            history.touch(book);
            if (JSON.stringify(candidate) !== JSON.stringify(source)) {
                const result = library.change(book, d => { Object.assign(d, candidate); return true; }, { quiet: true });
                if (!result) throw Error('Book no longer loaded');
                version = library.bookVersion(book);
            }
            if (remappedLocal) {
                prefs().v2 = remappedLocal;
                saveSettings();
            }
            savedLayout = prefs().v2;
            for (const id of map.values()) taken.add(id);
            openings = freshOpenings;
            rules = nextRules;
            memory.cards = nextCards;
            cards = nextCards;
            layoutState = 'valid';
            history.touch(book);
            draw();
            home();
            changed();
        } catch (e) {
            return layer.toast(e.message || 'Could not save the shared layout.');
        }
        try {
            await library.flush(book);
        } catch (e) {
            return layer.toast('The shared layout is saved as a draft, but could not be written yet. It will retry.');
        }
        layer.toast('Shared layout saved');
    }
    function saveSharedLayout() {
        if (stale()) return layer.toast('The book changed elsewhere. Reopen the canvas and try again.');
        const problem = manifestBlockReason(Object.values(library.peek(book)?.entries ?? {}));
        if (problem) return layer.toast(`Book manifest is invalid (${problem}). Fix or remove it before sharing this layout.`);
        const plan = promotionPlan(rules, memory.cards);
        if (!plan.length) { commitSharedLayout([]); return; }
        layer.sheet('Stable IDs needed', sh => {
            sh.append(el('p', 'help', 'These placed entries need a stable Hero ID before sharing the layout:'));
            const list = el('ul', '');
            for (const p of plan) list.append(el('li', '', p.label));
            sh.append(list, el('p', 'help', 'Assign them in the same save? Unplaced entries stay untouched.'));
            const row = el('div', 'row actions');
            row.append(btn('', 'Cancel', () => layer.close()), btn('commit', 'Assign IDs and save shared layout', () => { layer.close(); commitSharedLayout(plan); }));
            sh.append(row);
        });
    }
    function useSharedLayout() {
        if (stale()) return layer.toast('The book changed elsewhere. Reopen the canvas and try again.');
        const current = library.peek(book);
        const info = readBookManifest(current);
        if (info.status === 'invalid') return layer.toast(`Book manifest is invalid (${info.reason}).`);
        if (info.layoutState === 'damaged') return layer.toast('The shared layout is damaged. Save a new shared layout or remove it first.');
        if (info.layoutState !== 'valid' || !info.layout) return layer.toast('This book has no shared layout.');
        const freshOpenings = catalogue(ctx().characters ?? []);
        let result;
        try { result = readGraph(current, freshOpenings, null, info.layout); }
        catch (e) { return layer.toast(e.message || 'Could not use the shared layout.'); }
        const layout = localLayoutOf(result.rules, result.cards);
        const config = prefs();
        history.touch(book);
        config.v2 = layout;
        savedLayout = layout;
        saveSettings();
        history.touch(book);
        openings = freshOpenings;
        rules = result.rules;
        cards = result.cards;
        memory.cards = result.cards;
        taken = result.taken;
        draw();
        home();
        changed();
        layer.toast(result.diagnostics.length ? `Shared layout applied with a note: ${result.diagnostics[0]}` : 'Shared layout applied');
    }
    async function removeSharedLayout() {
        if (stale()) return layer.toast('The book changed elsewhere. Reopen the canvas and try again.');
        const current = library.peek(book);
        const problem = manifestBlockReason(Object.values(current?.entries ?? {}));
        if (problem) return layer.toast(`Book manifest is invalid (${problem}).`);
        if (layoutState === 'absent') return layer.toast('This book has no shared layout.');
        try {
            const candidate = structuredClone(current);
            patchManifest(candidate, { layout: null });
            history.touch(book);
            if (JSON.stringify(candidate) !== JSON.stringify(current)) {
                const result = library.change(book, d => { Object.assign(d, candidate); return true; }, { quiet: true });
                if (!result) throw Error('Book no longer loaded');
                version = library.bookVersion(book);
            }
            layoutState = 'absent';
            history.touch(book);
            changed();
        } catch (e) {
            return layer.toast(e.message || 'Could not remove the shared layout.');
        }
        try { await library.flush(book); }
        catch { return layer.toast('Removing the shared layout is waiting to be saved. It will retry.'); }
        layer.toast('Shared layout removed');
    }
    function rememberInspector() {
        inspectorScroll = sheet.scrollTop;
        expanded = !!sheet.querySelector('details[open]');
    }
    function editNote(trackers, focus) {
        noteTab(book, rules[target].uid, null, { trackers, focus });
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
        show('params', esc(names[target]) + ' · Parameters',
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
                            '<label>Chat messages<input id="native-delay" inputmode="numeric" value="' + esc(parameters.delay ?? 0) + '"></label>' +
                            '<small>SillyTavern waits until the chat reaches this length.</small>' +
                            '<label>Hero · Replies after qualifying<input id="delay" inputmode="numeric" value="' + esc(rules[target].delay ?? 0) + '"></label>' +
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
        const notice = sheet.querySelector('.notice');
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
        const issue = model.issues.find(i => !i.warning && Object.hasOwn(rules, i.id));
        const state = issue ? null : stateForScan([], model);
        const loop = model.logic.find(n => state?.logic[n.key].reason?.startsWith('unstable dependency'));
        const problem = issue?.message ?? (loop && state.logic[loop.key].reason);
        if (problem) {
            const path = problem.replace(/^(cannot open|unstable dependency): /, '').replaceAll(book + '/', '').replace(/([\w.:-]+)/g, (_, id) => names[id] ?? id);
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
    function editRoute() {
        const original = refs(rules[target][mode])[slot];
        const initialGroup = rows(rules[target][mode])[homeRow].length > 1 ? homeRow : -1;
        if (goes !== initialGroup || live !== !!original.live || JSON.stringify(draft) !== JSON.stringify(original)) {
            return warn('Save the condition before shaping its link.');
        }
        const link = canvas.view.links.find(l => l.to === 'id:' + target && l.slot === slot &&
            l.kind === (mode === 'when' ? 'open' : 'close'));
        if (!link) return;
        shaping = {
            before: structuredClone(memory.cards), selection: { id:link.id, seg:0, dot:null },
            source: key(link.from), output: outputKey(refs(rules[target][mode])[slot]), input: inputKey(mode),
        };
        show('shape', 'Shape link', '<div class="shape-tools"></div>', mode, false);
        canvas.refreshShaping();
        shapeControls();
    }
    function shapeControls() {
        const state = canvas.shapeState();
        if (!state || !shaping) return;
        const { source, output, input } = shaping;
        const port = (title, id, type) => {
            const pinned = pos(id).sides?.[type];
            const side = socketEdges(rules[id]).includes(pinned) ? pinned : 'auto';
            return '<label>' + title + '<select data-side="' + type + '">' +
                ['auto', ...socketEdges(rules[id])].map(k => '<option value="' + k + '"' + (k === side ? ' selected' : '') + '>' +
                    (k === 'auto' ? 'Auto · ' + pos(id).ports[type] : upper(k)) + '</option>').join('') + '</select></label>';
        };
        const tools = $('.shape-tools');
        tools.innerHTML = '<div class="row">' + port(output === 'fields' ? 'Tracker diamonds' : 'State dots', source, output) +
            port(mode === 'when' ? 'Opens socket' : 'Closes socket', target, input) + '</div>' +
            (state.dot != null ? button('undot','Remove point','sub') :
                choices('curve', {curve:'Curve',arc:'Arc',straight:'Straight',step:'Step'}, state.type) +
                (['curve','arc'].includes(state.type) ? '<div class="row">' + button('flip','Flip','sub') +
                    '<input aria-label="Bend" type="range" min="0" max="1" step=".05" value="'+state.tension+'"></div>' : '')) +
            '<small>Drag a hollow point to bend the link. Tap a segment to edit it. Sockets are shared by links on the same port.</small>' +
            '<div class="row actions">'+button('resetroute','Reset')+button('home','Cancel')+button('saveroute','Done','commit')+'</div>';
        for (const select of tools.querySelectorAll('select')) select.onchange = () => {
            const type = select.dataset.side;
            const card = pos(type === input ? target : source);
            const overrides = card.sides ??= {};
            if (select.value === 'auto') delete overrides[type];
            else {
                for (const k of Object.keys(overrides)) if (overrides[k] === select.value) delete overrides[k];
                overrides[type] = select.value;
            }
            draw();
            shapeControls();
        };
        const bend = tools.querySelector('input');
        if (bend) bend.oninput = () => canvas.patchShape({ tension:Number(bend.value) }, true);
    }
    function condition() {
        const adding = slot === undefined;
        const groups = others();
        const join = groups.length ? '<div class="setting goes">Goes with' + choices('goes', Object.fromEntries([...groups.map((row, i) => [String(i), row.map(describe).join(' + ')]), ['-1', 'On its own']]), String(goes)) + '</div>' : '';
        const field = fieldOf(draft);
        const options = rules[draft.id].moment ? { happened: 'Happened', waiting: 'Waiting', open: 'Open', closed: 'Closed' } :
            { waiting: 'Waiting', open: 'Open', closed: 'Closed' };
        const detail = rules[draft.id].opening ? '<p class="summary">' + esc(describe(draft)) + '</p>' : field ? '<label for="value">' + esc(names[draft.id] + ' · ' + field.label) + '</label><div class="row">' +
            choices('op', field.numeric ? { '=': '=', '!=': '≠', '>=': '≥', '<=': '≤', '>': '>', '<': '<' } : { '=': '=', '!=': '≠' }, draft.op ?? '=') +
            '<input id="value" aria-label="Comparison value" placeholder="' + (field.numeric ? 'Type a number, e.g. 60' : 'Type a value, e.g. detour') + '" value="' + esc(draft.value) + '"></div>' :
            '<div class="setting">' + esc(names[draft.id]) + choices('state', options, draft.state) + '</div>';
        const behavior = mode === 'when' && !rules[target].pool && goes < 0 ? '<div class="setting">Opens' +
            choices('memory', { once: 'Once met', live: 'While true' }, live ? 'live' : 'once') + '</div>' : '';
        const scroll = page === 'condition' ? sheet.scrollTop : 0;
        show('condition', esc(names[target]) + ' · ' + (rules[target].pool && mode === 'when' ? 'draw when' : modes[mode].toLowerCase()),
            detail + join + behavior + '<div class="notice" role="alert"></div><div class="row actions">' +
            (!adding ? button('remove', ic('trash'), 'danger', 'Remove condition') + button('shape', 'Shape link', 'sub') : '') +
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
    sheet.oninput = e => {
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
        const next = ['packname','saveparams','gatemode','remove','apply','time'].includes(cmd) ? structuredClone(rules) : null;
        switch (cmd) {
            case 'deletepool':
                return show('deletepool', 'Delete ' + esc(names[target]) + '?',
                    '<p class="note">Entries and packs will be free to activate on their own. Their originals stay in the book. Aliases in this pool will be removed.</p>' +
                    button('confirmdeletepool', 'Delete pool', 'commit'), 'pack');
            case 'confirmdeletepool': return deletePool(target);
            case 'poolpacks': {
                const list = packs().filter(id => !rules[id].pool && !controller(rules[id]));
                show('members','Add pack alias', '<input id="pool-filter" placeholder="Find a pack" aria-label="Find a pack">' +
                    (list.map(id => row('poolpack/' + id,'tag',esc(names[id]))).join('') || '<small>No available packs on the canvas.</small>'),'pack');
                $('#pool-filter').oninput = e => {
                    for (const b of sheet.querySelectorAll('[data-action^="poolpack/"]')) b.hidden = !b.textContent.toLowerCase().includes(e.target.value.toLowerCase());
                };
                return;
            }
            case 'poolpack': {
                const updated = structuredClone(rules);
                updated[v].aliases = [{pack:target}];
                return commitAliases(updated,target);
            }
            case 'home': return home();
            case 'alias': return editAlias(v,Number(m));
            case 'addalias': home(); armed = 'alias'; bar(); return chooseAliasSources([v]);
            case 'savealias': return updateAlias(false);
            case 'removealias': return updateAlias(true);
            case 'original': {
                const {id} = editingAlias;
                home();
                canvas.centerOn('id:' + id, false);
                return inspect(id);
            }
            case 'shape': return editRoute();
            case 'curve': return canvas.patchShape({type:v});
            case 'flip': return canvas.patchShape({flip:!canvas.shapeState().flip});
            case 'undot': return canvas.removeShapeDot();
            case 'resetroute':
                if (pos(target).sides) delete pos(target).sides[shaping.input];
                if (pos(shaping.source).sides) delete pos(shaping.source).sides[shaping.output];
                return canvas.resetShape();
            case 'saveroute': {
                const { before } = shaping;
                shaping = null;
                returnTo = null;
                return save(rules, before);
            }
            case 'find':
                return place('id:' + v, null, true);
            case 'takeoff': return takeOff(inspectionBatch.includes(target) ? inspectionBatch : [target]);
            case 'syntax': return home(), syntaxSettings();
            case 'sharedsave': home(); return saveSharedLayout();
            case 'shareduse': home(); return useSharedLayout();
            case 'sharedremove': home(); return removeSharedLayout();
            case 'source': return pickSource(v);
            case 'link': {
                const ref = index ? { id: v, field: index, value: '' } :
                    { id: v, state: rules[v].opening ? 'started' : rules[v].moment ? 'happened' : 'open' };
                connect(ref, target, m);
                returnTo = target;
                return condition();
            }
            case 'timer':
                return show('timer', 'Reply delay', '<label>Completed replies after qualifying<input id="delay" inputmode="numeric" value="' +
                    esc(rules[target].delay ?? 0) + '"></label><div class="notice"></div>' + button('time', 'Save delay', 'commit'));
            case 'time': {
                const n = $('#delay').value.trim();
                if (!/^\d+$/.test(n) || !Number.isSafeInteger(Number(n))) return warn('Enter a nonnegative whole number.');
                if (Number(n)) next[target].delay = Number(n);
                else delete next[target].delay;
                returnTo = target;
                return save(next);
            }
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
                if (draft.field && !String(draft.value).trim()) { $('.notice').textContent = 'Enter a value to compare.'; return; }
                if (draft.field && fieldOf(draft).numeric && !Number.isFinite(Number(draft.value))) { $('.notice').textContent = 'Enter a number.'; return; }
                next[target][mode] = proposed().map(row => row.map(({ fresh, ...ref }) => ref));
                returnTo ??= target;
                return saveConnection(next);
            }
            case 'op': draft.op = v; return condition();
            case 'tracker': return editNote(true, v);
        }
    };
    function placeHere(point) {
        if (!point || !sheet.hidden || armed) return;
        layer.sheet('Place an entry here', sh => {
            const filter = el('input', 'pick-q');
            filter.placeholder = 'Search entries';
            filter.setAttribute('aria-label', filter.placeholder);
            const list = el('div', 'plimit');
            const free = Object.keys(rules).filter(k => !pos(k) && !rules[k].opening);
            function fill() {
                const q = filter.value.trim().toLowerCase();
                const matches = free.filter(k => names[k].toLowerCase().includes(q));
                list.replaceChildren(...matches.slice(0, 60).map(k => layer.opt(names[k], () => {
                    layer.close();
                    place('id:' + k, point);
                })));
                if (!matches.length) list.append(el('p', 'help', q ? 'Nothing matches.' : 'All entries are placed.'));
            }
            filter.oninput = fill;
            sh.append(filter, layer.opt('New entry here', () => layer.askText({
                title: 'New entry', placeholder: 'Entry name', ok: 'Create', done: label => create(label, point),
            }), { icon: 'plus' }), list);
            fill();
        });
    }
    function create(label, point = null) {
        home();
        const id = freshId(taken, 'entry');
        const cards = structuredClone(memory.cards);
        const next = { ...rules, [id]: { label, entry: { keys: [], text: '' } } };
        if (point) {
            const spot = nearby(point, p => !blockedFrame(cardBox(p)));
            if (!spot) return layer.toast('Make room for this entry.');
            memory.cards['id:' + id] = placedCard(spot);
        }
        if (!save(next, cards)) return;
        if (point) inspect(id);
        else noteTab(book, rules[id].uid);
    }

    const B = {};
    function bar() {
        if (!B.pbar || B.pbar.node.classList.contains('folded') !== folded) mountPieceBar({ main, root, B, canvas, book, pieces, folded: () => folded,
            setFolded(v) { folded = v; }, render: home });
        for (const chip of main.querySelectorAll('.pchip')) {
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
        const choice = (type, name, label) => '<button data-' + type + '="' + esc(name) + '"><i></i><span>' + esc(label) + '</span></button>';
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
        if (armed === 'alias') return chooseAliasSources([id]);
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
    function arm(piece, dragging = false) {
        if (zonePiece(piece) && !dragging) {
            const keys = drawerSelection() ?? canvas.picked();
            if (keys.length) return packSelection(keys, piece === 'pool');
        }
        home();
        armed = piece;
        bar();
        if (piece === 'alias') {
            const keys = dragging ? [] : drawerSelection() ?? canvas.picked();
            return chooseAliasSources(keys.map(resolve));
        }
        if (eventPiece(piece)) return banner('Tap empty space or a card to connect the ' + piece + '.');
        banner(piece === 'pool' ? 'Tap to place a pool or draw around entries. Use Alias to add a pack.' : piece === 'pack' ? 'Tap to place a pack or drag a box around entries.' : piece === 'tracker' ? 'Choose an entry to open in Trackers mode.' : 'Choose a source, then a state or tracker.');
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
            arm(drag.piece, true);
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
        } else if (zonePiece(d.piece)) newPack(canvas.pointAt(e.clientX, e.clientY), d.id);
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
    let parked = null, savedTransform, savedCentres;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const inFocus = () => vp.classList.contains('focusing');
    const focusRouter = createLinkEngine({ clearance: 6, stub: 7 });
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
    main.addEventListener('pointerdown', e => {
        downOn = inFocus() && vp.contains(e.target) ? e.target.closest('.node') ?? e.target : null;
        if (downOn) e.stopPropagation();
    }, true);
    vp.addEventListener('click', e => { const began = downOn;
        downOn = null;
        if (inFocus() && began && !e.target.closest('.node, .card')) home(); });
    const resize = new ResizeObserver(() => {
        if (inFocus()) focusView();
    });
    resize.observe(vp);
    vp.addEventListener('wheel', e => {
        if (inFocus()) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true, passive: false });
    const speakers = { any: 'Anyone', user: 'User', char: 'Character' };
    const ordinary = id => !rules[id].pack && !rules[id].moment && !rules[id].opening;
    const eventPiece = piece => piece === 'moment';
    let pendingEvent;
    function startEvent(piece, point, receiver) {
        if (!point) return home();
        if (receiver && rules[receiver].opening) return banner('Choose a destination or empty space.');
        home();
        pendingEvent = { point, receiver };
        momentForm();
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
        if (Object.keys(rules).some(id => id !== target && names[id].toLowerCase() === label.toLowerCase())) return warn('That name is taken.');
        const prior = target ? rules[target] : null;
        const item = { ...prior, moment: true, label, entry: { ...prior?.entry, keys, text: '' } };
        if ($('#speaker').value === 'any') delete item.by;
        else item.by = $('#speaker').value;
        commitEvent(item, $('#effect')?.value);
    }
    function greetingForm(id) {
        openings = catalogue(ctx().characters ?? []);
        show('greetings', id ? 'Change greeting' : 'Choose greeting',
            '<small>' + (id ? 'This changes every connection from this greeting.' : 'Choose an opening from your characters. Preview uses the current chat.') + '</small>' +
            (openings.length ? openings.map((g, i) => button('opening/' + i, ic('chat') + '<span>' + esc(g.label) +
                '<small>' + (g.missing ? 'Missing · saved reference' : esc(g.text)) + '</small></span>', 'wide')).join('') : '<p>No character greetings available.</p>') +
            '<div class="notice" role="alert"></div>', 'when', !!id);
    }
    function commitGreeting(i) {
        const opening = openings[i];
        const existing = ids.find(k => !rules[k].opening?.missing && rules[k].opening?.ref.char === opening.ref.char &&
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
        const spot = nearby(start, p => !blockedFrame(cardBox(p)));
        if (!spot) return warn('No space here. Try a clearer part of the canvas.');
        const id = freshId(taken, item.moment ? 'moment' : 'opening');
        const cards = structuredClone(memory.cards);
        memory.cards['id:' + id] = { ...spot, placed: true };
        save({ ...rules, [id]: item }, cards);
        if (!rules[id]) return;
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
    function blockedFrame(r, id, joining = []) {
        return ids.some(k => k !== id && !joining.includes(k) && (!id || rules[k].parent !== id) &&
            (rules[k].pack ? overlaps(r, bounds(k)) : overlaps(r, cardBox(pos(k)))));
    }
    // Aliases are pack-local views of a placed original, never graph nodes.
    let aliasSources = [], aliasDrag, editingAlias;
    const boxes = pack => aliasBoxes(rules, pack, pos, bounds(pack));
    const controller = r => r.pack && r.aliases?.find(a => rules[a.pack]?.pool)?.pack;
    const aliasName = (id, a) => rules[id].pack ? 'Pack · ' + members(id).length + ' entries' : STRATEGY_NAME[aliasStrategy(rules[id], a)] + ' · ' + (a.priority ?? 100);
    function aliasSection(id) {
        const r = rules[id];
        const list = r.pack ? packAliases(rules,id) : (r.aliases ?? []).map((alias,index) => ({id,alias,index}));
        const owner = controller(r);
        const link = owner ? button('find/' + owner, ic('pool') + 'Controlled by ' + esc(names[owner]), 'cond pool-owner') : '';
        if (!ordinary(id) && !list.length) return link;
        return link + '<div class="sec"><div class="sechead">Aliases · ' + list.length + '</div>' +
            list.map(({id:k,alias,index}) => button('alias/' + k + '/' + index,
                '<span>↗ ' + esc(names[r.pack ? k : alias.pack]) + '</span><small>' + aliasName(k,alias) + '</small>', 'cond')).join('') +
            (r.pack ? '' : button('addalias/' + id, '+ Add alias', 'add-member')) + '</div>';
    }
    function chooseAliasSources(group) {
        if (!packs().length) { home(); return layer.toast('Place a pack first.'); }
        if (group.some(id => !id || !pos(id) || !(ordinary(id) || (rules[id].pack && !rules[id].pool)))) {
            home();
            return layer.toast('Choose an entry or a pack on the canvas.');
        }
        aliasSources = group;
        canvas.setPicked(new Set(group.map(k => 'id:' + k)), true);
        banner(group.some(k => rules[k].pack) ? 'Tap a pool to add the pack.' : group.length ? 'Tap a pack or pool for ' + (group.length > 1 ? group.length + ' aliases' : names[group[0]]) + '.' :
            'Drag an entry into a pack or pool, or a pack into a pool.');
    }
    function aliasDestination(pack, point) {
        if (!pack || !rules[pack]?.pack) return banner('Choose a pack for the alias.');
        const group = aliasSources;
        if (group.some(k => rules[k].pack) && !rules[pack].pool) return banner('Pack aliases go in pools.');
        if (group.some(k => controller(rules[k]) && controller(rules[k]) !== pack)) return banner('Remove the existing pool alias first.');
        if (rules[pack].pool && group.some(k => rules[k].parent === pack)) return banner('That entry already belongs to this pool.');
        const duplicate = group.find(k => rules[k].aliases?.some(a => a.pack === pack));
        if (duplicate) {
            if (group.length === 1) return editAlias(duplicate, rules[duplicate].aliases.findIndex(a => a.pack === pack));
            return banner(names[duplicate] + ' already has an alias in this pack. Choose another pack.');
        }
        if (group.length === 1 && !rules[group[0]].pack) return editAlias(group[0], -1, pack, point);
        const next = structuredClone(rules);
        for (const id of group) (next[id].aliases ??= []).push(rules[id].pack ? {pack} : {pack, priority:100});
        commitAliases(next, pack, point);
    }
    function editAlias(id, index, pack, point, center = true) {
        home();
        const r = rules[id];
        const original = index < 0 ? {pack} : r.aliases[index];
        pack = original.pack;
        if (r.pack) {
            editingAlias = {id,index,pack};
            show('alias', esc(names[id]), '<p class="note">Controlled by ' + esc(names[pack]) +
                '. Its opening conditions determine when it can be drawn.</p><div class="row actions">' +
                button('removealias','Remove alias','danger') + button('original','Go to pack','commit') + '</div>', 'pack', false);
            return;
        }
        target = id;
        show('alias', esc(names[id]), '<div class="alias-context"><span>↗ Alias in ' + esc(names[pack]) + '</span>' +
            (index < 0 ? '' : button('original','View original' + ic('right','s'))) + '</div>' + aliasControls +
            (original.when ? '<small>This imported alias also has a saved condition.</small>' : '') +
            '<div class="row actions">' + (index < 0 ? '' : button('removealias',ic('trash','s') + 'Remove','danger','Remove alias')) + button('savealias',index < 0 ? 'Create alias' : 'Save alias','commit') + '</div>', 'pack', false);
        editingAlias = {id, index, pack, point, read:aliasForm(sheet,r,original,index)};
        if (index >= 0) {
            const b = boxes(pack).find(a => a.id === id && a.index === index);
            if (b && center) canvas.centerOn(null, false, b);
            world.querySelector('[data-alias="' + id + '"][data-index="' + index + '"]')?.classList.add('current');
        }
    }
    function updateAlias(remove) {
        const {id,index,pack,point,read} = editingAlias;
        const next = structuredClone(rules);
        const list = next[id].aliases ??= [];
        if (remove) {
            list.splice(index,1);
            if (!list.length) delete next[id].aliases;
        } else {
            try { list[index < 0 ? list.length : index] = read(); }
            catch (e) { return warn(e.message); }
        }
        commitAliases(next,pack,point);
    }
    function commitAliases(next, pack, point) {
        const old = structuredClone(memory.cards);
        if (!arrangeAliases(next,pack,pos,box => blockedFrame(box,pack),point)) {
            memory.cards = old;
            const msg = 'Make room around the pack for these aliases.';
            return page === 'alias' ? warn(msg) : banner(msg);
        }
        canvas.setPicked(new Set(),true);
        returnTo = null;
        saveMembership(next,old);
    }
    function drawAliases(pack) {
        const list = boxes(pack);
        for (const a of list) {
            const card = el('button','alias-card');
            card.dataset.alias = a.id;
            card.dataset.index = a.index;
            card.dataset.of = 'id:' + pack;
            if (rules[a.id].pack) card.classList.add('pack-ref');
            else card.dataset.strategy = aliasStrategy(rules[a.id],a.alias);
            card.setAttribute('aria-label', names[a.id] + ' alias in ' + names[pack]);
            card.innerHTML = '<b>↗ ' + esc(names[a.id]) + '</b><small>' + aliasName(a.id,a.alias) + '</small>';
            Object.assign(card.style,{left:a.x+'px',top:a.y+'px',width:CW+'px',height:CH+'px'});
            card.onclick = e => {
                if (!e.detail && !armed && !shaping) editAlias(a.id,a.index,pack,null,false);
            };
            world.append(card);
            // Obstacles only. Including these in R would let lassos and link magnets
            // treat them as independent sources.
            canvas.view.aliasObstacles.push({ id:'alias:' + pack + '|' + a.slot, x:a.x, y:a.y, w:CW, h:CH });
        }
        return list.length;
    }
    // Once Alias is armed, lifting a copy never starts a move of the original.
    vp.addEventListener('pointerdown', e => {
        if (armed !== 'alias' || !e.isPrimary || e.button) return;
        const card = e.target.closest('.card');
        if (!card) return;
        const id = key(card.dataset.id);
        if (!(ordinary(id) || (rules[id].pack && !rules[id].pool)) || (aliasSources.length && !aliasSources.includes(id))) return;
        e.stopImmediatePropagation();
        vp.setPointerCapture(e.pointerId);
        aliasDrag = {id, pointer:e.pointerId, x:e.clientX, y:e.clientY};
    },true);
    vp.addEventListener('pointermove', e => {
        const d = aliasDrag;
        if (d?.pointer !== e.pointerId) return;
        e.stopImmediatePropagation();
        if (!d.copy && Math.hypot(e.clientX-d.x,e.clientY-d.y) < 8) return;
        if (!d.copy) {
            d.copy = el('div','alias-card ghost-alias');
            d.copy.textContent = '↗ ' + names[d.id];
            world.append(d.copy);
        }
        const p = canvas.pointAt(e.clientX,e.clientY);
        d.copy.hidden = !p;
        if (p) Object.assign(d.copy.style,{left:p.x+'px',top:p.y+'px',width:CW+'px',height:CH+'px'});
        const hit = cardAt(e.clientX,e.clientY);
        d.pack = rules[hit]?.pack ? hit : p && packAt(p);
        for (const k of packs()) bodyOf(k)?.classList.toggle('receiving',d.pack === k);
    },true);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) vp.addEventListener(type, e => {
        const d = aliasDrag;
        if (d?.pointer !== e.pointerId) return;
        e.stopImmediatePropagation();
        aliasDrag = null;
        d.copy?.remove();
        for (const k of packs()) bodyOf(k)?.classList.remove('receiving');
        if (type !== 'pointerup' || armed !== 'alias') return;
        if (!aliasSources.length) chooseAliasSources([d.id]);
        if (d.copy && d.pack) aliasDestination(d.pack,canvas.pointAt(e.clientX,e.clientY));
    },true);

    function drawPacks() {
        canvas.view.aliasObstacles = [];
        for (const id of packs()) {
            const { x, y, w, h } = zone(bounds(id));
            // Fit and loose-end targeting need the full rectangle, even for empty packs.
            const list = members(id);
            const frameKey = 'pack:' + id;
            canvas.view.R.set(frameKey, { key: frameKey, pack: id, x, y, w, h, pass: 'members',
                members: list.map(k => 'id:' + k) });
            const card = cardOf(id);
            const count = list.length + drawAliases(id);
            card.classList.add('pack-title');
            const owner = controller(rules[id]);
            card.classList.toggle('pool-title', !!rules[id].pool);
            card.classList.toggle('pool-controlled', !!owner);
            card.querySelector('.k').textContent = owner ? '↗ ' + names[owner] : rules[id].pool ?
                count + (count === 1 ? ' candidate' : ' candidates') : count + (count === 1 ? ' entry' : ' entries');
            const body = document.createElement('div');
            body.dataset.body = id;
            body.dataset.of = 'id:' + id;
            body.className = 'pack-body' + (rules[id].pool ? ' pool-body' : '');
            Object.assign(body.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
            if (!count) body.textContent = rules[id].pool ? 'Drop entries or aliases' : 'Drop entries here';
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
            button('leave', rules[parent].pool ? 'Leave pool' : 'Leave pack', 'leave') + '</div>' : '';
        const list = members(id);
        return '<div class="sec pack-members"><div class="sechead">Members · ' + list.length + '</div>' +
            list.map(k => button('inspect/' + k, '<span>' + esc(names[k]) + '</span>' +
                (rules[k].off ? '<small>Off</small>' : '') + ic('right', 's'), 'cond')).join('') +
            button('members', ic('plus') + 'Add entry', 'add-member') +
            (rules[id].pool ? button('poolpacks', ic('plus') + 'Add pack alias', 'add-member') +
                button('deletepool', 'Delete pool', 'leave') +
                '<small>Draw once per signal. Each candidate can be drawn once per chat branch.</small>' :
                '<small>Members wait with the pack and close when it closes. Each keeps its own gates and switch.</small>') + '</div>';
    }
    function deletePool(id) {
        if (!rules[id]?.pool) return;
        const uid = rules[id].uid;
        const next = structuredClone(rules);
        delete next[id];
        for (const r of Object.values(next)) {
            const gates = [r.when, r.until, ...(r.aliases ?? []).map(a => a.when), ...(r.masks ?? []).map(m => m.when)];
            if (gates.some(g => refs(g).some(ref => ref.id === id))) {
                return layer.toast('Disconnect links from this pool before deleting it.');
            }
            if (r.parent === id) delete r.parent;
            if (r.aliases?.some(a => a.pack === id)) {
                r.aliases = r.aliases.filter(a => a.pack !== id);
                if (!r.aliases.length) delete r.aliases;
            }
        }
        const cards = structuredClone(memory.cards);
        delete memory.cards['id:' + id];
        returnTo = null;
        save(next, cards, draft => {
            delete draft.entries[uid];
            const original = draft.originalData?.entries;
            const i = original?.findIndex(row => (row.uid ?? row.id) == uid);
            if (i >= 0) original.splice(i, 1);
        });
    }
    function pickMember() {
        const list = Object.keys(rules).filter(k => eligible(k) && (!rules[target].pool || !rules[k].moment) && rules[k].parent !== target);
        show('members', 'Add to ' + esc(names[target]), list.map(k => button('join/' + k,
            '<span>' + esc(names[k]) + (rules[k].parent ? '<small>Move from ' + esc(names[rules[k].parent]) + '</small>' : '') +
            '</span>' + ic('plus'), 'cond')).join('') || '<small>All entries belong to this pack.</small>', 'pack');
    }
    let pendingPack;
    const eligible = id => ordinary(id) || rules[id].moment;
    function packSelection(keys, pool = false) {
        const batch = keys.map(resolve).filter(id => id && eligible(id));
        if (!batch.length) return layer.toast('Select entries or Moments.');
        newPack(viewCenter(), null, batch, null, pool);
    }
    function newPack(point, member, batch, area, pool = armed === 'pool') {
        if (!point) return;
        if (member && !eligible(member)) return banner('Choose an entry, a Moment or empty space.');
        home();
        const picked = (batch ? [] : drawerSelection() ?? canvas.picked()).map(resolve).filter(Boolean);
        const group = batch ?? (member && !picked.includes(member) ? [member] : picked.filter(eligible));
        if (pool && group.some(k => rules[k].moment)) return banner('Use a Moment as a draw trigger, not a candidate.');
        pendingPack = { point, group, area, pool };
        namePack();
    }
    function namePack(id) {
        const group = id ? [] : pendingPack.group;
        const type = (id ? rules[id].pool : pendingPack.pool) ? 'pool' : 'pack';
        show('name', (id ? 'Rename ' : 'New ') + type, '<label>' + upper(type) + ' name<input id="pack-name" maxlength="48" placeholder="Name"></label>' +
            (group.length ? '<small>Include ' + esc(group.map(k => names[k]).join(', ')) + '</small>' : '') +
            '<div class="notice" role="alert"></div><div class="row actions">' +
            button('packname', id ? 'Save name' : 'Create ' + type, 'commit') + '</div>', 'pack', !!id);
        const input = $('#pack-name');
        input.value = id ? names[id] : '';
        input.onkeydown = e => { if (e.key === 'Enter') sheet.querySelector('.commit').click(); };
        input.focus({ preventScroll: true });
        input.select();
    }
    function commitName(next) {
        const name = $('#pack-name').value.trim();
        if (!name) return warn('Enter a pack name.');
        if (Object.keys(rules).some(id => id !== target && names[id].toLowerCase() === name.toLowerCase())) return warn('That name is taken.');
        if (target) {
            next[target].label = name;
            next[target].frame.name = name;
            returnTo = target;
            return save(next);
        }
        const { point, group, area, pool } = pendingPack;
        const placed = group.filter(k => pos(k));
        const start = placed.length ? wrap(placed.map(k => cardBox(pos(k)))) :
            { x: point.x - 24, y: point.y, w: 216, h: 144 };
        const frame = area ? envelope([area, start]) : start;
        const positions = new Map(placed.map(k => [k, pos(k)]));
        const unplaced = group.filter(k => !positions.has(k));
        unplaced.forEach((k,i) => positions.set(k, shift(batchOffset(i, unplaced.length),
            frame.x + 24, frame.y + (placed.length ? frame.h : 84))));
        if (group.length) Object.assign(frame, envelope([frame, wrap([...positions.values()].map(cardBox))]));
        const spot = nearby(frame, p => !blockedFrame(p, null, group));
        if (!spot) return warn('Make room around the selected entries.');
        const cards = structuredClone(memory.cards);
        const id = freshId(taken, pool ? 'pool' : 'pack');
        memory.cards['id:' + id] = placedCard({ x: spot.x + titleInset(frame.w), y: spot.y });
        next[id] = { pack: true, ...(pool ? {pool:true} : {}), label: name, frame: { name, w: frame.w, h: frame.h } };
        for (const [k,p] of positions) {
            memory.cards['id:' + k] = placedCard(shift(p, spot.x - frame.x, spot.y - frame.y), k);
            next[k].parent = id;
        }
        canvas.setPicked(new Set(), true);
        if (!saveMembership(next, cards)) return;
        if (!rules[id]) return;
        canvas.centerOn('id:' + id, false);
        inspect(id);
    }
    const placedCard = (p, id) => ({ ...(id && pos(id)), x: p.x, y: p.y, placed: true });
    function viewCenter() {
        const rect = vp.getBoundingClientRect();
        return canvas.pointAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    function placeMember(id, parent) {
        const cards = structuredClone(memory.cards);
        const r = bounds(parent || rules[id].parent);
        memory.cards['id:' + id] = placedCard({ x: r.x + (parent ? 24 : r.w + 24), y: r.y + 84 }, id);
        returnTo = parent || rules[id].parent;
        finishMove(id, cards, parent);
    }
    function rejectMove(cards, text) {
        memory.cards = cards;
        draw();
        home();
        banner(text);
        hint.querySelector('button').textContent = 'OK';
    }
    function saveMembership(next, cards) {
        const problem = buildModel(entries(next), openingOptions).issues.find(i => !i.warning);
        if (problem) return rejectMove(cards, problem.message.replaceAll(book + '/', '').replace(/([\w.:-]+)/g, (_, k) => names[k] || k));
        return save(next, cards);
    }
    const preview = document.createElement('div');
    function outline(r, cls = 'drop-outline') {
        const node = document.createElement('div');
        node.className = cls;
        Object.assign(node.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
        preview.append(node);
    }
    function packPlan(parent, group) {
        const others = members(parent).filter(k => !group.includes(k)).map(k => cardBox(pos(k)));
        others.push(...boxes(parent));
        return fitPack(bounds(parent), group.map(k => cardBox(pos(k))), others, box => blockedFrame(box, parent, group));
    }
    function freeDrop(id, group) {
        const at = pos(id);
        const fixed = ids.filter(k => !group.includes(k)).map(k => rules[k].pack ? bounds(k) : cardBox(pos(k)));
        const spot = nearby(at, p => group.every(k => {
            const b = cardBox(shift(pos(k), p.x - at.x, p.y - at.y));
            return !fixed.some(other => overlaps(b, other));
        }));
        return spot && { dx: spot.x - at.x, dy: spot.y - at.y };
    }
    function finishMove(id, cards, parent, group = [id]) {
        const next = { ...rules };
        if (rules[id].pack) {
            if (blockedFrame(bounds(id), id)) return rejectMove(cards, 'Move the pack clear of other cards.');
        } else if (parent) {
            if (!group.every(eligible)) return rejectMove(cards, 'Packs and greetings cannot join a pack.');
            const r = bounds(parent);
            const plan = packPlan(parent, group);
            if (!plan) return rejectMove(cards, 'Make room around the pack before adding these entries.');
            for (const k of group) {
                Object.assign(pos(k), shift(pos(k), plan.dx, plan.dy));
                next[k] = { ...rules[k], parent };
            }
            next[parent] = { ...rules[parent], frame: { ...rules[parent].frame, w: plan.w, h: plan.h } };
            pos(parent).x = r.x + titleInset(plan.w);
        } else {
            const plan = freeDrop(id, group);
            if (!plan) return rejectMove(cards, 'No room for these entries here.');
            const { dx, dy } = plan;
            for (const k of group) {
                next[k] = { ...rules[k] };
                delete next[k].parent;
                Object.assign(pos(k), shift(pos(k), dx, dy));
            }
        }
        if (group.some(k => rules[k].parent !== next[k].parent)) return saveMembership(next, cards);
        return save(parent ? next : rules, cards);
    }

    let movingCard, sizing;
    function startMove(card, pointer) {
        const id = key(card.dataset.id);
        const picked = canvas.picked().map(key);
        const group = picked.includes(id) && !rules[id].pack ? picked.filter(k => pos(k) && !rules[k].pack) : [id];
        movingCard = { id, group, pointer, cards: structuredClone(memory.cards) };
        if (picked.includes(id)) canvas.setPicked(new Set(group.map(k => 'id:' + k)), true);
        if (rules[id].pack) canvas.setPicked(new Set([id, ...members(id)].map(k => 'id:' + k)), true);
    }
    vp.addEventListener('pointermove', e => {
        if (movingCard?.pointer !== e.pointerId || rules[movingCard.id].pack) return;
        movingCard.paint ??= requestAnimationFrame(() => {
            const { id, group } = movingCard;
            movingCard.paint = null;
            const over = eligible(id) && packAt(pos(id));
            for (const k of packs()) bodyOf(k)?.classList.toggle('receiving', over === k);
            preview.replaceChildren();
            if (over && group.every(eligible)) {
                const plan = packPlan(over, group);
                if (plan) outline(zone({ ...bounds(over), w: plan.w, h: plan.h }), 'pack-preview');
                if (plan && (plan.dx || plan.dy)) for (const k of group) outline(shift(cardBox(pos(k)), plan.dx, plan.dy));
            } else if (!over) {
                const plan = freeDrop(id, group);
                if (plan && (plan.dx || plan.dy)) for (const k of group) outline(shift(cardBox(pos(k)), plan.dx, plan.dy));
            }
            if (preview.childElementCount && !preview.isConnected) world.append(preview);
        });
    });
    for (const type of ['pointerup', 'pointercancel']) vp.addEventListener(type, e => {
        if (movingCard?.pointer !== e.pointerId) return;
        const { id, group, cards, paint } = movingCard;
        cancelAnimationFrame(paint);
        preview.remove();
        movingCard = null;
        canvas.setPicked(new Set(), true);
        const start = cards['id:' + id];
        for (const body of world.querySelectorAll('.receiving')) body.classList.remove('receiving');
        if (pos(id).x === start.x && pos(id).y === start.y) return;
        if (type === 'pointercancel') { memory.cards = cards; draw(); return; }
        finishMove(id, cards, eligible(id) && packAt(pos(id)), group);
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
        const aliases = boxes(id);
        const w = Math.max(216, ...aliases.map(a => a.x-frame.x+CW+24), snap(frame.w + (e.clientX - x) / scale), ...list.map(k => pos(k).x - frame.x + CW + 24));
        const h = Math.max(132, ...aliases.map(a => a.y-frame.y+CH+24), snap(frame.h + (e.clientY - y) / scale), ...list.map(k => pos(k).y - frame.y + CH + 24));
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

    // Let the existing canvas own taps, immediate pans and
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
        if (e.button === 2) { e.stopImmediatePropagation(); return; }
        clearHold();
        const card = e.target.closest('.card,.alias-card');
        if (!card || !e.isPrimary || e.button || armed || !sheet.hidden || explaining()) return;
        if (card.dataset.alias && e.pointerType === 'mouse') {
            startAliasMove(card,e.pointerId,e.clientX,e.clientY);
            return;
        }
        if (e.pointerType === 'mouse' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
            e.stopImmediatePropagation();
            const selected = new Set(canvas.picked());
            const k = card.dataset.id;
            if (selected.has(k)) selected.delete(k); else selected.add(k);
            canvas.setPicked(selected, true);
            return;
        }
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
        if (card.dataset.alias) return startAliasMove(card,e.pointerId,x,y);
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
    // Keep only an offset inside the pack. A move changes local layout, never
    // the entry's alias order, pack reference or native World Info settings.
    let aliasMove;
    function startAliasMove(card, pointer, x, y) {
        const pack = key(card.dataset.of);
        const list = boxes(pack);
        const box = list.find(a => a.id === card.dataset.alias && a.index === Number(card.dataset.index));
        if (!box) return;
        aliasMove = {
            card, pointer, x, y, pack, box, frame:bounds(pack),
            fixed:[...list.filter(a => a !== box), ...members(pack).map(k => cardBox(pos(k)))],
        };
    }
    function aliasMovePoint(d, x, y) {
        const {box,frame} = d;
        const axis = (start, delta, min, max) => Math.max(min, Math.min(max, snap(start + delta / canvas.camera.scale)));
        return {
            x:axis(box.x, x-d.x, frame.x+24, frame.x+frame.w-CW-24),
            y:axis(box.y, y-d.y, frame.y+84, frame.y+frame.h-CH-24),
        };
    }
    function cancelAliasMove() {
        if (!aliasMove) return;
        const {card, paint} = aliasMove;
        cancelAnimationFrame(paint);
        card.style.removeProperty('transform');
        card.classList.remove('lifted','blocked');
        aliasMove = null;
    }
    vp.addEventListener('pointermove', e => {
        const d = aliasMove;
        if (d?.pointer !== e.pointerId) return;
        if (!d.dragging && Math.hypot(e.clientX-d.x,e.clientY-d.y) <= 7) return;
        e.stopImmediatePropagation();
        if (!d.dragging) {
            d.dragging = true;
            canvas.pause();
            canvas.resume();
            d.card.classList.add('lifted');
        }
        d.point = aliasMovePoint(d,e.clientX,e.clientY);
        d.paint ??= requestAnimationFrame(() => {
            d.paint = null;
            const {x,y} = d.point;
            d.card.style.transform = 'translate(' + (x-d.box.x) + 'px,' + (y-d.box.y) + 'px)';
            d.card.classList.toggle('blocked', d.fixed.some(r => overlaps(cardBox(d.point),r)));
        });
    },true);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) vp.addEventListener(type, e => {
        const d = aliasMove;
        if (d?.pointer !== e.pointerId) return;
        cancelAliasMove();
        if (!d.dragging) return;
        e.stopImmediatePropagation();
        if (type !== 'pointerup') return;
        const p = aliasMovePoint(d,e.clientX,e.clientY);
        const {frame,box} = d;
        const spot = nearby(p, q => q.x >= frame.x+24 && q.x+CW <= frame.x+frame.w-24 &&
            q.y >= frame.y+84 && q.y+CH <= frame.y+frame.h-24 &&
            !d.fixed.some(r => overlaps(cardBox(q),r)), 5);
        if (!spot) return layer.toast('Drop on free space inside the pack.');
        if (spot.x === box.x && spot.y === box.y) return;
        const old = structuredClone(memory.cards);
        pos(d.pack).aliasSlots[box.slot] = {x:spot.x-frame.x, y:spot.y-frame.y};
        save(rules,old);
    },true);
    vp.addEventListener('contextmenu', e => {
        e.preventDefault();
        const card = e.target.closest('.card');
        if (!card || !sheet.hidden || armed || explaining()) return;
        const id = key(card.dataset.id);
        const picked = canvas.picked().map(key);
        const group = picked.includes(id) ? picked : [id];
        layer.sheet(group.length > 1 ? group.length + ' selected' : names[id], sh => {
            sh.append(layer.opt('Take off canvas', () => { layer.close(); takeOff(group); }, { icon: 'x' }));
        });
    });
    function takeOff(group, confirmed = false) {
        const required = connected(rules);
        const removable = group.filter(k => pos(k) && !required.has(k));
        if (!group.length) return layer.toast('No entries to take off.');
        const protectedIds = group.filter(k => required.has(k));
        if (!confirmed && protectedIds.length) {
            return layer.sheet(group.length + ' selected', sh => {
                sh.append(el('p', 'help', 'These cards need to stay on the canvas. Remove their links or pack membership first.'));
                for (const k of protectedIds) {
                    const r = rules[k];
                    const reason = r.parent ? 'Member of ' + names[r.parent] :
                        r.pack && members(k).length ? 'Contains members' : 'Connected';
                    sh.append(el('p', 'help', names[k] + ' · ' + reason));
                }
                if (removable.length) sh.append(layer.opt('Take off ' + removable.length + ' unconnected', () => {
                    layer.close();
                    takeOff(removable, true);
                }, { icon: 'x' }));
                sh.append(layer.opt(removable.length ? 'Cancel' : 'Close', layer.close));
            });
        }
        if (!removable.length) return layer.toast('No unconnected entries to take off.');
        home();
        const old = structuredClone(memory.cards);
        const next = removable.some(k => rules[k].opening) ? { ...rules } : rules;
        for (const k of removable) {
            delete memory.cards['id:' + k];
            if (rules[k].opening) delete next[k];
        }
        canvas.setPicked(new Set(), true);
        if (save(next, old)) layer.toast(removable.length + ' taken off canvas' +
            (group.length > removable.length ? ' · Connected cards stayed in place' : ''));
    }
    function shortcut(k) {
        if (shaping) {
            if (k === 'Delete') canvas.removeShapeDot();
            else if (['1','2','3','4'].includes(k)) canvas.patchShape({ type:['curve','arc','straight','step'][Number(k)-1] });
            else if (k.toLowerCase() === 'x') canvas.patchShape({flip:!canvas.shapeState().flip});
            else return false;
            return true;
        }
        const picked = canvas.picked();
        if (k === 'Delete' && (page === 'inspect' || (page === 'home' && picked.length))) {
            takeOff(page === 'inspect' ? (inspectionBatch.includes(target) ? inspectionBatch : [target]) : picked.map(key));
        } else if (k.toLowerCase() === 'p' && picked.length && page === 'home') packSelection(picked);
        else return false;
        return true;
    }

    // While Pack is armed, a drag defines the body. A tap still places a pack.
    let drawing;
    vp.addEventListener('pointerdown', e => {
        if (!zonePiece(armed) || !e.isPrimary || e.button || e.target.closest('.canvas-tools,.histbtns,.card')) return;
        e.stopImmediatePropagation();
        vp.setPointerCapture(e.pointerId);
        const box = document.createElement('div');
        box.className = 'pack-preview';
        world.append(box);
        drawing = { pointer: e.pointerId, start: canvas.pointAt(e.clientX, e.clientY), box };
    }, true);
    vp.addEventListener('pointermove', e => {
        if (drawing?.pointer !== e.pointerId) return;
        const p = canvas.pointAt(e.clientX, e.clientY);
        if (!p) return;
        const { start, box } = drawing;
        const x = Math.min(start.x, p.x) + CW / 2, y = snap(Math.min(start.y, p.y) + CH / 2);
        const w = Math.abs(start.x - p.x), h = Math.abs(start.y - p.y);
        drawing.area = w && h ? { x, y: y - CH, w, h: h + CH } : null;
        Object.assign(box.style, { left: x+'px', top:y+'px', width:w+'px', height:h+'px' });
    }, true);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) vp.addEventListener(type, e => {
        if (drawing?.pointer !== e.pointerId) return;
        e.stopImmediatePropagation();
        const { start, box, area } = drawing;
        drawing = null;
        box.remove();
        if (type !== 'pointerup' || !zonePiece(armed)) return;
        if (!area) return newPack(start);
        const group = ids.filter(k => eligible(k) && inside(pos(k), zone(area)));
        newPack({ x: area.x + 24, y: area.y }, null, group, area);
    }, true);
    function cancelPress() {
        clearHold();
        cancelAliasMove();
    }
    window.addEventListener('blur', cancelPress);

    function resolve(k) {
        if (k.startsWith('uid:')) return byUid.get(k.slice(4));
        if (!k.startsWith('greet:')) return Object.hasOwn(rules, key(k)) ? key(k) : null;
        const g = greetings().find(g => g.key === k);
        return ids.find(id => {
            const ref = rules[id].opening?.ref;
            return ref && g && ref.char === g.ref.char && ref.greeting === g.ref.greeting &&
                (ref.fp == null || String(ref.fp) === String(g.fp));
        });
    }
    function placeMany(keys, at) {
        home();
        const group = keys.map(resolve);
        if (!group.every(k => k && (ordinary(k) || rules[k].moment))) { layer.toast('Choose Logic V2 entries.'); return false; }
        const old = structuredClone(memory.cards);
        const moving = at ? group : group.filter(k => !pos(k));
        if (!moving.length) {
            if (group.length === 1) canvas.centerOn('id:' + group[0]);
            return true;
        }
        const start = at ?? viewCenter();
        const first = pos(moving[0]);
        const keep = moving.every(k => pos(k));
        const layout = moving.map((k,i) => keep ? shift(pos(k), start.x-first.x, start.y-first.y) :
            shift(batchOffset(i, moving.length), start.x, start.y));
        moving.forEach((k,i) => { memory.cards['id:' + k] = placedCard(layout[i], k); });
        const saved = finishMove(moving[0], old, at && packAt(at), moving);
        if (saved && !at && group.length === 1) canvas.centerOn('id:' + moving[0], false);
        return saved;
    }
    function place(k, at, show) {
        home();
        let id = resolve(k);
        if (!id) {
            const g = greetings().find(g => g.key === k);
            if (!g) { layer.toast('This entry does not use Logic V2.'); return false; }
            const spot = nearby(at ?? viewCenter(), p => !blockedFrame(cardBox(p)));
            if (!spot) return layer.toast('Make room for this greeting.');
            id = freshId(taken, 'opening');
            const old = structuredClone(memory.cards);
            memory.cards['id:' + id] = placedCard(spot);
            const opening = { label:g.canonical, ref:g.ref, text:g.full };
            if (!save({ ...rules, [id]: { label:g.title, opening } }, old)) return;
        } else if (at || !pos(id)) {
            const old = structuredClone(memory.cards);
            const point = at ?? viewCenter();
            if (pos(id)) {
                const dx = point.x - pos(id).x, dy = point.y - pos(id).y;
                for (const child of members(id)) { pos(child).x += dx; pos(child).y += dy; }
            }
            memory.cards['id:' + id] = placedCard(point, id);
            if (!finishMove(id, old, eligible(id) && at && packAt(at))) return;
        }
        if (!at) canvas.centerOn('id:' + id, false);
        if (show) inspect(id);
        return true;
    }
    return {
        canvas, book, stale, refreshTitles, directory, settings: syntaxSettings,
        saveSharedLayout, useSharedLayout, removeSharedLayout, layoutState: () => layoutState,
        create, place, placeMany, packSelection, shortcut, resolve,
        has: k => !!pos(resolve(k)),
        aliasPack: id => names[id],
        openAlias(k,index) { editAlias(resolve(k),index); },
        remove: keys => takeOff(keys.map(resolve).filter(k => k && pos(k))),
        clearLoose: () => takeOff(ids.filter(ordinary), true),
        back() {
            if (page === 'home' && !armed) return false;
            home();
            return true;
        },
        pause(hidden) {
            main.toggleAttribute('data-paused', hidden);
            if (hidden) { cancelPress(); cancelAnimationFrame(frame); canvas.pause(); }
            else canvas.resume();
        },
        dispose() {
            resize.disconnect();
            redraw.disconnect();
            reposition.disconnect();
            cancelAnimationFrame(sizing?.paint);
            cancelAnimationFrame(movingCard?.paint);
            cancelPress();
            cancelAnimationFrame(frame);
            window.removeEventListener('blur', cancelPress);
            disposePieceBar(B);
            canvas.dispose();
        },
    };
}
