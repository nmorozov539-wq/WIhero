// Hero mode's shell (N3, LAYOUT "Hero mode"): the book it shows, its tab row, entry tabs, Back, and drawing the canvas
// (kept between draws when nothing it shows changed) with the panel, piece bar and inspector around it. It owns the
// mounted canvas; the rest of the app reads it through canvas(). Moved out of app.js; it reaches the app only
// through the context given to it.
import { hasManifestProperty } from '../engine/manifest.js';
import { bookSettings, cardKey, entriesOf } from './data.js';
import { btn, el, html, keyed } from './dom.js';
import { canvasBook } from './canvas-graph.js';
import { mountGraph } from './v2/editor.js';
import { readGraph, stageGraph } from './v2/book.js';
import { openNote } from './v2/note.js';
import { readBookManifest } from '../book.js';
import { canvasMemory } from './canvas.js';
import { closedText } from './logic-text.js';
import { entryStatus, slotValues, writtenText } from '../engine/turn.js';
import { ic, setIcon } from './icons.js';
import { explainNode } from './explain-meta.js';
import { blockingUids } from './model-issues.js';
import { strategyColor } from './entry-page.js';
import { keywordDrafts } from './keyword-drafts.js';

/**
 * @param {object} A The app's context (destructured below): its state and DOM, the library and hooks, and the
 *   Hero mode parts it draws (panel, piece bar, inspector, Preview, the Guide).
 *   desk() is desk.js's Normal mode wiring (deskN), made after this.
 */
export function createHeroShell(A) {
    const {
        newBookHere, importHere, H, S, barApi, barTap, barShaping, barShapeSet, bookPicker, chatGreetings, ctx, deskCanvas, deskColumns, deskSettings, entryFolder,
        heroBackDesk, heroInspector, heroPanel, hiddenIn, hide, hooks, inspect, inspectorFor, dropInspector, layer, library,
        loadingNote, lassoFor, listShown, main, modelOf, need, packSheet, renamePackAsk, panelState, placePicker, render, renderEntry, renderGuideTab,
        renderPreviewTab, renderTabs, revealActiveTab, root, saveSettings, settings, showOnCanvas, onCanvas, startExplain,
        stopExplain, explainDrawn, strip, tabbar, visibleNames, desk, deadCount, deadSheet, undoHistory, historyStep,
    } = A;

    let heroCanvas = null;

    /** The book Hero mode shows: the one picked, else the first one there is. */
    function heroBook() {
        const names = visibleNames();
        if (!H.book || !names.includes(H.book)) H.book = names[0] ?? null;
        return H.book;
    }

    /** The canvas's view of a book, worked out once per draw. */
    function canvasData(book, data) {
        const problems = blockingUids(book, modelOf(book, data));
        const live = entriesOf(data).filter(e => !hasManifestProperty(e) && !hiddenIn(book).has(e.uid));
        const m = canvasBook({ entries: Object.fromEntries(live.map(e => [e.uid, e])) }, { folderOf: e => entryFolder(book, e), problems, greetings: chatGreetings(data, book) });
        return { m, memory: canvasMemory(bookSettings(settings, book)), problems };
    }

    /** The canvas's view plus the open chat's card states, as mountCanvas asks for them. */
    function heroData(book, data) {
        return heroView(book, canvasData(book, data));
    }

    function heroView(book, canvas) {
        return { ...canvas, chatState: H.chatState, status: H.chatState ? chatStatus(book) : () => null };
    }

    /** D17: each card's state in the open chat, at its latest message. Cards of books the chat doesn't use get none. */
    function chatStatus(book) {
        const chat = ctx().chat ?? [];
        const model = hooks.model;
        if (!chat.length || !model?.nodes?.size) return () => null;
        let state;
        try { state = hooks.state(); } catch { return () => null; }
        const nameOf = key => {
            if (model.nodes.get(key)?.label) return model.nodes.get(key).label;
            const ref = model.greetings?.get(key)?.ref;
            if (ref) return `${ref.greeting === 0 ? 'Greeting' : `Alt ${ref.greeting}`} of ${ref.name || ref.char}`;
            return /(^|\/)@[^:]+:\d+$/.test(String(key ?? '')) || String(key ?? '').startsWith('@') ? 'a greeting' : null;
        };
        let values = null;
        return key => {
            if (!key.startsWith('id:')) return null;
            const node = model.nodes.get(`${book}/${key.slice(3)}`);
            if (!node) return null;
            const rec = state.logic?.[node.key];
            if (rec) return {
                fired: state.fired[node.key] ?? 0, waiting: rec.status === 'waiting',
                closed: rec.status === 'closed' ? rec.reason || 'rule' : null,
                happened: node.moment ? rec.occurred != null : undefined,
            };
            const s = entryStatus(node, state, chat, model, node.masks.some(m => m.written) ? (values ??= slotValues(model, state, chat)) : null);
            return {
                fired: state.fired[node.key] ?? 0,
                closed: s.status === 'closed' ? closedText(state.closed[node.key].by, nameOf) : null,
                holding: s.status === 'holding',
                waiting: s.status === 'waiting',
                happened: node.moment ? s.status === 'happened' : undefined,
                mask: s.mask,
                // A tracker's value in this chat (TRACKERS 4), when it takes the place of the book's text.
                value: node.written || node.masks.some(m => m.written) ? writtenText(node, s.mask, values ??= slotValues(model, state, chat)) ?? undefined : undefined,
            };
        };
    }

    // A Hero entry tab's key comes from its tab object, so reordering and closing other tabs never renames it (its
    // entry can change under nav.go, but the node stays).
    let heroTabSeq = 0;
    const heroTabKeys = new WeakMap();
    function heroTabKey(t) {
        let key = heroTabKeys.get(t);
        if (!key) { key = `entry:${++heroTabSeq}`; heroTabKeys.set(t, key); }
        return key;
    }
    const heroTabByKey = key => H.tabs.find(t => heroTabKey(t) === key) ?? null;

    function openHeroTabByKey(key) {
        if (key === 'canvas') { if (H.active !== 'canvas') { H.active = 'canvas'; render(); } return; }
        if (key === 'preview') { if (H.active !== 'preview') { H.active = 'preview'; H.panel = false; render(); } return; }
        if (key === 'guide') {
            if (H.explain) stopExplain();
            if (H.active !== 'guide') { H.active = 'guide'; render(); }
            return;
        }
        const t = heroTabByKey(key);
        if (!t) return;
        const i = H.tabs.indexOf(t);
        if (i >= 0 && H.active !== i) { H.active = i; render(); }
    }

    function closeHeroTabByKey(key) {
        if (key === 'guide') {
            H.guide = null;
            if (H.active === 'guide') H.active = 'canvas';
            render();
            return;
        }
        const t = heroTabByKey(key);
        const i = t ? H.tabs.indexOf(t) : -1;
        if (i >= 0) closeHeroTab(i);
    }

    function paintHeroTab(b, item) {
        b.className = `tab${item.active ? ' active' : ''}${item.icon ? ' fixed' : ''}`;
        if (!item.icon) {
            let dot = b.querySelector(':scope > .sd');
            if (item.dot) {
                if (!dot) { dot = el('i', 'sd'); b.prepend(dot); }
                dot.style.background = item.dot;
            } else dot?.remove();
            let name = b.querySelector(':scope > .name');
            if (!name) { name = el('span', 'name'); b.insertBefore(name, b.querySelector(':scope > .x')); }
            name.textContent = item.label;
        }
        if (S.desk) b.title = item.label;
        else b.removeAttribute('title');
        explainNode(b, item.explain, { title: item.label });
        const x = b.querySelector(':scope > .x');
        if (item.close && (item.active || S.desk)) {
            if (!x) {
                const close = el('span', 'x');
                close.innerHTML = ic('x');
                close.setAttribute('role', 'button');
                close.setAttribute('aria-label', 'Close tab');
                close.addEventListener('click', e => { e.stopPropagation(); closeHeroTabByKey(item.key); });
                b.append(close);
            }
            explainNode(b.querySelector(':scope > .x'), 'shell.tab.close', { title: item.label });
        } else x?.remove();
    }

    function renderHeroTabs() {
        const items = [
            { key: 'canvas', icon: 'canvas', label: 'Canvas', active: H.active === 'canvas', explain: 'shell.tab.canvas' },
            { key: 'preview', icon: 'eye', label: 'Preview', active: H.active === 'preview', explain: 'shell.tab.preview' },
        ];
        if (H.guide) items.push({ key: 'guide', icon: 'help', label: 'Guide', active: H.active === 'guide', explain: 'shell.tab.guide', close: true });
        H.tabs.forEach((t, i) => {
            const e = library.peek(t.book)?.entries[t.uid];
            items.push({
                key: heroTabKey(t),
                label: e ? (e.comment || 'New entry') : 'Entry',
                active: H.active === i,
                dot: e ? strategyColor(e) : null,
                explain: 'shell.tab.entry',
                close: true,
            });
        });
        keyed(strip, items.map(item => ({ ...item, update: b => paintHeroTab(b, item) })), item => {
            const b = el('button', 'tab');
            b.type = 'button';
            if (item.icon) {
                b.innerHTML = ic(item.icon);
                b.setAttribute('aria-label', item.label);
            }
            // Desktop: × on hover too, and middle-click closes.
            b.addEventListener('auxclick', e => {
                if (!S.desk || e.button !== 1) return;
                e.preventDefault();
                closeHeroTabByKey(item.key);
            });
            b.addEventListener('mousedown', e => { if (S.desk && e.button === 1) e.preventDefault(); });
            b.addEventListener('click', () => openHeroTabByKey(item.key));
            return b;
        });
        if (S.desk) heroTabsRight();
        else tabbar.querySelector(':scope > .tright')?.remove();
        revealActiveTab();
    }

    /** Desktop (LAYOUT "Desktop: Hero mode", Tab row): the book picker, Search and Widen/Drawer size. The mode switch is
     * only in ☰, one guarded door on each side (LAYOUT "Mode switch"). */
    function heroTabsRight() {
        let right = tabbar.querySelector(':scope > .tright');
        if (!right) { right = el('div', 'tright'); tabbar.append(right); }
        const book = heroBook();
        const wide = deskSettings().heroWide !== false;
        const items = [];
        // The canvas picker lives above the left panel's status footer. Keep switching available in other views
        // and when the entry list is hidden.
        if (H.active !== 'canvas' || !listShown() || !book) {
            items.push({
                key: 'hero-book',
                update: bp => {
                    bp.querySelector('span').textContent = book && A.olderBook(library.peek(book)) ? '⚠ Not Logic V2 · ' + book : book ?? 'No book';
                    bp.title = 'Switch book';
                },
            });
        }
        items.push({ key: 'hero-search' });
        items.push({ key: 'hero-explain' });
        items.push({
            key: 'hero-widen',
            update: wb => {
                setIcon(wb, wide ? 'restore' : 'expand');
                const label = wide ? 'Drawer size' : 'Widen';
                wb.title = label;
                wb.setAttribute('aria-label', label);
                explainNode(wb, 'shell.widen', { title: label });
            },
        });
        keyed(right, items, item => {
            if (item.key === 'hero-book') {
                const bp = btn('tbook', html`${ic('book', 's')}<span></span>${ic('down', 's')}`, () => bookPicker(), 'Switch book');
                explainNode(bp, 'shell.book');
                bp.title = 'Switch book';
                return bp;
            }
            if (item.key === 'hero-search') {
                const sb = btn('tsearch', html`${ic('search', 's')}<span>Search</span><kbd>Ctrl K</kbd>`, () => { S.search = { query: '', at: 0 }; render(); }, 'Search (Ctrl K)');
                explainNode(sb, 'shell.search');
                return sb;
            }
            if (item.key === 'hero-explain') {
                const eq = btn('iconbtn explainq', ic('help'), () => (H.explain ? stopExplain() : startExplain()), 'Explain: click something to learn about it');
                eq.title = 'Explain (?)';
                return eq;
            }
            return btn('iconbtn', ic(wide ? 'restore' : 'expand'), () => {
                const now = deskSettings().heroWide !== false;
                deskSettings().heroWide = !now;
                saveSettings();
                H.dlist = null; // the list and the inspector start as the new size has them
                H.dinsp = null;
                render();
                requestAnimationFrame(() => heroCanvas?.fit());
            }, wide ? 'Drawer size' : 'Widen');
        });
    }

    function closeHeroTab(i) {
        const t = H.tabs[i];
        drafts.get(t)?.querySelector('.note-tab')?.dispose();
        drafts.delete(t);
        H.tabs.splice(i, 1);
        if (H.active === i) H.active = i < H.tabs.length ? i : i > 0 ? i - 1 : 'canvas'; // the next tab slides into its place
        else if (typeof H.active === 'number' && H.active > i) H.active--;
        render();
    }

    /** Opens an entry in a Hero tab (the inspector comes in N4). */
    function openHeroTab(book, uid, mask = null, options = {}) {
        let i = H.tabs.findIndex(t => t.book === book && t.uid === uid);
        if (i < 0) { H.tabs.push({ book, uid }); i = H.tabs.length - 1; }
        H.tabs[i].mask = mask;
        H.tabs[i].options = options;
        H.active = i;
        H.panel = false;
        render();
    }

    function heroBack() {
        const panel = main.querySelector('.note-tab');
        if (panel) { panel.back(); return true; }
        if (!H.panel && graph?.back()) return true;
        if (S.desk) return heroBackDesk();
        // Back through explain mode's own layers keeps explain mode on; only at its canvas root does it end.
        if (H.explain) {
            if (H.active === 'canvas' && H.insp) { H.insp = null; render(); return true; }
            if (H.panel) { H.panel = false; render(); return true; }
            if (typeof H.active === 'number') { keywordDrafts.flush(); closeHeroTab(H.active); return true; }
            if (H.active === 'preview') {
                if (H.pv?.page) H.pv.page = null;
                else H.active = 'canvas';
                render();
                return true;
            }
            stopExplain();
            return true;
        }
        // Back on an open strip is its Cancel; on an armed chip it disarms.
        if (H.active === 'canvas' && H.bar.edit) {
            const e = H.bar.edit;
            if (e.dirty) barApi(e.book).restore(e.snap);
            H.bar.edit = null;
            render();
            return true;
        }
        if (H.active === 'canvas' && H.bar.armed) { H.bar.armed = null; render(); return true; }
        if (H.insp && H.active === 'canvas') { H.insp = null; render(); return true; }
        if (H.panel) { H.panel = false; render(); return true; }
        if (typeof H.active === 'number') { keywordDrafts.flush(); closeHeroTab(H.active); return true; }
        if (H.active === 'guide') { H.active = 'canvas'; render(); return true; }
        if (H.active === 'preview') {
            if (H.pv?.page) H.pv.page = null;
            else H.active = 'canvas';
            render();
            return true;
        }
        hide();
        return false;
    }

    let graph;
    const drafts = new Map();
    function unmount() {
        graph?.dispose();
        graph = heroCanvas = null;
    }
    function renderNote(t) {
        if (drafts.has(t)) return main.append(drafts.get(t));
        const book = t.book;
        const read = () => readGraph(library.peek(book), [], bookSettings(settings, book).v2).rules;
        const rules = read();
        const ids = Object.keys(rules);
        const id = ids.find(k => rules[k].uid === t.uid);
        const original = rules[id];
        if (!original || original.pack || original.moment) {
            main.append(el('div', 'empty-note', 'This entry is unavailable in the Logic V2 note editor.'));
            return;
        }
        const holder = el('div', 'hero-workspace');
        drafts.set(t, holder);
        main.append(holder);
        function close() {
            drafts.delete(t);
            closeHeroTab(H.tabs.indexOf(t));
        }
        const info = readBookManifest(library.peek(book), { layout: false });
        const effective = info.status === 'invalid' ? null : info.effective;
        openNote(holder, original, {
            writer: effective ? { syntax: effective.syntax, teach: effective.teach } : null,
            newField: effective?.newField,
            book, name: original.label, ...t.options,
            reserved: ids.filter(k => k !== id).flatMap(k => rules[k].fields?.map(f => f.label) ?? []),
            links: field => ids.filter(k => {
                const r = rules[k];
                const gates = [r.when, r.until, ...(r.aliases ?? []).map(a => a.when), ...(r.masks ?? []).map(m => m.when)];
                return gates.flat(2).some(ref => ref?.id === id && ref.field === field) ||
                    (k === id && r.masks?.some(m => m.content?.includes('{{field:' + field + '}}')));
            }).map(k => rules[k].label),
            cancel: close,
            done(note) {
                try {
                    const current = read();
                    if (JSON.stringify(current[id]) !== JSON.stringify(original)) return false;
                    const candidate = stageGraph(library.peek(book), current, { ...current, [id]: note }, A.template);
                    undoHistory.touch(book);
                    if (!library.change(book, d => { Object.assign(d, candidate); return true; }, { quiet: true })) return false;
                    undoHistory.touch(book);
                } catch (e) { layer.toast(e.message); return false; }
                close();
                return true;
            },
        });
    }

    function renderHero() {
        renderTabs();
        // Explain mode: outlines on what can be explained, a banner with Cancel (LAYOUT "Explain mode").
        root.classList.toggle('explaining', !!H.explain);
        root.querySelector(':scope > .explainban')?.remove();
        if (H.explain) {
            const ban = el('div', 'explainban');
            ban.setAttribute('role', 'status');
            ban.append(el('span', '', S.desk ? 'Click twice to follow · hold for the Guide' : 'Tap again to follow · hold for the Guide'), btn('pbtn sm', 'Done', stopExplain));
            root.append(ban);
        }
        explainDrawn();
        if (typeof H.active === 'number' && !H.tabs[H.active]) H.active = 'canvas';
        const keepBook = H.active === 'canvas' ? heroBook() : null;
        for (const [t, holder] of drafts) if (!H.tabs.includes(t)) {
            holder.querySelector('.note-tab')?.dispose();
            drafts.delete(t);
        }
        if (graph && graph.book === keepBook && !graph.stale() && main.querySelector('.hero-workspace')) {
            graph.refreshTitles();
            heroAround(keepBook, library.peek(keepBook));
            return;
        }
        unmount();
        main.replaceChildren();
        if (typeof H.active === 'number') {
            main.dataset.page = `hero:${H.active}`;
            try { renderNote(H.tabs[H.active]); }
            catch (e) { main.append(el('div', 'empty-note', e.message)); }
            if (S.desk && S.search) desk().renderSearch();
            return;
        }
        if (H.active === 'preview') { renderPreviewTab(); if (S.desk && S.search) desk().renderSearch(); return; }
        if (H.active === 'guide' && H.guide) {
            renderGuideTab(main);
            if (S.desk && S.search) desk().renderSearch();
            return;
        }
        main.dataset.page = 'hero:canvas';
        const book = heroBook();
        if (!book) {
            // No books at all: say so, and offer the two ways to get one, right here.
            const v = el('div', 'view hempty');
            v.append(el('div', 'empty-note', 'No books yet. Make one, or import a lorebook file.'));
            const row = el('div', 'hempty-acts');
            const nb = btn('pri', html`${ic('plus', 's')}<span>New book</span>`, () => newBookHere(), 'New book');
            explainNode(nb, 'blocked.command', { title: 'New book', text: 'Makes a new book.' });
            const im = btn('', html`${ic('import', 's')}<span>Import a file…</span>`, () => importHere(), 'Import a file');
            explainNode(im, 'blocked.file', { title: 'Import a file', text: 'Reads a lorebook file into a new book.' });
            row.append(nb, im);
            v.append(row);
            main.append(v);
            return;
        }
        const data = need(book);
        if (!data) { const v = el('div', 'view'); v.append(el('div', 'empty-note', loadingNote(book))); main.append(v); return; }

        if (S.desk) deskColumns();
        const workspace = el('div', 'hero-workspace');
        const vp = el('div', 'vp');
        vp.tabIndex = -1;
        const sheet = el('section');
        sheet.id = 'sheet';
        sheet.hidden = true;
        workspace.append(vp, sheet);
        main.append(workspace);
        try {
            graph = mountGraph(workspace, {
                book, library, history: undoHistory, prefs: () => bookSettings(settings, book),
                template: A.template, saveSettings, ctx, active: A.active, greetingFp: A.greetingFp,
                layer, changed: () => heroAround(book, data), undo: () => historyStep(false),
                drawerSelection() {
                    if (!H.psel?.size) return null;
                    const keys = [...H.psel].filter(uid => data.entries[uid]).map(uid => cardKey(data.entries[uid]));
                    H.psel = null;
                    H.panel = false;
                    heroPanel(book, data);
                    return keys;
                },
                noteTab: openHeroTab, greetings: () => chatGreetings(data, book),
                explaining: () => !!H.explain, wheel: () => deskSettings().wheel,
            });
            heroCanvas = graph.canvas;
            undoHistory.settle(book);
        } catch (e) {
            console.error('WI Hero canvas', e);
            workspace.replaceChildren(el('div', 'empty-note', e.message));
        }
        heroAround(book, data);
    }

    function historyButtons(book) {
        const box = el('div', 'histbtns');
        const u = btn('', ic('undo'), () => historyStep(false), 'Undo (Ctrl Z)');
        const r = btn('', ic('redo'), () => historyStep(true), 'Redo (Ctrl Shift Z)');
        explainNode(u, 'shell.undo', { title: 'Undo' });
        explainNode(r, 'shell.undo', { title: 'Redo', text: 'Step forward again through what you undid.' });
        // While a piece is set up in the strip, its edits aren't steps yet: Done or Cancel first.
        u.disabled = !!H.bar.edit || !undoHistory.canUndo(book);
        r.disabled = !!H.bar.edit || !undoHistory.canRedo(book);
        u.title = 'Undo (Ctrl Z)';
        r.title = 'Redo (Ctrl Shift Z)';
        box.append(u, r);
        box.addEventListener('pointerdown', e => e.stopPropagation()); // not a canvas pan
        return box;
    }

    function heroAround(book, data) {
        if (S.desk) deskColumns();
        const vp = main.querySelector('.vp');
        if (vp) {
            vp.querySelector(':scope > .histbtns')?.remove();
            vp.append(historyButtons(book));
            heroCanvas.patchStatus(H.chatState ? chatStatus(book) : () => null);
        }
        main.querySelector(':scope > .explainq')?.remove();
        if (!S.desk) main.append(btn('explainq', ic('help'), () => H.explain ? stopExplain() : startExplain(), 'Explain: tap something to learn about it'));
        heroPanel(book, data);
        if (S.desk && S.search) desk().renderSearch();
    }

    function dispose() {
        unmount();
        for (const holder of drafts.values()) holder.querySelector('.note-tab')?.dispose();
        drafts.clear();
    }

    return {
        canvas: () => heroCanvas, graph: () => graph, unmount,
        chatStatus, heroBack, heroBook, heroData, openHeroTab, renderHero, renderHeroTabs, closeHeroTab, dispose,
    };
}
