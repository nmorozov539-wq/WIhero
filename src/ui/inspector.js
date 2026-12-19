// The inspector (LAYOUT "Inspector", D14): a sheet at half height over the canvas, drag up for full height.
// The entry's text, the Reopen line (D18), one row per piece with the entry page's sentence, tap one to edit it
// (one open at a time), rules other entries aim at this one, + Add logic, and the footer. Also the target
// picker, and the greeting inspector (BUILD_SPEC 15.4). Every change goes through `x.edit`, which wraps
// pieces.js's bookEditor in the library's change.
import { btn, html, el, swEl } from './dom.js';
import { blockRegion, explainNode } from './explain-meta.js';
import { ic } from './icons.js';
import { FAMILY_COLOR } from './logic-text.js';
import { storyParamNote, strategyColor } from './entry-page.js';
import { attachBracketPairing } from './bracket-input.js';
import { PARAM_LIST, paramValue, setParam } from './data.js';
import { trackerEditor } from './tracker-ui.js';
import {
    MOMENT_PIECES, PIECE, PIECES, addMask, addPiece, addToList, addToRow, applyMovesOn, greetingName, hasPiece, maskName, missingPieces,
    moveMaskUp, movesOn, reading, refLabel, removeFromRow, removePiece, setGreetingRule, repickGreeting, isGreetingRef, mergeRows, splitRow,
} from './pieces.js';
import { GREETINGS } from '../engine/model.js';

const KIND_ICON = { lock: 'lock', wait: 'clock', greeting: 'chat' };
/** Each piece's icon in its header (#39), so pieces aren't told apart by color alone. */
const PIECE_ICON = { gate: 'popen', gatesFor: 'popen', closeGate: 'pclose', closesFor: 'pclose', glue: 'pglue', switch: 'pswitch', masks: 'pmask', packs: 'tag', once: 'ponce', by: 'pby', written: 'ptrack' };

/**
 * The sheet itself: a grab bar that toggles and drags between half and full height. `x.shell` keeps the `.insp`
 * node (and its header, passed back by the caller) across draws of the same selection; its body is built again.
 * @returns {{ shell: HTMLElement, body: HTMLElement }}
 */
function frame(box, x, cls) {
    let sh = x.shell;
    if (sh) {
        sh.className = `insp ${cls}${x.full ? ' full' : ''}`;
        sh.style.height = '';
        sh.replaceChildren();
    } else {
        sh = el('div', `insp ${cls}${x.full ? ' full' : ''}`);
    }
    // A phone inspector is a direct child of main: Hero's redraw keeps the kept shells where they are.
    sh.dataset.retained = '1';
    sh.setAttribute('role', x.desk ? 'region' : 'dialog');
    if (x.desk) {
        // Desktop (LAYOUT "Inspector (right column)"): docked, no grab bar.
        const body = el('div', 'ibody');
        sh.append(body);
        if (sh.parentNode !== box) box.append(sh);
        if (x.scroll) requestAnimationFrame(() => { body.scrollTop = x.scroll; });
        body.addEventListener('scroll', () => x.onScroll?.(body.scrollTop));
        return { shell: sh, body };
    }
    const grab = el('div', 'igrab');
    grab.append(el('i'));
    grab.setAttribute('role', 'button');
    grab.setAttribute('aria-label', x.full ? 'Half height' : 'Full height');
    explainNode(grab, 'nav.disclosure', { title: x.full ? 'Half height' : 'Full height', text: 'Shows the inspector at half height or full height. Nothing is changed.' });
    let y0 = null;
    let moved = false;
    grab.addEventListener('pointerdown', e => { y0 = e.clientY; moved = false; grab.setPointerCapture(e.pointerId); });
    grab.addEventListener('pointermove', e => {
        if (y0 === null) return;
        const dy = e.clientY - y0;
        if (Math.abs(dy) > 6) moved = true;
        if (moved) sh.style.height = `${Math.min(box.clientHeight, Math.max(120, sh.getBoundingClientRect().height - dy))}px`;
        y0 = e.clientY;
    });
    grab.addEventListener('pointerup', () => {
        y0 = null;
        if (!moved) { x.setFull(!x.full); return; }
        const h = sh.getBoundingClientRect().height;
        sh.style.height = '';
        if (h < box.clientHeight * 0.3) x.close();
        else x.setFull(h > box.clientHeight * 0.7);
    });
    const body = el('div', 'ibody');
    sh.append(grab, body);
    if (sh.parentNode !== box) box.append(sh);
    if (x.scroll) requestAnimationFrame(() => { body.scrollTop = x.scroll; });
    body.addEventListener('scroll', () => x.onScroll?.(body.scrollTop));
    return { shell: sh, body };
}

/** Runs a removal and says so; Ctrl+Z or the canvas's undo arrow takes it back. */
function removeAndSay(x, msg, fn) {
    fn();
    x.layer.toast(msg);
}

/** A chip for a ref: icon for locks, waits and greetings, × to remove. */
function chip(ref, x, onRemove, target = false) {
    const label = refLabel(ref, x.nameOfId, x.nicknameOf);
    const { kind } = label;
    // A pack as a target is the whole pack, not a reading.
    const text = target && kind === 'pack' ? ref : label.text;
    const c = el('span', `chip ${kind}`);
    const t = el('span');
    if (KIND_ICON[kind]) t.innerHTML = ic(KIND_ICON[kind]);
    t.append(text);
    c.append(t);
    if (onRemove) c.append(btn('', ic('x'), () => removeAndSay(x, `${text} removed`, onRemove), `Remove ${text}`));
    return c;
}

/**
 * The target picker (LAYOUT "Choosing a target"): a search box, entries, packs, then greetings, Lock phrase…
 * and Wait…, as the place allows.
 * @param {object} o { title, entries: [{uid, title, dot}], packs: string[], readings, greetings, nicknameOf, lock, done(make) }
 *   `nicknameOf(ref)` is optional and names a greeting row; `done` gets `make(ed) → ref`, run inside the change so
 *   an entry picked can get its id there.
 */
export function pickTarget(layer, o) {
    layer.sheet(o.title ?? 'Choose', sh => {
        const q = el('input', 'kin');
        q.placeholder = 'Search';
        q.setAttribute('aria-label', 'Search');
        explainNode(q, 'blocked.search', { title: 'Search' });
        sh.append(el('div', 'pickq'));
        sh.lastChild.append(q);
        const list = el('div', 'picklist');
        sh.append(list);
        const choose = (title, text) => ({ key: 'blocked.command', title, text });
        const fill = () => {
            list.innerHTML = '';
            const needle = q.value.trim().toLowerCase();
            const hit = s => !needle || s.toLowerCase().includes(needle);
            const ents = o.entries.filter(e => hit(e.title));
            if (o.self && hit(`${o.self.title} this entry`)) {
                list.append(el('div', 'lbl', 'This entry'));
                list.append(layer.opt(o.self.title, () => { layer.close(); o.done(ed => ed.idOf(o.self.uid)); }, { icon: 'clock', sub: 'After it first fires. Add a wait to close it that many messages later.', explain: choose(o.self.title, 'Picks this entry for the rule.') }));
            }
            if (ents.length) list.append(el('div', 'lbl', 'Entries'));
            for (const e of ents) list.append(layer.opt(e.title, () => { layer.close(); o.done(ed => ed.idOf(e.uid)); }, { dot: e.dot, explain: choose(e.title, `Picks ${e.title} for this rule.`) }));
            const packs = (o.packs ?? []).filter(p => hit(`#${p}`));
            if (packs.length) list.append(el('div', 'lbl', 'Packs'));
            for (const p of packs) {
                list.append(layer.opt(`#${p}`, () => {
                    if (!o.readings) { layer.close(); o.done(() => `#${p}`); return; }
                    layer.sheet(`#${p}`, s2 => {
                        s2.append(layer.opt('Any of them', () => { layer.close(); o.done(() => reading(p)); }, { sub: 'Any member has fired', explain: choose('Any of them', 'Makes the rule need any member.') }));
                        s2.append(layer.opt('All of them', () => { layer.close(); o.done(() => reading(p, 'all')); }, { sub: 'Every member has fired', explain: choose('All of them', 'Makes the rule need every member.') }));
                        s2.append(layer.opt('A number of them…', () => layer.askText({
                            title: `How many of #${p}?`, type: 'number', value: '2', ok: 'Add',
                            check: v => (Number.isInteger(Number(v)) && Number(v) >= 1 ? null : 'A whole number, 1 or more'),
                            done: v => o.done(() => reading(p, Number(v))),
                        }), { sub: 'At least that many members have fired', explain: choose('A number of them…', 'Makes the rule need a set number of members.') }));
                    }, { help: 'How this rule reads the pack.' });
                }, { icon: 'tag', explain: { key: 'nav.open', title: `#${p}`, text: 'Opens how this pack can be read. Nothing is chosen.' } }));
            }
            const greets = (o.greetings ?? []).map(g => {
                const nick = o.nicknameOf?.(g.ref);
                if (!nick?.label) return { g, title: g.title, sub: g.text };
                const canonical = nick.canonical ?? g.canonical;
                // The alternate stays visible beside a nickname, as it does on a chip.
                const sub = canonical && canonical !== nick.label ? [g.text, canonical].filter(Boolean).join(' · ') : g.text;
                return { g, title: nick.label, sub, canonical };
            }).filter(x => hit(x.title) || hit(x.g.text ?? '') || hit(x.canonical ?? ''));
            if (greets.length) list.append(el('div', 'lbl', 'Greetings'));
            for (const x of greets) list.append(layer.opt(x.title, () => { layer.close(); o.done(() => ({ ...x.g.ref })); }, { icon: 'chat', sub: x.sub, explain: choose(x.title, 'Picks this greeting for the rule.') }));
            if (o.lock) {
                list.append(el('div', 'lbl', 'Other'));
                list.append(layer.opt('Lock phrase…', () => layer.askText({
                    title: 'Lock phrase', placeholder: 'Phrases, separated by commas', ok: 'Add',
                    done: v => { const lock = v.split(',').map(s => s.trim()).filter(Boolean); if (lock.length) o.done(() => ({ lock })); },
                }), { icon: 'lock', sub: 'Waits until someone says it', explain: choose('Lock phrase…', 'Adds a phrase to wait for.') }));
                list.append(layer.opt('Wait…', () => layer.askText({
                    title: 'Wait how many messages?', type: 'number', value: '3', ok: 'Add',
                    check: v => (Number.isInteger(Number(v)) && Number(v) >= 1 ? null : 'A whole number, 1 or more'),
                    done: v => o.done(() => ({ wait: Number(v) })),
                }), { icon: 'clock', sub: 'Runs out that many messages after the rest of the row', explain: choose('Wait…', 'Adds a wait to this row.') }));
            }
            if (!list.children.length) list.append(el('p', 'help', 'Nothing matches.'));
        };
        q.addEventListener('input', fill);
        fill();
    }, { cls: 'pick' });
}

/**
 * Draws the entry inspector into `box`.
 * @param {HTMLElement} box
 * @param {object} x everything it needs from the app (see app.js inspect())
 */
export function renderInspector(box, x) {
    const { layer, entry: e, config: c } = x;
    const { shell, body } = frame(box, x, 'entry');

    const head = x.head ?? el('div', 'ihead');
    head.replaceChildren();
    const d = el('i', 'sd');
    d.style.background = strategyColor(e);
    const h = el('h2', '', x.title);
    if (x.rename) renamable(h, x.title, x.rename);
    const close = btn('round flat', ic('x'), x.close, 'Close the inspector');
    explainNode(close, 'inspector.close');
    if (c.moment === true) {
        // A Moment sends nothing: no strategy and no on/off switch (it is stored off).
        const sp = el('span', 'mspark');
        sp.innerHTML = ic('spark', 's');
        head.append(sp, h, close);
    } else head.append(d, h, swEl(!e.disable, on => x.edit((ed, data) => { data.entries[e.uid].disable = !on; }), 'Entry on', { key: 'inspector.switch', title: 'Entry on', text: 'Turns this entry on or off.' }), close);
    body.append(head);

    if (x.desk && c.moment !== true) {
        // Tabs Story logic and Text; Text edits the content in place.
        const tabs = el('div', 'itabs');
        tabs.setAttribute('role', 'tablist');
        for (const [k, label] of [['logic', 'Story logic'], ['text', 'Text']]) {
            const t = btn(x.tab === k ? 'on' : '', '', () => { if (x.tab !== k) x.setTab(k); });
            t.textContent = label;
            t.setAttribute('role', 'tab');
            t.setAttribute('aria-selected', String(x.tab === k));
            explainNode(t, 'menu.inspectorTab', { title: label });
            tabs.append(t);
        }
        body.append(tabs);
        if (x.tab === 'text') {
            const keys = (e.key ?? []).filter(Boolean);
            const kw = e.constant ? 'Permanent' : e.vectorized ? 'Vectorized' : keys.length ? `Keywords: ${keys.join(', ')}` : 'No key words yet';
            body.append(el('div', 'ikeys', kw));
            const ta = el('textarea', 'itext');
            ta.value = e.content ?? '';
            ta.placeholder = 'What the AI reads when this entry fires';
            ta.setAttribute('aria-label', 'Content');
            attachBracketPairing(ta);
            ta.addEventListener('input', () => x.setText(ta.value));
            ta.addEventListener('blur', () => x.textDone?.());
            body.append(ta);
            body.append(el('div', 'ihint', 'Saved as you type. Key words and parameters are in the entry tab.'));
            if (x.focusText) setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
            const foot = el('div', 'ifoot');
            const open = btn('linkish', html`${ic('entry', 's')} Open entry`, () => x.openEntry());
            explainNode(open, 'inspector.readEntry', { title: 'Open entry' });
            foot.append(open);
        if (x.note) foot.append(btn('linkish', html`${ic('edit', 's')} ${typeof c.note === 'string' && c.note.trim() ? 'Edit note' : 'Add note'}`, x.note));
            const data = btn('linkish', html`${ic('code', 's')} Data`, x.data);
            explainNode(data, 'inspector.data', { title: 'Data' });
            foot.append(data);
            body.append(foot);
            return { shell, head };
        }
    }

    if (c.moment === true) momentHead(body, x);
    else {
        // Phones (5b): the common actions first. Edit text carries the text's first two lines and opens the entry
        // (on a phone that is where the text is edited), beside Add note.
        const phone = !x.desk;
        const pre = el(phone ? 'span' : 'button', 'ipre');
        if (!phone) pre.type = 'button';
        pre.textContent = (e.content ?? '').trim() || (x.desk ? 'No text yet. Click to write it.' : 'No text yet. Tap to write it.');
        // A tracker's main text is only its start value: say so, or a lone "2" reads as the value now.
        if (c.written && (e.content ?? '').trim()) {
            pre.prepend(el('b', 'iprelab', 'Start value, until the model writes one: '));
            pre.title = 'The value in this chat is under Tracker.';
        }
        if (!(e.content ?? '').trim()) pre.classList.add('empty');
        if (phone) {
            const acts = el('div', 'iacts');
            const edit = el('button', 'iedit');
            edit.type = 'button';
            const lab = el('span', 'ieditlab');
            lab.innerHTML = ic('edit', 's');
            lab.append('Edit text');
            edit.append(lab, pre);
            edit.addEventListener('click', () => x.openEntry());
            explainNode(edit, 'inspector.readEntry', { title: 'Edit text', text: 'Opens this entry in a tab of its own.' });
            acts.append(edit);
            if (x.note) {
                const nb = btn('inote', html`${ic('edit', 's')} ${typeof c.note === 'string' && c.note.trim() ? 'Edit note' : 'Add note'}`, x.note);
                explainNode(nb, 'inspector.note', { title: typeof c.note === 'string' && c.note.trim() ? 'Edit note' : 'Add note' });
                acts.append(nb);
            }
            body.append(acts);
        } else {
            pre.addEventListener('click', () => x.setTab('text'));
            explainNode(pre, 'menu.inspectorTab', { title: 'Text', text: 'Shows this entry\'s text.' });
            body.append(pre);
        }
    }

    if (x.closed) {
        const r = el('div', 'closedline ireopen');
        r.append(el('span', '', 'Closed in this chat by '), el('em', '', x.closed.by));
        const reopen = btn('linkish acc', 'Reopen', x.closed.reopen);
        explainNode(reopen, 'inspector.reopen', { title: 'Reopen' });
        r.append(reopen);
        body.append(r);
    }
    if (x.problems.length) {
        const pr = el('div', 'prob iprob');
        pr.innerHTML = ic('alert', 's');
        pr.append(el('span', '', x.problems.join('. ')));
        body.append(pr);
    }
    if (x.warnings?.length) {
        const pw = el('div', 'prob iprob warn');
        pw.innerHTML = ic('alert', 's');
        pw.append(el('span', '', x.warnings.join('. ')));
        body.append(pw);
    }

    const sentence = label => x.lines.find(l => l.label === label)?.text ?? '';
    const update = fn => x.edit(ed => ed.update(e.uid, (cc, id) => fn(cc, id, ed)));
    // A path of a switch says so, and opens the switch (#17). The gate the switch gave it is the switch's own
    // "can't fire before the fork" rule, so a gate that is only that isn't shown as a gate of its own.
    const forkGateOnly = !!x.pathOf && Array.isArray(c.gate) && c.gate.length === 1 && c.gate[0].length === 1 && c.gate[0][0] === x.pathOf.id;
    if (x.pathOf) {
        const pc = el('div', 'pc');
        pc.dataset.piece = 'pathOf';
        pc.style.setProperty('--c', FAMILY_COLOR.close);
        const ph = el('div', 'pch');
        const tap = el('button', 'pct');
        tap.type = 'button';
        tap.append(el('b', '', `Path of ${x.pathOf.name}`), el('span', 'pcs', forkGateOnly ? `Can't fire before ${x.pathOf.name} does. Tap to edit the switch.` : 'Tap to edit the switch.'));
        tap.addEventListener('click', () => x.pathOf.open());
        explainNode(tap, 'inspector.row', { title: `Path of ${x.pathOf.name}`, text: 'Opens the switch this path belongs to.' });
        const guide = btn('pq', ic('help'), () => (x.guide ? x.guide('switch') : null), 'What is a switch?');
        explainNode(guide, 'inspector.guide', { title: 'What is a switch?' });
        ph.append(tap, guide);
        pc.append(ph);
        body.append(pc);
    }
    for (const p of PIECES) {
        if (c.moment === true && !MOMENT_PIECES.includes(p.key)) continue;
        if (SETTINGS.includes(p.key) && c.moment !== true) continue; // drawn by entrySettings
        if (p.key === 'gate' && forkGateOnly && x.open !== 'gate') continue;
        if (!hasPiece(c, p.key) && x.open !== p.key) continue;
        const open = x.open === p.key;
        const pc = el('div', `pc${open ? ' open' : ''}`);
        pc.dataset.piece = p.key;
        pc.style.setProperty('--c', FAMILY_COLOR[p.family]);
        const ph = el('div', 'pch');
        const tap = el('button', 'pct');
        tap.type = 'button';
        const lab = el('b');
        lab.innerHTML = ic(PIECE_ICON[p.key] ?? 'plus', 'pci');
        lab.append(p.label);
        tap.append(lab, el('span', 'pcs', sentence(p.label) || (open ? '' : 'Tap to set it up')));
        tap.addEventListener('click', () => x.setOpen(open ? null : p.key));
        explainNode(tap, 'inspector.row', { title: p.label, text: `${open ? 'Closes' : 'Opens'} this piece's editor.` });
        const guide = btn('pq', ic('help'), () => (x.guide ? x.guide(p.key) : layer.sheet(p.label, sh => sh.append(el('p', 'help', p.help)))), `What is ${p.label}?`);
        explainNode(guide, 'inspector.guide', { title: `What is ${p.label}?` });
        ph.append(tap, guide);
        if (open && hasPiece(c, p.key)) {
            const rm = btn('pq', ic('trash'), () => removeAndSay(x, `${p.label} removed`, () => { update(cc => removePiece(cc, p.key)); x.setOpen(null); }), `Remove ${p.label}`);
            explainNode(rm, 'inspector.remove', { title: `Remove ${p.label}` });
            ph.append(rm);
        }
        pc.append(ph);
        if (open) pc.append(editorOf(p.key, x, update));
        if (open) blockRegion(pc);
        body.append(pc);
    }

    if (x.sources.length) {
        body.append(el('div', 'lbl', 'From other entries'));
        for (const s of x.sources) body.append(layer.opt(s.name, () => x.inspect(s.key), { sub: s.what, dot: FAMILY_COLOR[s.family], explain: { key: 'inspector.sources', title: s.name } }));
    }
    // Rules other entries keep that wait for this one (#1): the jump opens their editor.
    if (x.outgoing?.length) {
        body.append(el('div', 'lbl', 'To other entries'));
        for (const o of x.outgoing) body.append(layer.opt(o.name, () => x.inspectAt(o.key, o.piece), { sub: o.what, dot: FAMILY_COLOR[o.family], val: '›', explain: { key: 'inspector.target', title: o.name } }));
    }

    const missing = missingPieces(c);
    if (missing.length) {
        // The piece bar under the canvas is the main way to add pieces; this list adds them to this entry directly.
        const addLogic = btn('addpiece', html`${ic('plus', 's')} Add logic`, () => layer.sheet('Add logic', sh => {
            for (const p of missing) {
                sh.append(layer.opt(p.label, () => {
                    layer.close();
                    // Rows and lists are written with their first item; until then the open editor stands in.
                    if (['once', 'by', 'glue'].includes(p.key)) update(cc => addPiece(cc, p.key));
                    if (p.key === 'written') update(cc => { addPiece(cc, 'written'); Object.assign(cc.written, x.tracker?.shared ?? {}); });
                    x.setOpen(p.key);
                }, { sub: p.help, dot: FAMILY_COLOR[p.family], explain: { key: 'blocked.command', title: p.label, text: `Adds ${p.label} to this entry.` } }));
            }
            if (x.guide) sh.append(layer.opt('How each piece works', () => { layer.close(); x.guide(null); }, { icon: 'help', val: 'Guide ›', explain: { key: 'menu.guideRow', title: 'How each piece works' } }));
        }, { help: 'Story logic for this entry. Links between cards are quicker from the piece bar under the canvas: drag a piece onto a card, or tap a piece and then a card.' }));
        explainNode(addLogic, 'inspector.addLogic');
        body.append(addLogic);
    }

    // The entry's settings come after its rules (review 2026-11-11): folded into one row that names what is set,
    // open by default only when the card has no rules to show above it.
    if (c.moment !== true) settingsRow(body, x, c, e, update, !!body.querySelector('.pc'));

    const foot = el('div', 'ifoot');
    if (c.moment === true) {
        // A Moment exists only on the canvas, so taking it off would delete it: Delete says so (with Undo).
        const del = btn('linkish', html`${ic('trash', 's')} Delete`, () => x.deleteMoment?.());
        explainNode(del, 'inspector.deleteMoment', { title: 'Delete' });
        foot.append(del);
    } else if (!x.desk) {
        // Phones: the rare actions last, quieter (the common ones are at the top).
        foot.classList.add('iquiet');
        if (x.takeOff) {
            const off = btn('linkish', html`${ic('x', 's')} Take off canvas`, x.takeOff);
            explainNode(off, 'inspector.takeOff', { title: 'Take off canvas' });
            foot.append(off);
        }
    } else {
        const open = btn('linkish', html`${ic('entry', 's')} Open entry`, () => x.openEntry());
        explainNode(open, 'inspector.readEntry', { title: 'Open entry' });
        foot.append(open);
        if (x.note) {
            const nb = btn('linkish', html`${ic('edit', 's')} ${typeof c.note === 'string' && c.note.trim() ? 'Edit note' : 'Add note'}`, x.note);
            explainNode(nb, 'inspector.note', { title: typeof c.note === 'string' && c.note.trim() ? 'Edit note' : 'Add note' });
            foot.append(nb);
        }
        if (x.takeOff && !x.desk) {
            const off = btn('linkish', html`${ic('x', 's')} Take off canvas`, x.takeOff);
            explainNode(off, 'inspector.takeOff', { title: 'Take off canvas' });
            foot.append(off);
        }
    }
    const data = btn('linkish', html`${ic('code', 's')} Data`, x.data);
    explainNode(data, 'inspector.data', { title: 'Data' });
    foot.append(data);
    body.append(foot);
    return { shell, head };
}

/**
 * A Moment's own part of the inspector (CONCEPTS 3.13): its phrases as chips (any one is enough) with a
 * box to add one, and who says it.
 */
function momentHead(body, x) {
    const { entry: e } = x;
    const phrases = (e.key ?? []).filter(k => typeof k === 'string' && k.trim());
    const setPhrases = list => x.edit((ed, data) => { data.entries[e.uid].key = list; });
    const box = el('div', 'ichips');
    for (const p of phrases) {
        const ch = el('span', 'ichip');
        ch.append(el('span', '', `“${p}”`), btn('x', ic('x', 's'), () => setPhrases(phrases.filter(q => q !== p)), `Remove "${p}"`));
        box.append(ch);
    }
    const input = el('input', 'kin');
    input.placeholder = phrases.length ? 'Another phrase…' : 'A phrase someone might say';
    input.setAttribute('aria-label', 'Add a phrase');
    const add = () => { const v = input.value.trim(); input.value = ''; if (v && !phrases.includes(v)) setPhrases([...phrases, v]); };
    input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
    input.addEventListener('blur', () => { if (input.value.trim()) add(); });
    const wrap = el('div', 'imphr');
    wrap.append(box, input);
    blockRegion(wrap);
    // What a Moment is lives in the Guide (#10): the inspector stays as plain as any other entry's.
    const lb = el('div', 'lbl lblq', 'Happens when someone says (any one)');
    if (x.guide) {
        const q = btn('pq', ic('help'), () => x.guide('moment'), 'What is a Moment?');
        explainNode(q, 'inspector.guide', { title: 'What is a Moment?' });
        lb.append(q);
    }
    body.append(lb, wrap);
    const by = x.config.by ?? null;
    const seg = el('div', 'pseg iseg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'Who says it');
    blockRegion(seg);
    for (const [v, label] of [[null, 'Anyone'], ['user', 'You'], ['char', 'The character']]) {
        const b = btn(by === v ? 'on' : '', '', () => x.edit(ed => ed.update(e.uid, cc => { if (v) cc.by = v; else delete cc.by; })));
        b.textContent = label;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(by === v));
        seg.append(b);
    }
    body.append(el('div', 'lbl', 'Who says it'), seg);
    if (x.happened !== undefined && x.happened !== null) body.append(el('div', `ihappened${x.happened ? ' on' : ''}`, x.happened ? 'Happened in the open chat' : 'Not yet in the open chat'));
}

/** The editor of one piece, under its row. */
function editorOf(key, x, update) {
    const { layer, config: c } = x;
    const box = el('div', 'ped');
    const rows = (get, set, { gate = false, self = false } = {}) => rowsEditor(box, x, get, set, update, gate, self);
    if (key === 'written') {
        trackerEditor(box, x, update);
    } else if (key === 'gate') {
        rows(cc => cc.gate ?? [], (cc, r) => { cc.gate = r; }, { gate: true });
        const mo = movesOn(c);
        if (mo.ids.length) {
            const names = mo.missing.map(x.nameOfId).join(', ');
            if (mo.missing.length) box.append(btn('addb mo', `Story moves on: close ${names} when this fires`, () => { update(cc => applyMovesOn(cc)); layer.toast('The story moves on'); }));
            else box.append(el('p', 'phelp', `The story moves on: this already closes ${mo.ids.map(x.nameOfId).join(', ')} when it fires.`));
        }
    } else if (key === 'closeGate') {
        rows(cc => cc.closeGate ?? [], (cc, r) => { cc.closeGate = r; }, { self: true });
    } else if (key === 'gatesFor' || key === 'closesFor' || key === 'switch') {
        const list = Array.isArray(c[key]) ? c[key] : [];
        const wrap = el('div', 'rowbox');
        list.forEach((t, i) => wrap.append(chip(t, x, () => update(cc => { cc[key].splice(i, 1); }), true)));
        const add = btn('addb', '+ add', () => pickTarget(layer, {
            title: key === 'switch' ? 'Add a path' : 'Add a target',
            entries: x.others, packs: key === 'switch' ? [] : x.packs, readings: false,
            done: make => update((cc, id, ed) => { cc[key] = addToList(Array.isArray(cc[key]) ? cc[key] : [], make(ed)); }),
        }));
        explainNode(add, 'menu.pieceTargets', { title: key === 'switch' ? 'Add a path' : 'Add a target' });
        wrap.append(add);
        box.append(wrap);
        if (key === 'switch' && list.length < 2) box.append(el('p', 'phelp', 'A fork needs two paths or more.'));
    } else if (key === 'glue') {
        const g = c.glue ?? { mode: 'hold' };
        const seg = el('div', 'seg');
        seg.append(
            btn(g.mode === 'ride' ? 'on' : '', 'Ride along', () => { if (g.mode !== 'ride') pickHost(); }),
            btn(g.mode === 'hold' ? 'on' : '', 'Hold', () => update(cc => { cc.glue = { mode: 'hold' }; })),
        );
        box.append(seg);
        const pickHost = () => pickTarget(layer, {
            title: 'Ride along with', entries: x.others, readings: false,
            done: make => update((cc, id, ed) => { cc.glue = { mode: 'ride', host: make(ed) }; delete cc.once; }),
        });
        if (g.mode === 'ride') {
            const wrap = el('div', 'rowbox');
            if (g.host) wrap.append(chip(g.host, x));
            const change = btn('addb', g.host ? 'Change' : '+ host', pickHost);
            explainNode(change, 'menu.pieceTargets', { title: g.host ? 'Change' : '+ host' });
            wrap.append(change);
            box.append(wrap);
            box.append(el('p', 'phelp', 'Fires whenever its host fires, and stops when the host closes.'));
        } else if (hasPiece(c, 'closeGate')) {
            box.append(el('p', 'phelp', `Ends through Closes when: ${x.lines.find(l => l.label === 'Closes when')?.text ?? ''}`));
        } else {
            box.append(el('p', 'phelp', 'Nothing ends it yet: once fired it stays on for the rest of the chat.'));
            const closes = btn('addb', '+ Closes when', () => x.setOpen('closeGate'));
            explainNode(closes, 'nav.disclosure', { title: '+ Closes when' });
            box.append(closes);
        }
    } else if (key === 'masks') {
        const masks = Array.isArray(c.masks) ? c.masks : [];
        // One card per mask (#27): its name, the eye and ⋯, the first line of its text, then its rules. Off when
        // shows once it is set; until then it is a quiet "+ Off when…".
        masks.forEach((m, i) => {
            const ml = el('div', 'mlayer mcard');
            const mh = el('div', 'mlh');
            mh.append(el('span', '', m.name));
            const rename = () => layer.askText({
                title: 'Rename mask', value: m.name,
                done: v => { const to = maskName(v, masks, m.name); update(cc => { cc.masks[i].name = to; }); x.renamedMask(m.name, to); },
            });
            const eye = btn('', ic('eye'), () => x.showMask(m.name), `Show ${m.name} on the canvas`);
            explainNode(eye, 'blocked.setting', { title: `Show ${m.name} on the canvas`, text: 'Shows this version on the canvas.' });
            const moreBtn = btn('', ic('more'), () => layer.sheet(`Mask ${m.name}`, sh => {
                    sh.append(layer.opt('Rename', () => { layer.close(); rename(); }, { icon: 'edit', explain: { key: 'blocked.command', title: 'Rename', text: 'Renames this mask.' } }));
                    sh.append(layer.opt('Edit text', () => { layer.close(); x.openEntry(m.name); }, { icon: 'entry', explain: { key: 'inspector.maskText', title: 'Edit text' } }));
                    if (i > 0) sh.append(layer.opt('Move up', () => { layer.close(); update(cc => moveMaskUp(cc, i)); }, { icon: 'up', sub: 'Lower priority: a mask further down wins', explain: { key: 'blocked.command', title: 'Move up', text: 'Changes which mask wins when several are on.' } }));
                    sh.append(layer.opt('Delete', () => { layer.close(); removeAndSay(x, `Mask ${m.name} removed`, () => update(cc => { cc.masks.splice(i, 1); })); }, { icon: 'trash', danger: true, explain: { key: 'blocked.command', title: 'Delete', text: 'Deletes this mask.' } }));
                }), `${m.name} actions`);
            explainNode(moreBtn, 'inspector.maskActions', { title: `${m.name} actions` });
            mh.append(eye, moreBtn);
            ml.append(mh);
            const first = String(m.content ?? '').trim().split('\n')[0];
            const tx = btn('mtext', '', () => x.openEntry(m.name), `Edit the text of ${m.name}`);
            explainNode(tx, 'inspector.maskText', { title: m.name });
            tx.textContent = first || 'No text yet. Tap to write it.';
            if (!first) tx.classList.add('empty');
            ml.append(tx);
            ml.append(el('div', 'sub', 'On when'));
            rowsEditor(ml, x, cc => cc.masks[i].gate ?? [], (cc, r) => { cc.masks[i].gate = r; }, update, false);
            if (!m.gate?.length) ml.append(el('p', 'phelp', 'No rule: used only when picked by hand.'));
            const offKey = `${x.entry?.uid}:${m.name}`;
            if (m.closeGate?.length || OFF_OPEN.has(offKey)) {
                ml.append(el('div', 'sub', 'Off when'));
                rowsEditor(ml, x, cc => cc.masks[i].closeGate ?? [], (cc, r) => { cc.masks[i].closeGate = r; }, update, false);
            } else {
                const off = btn('linkish moff', '+ Off when…', () => { OFF_OPEN.add(offKey); x.setOpen('masks'); });
                explainNode(off, 'nav.disclosure', { title: '+ Off when…' });
                ml.append(off);
            }
            box.append(ml);
        });
        box.append(btn('addb', '+ Mask', () => layer.askText({
            title: 'New mask', placeholder: 'Mask name, like ruined', ok: 'Add',
            done: v => update(cc => { addMask(cc, v, x.entry.content); }),
        })));
        box.append(el('p', 'phelp', 'The last mask that is on wins. A new mask starts with a copy of the main text.'));
    } else if (key === 'packs') {
        const list = Array.isArray(c.packs) ? c.packs : [];
        const wrap = el('div', 'rowbox');
        list.forEach((p, i) => {
            const ch = el('span', 'chip pack');
            const t = el('span');
            t.innerHTML = ic('tag');
            t.append(`#${p}`);
            ch.append(t, btn('', ic('x'), () => removeAndSay(x, `#${p} removed`, () => update(cc => { cc.packs.splice(i, 1); })), `Remove #${p}`));
            wrap.append(ch);
        });
        const addPack = name => update(cc => { cc.packs = addToList(Array.isArray(cc.packs) ? cc.packs : [], name); });
        const addPackBtn = btn('addb', '+ add', () => layer.sheet('Add to pack', sh => {
            for (const p of x.packs.filter(p => !list.includes(p))) sh.append(layer.opt(`#${p}`, () => { layer.close(); addPack(p); }, { icon: 'tag', explain: { key: 'blocked.command', title: `#${p}`, text: 'Adds this entry to the pack.' } }));
            sh.append(layer.opt('New pack…', () => layer.askText({
                title: 'New pack', placeholder: 'Pack name (town/inn for one inside another)', ok: 'Add',
                check: v => (/^[A-Za-z0-9][A-Za-z0-9_.\-/]*$/.test(v.replace(/^#/, '')) ? null : 'Letters, numbers, - _ . and / only'),
                done: v => addPack(v.replace(/^#/, '')),
            }), { icon: 'plus', explain: { key: 'blocked.command', title: 'New pack…', text: 'Makes a pack and adds this entry to it.' } }));
        }));
        explainNode(addPackBtn, 'menu.addToPack', { title: 'Add to pack' });
        wrap.append(addPackBtn);
        box.append(wrap);
    } else if (key === 'once') {
        box.append(el('p', 'phelp', `On. ${x.title} closes right after it fires.`));
    } else if (key === 'by') {
        const seg = el('div', 'seg');
        seg.append(
            btn(c.by === 'user' ? 'on' : '', 'Your messages', () => update(cc => { cc.by = 'user'; })),
            btn(c.by === 'char' ? 'on' : '', 'Character\'s replies', () => update(cc => { cc.by = 'char'; })),
        );
        box.append(seg);
    }
    return box;
}

/** What the folded Settings row names: the settings that are set, or the list of what it holds. */
function settingsSummary(c, e) {
    const set = [];
    if (c.by) set.push(`Who triggers: ${c.by === 'user' ? 'You' : 'Character'}`);
    if (c.once === true) set.push('Once');
    if (hasPiece(c, 'written')) set.push('Tracker');
    for (const field of TIMING) {
        const p = PARAM_LIST.find(q => q.field === field);
        const v = paramValue(e, p);
        if (v !== null && v !== undefined && v !== p.def) set.push(`${p.label} ${v}${field === 'probability' ? '%' : ''}`);
    }
    return set.length ? set.join(' · ') : 'Who triggers, Once, Tracker, ST timing';
}

/** Who triggers, Once, Tracker and ST timing, in one row that folds (open: x.open === 'settings'). */
function settingsRow(body, x, c, e, update, hasRules) {
    const open = x.open === 'settings' || (!hasRules && x.open !== 'settings-shut');
    const pc = el('div', `pc isetpc${open ? ' open' : ''}`);
    pc.dataset.piece = 'settings';
    pc.style.setProperty('--c', FAMILY_COLOR.by);
    const ph = el('div', 'pch');
    const tap = el('button', 'pct');
    tap.type = 'button';
    tap.setAttribute('aria-expanded', String(open));
    const lab = el('b');
    lab.innerHTML = ic('pby', 'pci');
    lab.append('Settings');
    tap.append(lab, el('span', 'pcs', settingsSummary(c, e)));
    tap.addEventListener('click', () => x.setOpen(open ? (hasRules ? null : 'settings-shut') : 'settings'));
    explainNode(tap, 'inspector.settings', { title: 'Settings', text: `${open ? 'Closes' : 'Opens'} this entry's settings. Nothing is changed.` });
    ph.append(tap);
    blockRegion(pc);
    pc.append(ph);
    if (open) { entrySettings(pc, x, c, update); stTiming(pc, x, e); }
    body.append(pc);
}

/** Masks whose "+ Off when…" was opened, so their Off when editor shows while still empty. */
const OFF_OPEN = new Set();

/** Entry settings drawn as controls, not pieces (#14, #31). */
const SETTINGS = ['by', 'once'];

/**
 * Who triggers and Once (#14, #31): settings of the entry itself, not links, so they are a selector and a switch
 * in the folded Settings row after its rules, the same selector Moments and locks use, rather than pieces to add.
 */
function entrySettings(body, x, c, update) {
    const box = el('div', 'isets');
    box.style.setProperty('--c', FAMILY_COLOR.by);
    const by = c.by ?? null;
    const seg = el('div', 'pseg iseg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'Who triggers');
    for (const [v, label] of [[null, 'Anyone'], ['user', 'You'], ['char', 'Character']]) {
        const b = btn(by === v ? 'on' : '', '', () => update(cc => { if (v) cc.by = v; else delete cc.by; }));
        b.textContent = label;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(by === v));
        seg.append(b);
    }
    const who = el('div', 'iset');
    who.append(el('span', 'isetl', 'Who triggers'), seg);
    box.append(who);
    const once = el('div', 'iset');
    if (c.glue) once.append(el('span', 'isetl', 'Once'), el('span', 'isetn', 'Not with glue: glue has its own way of ending.'));
    else {
        const sw = swEl(c.once === true, on => update(cc => { if (on) cc.once = true; else delete cc.once; }), 'Once: fires one time, then closes');
        once.append(el('span', 'isetl', 'Once'), el('span', 'isetn', 'Fires one time, then closes'), sw);
    }
    box.append(once);
    // The tracker (#7): "the AI can write to this entry" is a setting of the entry too. Turning it on opens its
    // settings at once; turning it off takes them away.
    const trk = el('div', 'iset');
    const on = hasPiece(c, 'written');
    trk.append(el('span', 'isetl', 'Tracker'), el('span', 'isetn', 'The AI can write to this entry'), swEl(on, v => {
        if (v) { update(cc => { addPiece(cc, 'written'); Object.assign(cc.written, x.tracker?.shared ?? {}); }); x.setOpen('written'); }
        else update(cc => removePiece(cc, 'written'));
    }, 'Tracker: the AI can write to this entry'));
    box.append(trk);
    body.append(box);
}

/**
 * ST's chance and timing (2026-11-11): Probability, Sticky, Cooldown and Delay, set right here in Hero mode. They
 * are SillyTavern's own and apply on top of the story pieces; on an entry with pieces, each one set says how.
 */
const TIMING = ['probability', 'sticky', 'cooldown', 'delay'];
function stTiming(body, x, e) {
    const box = el('div', 'isets itiming');
    box.style.setProperty('--c', 'var(--muted)');
    const head = el('div', 'iset');
    head.append(el('span', 'isetl', 'ST timing'), el('span', 'isetn', 'SillyTavern\'s own, on top of the story pieces'));
    box.append(head);
    const grid = el('div', 'tgrid');
    const notes = [];
    for (const field of TIMING) {
        const p = PARAM_LIST.find(q => q.field === field);
        const value = paramValue(e, p);
        const id = `it-${field}`;
        const l = el('label', '', p.label);
        l.htmlFor = id;
        const f = el('span', 'tfield');
        const input = el('input');
        input.id = id;
        input.type = 'number';
        input.inputMode = 'numeric';
        input.min = String(p.min ?? 0);
        if (p.max !== undefined) input.max = String(p.max);
        input.placeholder = String(p.def);
        input.value = value === p.def || value === null || value === undefined ? '' : String(value);
        input.addEventListener('change', () => {
            const v = input.value.trim();
            let n = v === '' ? p.def : Math.round(Number(v));
            if (!Number.isFinite(n)) { input.value = ''; return; }
            n = Math.max(p.min ?? 0, p.max !== undefined ? Math.min(p.max, n) : n);
            x.edit((ed, data) => setParam(data, e.uid, p, n));
        });
        f.append(input, el('small', '', field === 'probability' ? '%' : 'msgs'));
        const cell = el('div', 'tcell');
        cell.append(l, f);
        grid.append(cell);
        const note = storyParamNote(e, p, !!x.lines?.length);
        if (note) notes.push(note);
    }
    box.append(grid);
    for (const n of notes) box.append(el('p', 'pnote', n));
    body.append(box);
}

/**
 * The inspector's title renames in place (#12): a click makes it editable, Enter or leaving it saves, Escape puts
 * the old name back. An empty name is not saved.
 */
function renamable(h, value, save) {
    h.classList.add('rn');
    h.title = 'Click to rename';
    h.tabIndex = 0;
    h.setAttribute('role', 'button');
    explainNode(h, 'inspector.rename', { title: value });
    const start = () => {
        if (h.isContentEditable) return;
        h.contentEditable = 'plaintext-only';
        h.dataset.ownEscape = '1';
        h.removeAttribute('role');
        h.focus();
        const r = document.createRange();
        r.selectNodeContents(h);
        const sel = h.getRootNode().getSelection?.() ?? window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
    };
    let done = false;
    const finish = keep => {
        if (done) return;
        done = true;
        const v = h.textContent.replace(/\s+/g, ' ').trim();
        h.contentEditable = 'false';
        delete h.dataset.ownEscape;
        if (keep && v && v !== value) save(v); else h.textContent = value;
    };
    h.addEventListener('click', start);
    h.addEventListener('keydown', e => {
        if (!h.isContentEditable) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } return; }
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    h.addEventListener('blur', () => { if (h.isContentEditable) finish(true); });
}

/** Rows with chips, "+ add" per row and "+ Another row (OR)". */
function rowsEditor(box, x, get, set, update, isGate, self = false) {
    const rows = get(x.config) ?? [];
    const pick = (i, title) => pickTarget(x.layer, {
        title, entries: x.others, packs: x.packs, readings: true, greetings: x.greetings, nicknameOf: x.nicknameOf, lock: true,
        // Delayed closing (CONCEPTS 3.3): the entry itself, read as "after it first fires".
        self: self && x.entry ? { uid: x.entry.uid, title: x.title } : null,
        done: make => update((cc, id, ed) => { set(cc, addToRow(get(cc) ?? [], i, make(ed))); }),
    });
    // A greeting for another character stays stored but is absent from this view; `greetingChar` undefined keeps
    // every ref (Normal mode's entry page), null hides them all (no active character).
    const hidden = ref => isGreetingRef(ref)
        && (x.greetingChar === undefined ? !GREETINGS : x.greetingChar === null || ref.char !== x.greetingChar);
    let shown = 0;
    let prev = -1;
    rows.forEach((row, i) => {
        if (row.length && row.every(hidden)) return;
        // The join words switch (#20): "or" between rows merges them (both); "and" between items splits the row.
        if (shown++) {
            const a = prev;
            const o = btn('orsep jw', 'OR', () => update(cc => { set(cc, mergeRows(get(cc) ?? [], a, i)); }), 'Either one: tap for both');
            o.title = 'Either one. Tap to need both';
            box.append(o);
        }
        prev = i;
        const wrap = el('div', 'rowbox');
        let firstShown = true;
        row.forEach((ref, j) => {
            if (hidden(ref)) return;
            if (!firstShown) {
                const w = btn('jand', 'and', () => update(cc => { set(cc, splitRow(get(cc) ?? [], i, j)); }), 'Both: tap for either one');
                w.title = 'Both. Tap to make it either one';
                wrap.append(w);
            }
            firstShown = false;
            wrap.append(chip(ref, x, () => update(cc => { set(cc, removeFromRow(get(cc) ?? [], i, j)); })));
        });
        const addIn = btn('addb', '+ add', () => pick(i, 'Add to this row (AND)'));
        explainNode(addIn, 'menu.pieceTargets', { title: 'Add to this row' });
        wrap.append(addIn);
        box.append(wrap);
    });
    const addRow = btn('addb', rows.length ? '+ Another row (OR)' : '+ add', () => pick(null, rows.length ? 'A new row (OR)' : 'Add'));
    explainNode(addRow, 'menu.pieceTargets', { title: rows.length ? 'Another row' : 'Add' });
    box.append(addRow);
    if (isGate && shown > 1) box.append(el('p', 'phelp', 'Opens as soon as any row is complete.'));
    if (box.querySelector('.jw, .jand')) box.append(el('p', 'phelp', 'Tap AND or OR to switch it.'));
}

/**
 * The greeting inspector (BUILD_SPEC 15.4): name, opening words, Gates for, Closes for, Used by, Re-pick.
 * @param {object} x { g: {key, ref, title, canonical?, text, full, changed, fp}, rules, nameOfId, nicknameOf, others, packs, layer, edit, inspect, close, ... }
 */
export function renderGreetingInspector(box, x) {
    const { layer, g, rules } = x;
    const { shell, body } = frame(box, x, 'greet');
    // The nickname is the heading; the canonical label stays visible beside it.
    const nick = x.nicknameOf?.(g.ref);
    const title = nick?.label ?? g.title;
    const canonical = nick?.canonical ?? g.canonical ?? greetingName(g.ref.greeting);
    const head = x.head ?? el('div', 'ihead');
    head.replaceChildren();
    const icn = el('i', 'gicon');
    icn.innerHTML = ic('chat');
    head.append(icn, el('h2', '', title), btn('round flat', ic('x'), x.close, 'Close the inspector'));
    body.append(head);
    if (title !== canonical) body.append(el('div', 'ihint gcanon', canonical));
    const pre = el('button', 'ipre');
    pre.type = 'button';
    pre.textContent = g.text || '(empty)';
    pre.addEventListener('click', () => layer.sheet(title, sh => { const p = el('div', 'gfull', g.full || '(empty)'); sh.append(p); }, { help: 'Read only. Greetings are edited on the character card.' }));
    explainNode(pre, 'nav.open', { title, text: 'Shows this greeting in full, read-only. Nothing is changed.' });
    body.append(pre);
    if (g.changed) {
        const pr = el('div', 'prob iprob');
        pr.innerHTML = ic('alert', 's');
        pr.append(el('span', '', 'This greeting changed since it was linked, so its rules are paused.'));
        const repick = btn('linkish acc', 'Re-pick', () => { x.edit((ed, data) => repickGreeting(ed, data, g.ref, g.fp)); layer.toast(`${title} re-picked`); });
        explainNode(repick, 'inspector.repick', { title: 'Re-pick' });
        pr.append(repick);
        body.append(pr);
    }
    for (const kind of ['gatesFor', 'closesFor']) {
        const p = PIECE[kind];
        const pc = el('div', 'pc open');
        pc.dataset.piece = kind;
        pc.style.setProperty('--c', FAMILY_COLOR[p.family]);
        const ph = el('div', 'pch');
        const q = btn('pq', ic('help'), () => layer.sheet(p.label, sh => sh.append(el('p', 'help', kind === 'gatesFor'
            ? 'These entries or packs open only in a chat that started with this greeting.'
            : 'These entries or packs are closed in a chat that started with this greeting.'))), `What is ${p.label}?`);
        explainNode(q, 'nav.open', { title: `What is ${p.label}?`, text: 'Opens a short explanation. Nothing is changed.' });
        ph.append(el('b', '', p.label), q);
        pc.append(ph);
        const wrap = el('div', 'rowbox');
        blockRegion(wrap);
        for (const t of rules[kind]) wrap.append(chip(t, x, () => x.edit(ed => setGreetingRule(ed, g.ref, kind, t, false)), true));
        const add = btn('addb', '+ add', () => pickTarget(layer, {
            title: 'Add a target', entries: x.others, packs: x.packs, readings: false,
            done: make => x.edit(ed => { const t = make(ed); setGreetingRule(ed, g.ref, kind, t, true); }),
        }));
        explainNode(add, 'menu.pieceTargets', { title: 'Add a target' });
        wrap.append(add);
        pc.append(wrap);
        body.append(pc);
    }
    if (rules.usedBy.length) {
        body.append(el('div', 'lbl', 'Used by'));
        for (const u of rules.usedBy) body.append(layer.opt(u.title, () => x.inspect(u.key), { dot: u.dot, explain: { key: 'nav.open', title: u.title, text: 'Opens this entry in the inspector. Nothing is changed.' } }));
    }
    body.append(el('p', 'phelp gnote', `${greetingName(g.ref.greeting)} of ${g.ref.name || g.ref.char}. A greeting counts as fired when the chat opened with it.`));
    if (x.takeOff) {
        const foot = el('div', 'ifoot');
        const off = btn('linkish', html`${ic('x', 's')} Take off canvas`, x.takeOff);
        explainNode(off, 'inspector.takeOff', { title: 'Take off canvas' });
        foot.append(off);
        body.append(foot);
    }
    return { shell, head };
}
