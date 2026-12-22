// The entry page (LAYOUT "Entry page"), as normal mode shows it: title, book line, strategy and on/off, key words
// and the secondary condition, the read-only Story logic, Parameters, and Content. Saving is automatic.
import { btn, html, el, scrollToTop, swEl } from './dom.js';
import { ic } from './icons.js';
import { blockRegion, explainNode } from './explain-meta.js';
import {
    LOGIC, PARAMS, STRATEGY_HELP, charsText, filterChoices, filterSupport, paramChanged, STRATEGY_NAME, logicName, paramSummary, paramText, paramValue, setStrategy, strategyOf, tokenGuess,
} from './data.js';
import { FILTER_STATE_TEXT, filterItemState, filterItemsOf, isSupportedFilterItem, nextFilterState, setFilterItemState } from '../filters.js';
import { FAMILY_COLOR, logicSummary } from './logic-text.js';
import { slotsOf, valueLine } from './tracker-ui.js';
import { rawConfig as configOf } from '../engine/model.js';
import { createTokenCounter } from './token-count.js';
import { keywordDrafts } from './keyword-drafts.js';
import { attachBracketPairing } from './bracket-input.js';

const STRATEGY_COLOR = { keys: 'var(--s-key)', perm: 'var(--s-perm)', vec: 'var(--s-vec)', off: 'var(--s-off)' };
export const strategyColor = e => STRATEGY_COLOR[strategyOf(e)];

/** The strategy dot; vectorized is a chain icon, so shape carries it too (VISUAL 6.1). */
/** Remove condition: the second key words and the logic go (Ctrl+Z takes it back). */
function removeCondition(o, e, ui) {
    ui.condition = false;
    o.change(x => { x.keysecondary = []; x.selectiveLogic = 0; });
    o.layer.toast('Condition removed');
}

export function sdot(e) {
    const s = strategyOf(e);
    const d = el('i', `sdot ${s}`);
    if (s === 'vec') d.innerHTML = ic('chain');
    return d;
}

/**
 * Asks for a parameter's new value: a sheet of choices, a switch, or a number or text box.
 * @param {object} layer createLayer's result
 * @param {object} p a PARAMS row
 * @param {*} current the current value (or MIXED)
 * @param {(value) => void} set
 */
export function editParam(layer, p, current, set) {
    if (p.type === 'multi') {
        // Several picks, none meaning all: the sheet stays open, each row a switch.
        let cur = [...(current ?? [])];
        layer.sheet(p.label, sh => {
            const draw = () => {
                sh.querySelectorAll('.opt').forEach(n => n.remove());
                for (const [value, label] of p.options) {
                    sh.append(layer.opt(label, () => {
                        cur = cur.includes(value) ? cur.filter(x => x !== value) : [...cur, value];
                        set(cur);
                        draw();
                    }, { cur: cur.includes(value) }));
                }
            };
            draw();
        }, { help: `None picked: ${p.none.toLowerCase()} of them.` });
        return;
    }
    if (p.type === 'chars') { editCharacters(layer, p, current, set); return; }
    if (p.type === 'enum') {
        layer.sheet(p.label, sh => {
            for (const [value, label] of p.options) {
                sh.append(layer.opt(label, () => { layer.close(); set(value); }, { cur: value === current || (value !== null && current !== null && String(value) === String(current)) }));
            }
        });
    } else if (p.type === 'bool') {
        set(!current);
    } else {
        const isNum = p.type === 'int';
        layer.askText({
            title: p.label,
            placeholder: isNum ? (p.optional ? 'Use global' : String(p.def)) : 'None',
            value: current === null || current === undefined || typeof current === 'symbol' ? '' : String(current),
            type: isNum ? 'number' : 'text',
            allowEmpty: true,
            check: v => {
                if (!isNum || v === '') return null;
                const n = Number(v);
                if (!Number.isInteger(n)) return 'Type a whole number';
                if (p.min !== undefined && n < p.min) return `At least ${p.min}`;
                if (p.max !== undefined && n > p.max) return `At most ${p.max}`;
                return null;
            },
            done: v => set(isNum ? (v === '' ? (p.optional ? null : p.def) : Number(v)) : v),
        });
    }
}

/** The character filter: the host's supported shape (legacy object on 1.19, typed items on 1.20). */
function editCharacters(layer, p, current, set) {
    if (filterSupport.get() === 'modern') { editModernCharacters(layer, p, current, set); return; }
    if (Array.isArray(current) && current.length) { editNewerFilter(layer, p, current); return; }
    editLegacyCharacters(layer, p, current, set);
}

/** The 1.19 editor: Only these or All but these, then characters and tags to pick. */
function editLegacyCharacters(layer, p, current, set) {
    let v = {
        ...(current && typeof current === 'object' && !Array.isArray(current) ? structuredClone(current) : {}),
        isExclude: !!current?.isExclude,
        names: [...(current?.names ?? [])],
        tags: [...(current?.tags ?? [])],
    };
    const { chars = [], tags = [] } = filterChoices.get();
    layer.sheet(p.label, sh => {
        const draw = () => {
            sh.querySelectorAll('.opt, .lbl').forEach(n => n.remove());
            const any = !v.names.length && !v.tags.length;
            sh.append(layer.opt('Any character', () => { v = { ...v, isExclude: false, names: [], tags: [] }; set(null); draw(); }, { cur: any }));
            sh.append(layer.opt('Only the ones picked', () => { v.isExclude = false; if (!any) set(structuredClone(v)); draw(); }, { cur: !any && !v.isExclude }));
            sh.append(layer.opt('All but the ones picked', () => { v.isExclude = true; if (!any) set(structuredClone(v)); draw(); }, { cur: !any && v.isExclude }));
            const pick = (list, field, label, prefix) => {
                const seen = new Set(list.map(c => String(c.key)));
                const rows = list.map(c => ({ key: c.key, name: c.name ?? String(c.key), missing: false }));
                for (const key of v[field]) {
                    if (seen.has(String(key))) continue;
                    seen.add(String(key));
                    rows.push({ key, name: String(key), missing: true });
                }
                if (!rows.length) return;
                sh.append(el('div', 'lbl', label));
                for (const c of rows) {
                    const has = v[field].some(x => String(x) === String(c.key));
                    sh.append(layer.opt(`${prefix}${c.name}${c.missing ? ' (missing)' : ''}`, () => {
                        const key = c.key;
                        v[field] = has ? v[field].filter(x => String(x) !== String(key)) : [...v[field], key];
                        set(v.names.length || v.tags.length ? structuredClone(v) : null);
                        draw();
                    }, { cur: has }));
                }
            };
            pick(chars, 'names', 'Characters', '');
            pick(tags, 'tags', 'Tags', '#');
        };
        draw();
    }, { help: 'Which characters this entry can fire for. Any character, unless some are picked.' });
}

/** A 1.20 character filter shown by a 1.19 host: read-only so its rules are never flattened. */
function editNewerFilter(layer, p, current) {
    layer.sheet(p.label, sh => {
        sh.append(el('p', 'help dynhelp', `This entry has a newer SillyTavern filter (${charsText(current)}). This SillyTavern version can't edit it, so WI Hero leaves it unchanged.`));
    }, { help: 'Characters, tags and personas with individual rules.' });
}

/** The 1.20 editor: characters, tags and personas, each with its own One of / Required / Excluded state. */
function editModernCharacters(layer, p, current, set) {
    let items = filterItemsOf(current);
    const { chars = [], tags = [], personas = [] } = filterChoices.get();
    const groups = [
        { type: 'character', list: chars, label: 'Characters', prefix: '' },
        { type: 'tag', list: tags, label: 'Tags', prefix: '#' },
        { type: 'persona', list: personas, label: 'Personas', prefix: '' },
    ];
    const describeUnsupported = item => !item || typeof item !== 'object'
        ? String(item)
        : `${item.type ?? 'rule'} ${item.name ?? '?'}${item.state ? ` (${item.state})` : ''}`;
    layer.sheet(p.label, sh => {
        const draw = () => {
            sh.querySelectorAll('.opt, .lbl, .dynhelp').forEach(n => n.remove());
            const unsupported = items.filter(item => !isSupportedFilterItem(item));
            if (!unsupported.length) {
                sh.append(layer.opt('Any character', () => { items = []; set(null); draw(); }, { cur: !items.length }));
            } else {
                sh.append(el('p', 'help dynhelp', `Rules this editor can't change are kept: ${unsupported.map(describeUnsupported).join('; ')}.`));
            }
            for (const g of groups) {
                const seen = new Set();
                const rows = [];
                for (const c of g.list) {
                    const key = String(c.key);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    rows.push({ key, name: c.name ?? key, missing: false });
                }
                for (const item of items) {
                    if (!isSupportedFilterItem(item) || item.type !== g.type) continue;
                    if (seen.has(item.name)) continue;
                    seen.add(item.name);
                    rows.push({ key: item.name, name: item.name, missing: true });
                }
                if (!rows.length) continue;
                sh.append(el('div', 'lbl', g.label));
                for (const row of rows) {
                    const state = filterItemState(items, g.type, row.key);
                    const next = nextFilterState(state);
                    sh.append(layer.opt(`${g.prefix}${row.name}${row.missing ? ' (missing)' : ''}`, () => {
                        items = setFilterItemState(items, g.type, row.key, next);
                        set(items.length ? items : null);
                        draw();
                    }, { cur: state !== null, val: state ? FILTER_STATE_TEXT[state] : undefined, sub: row.missing ? 'not available now' : undefined }));
                }
            }
        };
        draw();
    }, { help: 'Which characters, tags and personas this entry can fire for. Tap one to cycle: One of (any match) → Required (must match) → Excluded (rejects the entry) → off.' });
}

/**
 * ST's chance and timing settings still apply on top of story pieces (CONCEPTS "ST's own rules still apply on top").
 * Set on an entry that has pieces, each gets one line saying how it can work against them.
 */
const STORY_PARAM_NOTE = {
    probability: 'With story pieces: a failed roll skips it even when nothing holds it back.',
    sticky: 'With story pieces: a running sticky finishes even after this entry closes.',
    cooldown: 'With story pieces: cooldown can hold it back while it is open or glued.',
    delay: 'With story pieces: ST\'s delay counts chat messages, not story rules. For "close later", use a wait.',
};
/** The warning for a parameter, or null: only on an entry with story pieces, and only when the value is set. */
export function storyParamNote(e, p, pieced) {
    return pieced && STORY_PARAM_NOTE[p.field] && paramChanged(e, p) ? STORY_PARAM_NOTE[p.field] : null;
}

/** A row of the Parameters list. */
export function paramRow(p, text, changed, onTap) {
    const r = el('button', 'prm');
    r.type = 'button';
    r.append(el('span', '', p.label), el('em', changed ? 'ch' : '', text));
    r.addEventListener('click', onTap);
    return r;
}

/**
 * Draws the entry page into `main`.
 * @param {HTMLElement} main
 * @param {object} o
 *   { entry, bookName, folder, layer, ui (folds), problems: string[], lines, closed: { by, reopen } | null,
 *     change(fn, quiet), setParam(p, value), up(), drawer(), menu(), retitle(), tokens(text) → Promise<number>, fresh,
 *     clash(key) → titles of the other entries this key word also fires }
 */
export function renderEntryPage(main, o) {
    const { entry: e, layer, ui } = o;
    const D = o.desk ?? null;
    // "Show on canvas" is only navigation when the card is already there; placing it is a saved layout change.
    const onCanvasNow = o.onCanvas ?? D?.onCanvas ?? false;
    const canvasExplain = { key: 'inspector.showOnCanvas', title: 'Show on canvas', navigate: onCanvasNow ? 'native' : false, text: onCanvasNow ? 'Finds this entry on the canvas. Nothing is changed.' : 'This entry is not on the canvas yet: going there would place it.' };
    const v = el('div', 'view');
    main.append(v);
    if (D) {
        // Desktop: a thin line with the book and folder as a breadcrumb, then ∧ ∨ and ⋮ (LAYOUT "Book (two panes)").
        const top = el('div', 'en-line');
        if (D.panel) { const b = btn('lbtn', ic('back', 's'), D.panel, 'Back to the entries'); b.title = 'Entries'; explainNode(b, 'shell.back', { title: 'Back to the entries' }); top.append(b); }
        const crumbs = el('div', 'crumbs');
        crumbs.insertAdjacentHTML('beforeend', ic('book', 's'));
        D.crumbs.forEach((c, i) => {
            if (i) crumbs.append(el('span', 'sl', '/'));
            const b = c.go ? btn('crumb', '', c.go) : el('span', 'crumb');
            b.textContent = c.label;
            if (c.go) explainNode(b, 'nav.open', { title: c.label, text: `Goes to ${c.label}. Nothing is changed.` });
            crumbs.append(b);
        });
        top.append(crumbs);
        if (D.prev !== undefined) {
            const up = btn('lbtn', ic('up', 's'), D.prev, 'Previous entry (Alt ↑)');
            const dn = btn('lbtn', ic('down', 's'), D.next, 'Next entry (Alt ↓)');
            explainNode(up, 'nav.open', { title: 'Previous entry', text: 'Opens the entry before this one. Nothing is changed.' });
            explainNode(dn, 'nav.open', { title: 'Next entry', text: 'Opens the entry after this one. Nothing is changed.' });
            up.disabled = !D.prev;
            dn.disabled = !D.next;
            top.append(up, dn);
        }
        if (D.showOnCanvas) {
            const show = btn('linkish', 'Show on canvas ›', D.showOnCanvas);
            explainNode(show, 'inspector.showOnCanvas', { title: 'Show on canvas', navigate: onCanvasNow ? 'native' : false, text: onCanvasNow ? 'Finds this entry on the canvas. Nothing is changed.' : 'This entry is not on the canvas yet: going there would place it.' });
            top.append(show);
        }
        const more = btn('lbtn', ic('more', 's'), o.menu, 'Entry actions');
        explainNode(more, 'shell.entryMenu', { title: 'Entry actions' });
        top.append(more);
        v.append(top);
    } else {
        const top = el('div', 'en-top');
        const up = btn('round', ic('back'), o.up, o.hero ? 'Close the entry tab' : 'Up to the book');
        explainNode(up, 'shell.back', { title: o.hero ? 'Close the entry tab' : 'Up to the book' });
        top.append(up, el('div', 'sp'));
        const pill = el('div', 'pill');
        const drawer = btn('round', ic('drawer'), o.drawer, 'Entries in this book');
        explainNode(drawer, 'shell.drawer', { title: 'Entries in this book' });
        const menu = btn('round', ic('more'), o.menu, 'Entry actions');
        explainNode(menu, 'shell.entryMenu', { title: 'Entry actions' });
        pill.append(drawer, menu);
        top.append(pill);
        v.append(top);
    }

    const en = el('div', `en${e.disable ? ' off' : ''}`);
    v.append(en);

    const h1 = el('h1', '', e.comment ?? '');
    h1.contentEditable = 'true';
    h1.spellcheck = false;
    h1.setAttribute('aria-label', 'Entry name');
    explainNode(h1, 'inspector.rename', { title: e.comment || 'Entry name', text: 'Renames this entry.' });
    h1.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); h1.blur(); } });
    h1.addEventListener('input', () => o.change(x => { x.comment = h1.textContent.trim(); }, true));
    h1.addEventListener('blur', () => { h1.textContent = e.comment ?? ''; o.retitle(); });
    en.append(h1);

    if (!D) {
        const bl = btn('bookline', html`${ic('book', 's')}<span></span>`, o.up, 'Up to the book');
        explainNode(bl, 'shell.bookline');
        bl.querySelector('span').textContent = o.bookName + (o.folder ? ` · ${o.folder}` : '');
        en.append(bl);
    }

    // At a glance: whether the entry has story pieces, and whether other entries' pieces point at it.
    const n = o.lines.length;
    const inc = o.incoming ?? [];
    const story = el('button', 'storychip on');
    story.type = 'button';
    story.hidden = !n && !inc.length; // nothing to say: no chip
    story.innerHTML = ic('canvas', 's');
    story.append(el('span', '', n ? storyHeadline(o.lines) : `Pointed at by ${inc.length === 1 ? inc[0] : `${inc.length} entries`}`));
    explainNode(story, D && n ? 'nav.disclosure' : 'inspector.showOnCanvas', D && n ? { title: 'Story logic', text: 'Shows the Story logic section. Nothing is changed.' } : canvasExplain);
    story.title = inc.length ? `Pointed at by: ${inc.join(', ')}` : '';
    story.addEventListener('click', () => {
        if (D && n) {
            // Desktop: the chip opens the Story logic section and scrolls to it.
            if (!ui.logic && !o.hero) { ui.logic = true; o.redraw(); }
            requestAnimationFrame(() => scrollToTop(main.querySelector('.disc.logich'), true));
            return;
        }
        if (n && !o.hero && !ui.logic) { ui.logic = true; o.redraw(); }
        else if (o.showOnCanvas) o.showOnCanvas();
    });
    en.append(story);

    if (o.problems.length) {
        const pr = el('div', 'prob');
        pr.innerHTML = ic('alert', 's');
        pr.append(el('span', '', o.problems.join('. ')));
        en.append(pr);
    }
    if (o.warnings?.length) {
        const pw = el('div', 'prob warn');
        pw.innerHTML = ic('alert', 's');
        pw.append(el('span', '', o.warnings.join('. ')));
        en.append(pw);
    }

    if (D) { deskFields(en, o, main); } else {
    // Strategy line, with the on/off switch at its right end.
    const sr = el('div', 'srow');
    const th = el('button', 'thin');
    th.type = 'button';
    th.append(sdot(e), el('span', '', 'Strategy:'), el('b', '', STRATEGY_NAME[e.constant ? 'perm' : e.vectorized ? 'vec' : 'keys']), el('span', 'car', '▾'));
    explainNode(th, 'nav.open', { title: 'Strategy', text: 'Opens the strategy choices.' });
    th.addEventListener('click', () => layer.sheet('Strategy', sh => {
        const cur = e.constant ? 'perm' : e.vectorized ? 'vec' : 'keys';
        for (const k of ['keys', 'perm', 'vec']) {
            sh.append(layer.opt(STRATEGY_NAME[k], () => { layer.close(); o.change(x => setStrategy(x, k)); }, { cur: cur === k, dot: STRATEGY_COLOR[k], sub: STRATEGY_HELP[k], explain: { key: 'blocked.setting', title: STRATEGY_NAME[k], text: 'Changes how this entry fires.' } }));
        }
    }));
    const onOff = swEl(!e.disable, on => o.change(x => { x.disable = !on; }), 'Entry on', { key: 'blocked.setting', title: 'Entry on', text: 'Turns this entry on or off.' });
    sr.append(th, onOff);
    en.append(sr);

    if (!e.constant) {
        en.append(keyBox(e.key ?? [], 'Key words, separated by commas', list => o.change(x => { x.key = list; }), o.clash), clashNote(e.key, o.clash));
        const second = e.keysecondary ?? [];
        if (second.length || ui.condition) {
            const cl = el('div', 'condline');
            const lt = el('button', 'thin');
            lt.type = 'button';
            lt.append(el('b', '', logicName(e.selectiveLogic)), el('span', 'car', '▾'));
            explainNode(lt, 'nav.open', { title: 'Condition', text: 'Opens the condition choices.' });
            lt.addEventListener('click', () => layer.sheet('Condition', sh => {
                for (const [k, t] of LOGIC) sh.append(layer.opt(t, () => { layer.close(); o.change(x => { x.selectiveLogic = k; x.selective = true; }); }, { cur: Number(e.selectiveLogic ?? 0) === k, explain: { key: 'blocked.setting', title: t, text: 'Changes how the two key word sets combine.' } }));
                sh.append(layer.opt('Remove condition', () => { layer.close(); removeCondition(o, e, ui); }, { icon: 'trash', explain: { key: 'blocked.command', title: 'Remove condition', text: 'Removes the second key words.' } }));
            }));
            cl.append(lt);
            en.append(cl, keyBox(second, 'Second key words', list => o.change(x => { x.keysecondary = list; x.selective = true; })));
        } else {
            const ac = btn('linkish', html`${ic('plus', 's')} Add condition`, () => {
                ui.condition = true;
                // A key word box still focused (a tap doesn't always take focus) holds back the redraw that shows the
                // condition: let it go first, then draw.
                main.getRootNode().activeElement?.blur?.();
                o.change(x => { x.selective = true; x.selectiveLogic ??= 0; });
                o.redraw();
                setTimeout(() => main.querySelectorAll('.kbox')[1]?.click(), 0);
            });
            explainNode(ac, 'blocked.command', { title: 'Add condition', text: 'Adds a second set of key words.' });
            // Pressing it would blur a focused key word box, whose commit redraws the page under the press, and the
            // click then lands on nothing. Keep the focus until the click, which lets it go itself.
            ac.addEventListener('mousedown', e => e.preventDefault());
            en.append(ac);
        }
    }
    }

    // Story logic: read-only here; folded in normal mode, always open in Hero mode. Hero shows it before the
    // Parameters; Normal mode puts it after the Content, where the text a regular user came for comes first.
    const storyLogic = () => {
    if (!o.lines.length) return;
    {
        const open = o.hero || ui.logic;
        const d = el('button', `disc logich${open ? ' open' : ''}`);
        d.type = 'button';
        d.innerHTML = `${ic('right', 'chev')}<h2>Story logic</h2>`;
        if (!open) d.append(el('span', 'sum', logicSummary(o.lines)));
        if (o.hero) d.classList.add('fixed');
        else {
            explainNode(d, 'nav.disclosure', { title: 'Story logic', text: 'Shows or hides the story logic here. Nothing is changed.' });
            d.addEventListener('click', () => { ui.logic = !ui.logic; o.redraw(); });
        }
        en.append(d);
        if (open) {
            const box = el('div', 'logic');
            for (const line of o.lines) {
                const r = el('div', 'hl');
                const i = el('i');
                i.style.background = FAMILY_COLOR[line.family];
                const t = el('div');
                t.append(el('b', '', line.label), el('span', '', line.text));
                r.append(i, t);
                box.append(r);
            }
            if (o.closed) {
                const r = el('div', 'closedline');
                r.append(el('span', '', 'Closed in this chat by '), el('em', '', o.closed.by));
                const reopen = btn('linkish acc', 'Reopen', o.closed.reopen);
                explainNode(reopen, 'inspector.reopen', { title: 'Reopen' });
                r.append(reopen);
                box.append(r);
            }
            const links = el('div', 'links');
            if (o.hero) {
                const show = btn('linkish', html`${ic('canvas', 's')} Show on canvas`, o.showOnCanvas);
                explainNode(show, 'inspector.showOnCanvas', { title: 'Show on canvas', navigate: onCanvasNow ? 'native' : false, text: onCanvasNow ? 'Finds this entry on the canvas. Nothing is changed.' : 'This entry is not on the canvas yet: going there would place it.' });
                const data = btn('linkish', html`${ic('code', 's')} Data`, o.data);
                explainNode(data, 'inspector.data', { title: 'Data' });
                links.append(show, data);
            } else {
                links.append(btn('linkish', D ? 'Edit in Hero mode ›' : 'Open in Hero mode ›', o.openInHero));
            }
            box.append(links);
            en.append(box);
        }
    }
    };
    if (o.hero) storyLogic();

    // Parameters, in groups.
    const pd = el('button', `disc${ui.params ? ' open' : ''}`);
    pd.type = 'button';
    pd.innerHTML = `${ic('right', 'chev')}<h2>Parameters</h2>`;
    pd.append(el('span', 'sum', paramSummary(e)));
    explainNode(pd, 'nav.disclosure', { title: 'Parameters', text: 'Shows or hides this entry\'s parameters. Nothing is changed.' });
    pd.addEventListener('click', () => { ui.params = !ui.params; o.redraw(); });
    en.append(pd);
    // Story pieces on this entry: Probability, Sticky, Cooldown and Delay get a warning line when set.
    const pieced = !!o.lines?.length;
    if (ui.params && D) {
        const grid = paramGrid(e, (p, x) => o.setParam(p, x), { layer, note: p => storyParamNote(e, p, pieced) });
        blockRegion(grid);
        en.append(grid);
    } else if (ui.params) {
        for (const [group, list] of PARAMS) {
            en.append(el('div', 'plbl', group));
            for (const p of list) {
                if (p.when && !p.when(e)) continue;
                const value = paramValue(e, p);
                const changed = paramChanged(e, p);
                const row = paramRow(p, paramText(e, p), changed, () => editParam(layer, p, value, x => o.setParam(p, x)));
                explainNode(row, 'blocked.setting', { title: p.label, text: `Changes ${p.label}.` });
                en.append(row);
                const note = storyParamNote(e, p, pieced);
                if (note) en.append(el('p', 'pnote', note));
            }
        }
    }

    // Content. In Hero mode an entry with masks gets a chip per version (D15): Main · mask · …
    const masks = o.hero ? (o.masks ?? []) : [];
    const version = masks.find(m => m.name === o.mask) ?? null;
    const text0 = version ? version.content : (e.content ?? '');
    const ch = el('div', 'content-h');
    const tk = el('small', '', `${tokenGuess(text0)} tokens`);
    // Copies the text shown (the mask's version when one is picked); it replaced the ⋮ menu's Copy as text here.
    const cp = btn('ccopy', html`${ic('copy', 's')}`, async () => {
        try { await navigator.clipboard.writeText(en.querySelector('textarea[aria-label="Content"]')?.value ?? text0); o.layer.toast('Content copied'); } catch { o.layer.toast('Couldn\'t copy'); }
    }, 'Copy content');
    explainNode(cp, 'blocked.clipboard', { title: 'Copy content', text: 'Copies this text.' });
    ch.append(el('h2', '', 'Content'), tk, cp);
    en.append(ch);
    if (masks.length) {
        const row = el('div', 'mchips');
        for (const m of [{ name: null, label: 'Main' }, ...masks.map(x => ({ name: x.name, label: x.name }))]) {
            const b = btn(`mchip${(version?.name ?? null) === m.name ? ' on' : ''}`, '', () => o.setMask(m.name), m.name ? `Mask ${m.label}` : 'Main text');
            explainNode(b, 'blocked.setting', { title: m.name ? `Mask ${m.label}` : 'Main text', text: 'Shows another version of this text.' });
            b.append(el('span', '', m.label));
            if ((o.activeMask ?? null) === m.name && o.chatOpen) { const dot = el('i', 'mdot'); dot.title = 'Active in the open chat'; b.append(dot); }
            row.append(b);
        }
        en.append(row);
    }
    // Trackers (TRACKERS 2.3): the value the model wrote in the open chat, with Edit and Clear, in both modes.
    if (o.tracker) {
        const written = slotsOf(configOf(e) ?? {}).filter(sl => sl.written && (o.hero ? (version?.name ?? null) === sl.mask : true));
        if (written.length) {
            const box = el('div', 'trkbox');
            for (const sl of written) {
                const before = box.childElementCount;
                valueLine(box, { layer, tracker: o.tracker }, sl.mask);
                if (box.childElementCount > before && written.length > 1) box.lastChild.querySelector('b').textContent = `${sl.mask ?? 'Main'} in this chat`;
            }
            if (!box.childElementCount) box.append(el('p', 'phelp', 'Written by the model. Open a chat that uses this book to see its value.'));
            else box.append(el('p', 'phelp', 'Written by the model. The text below is the start value, used until a value is written.'));
            en.append(box);
        }
    }
    const counter = createTokenCounter({
        tokens: o.tokens,
        isActive: () => content.isConnected,
    });
    // The guess is only a hint until the real count lands. Writing it on every key dirties the page layout a second
    // time per key, which on a 100 KB entry is a large part of the typing cost, so the deferred count writes both the
    // number (when it resolves) and the guess (when the tokenizer has nothing to say).
    const showCount = (text, n) => {
        if (content.value !== text) return;
        tk.textContent = typeof n === 'number' ? `${n} tokens` : `${tokenGuess(text)} tokens`;
    };
    const content = autoText(text0, 'Type here', text => {
        if (version) o.changeMask(version.name, text);
        else o.change(x => { x.content = text; }, true);
        counter.feed(text, n => showCount(text, n));
    });
    attachBracketPairing(content);
    explainNode(content, 'blocked.input', { title: version ? `Mask ${version.name}` : 'Content', text: 'Edits the entry text.' });
    content.addEventListener('blur', () => {
        const text = content.value;
        counter.flush(text).then(n => showCount(text, n));
    });
    en.append(content);
    counter.open(text0).then(n => showCount(text0, n));
    if (!o.hero) storyLogic();

    // Cold book: the page is drawn without marks, then the clash scan warms off the task and this patches the key
    // words in place. A page rebuilt (or left by Back) before then is detached, so it is not patched.
    if (o.clash && o.clashWhenReady) {
        o.clashWhenReady(() => {
            if (!v.isConnected) return;
            for (const chip of v.querySelectorAll('[data-clash-word]')) applyClashChip(chip, chip.dataset.clashWord, o.clash);
            for (const n of v.querySelectorAll('.clashnote')) fillClashNote(n, o.clash);
        });
    }

    if (o.fresh) setTimeout(() => { if (!h1.textContent) h1.focus(); }, 30);
    return v;
}

const FIELD_SIZING = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

function autoText(value, placeholder, onInput) {
    const ta = el('textarea');
    ta.value = value;
    ta.placeholder = placeholder;
    ta.setAttribute('aria-label', 'Content');
    if (!FIELD_SIZING) {
        // The browser cannot size the box from its content: fit it, at most once per frame. Past the same cap the
        // CSS uses, the box scrolls internally instead of making the entry page tens of thousands of pixels tall.
        let frame = 0;
        const cap = () => Math.max(200, Math.min(Math.round(window.innerHeight * 0.7), 800));
        const fit = () => { frame = 0; ta.style.height = 'auto'; ta.style.height = `${Math.min(Math.max(ta.scrollHeight, 200), cap())}px`; };
        const fitSoon = () => { if (!frame) frame = requestAnimationFrame(fit); };
        ta.addEventListener('input', () => { onInput(ta.value); fitSoon(); });
        frame = requestAnimationFrame(fit);
    } else {
        ta.addEventListener('input', () => onInput(ta.value));
    }
    return ta;
}

/** Marks a key word chip that also fires other entries (the keyword clash finder). */
function markClash(chip, word, clash) {
    chip.dataset.clashWord = word;
    applyClashChip(chip, word, clash);
    return chip;
}

/** Re-applies one chip's mark; `clash` may have gained its result since the page was drawn. */
function applyClashChip(chip, word, clash) {
    const others = clash?.(word) ?? [];
    chip.classList.toggle('clash', others.length > 0);
    if (others.length) chip.title = `Also fires ${others.join(', ')}`;
    else chip.removeAttribute('title');
}

/** note node → its key words, so a deferred clash pass can rebuild it. */
const clashNoteKeys = new WeakMap();

/** A line under the key words naming what each clashing word also fires: "mill also fires Old Mill". */
function clashNote(keys, clash) {
    const n = el('div', 'clashnote');
    clashNoteKeys.set(n, [...(keys ?? [])]);
    fillClashNote(n, clash);
    return n;
}

/** Fills a clash note from the current resolver (empty while the scan is still warming). */
function fillClashNote(n, clash) {
    const lines = (clashNoteKeys.get(n) ?? []).map(k => [k, clash?.(k) ?? []]).filter(([, o]) => o.length);
    n.hidden = !lines.length;
    n.replaceChildren(...lines.map(([k, o]) => {
        const r = el('div');
        r.append(el('b', '', k), document.createTextNode(` also fires ${o.join(', ')}`));
        return r;
    }));
}

/** The key word box: chips, tapped into a comma-separated line. */
function keyBox(list, placeholder, done, clash) {
    const box = el('div', 'kbox');
    box.tabIndex = 0;
    box.setAttribute('role', 'button');
    box.setAttribute('aria-label', placeholder);
    explainNode(box, 'blocked.input', { title: placeholder, text: 'Edits the key words.' });
    if (list.length) for (const k of list) box.append(markClash(el('span', 'kchip', k), k, clash));
    else box.append(el('span', 'ph', placeholder));
    const edit = () => {
        const input = el('input', 'kbox');
        input.value = list.join(', ');
        input.placeholder = placeholder;
        input.setAttribute('aria-label', placeholder);
        box.replaceWith(input);
        attachBracketPairing(input);
        input.focus();
        let finished = false;
        let unregister = null;
        let saved = [...list];
        const parsed = () => input.value.split(',').map(s => s.trim()).filter(Boolean);
        const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
        const commit = final => {
            if (finished) return false;
            const next = parsed();
            const changed = !same(next, saved);
            if (final) {
                finished = true;
                unregister?.();
            }
            if (!changed) return false;
            saved = [...next];
            done(next);
            return true;
        };
        unregister = keywordDrafts.add(() => {
            if (finished) return false;
            if (!input.isConnected) { unregister?.(); return false; }
            // A page hide can come back: commit without finalizing, keeping later edits editable.
            return commit(false);
        });
        input.addEventListener('blur', () => commit(true));
        input.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); } });
    };
    box.addEventListener('click', edit);
    box.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); edit(); } });
    return box;
}


// ---------------------------------------------------------------- desktop (LAYOUT "Book (two panes)")

/** Desktop: labels in a left column (Strategy, Keywords, the condition), values on the right. */
function deskFields(en, o, main) {
    const { entry: e, layer, ui } = o;
    const g = el('div', 'fgrid');
    const lab = text => el('div', 'flab', text);
    const cur = e.constant ? 'perm' : e.vectorized ? 'vec' : 'keys';
    const st = el('button', 'fmenu');
    st.type = 'button';
    st.append(sdot(e), el('b', '', STRATEGY_NAME[cur]), el('span', 'car', '▾'));
    st.setAttribute('aria-label', `Strategy: ${STRATEGY_NAME[cur]}`);
    explainNode(st, 'nav.open', { title: 'Strategy', text: 'Opens the strategy choices.' });
    st.addEventListener('click', () => layer.sheet(null, sh => {
        for (const k of ['keys', 'perm', 'vec']) {
            sh.append(layer.opt(STRATEGY_NAME[k], () => { layer.close(); o.change(x => setStrategy(x, k)); }, { cur: cur === k, dot: STRATEGY_COLOR[k], sub: STRATEGY_HELP[k], explain: { key: 'blocked.setting', title: STRATEGY_NAME[k], text: 'Changes how this entry fires.' } }));
        }
    }, { at: st }));
    const sv = el('div', 'fval');
    const onOff = swEl(!e.disable, on => o.change(x => { x.disable = !on; }), 'Entry on', { key: 'blocked.setting', title: 'Entry on', text: 'Turns this entry on or off.' });
    sv.append(st, el('span', 'sp'), onOff);
    g.append(lab('Strategy'), sv);
    if (!e.constant) {
        g.append(lab('Keywords'), keyChips(e.key ?? [], 'Type a key word, then Enter', list => o.change(x => { x.key = list; }), o.clash), clashNote(e.key, o.clash));
        const second = e.keysecondary ?? [];
        if (second.length || ui.condition) {
            const lt = el('button', 'fmenu flab');
            lt.type = 'button';
            lt.append(el('span', '', logicName(e.selectiveLogic)), el('span', 'car', '▾'));
            explainNode(lt, 'nav.open', { title: 'Condition', text: 'Opens the condition choices.' });
            lt.addEventListener('click', () => layer.sheet(null, sh => {
                for (const [k, t] of LOGIC) sh.append(layer.opt(t, () => { layer.close(); o.change(x => { x.selectiveLogic = k; x.selective = true; }); }, { cur: Number(e.selectiveLogic ?? 0) === k, explain: { key: 'blocked.setting', title: t, text: 'Changes how the two key word sets combine.' } }));
                sh.append(layer.opt('Remove condition', () => { layer.close(); removeCondition(o, e, ui); }, { icon: 'trash', explain: { key: 'blocked.command', title: 'Remove condition', text: 'Removes the second key words.' } }));
            }, { at: lt }));
            g.append(lt, keyChips(second, 'Second key words', list => o.change(x => { x.keysecondary = list; x.selective = true; })));
        } else {
            const ac = btn('linkish', html`${ic('plus', 's')} Add condition`, () => {
                ui.condition = true;
                // A key word box still focused (a tap doesn't always take focus) holds back the redraw that shows the
                // condition: let it go first, then draw.
                main.getRootNode().activeElement?.blur?.();
                o.change(x => { x.selective = true; x.selectiveLogic ??= 0; });
                o.redraw();
                setTimeout(() => main.querySelectorAll('.kchips input')[1]?.focus(), 0);
            });
            explainNode(ac, 'blocked.command', { title: 'Add condition', text: 'Adds a second set of key words.' });
            // Pressing it would blur a focused key word box, whose commit redraws the page under the press, and the
            // click then lands on nothing. Keep the focus until the click, which lets it go itself.
            ac.addEventListener('mousedown', e => e.preventDefault());
            g.append(el('div', 'flab'), ac);
        }
    }
    en.append(g);
}

/**
 * Key words as chips with a typing box at the end (desktop): Enter, comma or Tab adds; Backspace on an empty box
 * takes the last chip back to edit; × on a hovered chip removes it; a double click edits a chip; a pasted
 * comma-separated list splits.
 */
export function keyChips(list, placeholder, done, clash) {
    let words = [...list];
    const box = el('div', 'kchips');
    const input = el('input', 'kin2');
    input.placeholder = words.length ? '' : placeholder;
    input.setAttribute('aria-label', placeholder);
    explainNode(input, 'blocked.input', { title: placeholder, text: 'Edits the key words.' });
    attachBracketPairing(input);
    let unregisterDraft = null;
    const syncDraft = () => {
        if (input.value.trim()) {
            if (!unregisterDraft) unregisterDraft = keywordDrafts.add(flushDraft);
        } else {
            unregisterDraft?.();
            unregisterDraft = null;
        }
    };
    const flushDraft = () => {
        if (!input.value.trim()) { syncDraft(); return false; }
        return commitInput();
    };
    const commit = next => { words = next; done([...words]); draw(); };
    const add = text => {
        const fresh = String(text).split(',').map(x => x.trim()).filter(Boolean).filter(x => !words.includes(x));
        if (!fresh.length) return false;
        commit([...words, ...fresh]);
        return true;
    };
    const commitInput = () => {
        const text = input.value;
        if (!text.trim()) { syncDraft(); return false; }
        input.value = '';
        syncDraft();
        return add(text);
    };
    function draw() {
        for (const c of [...box.querySelectorAll('.kchip')]) c.remove();
        words.forEach((w, i) => {
            const c = el('span', 'kchip');
            c.append(el('span', '', w));
            const x = btn('kx', ic('x', 's'), ev => { ev.stopPropagation(); commit(words.filter((_, j) => j !== i)); }, `Remove ${w}`);
            explainNode(x, 'blocked.command', { title: `Remove ${w}`, text: 'Removes this key word.' });
            c.append(x);
            markClash(c, w, clash);
            c.addEventListener('dblclick', () => { commit(words.filter((_, j) => j !== i)); input.value = w; input.focus(); });
            box.insertBefore(c, input);
        });
        input.placeholder = words.length ? '' : placeholder;
    }
    input.addEventListener('keydown', ev => {
        if ((ev.key === 'Enter' || ev.key === ',' || (ev.key === 'Tab' && input.value.trim())) && !ev.isComposing) {
            ev.preventDefault();
            const text = input.value;
            input.value = '';
            syncDraft();
            add(text);
        } else if (ev.key === 'Backspace' && !input.value && words.length) {
            ev.preventDefault();
            const last = words.at(-1);
            commit(words.slice(0, -1));
            input.value = last;
            syncDraft();
        }
    });
    input.addEventListener('input', syncDraft);
    input.addEventListener('paste', ev => {
        const text = ev.clipboardData?.getData('text') ?? '';
        if (!text.includes(',')) return;
        ev.preventDefault();
        const next = input.value + text;
        input.value = '';
        syncDraft();
        add(next);
    });
    input.addEventListener('blur', () => { commitInput(); });
    box.addEventListener('click', ev => { if (ev.target === box) input.focus(); });
    box.append(input);
    draw();
    return box;
}

/**
 * The parameters as real controls in two columns, grouped as on phones (desktop). Changed labels turn accent.
 * @param {object} e the entry (or what new entries start with)
 * @param {(p, value) => void} set
 * @param {{ value?: (p) => any, mixed?: (p) => boolean, changed?: (p) => boolean, when?: (p) => boolean, note?: (p) => string|null, unavailable?: (p) => string|null }} [o]
 *   `note` gives a warning line under a parameter (storyParamNote); `unavailable` disables a control and says why.
 */
export function paramGrid(e, set, o = {}) {
    const valueOf = o.value ?? (p => paramValue(e, p));
    const wrap = el('div', 'pgrid');
    for (const [group, list] of PARAMS) {
        const shown = list.filter(p => (o.when ? o.when(p) : !p.when || p.when(e)));
        if (!shown.length) continue;
        wrap.append(el('div', 'plbl', group));
        const g = el('div', 'pg');
        for (const p of shown) {
            const value = valueOf(p);
            const mixed = !!o.mixed?.(p);
            const changed = o.changed ? o.changed(p) : paramChanged(e, p);
            const id = `p-${p.field}`;
            const l = el('label', `pgl${changed ? ' ch' : ''}`, p.label);
            l.htmlFor = id;
            let c;
            const unavailable = o.unavailable?.(p) ?? null;
            if (unavailable) {
                c = btn('pgc pgb', '', () => {});
                c.disabled = true;
                c.setAttribute('aria-disabled', 'true');
                c.textContent = mixed ? 'Mixed' : paramText(e, p);
            } else if ((p.type === 'multi' || p.type === 'chars') && o.layer) {
                // Several values: a button with the current ones, opening the same sheet as on phones.
                c = btn('pgc pgb', '', () => editParam(o.layer, p, value, x => set(p, x)));
                c.textContent = mixed ? 'Mixed' : paramText(e, p);
            } else if (p.type === 'multi' || p.type === 'chars') {
                continue; // no sheet to edit it with here
            } else if (p.type === 'enum') {
                c = el('select', 'pgc');
                if (mixed) c.append(new Option('Mixed', '\u0000'));
                for (const [k, label] of p.options) c.append(new Option(label, k === null ? '\u0001' : String(k)));
                c.value = mixed ? '\u0000' : value === null || value === undefined ? '\u0001' : String(value);
                c.addEventListener('change', () => {
                    if (c.value === '\u0000') return;
                    const opt = p.options.find(([k]) => (k === null ? '\u0001' : String(k)) === c.value);
                    set(p, opt ? opt[0] : null);
                });
            } else if (p.type === 'bool') {
                c = el('input', 'pgc chk');
                c.type = 'checkbox';
                c.checked = !mixed && !!value;
                c.indeterminate = mixed;
                c.addEventListener('change', () => set(p, c.checked));
            } else {
                const isNum = p.type === 'int';
                c = el('input', 'pgc');
                c.type = isNum ? 'number' : 'text';
                if (isNum && p.min !== undefined) c.min = String(p.min);
                if (isNum && p.max !== undefined) c.max = String(p.max);
                c.placeholder = mixed ? 'Mixed' : isNum ? (p.optional ? 'Use global' : String(p.def)) : 'None';
                c.value = mixed || value === null || value === undefined || (isNum && value === p.def && !changed) ? '' : String(value);
                c.addEventListener('change', () => {
                    const v = c.value.trim();
                    if (!isNum) { set(p, v); return; }
                    if (v === '') { set(p, p.optional ? null : p.def); return; }
                    let n = Math.round(Number(v));
                    if (!Number.isFinite(n)) { c.value = ''; return; }
                    if (p.min !== undefined) n = Math.max(p.min, n);
                    if (p.max !== undefined) n = Math.min(p.max, n);
                    set(p, n);
                });
            }
            c.id = id;
            if (p.unit && p.type === 'int') { const u = el('span', 'pgu'); u.append(c, el('small', '', p.unit.trim())); g.append(l, u); } else g.append(l, c);
            const note = o.note?.(p) ?? (unavailable || null);
            if (note) g.append(el('p', 'pnote', note));
        }
        wrap.append(g);
    }
    return wrap;
}

/**
 * The story chip's words: the first rule said plainly, then how many more ("Waits for Road · 2 more rules").
 * @param {{ text: string }[]} lines logicLines
 */
export function storyHeadline(lines) {
    if (!lines.length) return '';
    const t = lines[0].text;
    const m = /^(?:Opens when|Waits until) (.+?) (?:has|have) fired$/.exec(t);
    const head = m ? `Waits for ${m[1]}` : t;
    const more = lines.length - 1;
    return more ? `${head} · ${more} more rule${more === 1 ? '' : 's'}` : head;
}
