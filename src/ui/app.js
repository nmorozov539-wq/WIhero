// The WI Hero editor: one element on document.body (BUILD_SPEC 8.1) that ST's World Info button opens instead of
// ST's drawer. Closing only hides it; after a reload it starts on Home (D6). N2 builds the shared chrome and normal
// mode (LAYOUT "Shared" and "Normal mode"). Its own styles live in a shadow root, so ST's CSS and WI Hero's can't
// clash; ST's theme variables still come through.
import { createHistory, withHistory } from './history.js';
import { createLoader } from './loader.js';
import { buildModel, rawConfig } from '../engine/model.js';
import { hasManifestProperty } from '../engine/manifest.js';
import { assertBookWritable } from '../book.js';
import { perf } from './perf.js';
import { btn, html, createLayer, el, issueText, keyed } from './dom.js';
import { ic } from './icons.js';
import {
    PARAM_LIST, addEntry, bookTokens, copyBookSettings, filterChoices, filterSupport, bookSettings, cardKey, configOf, deleteBookSettings, entriesOf, folderOf,
    SORT_NAMES, isBlank, removeEntry, reorderEntries, setFolder, setParam, titleOf,
} from './data.js';
import { createSearchCache } from './search.js';
import { createPageMotion } from './page-motion.js';
import { createDisposer } from './lifecycle.js';
import { strategyColor } from './entry-page.js';
import { keywordDrafts } from './keyword-drafts.js';
import { createBookLinks } from './book-links.js';
import { canvasBook } from './canvas-graph.js';
import { canvasElementSig, canvasElements } from './canvas-sig.js';
import { canvasMemory } from './canvas.js';
import { bookEditor, packsOf, renamePack } from './pieces.js';
import { getStringHash } from '../engine/util.js';
import { greetingFpOf, greetingSignature } from '../chat-state.js';
import { createPreview } from './preview-view.js';
import { createHeroPanel } from './hero-panel.js';
import { createMenus } from './menus.js';
import { notesVersion, openPatchNotes } from './patch-notes.js';
import { groupIssues, problemsOf, warningsOf } from './model-issues.js';
import { createHeroShell } from './hero-shell.js';
import { createHeroDesk } from './hero-desk.js';
import { createNormal } from './normal.js';
import { createHeroBar } from './hero-bar.js';
import { createHeroInspector } from './hero-inspector.js';
import { createGreetings } from './greetings.js';
import { SAMPLE, createExplain } from './explain.js';
import { explainNode, blockRegion } from './explain-meta.js';
import { deskNormal } from './desk.js';

/** "light" when the theme's text is dark (a light theme), so the piece colors can deepen (VISUAL 2). */
function toneOf(root) {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(getComputedStyle(root).color);
    if (!m) return 'dark';
    const [r, g, b] = m.slice(1, 4).map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128 ? 'light' : 'dark';
}

/**
 * Whether a Hero key would run an app command that Explain mode must not run (it changes the book, canvas or undo
 * history). Unlisted keys keep their ordinary browser behavior, such as scrolling.
 */
function explainWouldAct(e) {
    const k = e.key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.altKey && ['d', 'z', 'y', 'k'].includes(k)) return true; // duplicate, undo/redo, search
    if (ctrl || e.altKey || e.metaKey) return false;
    if (['Delete', 'Backspace', 'ContextMenu', 'F10'].includes(e.key)) return true;
    if (k === 't' || k === 'x') return true; // Tidy; flip a shaped link
    if ('1234'.includes(k)) return true; // line shape keys
    return 'ocgsmprlwe'.includes(k); // piece shortcuts
}

/**
 * @param {object} deps
 *   { ctx, library, snapshots, hooks, settings, saveSettings, entryTemplate, cssUrl, openStEditor(), onVisible(open) }
 */
export function createApp(deps) {
    const { ctx, snapshots, hooks, settings } = deps;
    // Folders and book folders live in one mutable settings object, and every folder change is followed by a save.
    // The save is the cheap signal search's corpus cache uses to rebuild once (M4); it is not per keystroke.
    let settingsRevision = 0;
    const saveSettings = () => { settingsRevision++; deps.saveSettings(); };
    // Undo history (history.js): every change through the library is looked at; Ctrl+Z, Ctrl+Shift+Z and the
    // canvas's arrows step through it.
    const undoHistory = createHistory({ library: deps.library, settings, saveSettings, held: () => !!S.hero.bar.edit });
    const library = withHistory(deps.library, undoHistory);
    // Every book read goes through here: counts are background work, the book being opened is foreground work (M1).
    // The library's own `get`/`loading` remains the single read path and still dedupes in-flight reads.
    const loader = createLoader({ load: name => library.get(name) });
    // Search's per-book corpora (M4), keyed on the book revision (V1) and the settings revision above.
    const searchCache = createSearchCache({ revision: name => library.bookVersion(name), stamp: () => settingsRevision });
    const stopSearchDropWatch = library.onCopyDrop?.(name => searchCache.invalidate(name)) ?? (() => {});
    /** Search's background reads share one loader group, so closing the overlay can drop only them (M4). */
    const SEARCH_LOADS = 'search';
    let searchWasOpen = false;
    const searchLoad = name => loader.enqueue(name, { group: SEARCH_LOADS });
    const searchCancel = () => loader.cancelGroup(SEARCH_LOADS);
    const searchGeneration = () => loader.groupGeneration(SEARCH_LOADS);
    /** A draw without the overlay means it is gone: its queued background reads go too, but Home's counts stay. */
    function searchDrawn() {
        if (S.search) searchWasOpen = true;
        else if (searchWasOpen) {
            searchWasOpen = false;
            searchCancel();
            // Corpora contain the original entry objects. Once the overlay closes there is no reason for search to
            // keep any working copy alive; reopening rebuilds only the copies still owned by the library.
            searchCache.clear();
        }
    }
    // The character filter's choices: ST's characters (by file name, as ST stores them), tags and personas.
    filterSupport.set(deps.characterFilterModern ? 'modern' : 'legacy');
    filterChoices.setProvider(() => {
        const c = ctx();
        const chars = (c.characters ?? []).filter(x => x?.avatar).map(x => ({ key: String(x.avatar).replace(/\.[^.]+$/, ''), name: x.name }));
        const tags = (c.tags ?? []).filter(t => t?.id !== undefined).map(t => ({ key: t.id, name: t.name }));
        const personas = Object.entries(c.powerUserSettings?.personas ?? {}).map(([key, name]) => ({ key, name: name || key }));
        return { chars, tags, personas };
    });

    // ---------------------------------------------------------------- DOM
    const host = document.createElement('div');
    host.id = 'wihero-editor';
    host.hidden = true;
    const shadow = host.attachShadow({ mode: 'open' });
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = deps.cssUrl;
    const root = el('div', 'wih');
    // Touch-capable wide screens keep the six-dot grips (CSS); a mouse-only desktop keeps its stripe.
    root.toggleAttribute('data-touch', navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(any-pointer: coarse)')?.matches);
    const tabbar = el('div', 'tabbar');
    const menuBtn = btn('iconbtn', ic('menu'), () => openMenu(), 'Menu');
    explainNode(menuBtn, 'shell.menu');
    const strip = el('div', 'strip');
    tabbar.append(menuBtn, strip);
    const main = el('div', 'main');
    const layerBox = el('div', 'layer');
    const toastBox = el('div', 'toast');
    toastBox.setAttribute('role', 'status');
    root.append(tabbar, main, layerBox, toastBox);
    const operationStatus = el('div', 'operation-status');
    operationStatus.hidden = true;
    operationStatus.setAttribute('role', 'status');
    operationStatus.setAttribute('aria-live', 'polite');
    root.append(operationStatus);
    shadow.append(link, root);
    document.body.append(host);
    const layer = createLayer(layerBox, toastBox);
    const bookLinks = createBookLinks({ ctx, library, layer, render: () => render(), hide: () => hide() });
    // Everything the editor owns outside its retained DOM: page-motion and window listeners, the theme and width
    // observers, and a pending focus/redraw timer. `destroy()` runs it once (A4); `hide()` stays non-destructive.
    const life = createDisposer();
    let destroyed = false;

    // Optional motion and background draws pause while the page is hidden (A3). The listener belongs to the editor
    // chunk, so a never-opened editor pays nothing; a missing visibility API is the visible path. The same attribute
    // also parks CSS motion, and `hide()` keeps it on while the host itself is hidden.
    const pageMotion = createPageMotion();
    let themeWatch = null;
    let heroShellView = null;
    const graph = () => heroShellView?.graph();
    function syncPaused() { graph()?.pause(pageMotion.hidden() || host.hidden); root.toggleAttribute('data-paused', pageMotion.hidden() || host.hidden); }
    syncPaused();
    life.add(pageMotion.listen(() => onPageChange()));
    // A page teardown or a phone switching apps runs before an input blurs: commit an unfinished keyword draft and
    // make sure the library has a save queued for it.
    const flushDrafts = () => {
        if (destroyed) return;
        if (keywordDrafts.flush()) library.flush?.()?.catch?.(() => {});
    };
    const onPageHide = () => flushDrafts();
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushDrafts(); };
    window.addEventListener('pagehide', onPageHide, true);
    document.addEventListener('visibilitychange', onVisibility, true);
    life.add(() => window.removeEventListener('pagehide', onPageHide, true));
    life.add(() => document.removeEventListener('visibilitychange', onVisibility, true));

    // The tone is read once per theme change, not on every draw. The cache lives here so two apps never share it.
    let tone = null;
    // The first draw can land before app.css does: read the tone again when the stylesheet arrives.
    link.addEventListener('load', () => { tone = null; if (!host.hidden) render(); });
    if (globalThis.MutationObserver) {
        const clearTone = () => { tone = null; };
        themeWatch = new MutationObserver(clearTone);
        const themeAttrs = { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] };
        themeWatch.observe(document.documentElement, themeAttrs);
        if (document.body) themeWatch.observe(document.body, themeAttrs);
        life.add(() => themeWatch?.disconnect());
    }
    function toneNow() {
        return (tone ??= toneOf(root));
    }

    // Keys typed in WI Hero are its own: ST's hotkeys (arrows swipe, Enter sends) never see them.
    for (const type of ['keydown', 'keyup', 'keypress']) {
        host.addEventListener(type, e => e.stopPropagation());
        // An inert transaction view can leave focus on the page body; keep its keys out of ST too.
        const keepKeys = e => {
            if (!host.hidden && library.operationText?.()) { e.preventDefault(); e.stopImmediatePropagation(); }
        };
        window.addEventListener(type, keepKeys, true);
        life.add(() => window.removeEventListener(type, keepKeys, true));
    }
    // Escape is Back while WI Hero is open, wherever the focus is (LAYOUT "Back").
    // Desktop keys (LAYOUT "Keys"): Ctrl K anywhere while WI Hero is open, the rest inside it.
    const onWindowKeys = e => {
        if (destroyed || library.operationText?.() || !S.desk || host.hidden || e.defaultPrevented || e.key === 'Escape') return;
        if (document.querySelector('.popup[open], dialog[open]')) return;
        // In Hero mode a click on the list or the canvas can leave the focus on the page itself.
        const inside = e.composedPath().includes(host) || (S.mode === 'hero' && document.activeElement === document.body);
        const ctrlK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
        const z = e.key.toLowerCase();
        // Explain mode has no keyboard commands except "?" (which ends it); Escape has its own listener below.
        // This boundary sits before undo/redo and heroKey, so no shortcut can mutate behind the tooltip contract.
        if (S.mode === 'hero' && H.explain && (inside || ctrlK)) {
            if (e.key === '?') { e.preventDefault(); e.stopPropagation(); stopExplain(); return; }
            if (explainWouldAct(e)) { e.preventDefault(); e.stopPropagation(); }
            return;
        }
        // Undo and redo: also when a click left the focus on the page itself (a list redrawn under it).
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (z === 'z' || z === 'y') && !typing() && !layer.isOpen()
            && (inside || document.activeElement === document.body)) {
            if (historyStep(z === 'y' || e.shiftKey)) { e.preventDefault(); e.stopPropagation(); }
            return;
        }
        if (!inside && !ctrlK) return;
        if (S.mode === 'hero' && !typing() && !layer.isOpen() && !e.ctrlKey && !e.metaKey && !e.altKey && graph()?.shortcut(e.key)) {
            e.preventDefault(); e.stopPropagation(); return;
        }
        if (S.mode === 'hero' && !ctrlK && !['?', ' '].includes(e.key) && !(e.shiftKey && e.code === 'Digit0')) return;
        const took = S.mode === 'hero' ? heroKey(e) : deskN.key(e);
        if (took) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onWindowKeys, true);
    life.add(() => window.removeEventListener('keydown', onWindowKeys, true));
    const onWindowEscape = e => {
        if (destroyed || library.operationText?.() || e.key !== 'Escape' || host.hidden || e.defaultPrevented) return;
        if (document.querySelector('.popup[open], dialog[open]')) return; // an ST popup over everything
        if (e.composedPath()[0]?.dataset?.ownEscape) return; // a field that cancels its own edit with Escape
        // Escape ends explain mode by itself, and never closes WI Hero.
        if (S.mode === 'hero' && H.explain) {
            e.preventDefault();
            e.stopPropagation();
            stopExplain();
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        back();
    };
    window.addEventListener('keydown', onWindowEscape, true);
    life.add(() => window.removeEventListener('keydown', onWindowEscape, true));

    // ---------------------------------------------------------------- state (nothing here is saved, D6)
    let tabUid = 0;
    const S = {
        tabs: [{ id: ++tabUid, home: true, history: [{ type: 'home' }] }],
        active: 1,
        showOff: true,
        select: null, // Set of uids (book page) or names (Home)
        collapsed: new Set(),
        search: null, // { query }
        ui: { logic: false, params: false, defaults: false, condition: false },
        hiddenBooks: new Set(),
        hiddenEntries: new Map(), // book → Set(uid) waiting on an Undo toast
        mode: 'normal',
        // Hero mode (N3): one book's canvas, and entry tabs.
        hero: { book: null, tabs: [], active: 'canvas', explain: false, guide: null, panel: false, q: '', legend: false, chatState: false, closedFolders: new Set(), openFolders: new Set(), insp: null, pv: null, bar: { armed: null, edit: null }, dlist: null, dinsp: null, pick: [], psel: null, pscroll: 0, pbook: null, greet: null, greetView: null },
        // Desktop (LAYOUT "Desktop"): where ST uses its desktop layout, wider than 1000px. Checked again on resize.
        desk: false,
    };
    const deskQuery = window.matchMedia?.('(min-width: 1001px)');
    S.desk = !!deskQuery?.matches;
    const onDeskWidth = () => {
        S.desk = deskQuery.matches;
        layer.close();
        if (!host.hidden) render();
        else pendingRender = true;
    };
    deskQuery?.addEventListener?.('change', onDeskWidth);
    if (deskQuery?.addEventListener) life.add(() => deskQuery.removeEventListener('change', onDeskWidth));
    const deskSettings = () => (settings.desk ??= {});
    const tab = () => S.tabs.find(t => t.id === S.active) ?? S.tabs[0];
    const page = (t = tab()) => t.history.at(-1);

    // ---------------------------------------------------------------- helpers
    const visibleNames = () => library.names().filter(n => !S.hiddenBooks.has(n));
    const hiddenIn = book => S.hiddenEntries.get(book) ?? new Set();
    // Moments are entries in the book, but not in any entry list, search or count (CONCEPTS 3.13): they live on the
    // canvas and in the panel's Moments group. `linkable` is every entry a rule can name, Moments included.
    const entriesShown = (book, data) => entriesOf(data).filter(e => {
        const config = rawConfig(e);
        const logic = config?.logic;
        return !hasManifestProperty(e) && !hiddenIn(book).has(e.uid) && config?.moment !== true && !logic?.pack && !logic?.moment;
    });
    const olderBook = data => Object.values(data?.entries ?? {}).some(e => rawConfig(e) && !rawConfig(e).logic);
    const momentsOf = (book, data) => entriesOf(data).filter(e => !hasManifestProperty(e) && !hiddenIn(book).has(e.uid) && (rawConfig(e)?.logic?.moment || rawConfig(e)?.logic?.pack));
    const linkable = (book, data) => [...entriesShown(book, data), ...momentsOf(book, data)];
    /**
     * The small per-book summary the library keeps so Home never has to load a book just to show its count (M2).
     * `entries` is what Home's rows and tiles show; `total` and `tokens` are there for a book header that has no
     * working copy. The library calls this once per read, and again lazily after a change.
     */
    function summarizeBook(name, data) {
        const shown = entriesShown(name, data);
        const total = entriesOf(data).filter(e => !hasManifestProperty(e)).length;
        return { entries: shown.length, total, tokens: bookTokens(shown) };
    }
    /**
     * Books the library may not evict (M2): the open book in every tab, Hero's book, and any book whose undo/redo
     * states still have to be applied to a working copy. Dirty, saving, failed and reserved books pin themselves.
     */
    function pinnedBooks() {
        const out = new Set(undoHistory.booksWithStates());
        for (const t of S.tabs) {
            const p = t.history.at(-1);
            if (p?.book) out.add(p.book);
        }
        if (S.hero.book) out.add(S.hero.book);
        return [...out];
    }
    /**
     * The engine's model of a book, built once per change: a Hero draw asks for it several times (problems, the
     * panel, the inspector, the piece bar's checks). Only the library's working copies are kept; a trial copy (the
     * piece bar tries an edit on one first) is built fresh each time.
     */
    const models = new WeakMap();
    // Built like the runtime's model (st-hooks), so a changed greeting shows here as it will play.
    const greetingFp = greetingFpOf(() => ctx().characters, getStringHash);
    // Normal mode's model sees only the character of the open single-character chat; no chat means no greeting scope.
    const openCharacter = () => {
        const c = ctx();
        if (c.groupId || !library.chatOpen?.()) return null;
        return c.characters?.[c.characterId] ?? null;
    };
    const buildBookModel = (entries, opts = {}) => buildModel(entries, { greetingFp, user: ctx().name1, ...opts });
    const modelOf = (book, data) => {
        const own = library.peek(book) === data;
        const kept = own ? models.get(data) : null;
        // Hero edits one selected character (the chat's character, else a no-chat pick); every other mode uses only the
        // runtime chat character. Greeting refs for anyone else stay in the book but are not compiled here.
        const active = S.mode === 'hero' ? greetingSelection(book)?.character ?? null : openCharacter();
        const activeAvatar = active?.avatar ?? null;
        const greets = greetingSignature(active, getStringHash);
        if (kept && kept.book === book && kept.version === library.bookVersion(book) && kept.greets === greets && kept.avatar === activeAvatar && kept.user === ctx().name1) return kept.model;
        const at = perf.begin('model');
        const model = buildBookModel(entriesOf(data).map(e => ({ ...e, world: book })), { activeAvatar });
        perf.end(at);
        perf.count('modelBuilds');
        model.issuesByStKey = groupIssues(model.issues);
        model.greetingsAvatar = activeAvatar;
        if (own) {
            // The canvas's entry side changes with the model, not with an inspector tap; build it here once.
            model.canvasElementSig = canvasElementSig(canvasElements(book, data, model, e => folderOf(settings, book, e)));
            models.set(data, { book, version: library.bookVersion(book), greets, avatar: activeAvatar, user: ctx().name1, model });
        }
        return model;
    };
    /**
     * Whether an entry has story logic, its own or put on it by other entries (a switch's paths, Closes for,
     * Gates for): the list's teal dot.
     */
    const hasLogic = (e, node) => {
        const c = configOf(e);
        return (!!c && Object.keys(c).some(k => k !== 'id')) || !!(node && (node.closes.length || node.opens.all.length));
    };
    const linkText = name => { const l = library.links(name); return l.length ? `${l[0].name}${l.length > 1 ? ` +${l.length - 1}` : ''}` : ''; };
    const entryFolder = (book, e) => folderOf(settings, book, e);

    /**
     * Loads a book, then redraws once it is in. One redraw per book, however many draws asked for it while it
     * loaded (each draw used to add its own, and a list of books snowballed into thousands of redraws).
     * A page that opens a book also asks for its As imported copy (library.seen).
     */
    const waiting = new Set();
    /** book → why it could not be loaded. */
    const loadFailed = new Map();
    function need(book, { open = true } = {}) {
        const data = library.peek(book);
        if (data) {
            if (open) library.seen(book);
            return data;
        }
        if (!waiting.has(book) && !loadFailed.has(book)) {
            waiting.add(book);
            const fail = why => {
                waiting.delete(book);
                // Kept until WI Hero is closed, so a page that needs the book doesn't ask again on every draw.
                loadFailed.set(book, why);
                if (open) layer.toast(`Could not load ${book}: ${why}`);
                scheduleRender();
            };
            loader.enqueue(book, { foreground: true }).then(d => {
                if (!d) { if (library.names().includes(book)) fail('it came back empty'); else waiting.delete(book); return; }
                waiting.delete(book);
                scheduleRender();
            }, e => { console.error('[WI Hero] Could not load', book, e); fail(e?.message || 'an error'); });
        }
        return null;
    }
    /** What a page shows while its book isn't there: still loading, or why it couldn't be. */
    const loadingNote = book => (loadFailed.has(book) ? `Could not load ${book}: ${loadFailed.get(book)}.` : 'Loading…');

    /**
     * Home's entry counts: books load in the background, a few at a time, and each count is written into its row
     * as it comes in. Nothing is redrawn, so the list scrolls and taps while books are still loading. The loader
     * starts an open book ahead of this queue (M1), and leaving Home or replacing the list cancels what has not
     * started yet and makes running count results stale (M3).
     */
    const countSpans = new Map(); // book → the span showing its count now
    function countInto(name, span, fmt = null) {
        if (fmt) span.dataset.bare = '1';
        const text = n => (span.dataset.bare ? String(n) : `${n} ${n === 1 ? 'entry' : 'entries'}`);
        // A summary Home already has is written now, with no read at all (M2): only a book with neither a summary
        // nor a working copy falls back to the loader.
        const known = library.summary?.(name);
        if (known) { if (span.isConnected) span.textContent = text(known.entries); return; }
        countSpans.set(name, span);
        const generation = loader.generation();
        loader.enqueue(name).then(d => {
            // A draw after leaving Home or replacing its list starts a new generation: an older count must not
            // write into a detached row or a row that now belongs to another draw.
            if (generation !== loader.generation()) return;
            const current = countSpans.get(name);
            if (!d || !current?.isConnected) return;
            const fresh = library.summary?.(name);
            current.textContent = text(fresh ? fresh.entries : entriesShown(name, d).length);
        }, () => {});
    }
    /** Drops queued counts, forgets their spans and makes in-flight count results stale. */
    function cancelCounts() {
        countSpans.clear();
        loader.cancel();
    }

    /** One redraw on the next frame, however many things asked for it. A hidden page parks it instead (A3). */
    let renderQueued = false;
    let renderFrame = 0;
    function scheduleRender() {
        if (destroyed || renderQueued) return;
        if (host.hidden || pageMotion.hidden()) { pendingRender = true; return; }
        renderQueued = true;
        renderFrame = requestAnimationFrame(() => { renderFrame = 0; renderQueued = false; refresh(); });
    }
    /** A frame that was already queued when the page hid waits for visibility instead of drawing behind it. */
    function parkRender() {
        if (renderFrame) { cancelAnimationFrame(renderFrame); renderFrame = 0; }
        if (renderQueued) { renderQueued = false; pendingRender = true; }
    }
    /** The page went hidden or came back: park draws and canvas frames while hidden, catch up once visible. */
    function onPageChange() {
        syncPaused();
        if (pageMotion.hidden()) {
            parkRender();
            if (heroCanvas()?.pause?.()) pendingRender = true;
            return;
        }
        heroCanvas()?.resume?.();
        if (pendingRender) refresh();
    }

    // ---------------------------------------------------------------- render
    let pendingRender = false;
    const typing = () => {
        const a = shadow.activeElement;
        return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !layerBox.contains(a)) || a.isContentEditable);
    };
    /** Redraw, unless something is being typed into: then once the typing is done. */
    function syncOperation() {
        const text = library.operationText?.() ?? '';
        operationStatus.textContent = text ? `${text}…` : '';
        operationStatus.hidden = !text;
        root.setAttribute('aria-busy', String(!!text));
        for (const node of [tabbar, main, layerBox, toastBox]) node.inert = !!text;
        return !!text;
    }
    function refresh() {
        if (destroyed) return;
        if (syncOperation()) { pendingRender = true; return; }
        if (host.hidden || pageMotion.hidden()) { pendingRender = true; return; }
        if (typing()) { pendingRender = true; renderTabs(); return; }
        render();
    }
    // A narrow drawer (desk.js) lays the book out as list then entry: crossing that width (Chat width, a side panel
    // beside a widened drawer) draws again.
    let wasNarrow = null;
    let appRO = null;
    if (globalThis.ResizeObserver) {
        appRO = new ResizeObserver(() => {
            const n = root.clientWidth > 0 && root.clientWidth < 640;
            if (wasNarrow !== null && n !== wasNarrow && S.desk && S.mode === 'normal') refresh();
            wasNarrow = n;
        });
        appRO.observe(root);
        life.add(() => appRO?.disconnect());
    }
    let focusTimer = 0;
    root.addEventListener('focusout', () => {
        clearTimeout(focusTimer);
        focusTimer = setTimeout(() => {
            focusTimer = 0;
            if (destroyed) return;
            if (pendingRender && !typing()) refresh();
        }, 0);
    });
    life.add(() => clearTimeout(focusTimer));

    /** The book on screen: Hero's, or the page's in Normal mode. */
    const currentBook = () => (S.mode === 'hero' ? S.hero.book : page()?.book) ?? null;
    /** Undo or redo one step on the book on screen. Returns false when there is no book (the key isn't ours). */
    function historyStep(redo = false) {
        const book = currentBook();
        if (!book || !library.peek(book)) return false;
        if (S.hero.bar.edit) { layer.toast('Finish the piece first: Done or Cancel'); return true; }
        const ok = redo ? undoHistory.redo(book) : undoHistory.undo(book);
        if (ok) render();
        layer.toast(ok ? (redo ? 'Redone' : 'Undone') : (redo ? 'Nothing to redo' : 'Nothing to undo'));
        return true;
    }

    // Phone Normal keeps the last list page (Home or a book) as a live `.view`, and draws an entry page in a second
    // `.view` beside it (N3b). The pane that is not on screen is hidden, not removed: Back returns to the same rows,
    // scroll and focus. At most one list pane is kept; another page discards it and draws from scratch.
    let listPane = null; // { id, page, node, focus }

    function render() {
        if (destroyed) return;
        if (host.hidden || pageMotion.hidden()) { pendingRender = true; return; }
        if (syncOperation()) { pendingRender = true; return; }
        pendingRender = false;
        searchDrawn();
        // One app render pass, Normal or Hero: renderHero is reached from here.
        perf.count('appRenders');
        undoHistory.touch(currentBook(), { redraw: true });
        root.dataset.colors = settings.colorMode ?? 'standard';
        root.dataset.tone = toneNow();
        root.style.setProperty('--content-font', settings.contentFont === 'sans' ? 'var(--sans)' : 'var(--serif)');
        root.dataset.mode = S.mode;
        shape();
        if (S.mode === 'hero') { cancelCounts(); renderHero(); return; }
        heroShellView?.unmount();
        if (S.desk) { cancelCounts(); renderTabs(); deskN.render(); return; }
        renderTabs();
        const p = page();
        // Outside Home the count spans are gone or about to go: no queued count should keep loading books (M3).
        if (p.type !== 'home') cancelCounts();
        const id = pageId(p);
        const entry = p.type === 'entry';
        // An entry opened from a book page keeps that page's list while the entry is shown. The list belongs to the
        // same tab; an entry from a new tab or a deep link has none and rebuilds on Back, as before.
        const listId = entry ? `${tab().id}:book:${p.book}:` : id;
        const retained = listPane && listPane.id === listId && listPane.node?.isConnected && listPane.node.parentNode === main ? listPane : null;
        if (!retained) listPane = null;

        const oldEntry = [...main.children].find(n => n !== listPane?.node && n.classList?.contains('view') && n.dataset.pane === 'entry') ?? null;
        if (oldEntry && main.dataset.page === id) p.scroll = oldEntry.scrollTop;

        // A list page for the same page keeps its `.view` and is reconciled (N1a/N1b); from an entry it is shown
        // again with the scroll, focus and rows it had.
        const keepList = !entry && !!retained;
        if (keepList) {
            retained.node.hidden = false;
            // A draw for the page already on screen keeps its current scroll, as N1a/N1b did.
            if (main.dataset.page === id) p.scroll = retained.node.scrollTop;
            // Back to the retained list: put its scroll back before the keyed draw, so the window is computed for
            // the right place even on an engine that reset scrollTop while the pane was display:none.
            else if (p.scroll) retained.node.scrollTop = p.scroll;
            for (const child of [...main.children]) if (child !== retained.node) child.remove();
        } else if (listPane && entry) {
            // Save the list's scroll and focus before hiding it, then leave only the list under the entry.
            if (!listPane.node.hidden) {
                listPane.page.scroll = listPane.node.scrollTop;
                const a = shadow.activeElement;
                listPane.focus = a && listPane.node.contains(a) ? a : null;
                listPane.node.hidden = true;
            }
            for (const child of [...main.children]) if (child !== listPane.node) child.remove();
        } else {
            listPane = null;
            main.innerHTML = '';
        }
        main.dataset.page = id;
        const restoreFocus = keepList ? retained.focus : null;
        if (entry) {
            renderEntry(p);
            const node = [...main.children].find(n => n !== listPane?.node && n.classList?.contains('view')) ?? null;
            if (node) { node.dataset.pane = 'entry'; node.dataset.page = id; }
            if (node && p.scroll) node.scrollTop = p.scroll;
        } else {
            // The bottom/selection bar takes its height out of the `.view`. Mount it first so a windowed list
            // measures its final viewport, then move it below the view once the page is drawn.
            const bar = S.select ? selBar(p) : bottomBar(p);
            main.append(bar);
            if (p.type === 'book') renderBook(p, keepList ? retained.node : null);
            else {
                // A fresh Home draw replaces the previous list; its queued counts belong to detached rows.
                if (!keepList) cancelCounts();
                renderHome(keepList ? retained.node : null);
            }
            const node = [...main.children].find(n => n.classList?.contains('view')) ?? null;
            if (node) { node.dataset.pane = 'list'; node.dataset.page = id; }
            listPane = { id, page: p, node, focus: null };
            main.append(bar);
            if (node && p.scroll) node.scrollTop = p.scroll;
            if (restoreFocus && restoreFocus.isConnected) restoreFocus.focus({ preventScroll: true });
        }
        if (S.search) renderSearch();
    }
    const pageId = p => `${tab().id}:${p.type}:${p.book ?? ''}:${p.uid ?? ''}`;

    /**
     * Desktop size and place (LAYOUT "Size and place"): normal mode, and Hero mode at drawer size, take ST's World
     * Info drawer's box (under the top bar, Chat width wide, above the send form); Hero mode opens widened, over the
     * whole window under the top bar. Phones keep the whole screen.
     */
    function shape() {
        const wide = S.desk && S.mode === 'hero' && deskSettings().heroWide !== false;
        // Normal mode's Widen: the space ST's open side panels leave, still above the send form.
        const nwide = S.desk && S.mode === 'normal' && deskSettings().normalWide === true;
        root.dataset.desk = S.desk ? '1' : '';
        host.classList.toggle('desk', S.desk);
        host.classList.toggle('wide', wide);
        host.classList.toggle('nwide', nwide);
        layer.pop.desk = S.desk;
    }

    function pageTitle(p) {
        if (p.type === 'home') return 'Home';
        if (p.type === 'book') return p.book;
        const e = library.peek(p.book)?.entries[p.uid];
        return e ? (e.comment || 'New entry') : 'Entry';
    }

    // The tab row is keyed: Home, a book tab by its book, and an entry tab by the entry it opened. A tab keeps its
    // key while it walks its history, so going into an entry and Back keeps the same node.
    function tabBaseKey(t) {
        if (t.home) return 'home';
        const root = t.history[0] ?? page(t);
        if (root.type === 'book') return `book:${root.book}`;
        if (root.type === 'entry') return `entry:${root.book}:${root.uid}`;
        return `tab:${t.id}`;
    }
    /** Keys in tab order: a second tab with the same book or entry gets a suffix, so each node is still unique. */
    function keyedTabs() {
        const seen = new Map();
        return S.tabs.map(t => {
            const base = tabBaseKey(t);
            const n = (seen.get(base) ?? 0) + 1;
            seen.set(base, n);
            return { key: n === 1 ? base : `${base}#${n}`, tab: t };
        });
    }
    function tabByKey(key) {
        for (const item of keyedTabs()) if (item.key === key) return item.tab;
        return null;
    }
    function paintPhoneTab(b, t, item, active) {
        const p = page(t);
        b.className = `tab${active ? ' active' : ''}${t.home ? ' fixed' : ''}`;
        if (t.home) return;
        const e = p.type === 'entry' ? library.peek(p.book)?.entries[p.uid] : null;
        let dot = b.querySelector(':scope > .sd');
        if (e) {
            if (!dot) { dot = el('i', 'sd'); b.prepend(dot); }
            dot.style.background = strategyColor(e);
        } else dot?.remove();
        let name = b.querySelector(':scope > .name');
        if (!name) { name = el('span', 'name'); b.insertBefore(name, b.querySelector(':scope > .x')); }
        name.textContent = pageTitle(p);
        const x = b.querySelector(':scope > .x');
        if (active && !x) {
            const close = el('span', 'x');
            close.innerHTML = ic('x');
            close.setAttribute('role', 'button');
            close.setAttribute('aria-label', 'Close tab');
            close.addEventListener('click', ev => {
                ev.stopPropagation();
                const now = tabByKey(item.key);
                if (now) closeTab(now.id);
            });
            b.append(close);
        } else if (!active) x?.remove();
    }
    function renderPhoneTabs() {
        keyed(strip, keyedTabs().map(item => ({
            key: item.key,
            update: b => paintPhoneTab(b, item.tab, item, item.tab.id === S.active),
        })), item => {
            const b = el('button', 'tab');
            b.type = 'button';
            if (tabByKey(item.key)?.home) {
                b.innerHTML = ic('home');
                b.setAttribute('aria-label', 'Home');
                b.addEventListener('click', () => {
                    const now = tabByKey(item.key);
                    if (!now) return;
                    leave(); S.active = now.id; now.history = [{ type: 'home' }]; S.select = null; S.search = null; render();
                });
            } else {
                b.addEventListener('click', () => {
                    const now = tabByKey(item.key);
                    if (!now || S.active === now.id) return;
                    S.active = now.id; S.select = null; S.search = null; render();
                });
            }
            return b;
        });
        revealActiveTab();
    }

    function renderTabs() {
        if (S.mode === 'hero') { renderHeroTabs(); return; }
        if (S.desk) { deskN.renderTabs(strip, tabbar); revealActiveTab(); return; }
        tabbar.querySelector(':scope > .tright')?.remove();
        renderPhoneTabs();
    }

    /** Scrolls the active tab into view, only when it changed: on every draw it forced a layout each time. */
    let shownTab = null;
    function revealActiveTab() {
        const a = strip.querySelector('.tab.active');
        const key = `${S.mode}:${S.mode === 'hero' ? H.active : S.active}`;
        if (!a || key === shownTab) return;
        shownTab = key;
        a.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    }

    // ---------------------------------------------------------------- navigation

    /** Leaving the current page: a new entry left completely empty is discarded. */
    function leave(p = page()) {
        keywordDrafts.flush();
        if (p?.type !== 'entry' || !p.fresh) return;
        delete p.fresh;
        const e = library.peek(p.book)?.entries[p.uid];
        if (e && isBlank(e)) {
            library.change(p.book, d => { removeEntry(d, p.uid); }, { quiet: true });
            layer.toast('Empty entry removed');
        }
    }

    /** Opens a page: from Home's tab (or with `newTab`) in a new tab, otherwise in this tab's history. */
    function openIn(p, { newTab = false, background = false } = {}) {
        if (S.desk && S.mode === 'normal') {
            // Desktop: a book opens in a tab of its own; an entry shows in its book's tab, or its own tab when asked.
            if (p.type === 'book') { deskN.openBook(p.book, { background }); return; }
            if (p.type === 'entry') { if (newTab || background) deskN.openEntryTab(p.book, p.uid, { background }); else deskN.showInBook(p.book, p.uid); return; }
        }
        const t = tab();
        S.select = null;
        S.search = null;
        if (newTab || t.home) {
            const n = { id: ++tabUid, history: [p] };
            S.tabs.splice(S.tabs.indexOf(t) + 1, 0, n);
            if (background) { renderTabs(); layer.toast('Opened in a background tab'); return; }
            S.active = n.id;
        } else if (t.fresh) {
            leave();
            t.history = [p];
            delete t.fresh;
        } else {
            leave();
            t.history.push(p);
        }
        render();
    }

    function closeTab(id) {
        const i = S.tabs.findIndex(t => t.id === id);
        if (i < 0 || S.tabs[i].home) return;
        if (id === S.active) leave();
        S.tabs.splice(i, 1);
        if (S.active === id) S.active = (S.tabs[i] ?? S.tabs[i - 1] ?? S.tabs[0]).id; // the next tab slides into its place
        S.select = null;
        render();
    }

    function up() {
        const t = tab();
        const p = page();
        leave();
        if (t.history.length > 1) t.history.pop();
        else t.history = [{ type: 'book', book: p.book }];
        render();
    }

    /** Back (Android) and Escape: sheet → search → selection → the tab's history → close the tab → close the editor. */
    function back() {
        if (S.desk && S.mode === 'normal') return deskN.back();
        if (layer.isOpen()) { layer.close(); return true; }
        if (S.mode === 'hero') return heroBack();
        if (S.search) { S.search = null; render(); return true; }
        if (S.select) { S.select = null; render(); return true; }
        const t = tab();
        if (t.history.length > 1) { leave(); t.history.pop(); render(); return true; }
        if (!t.home) { closeTab(t.id); return true; }
        hide();
        return false;
    }

    // ---------------------------------------------------------------- open and close (D6)
    function show() {
        if (destroyed || !host.hidden) return;
        host.hidden = false;
        syncPaused();
        tone = null;
        pushBackState();
        render();
        if (!pageMotion.hidden()) heroCanvas()?.resume?.();
        deps.onVisible?.(true);
    }
    function hide() {
        if (destroyed || host.hidden) return;
        // Closing the editor ends the Hero book view, so a manual greeting pick is not waiting when it opens again.
        resetGreetView();
        leave();
        cancelCounts();
        layer.close();
        layer.flushToast();
        host.hidden = true;
        syncPaused();
        if (heroCanvas()?.pause?.()) pendingRender = true;
        library.flush().catch(() => {}); // a failed save is reported by the library
        loadFailed.clear();
        if (history.state?.wihero) { ignorePop = true; history.back(); }
        deps.onVisible?.(false);
    }
    const toggle = () => (host.hidden ? show() : hide());

    /** Opens the editor on a book, when ST asks for one (a card's lorebook just imported, a lorebook button). */
    function openBook(name) {
        if (!library.names().includes(name)) { show(); return; }
        if (S.mode === 'hero') {
            resetGreetView();
            H.book = name;
            H.active = 'canvas';
            H.panel = false;
        } else {
            const t = S.tabs.find(x => !x.home && x.history.at(-1)?.type === 'book' && x.history.at(-1).book === name);
            if (t) { S.active = t.id; S.select = null; S.search = null; } else openIn({ type: 'book', book: name }, { newTab: true });
        }
        if (host.hidden) show(); else render();
    }
    const isOpen = () => !host.hidden;

    // Android's Back arrives as popstate: one history entry is pushed while the editor is open.
    let ignorePop = false;
    function pushBackState() { if (!history.state?.wihero) history.pushState({ wihero: true }, ''); }
    const onPopState = () => {
        if (destroyed) return;
        if (ignorePop) { ignorePop = false; return; }
        if (host.hidden) return;
        if (back() && !host.hidden) pushBackState();
    };
    window.addEventListener('popstate', onPopState);
    life.add(() => window.removeEventListener('popstate', onPopState));

    // ---------------------------------------------------------------- Normal mode's views (normal.js)
    // Built on first use: some of what they use is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    let normalView = null;
    const normal = () => (normalView ??= createNormal({
        H, S, back, bookFolderSheet, bookMenu, countInto, ctx, dataSheet, deleteBooks, deleteEntries, entriesShown,
        entryFolder, entryMenu, folderSheet, hiddenIn, homePlus, hooks, importBook, layer, leave, library, linkText,
        linksSheet, loadingNote, main, modelOf, need, newEntry, newEntryFolder, offHint, openIn, onCanvas: onHeroCanvas, page, problemsOf, warningsOf, hasLogic,
        render: () => render(), renderTabs, saveSettings, settings, shadow, showOnCanvas, sortBy: () => sortBy(),
        switchMode, tab, up, visibleNames, wiSettingsSheet,
        searchCache, searchLoad, searchCancel, searchGeneration,
    }));
    function applyParam(...a) { return normal().applyParam(...a); }
    function bottomBar(...a) { return normal().bottomBar(...a); }
    function check(...a) { return normal().check(...a); }
    function renderBook(...a) { return normal().renderBook(...a); }
    function renderEntry(...a) { return normal().renderEntry(...a); }
    function renderHome(...a) { return normal().renderHome(...a); }
    function renderSearch(...a) { return normal().renderSearch(...a); }
    function selBar(...a) { return normal().selBar(...a); }
    function defaultsSheet(...a) { return normal().defaultsSheet(...a); }
    function defaultsSummary(...a) { return normal().defaultsSummary(...a); }

    // ---------------------------------------------------------------- creating
    /** A new entry, opened at once. `after`: placed right below that entry in the list. */
    function newEntry(book, folder = '', after = null) {
        const data = library.peek(book);
        if (!data) return;
        const defaults = { ...(bookSettings(settings, book).defaults ?? {}) };
        const by = defaults.by;
        delete defaults.by;
        const entry = library.change(book, d => {
            const x = addEntry(d, deps.entryTemplate, defaults);
            if (by) setParam(d, x.uid, PARAM_LIST.find(q => q.field === 'by'), by);
            return x;
        }, { quiet: true });
        if (folder) { setFolder(settings, book, entry, folder); saveSettings(); }
        if (after != null) library.change(book, d => { reorderEntries(d, [entry.uid], after, true); }, { quiet: true });
        if (!S.desk && S.mode === 'normal') { render(); return; }
        openIn({ type: 'entry', book, uid: entry.uid, fresh: true });
    }

    /**
     * The Off note (LAYOUT "Book page"): a book that is neither global nor linked reaches no chat. The book page's
     * links chip and Global toggle hold the actions now, so this is only the quiet status line. Null when used.
     */
    function offHint(book) {
        if (library.isGlobal(book) || linkText(book)) return null;
        return el('div', 'offhint', 'Nothing uses this one.');
    }

    /** Import (LAYOUT "Home"): a lorebook file through ST's own import, then the book opens in a tab. */
    function importBook(opened = null) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,.png,application/json,image/png';
        input.addEventListener('change', async () => {
            const file = input.files?.[0];
            if (!file) return;
            try {
                const name = await library.importFile(file);
                if (!name) return; // ST said why (or the overwrite was declined)
                S.select = null;
                if (opened) opened(name); else openIn({ type: 'book', book: name }, { newTab: true });
                layer.toast(`Imported ${name}`);
            } catch (e) { layer.toast(`Could not import ${file.name}: ${e.message}`); }
        });
        input.click();
    }

    /** Phones: + on Home is a small menu, New book or Import. */
    function homePlus() {
        layer.sheet('Add', sh => {
            sh.append(layer.opt('New book', () => { layer.close(); newBook(); }, { icon: 'plus' }));
            sh.append(layer.opt('Import a file…', () => { layer.close(); importBook(); }, { icon: 'import', sub: 'A lorebook from SillyTavern (JSON), NovelAI, Agnai or Risu' }));
        });
    }

    function newBook() {
        layer.askText({
            title: 'New book', placeholder: 'Book name', ok: 'Create', check: n => library.nameProblem(n),
            done: async n => {
                try {
                    const name = await library.create(n);
                    openIn({ type: 'book', book: name }, { newTab: true });
                } catch (e) { layer.toast(`Could not make ${n}: ${e.message}`); }
            },
        });
    }

    // ---------------------------------------------------------------- deleting, with Undo (never asks)
    function deleteEntries(book, uids) {
        const data = library.peek(book);
        if (!data || !uids.length) return;
        try { assertBookWritable(data); } catch (e) { layer.toast(e.message); return; }
        const set = new Set(hiddenIn(book));
        for (const u of uids) set.add(u);
        S.hiddenEntries.set(book, set);
        library.invalidateSummary?.(book); // Home's retained count must not include the entries waiting on Undo
        searchCache.invalidate(book); // nor may search's corpus include them
        const one = uids.length === 1 ? titleOf(data.entries[uids[0]]) : null;
        render();
        layer.toast(one ? `Deleted ${one}` : `Deleted ${uids.length} entries`, {
            action: ['Undo', () => {
                const s = hiddenIn(book);
                for (const u of uids) s.delete(u);
                library.invalidateSummary?.(book);
                searchCache.invalidate(book);
                render();
            }],
            onEnd: () => {
                const s = hiddenIn(book);
                const gone = uids.filter(u => s.has(u));
                for (const u of gone) s.delete(u);
                searchCache.invalidate(book);
                const record = bookSettings(settings, book);
                const folders = record.folders;
                const mem = canvasMemory(record);
                library.change(book, d => {
                    for (const u of gone) {
                        if (d.entries[u]) { delete folders[cardKey(d.entries[u])]; delete mem.cards[cardKey(d.entries[u])]; }
                        removeEntry(d, u);
                    }
                });
                saveSettings();
            },
        });
    }

    function deleteBooks(names) {
        if (!names.length) return;
        for (const n of names) S.hiddenBooks.add(n);
        for (const t of [...S.tabs]) if (!t.home && t.history.some(p => names.includes(p.book))) S.tabs.splice(S.tabs.indexOf(t), 1);
        if (!S.tabs.some(t => t.id === S.active)) S.active = S.tabs[0].id;
        render();
        layer.toast(names.length === 1 ? `Deleted ${names[0]}` : `Deleted ${names.length} books`, {
            action: ['Undo', () => { for (const n of names) S.hiddenBooks.delete(n); render(); }],
            onEnd: async () => {
                for (const n of names) {
                    if (!S.hiddenBooks.has(n)) continue;
                    try {
                        await library.remove(n);
                        await snapshots.removeAll(n);
                        deleteBookSettings(settings, n);
                    } catch (e) {
                        layer.toast(e.message || `Could not delete ${n}.`);
                    } finally { S.hiddenBooks.delete(n); }
                }
                saveSettings();
                render();
            },
        });
    }

    // ---------------------------------------------------------------- Hero mode (N3): its shell (hero-shell.js)
    const H = S.hero;
    // Greeting selection is per Hero book view, or the open single-character chat; it never reaches the runtime.
    let greetingsView = null;
    const greetings = () => (greetingsView ??= createGreetings({
        ctx, H, S, library, settings, saveSettings, layer, render: () => render(),
        bookSettings, entriesOf, configOf,
    }));
    function greetingSelection(book) { return greetings().selection(book); }
    function chatGreetings(data, book) { return greetings().chatGreetings(data, book); }
    /** A book view is opened afresh: a manual greeting pick belongs to the previous view only. */
    function resetGreetView() {
        H.greet = null;
        H.greetView = null;
        H.openFolders?.delete('\u0000greetings'); // the drawer starts closed for the new view
    }
    // Built on first use: some of what it uses is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    const heroShell = () => (heroShellView ??= createHeroShell({
        olderBook, template: deps.entryTemplate, active: openCharacter, greetingFp,
        newBookHere: () => heroNewBook(), importHere: () => heroImport(), H, S, barApi, barTap, barShaping, barShapeSet, bookPicker, chatGreetings, ctx, deskCanvas, deskColumns, deskSettings, entryFolder,
        heroBackDesk, heroInspector, heroPanel, hiddenIn, hide, hooks, inspect, inspectorFor, dropInspector, layer, library,
        loadingNote, lassoFor, listShown, main, modelOf, need, packSheet, renamePackAsk, panelState, placePicker, render: () => render(), renderEntry,
        renderGuideTab, renderPreviewTab, renderTabs, revealActiveTab, root, saveSettings, settings, showOnCanvas, onCanvas: onHeroCanvas,
        startExplain, stopExplain, explainDrawn, strip, switchMode, tabbar, visibleNames, desk: () => deskN, deadCount: (book, data) => menus().deadCount(book, data), deadSheet, undoHistory, historyStep,
    }));
    function chatStatus(...a) { return heroShell().chatStatus(...a); }
    function heroBack(...a) { return heroShell().heroBack(...a); }
    function heroBook(...a) { return heroShell().heroBook(...a); }
    function heroData(...a) { return heroShell().heroData(...a); }
    function openHeroTab(...a) { return heroShell().openHeroTab(...a); }
    function renderHero(...a) { return heroShell().renderHero(...a); }
    function renderHeroTabs(...a) { return heroShell().renderHeroTabs(...a); }
    function closeHeroTab(...a) { return heroShell().closeHeroTab(...a); }
    /** The mounted Hero canvas, or null (hero-shell.js owns it). */
    const heroCanvas = () => heroShellView?.canvas() ?? null;

    // ---------------------------------------------------------------- the Guide and explain mode (explain.js)
    const { openGuide, startExplain, stopExplain, renderGuideTab, afterRender: explainDrawn, dispose: explainDispose } = createExplain({
        S, H, root, layer, library, render: () => render(),
        showMe: key => { showOnCanvas(SAMPLE, key); inspect(SAMPLE, key); },
    });
    // Sheets opened while Explain mode is on never take the focus into a field (search and editing are blocked).
    layer.explainActive = () => S.mode === 'hero' && H.explain;
    // A closed sheet can leave marks on controls whose context changed: mark again once it is gone (§6.2).
    layer.onClose = explainDrawn;

    // ---------------------------------------------------------------- the piece bar (hero-bar.js)
    // Built on first use: some of what it uses is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    let heroBarView = null;
    const heroBar = () => (heroBarView ??= createHeroBar({
        H, S, chatGreetings, entryFolder, inspect, layer, library, linkable, main, modelOf, openGuide, openHeroTab,
        nickname: (book, avatar, n, fp) => greetings().nickname(book, avatar, n, fp),
        render: () => render(), root, saveSettings, settings, sortBy: () => sortBy(), tidyNow,
        canvas: () => heroCanvas(), historyStep,
        entryTemplate: deps.entryTemplate,
    }));
    function barAct(...a) { return heroBar().barAct(...a); }
    function barApi(...a) { return heroBar().barApi(...a); }
    function barTap(...a) { return heroBar().barTap(...a); }
    function barShaping(...a) { return heroBar().shaping(...a); }
    function barShapeSet(...a) { return heroBar().shapeSet(...a); }
    function createEntry(...a) { return heroBar().createEntry(...a); }
    function dropPiece(...a) { return heroBar().dropPiece(...a); }
    function nodeOf(...a) { return heroBar().nodeOf(...a); }
    function openStrip(...a) { return heroBar().openStrip(...a); }
    function placePicker(...a) { return heroBar().placePicker(...a); }

    // ---------------------------------------------------------------- Preview (preview-view.js) and the entry panel (hero-panel.js)
    // Built lazily: some of what they use is defined further down this closure.
    let previewView = null;
    const preview = () => (previewView ??= createPreview({
        ctx, S, H, main, layer, library, settings, scan: deps.scan, render: () => render(), heroBook, need, loadingNote, linkable,
        buildBookModel, openHeroTab, showOnCanvas, inspect, onCanvas: onHeroCanvas, chatGreetings, greetingSelection,
        personaAvatar: deps.personaAvatar,
    }));
    const renderPreviewTab = () => preview().renderPreviewTab();
    let heroPanelView = null;
    const panelView = () => (heroPanelView ??= createHeroPanel({
        graph, olderBook,
        S, H, main, root, layer, library, settings, saveSettings, render: () => render(), canvas: () => heroCanvas(),
        listShown: () => listShown(), deskSettings, deskColumns, createEntry, entriesShown, momentsOf, sortBy: () => sortBy(),
        entryFolder, chatGreetings, linkText, showOnCanvas, onCanvas: onHeroCanvas, inspect, openHeroTab, bookPicker, heroBookMenu, deleteEntries, folderSheet,
        bulkEdit: (book, uids) => normal().bulkEdit(book, uids), clashCount, clashesSheet,
        greetingSourceState: book => greetings().sourceState(book),
        openGreetingPicker: (book, data, anchor) => greetings().openPicker(book, data, anchor),
        nickname: (book, avatar, n, fp) => greetings().nickname(book, avatar, n, fp),
        setNickname: (book, avatar, n, fp, name) => greetings().setNickname(book, avatar, n, fp, name),
    }));
    const heroPanel = (book, data) => panelView().heroPanel(book, data);
    const panelState = () => panelView().panelState();

    /** Hero's books menu: pick a book, or make or import one. Managing a book is its own menu (heroBookMenu). */
    const heroOpen = name => { resetGreetView(); H.book = name; H.active = 'canvas'; H.panel = false; H.insp = null; H.pick = []; render(); };
    /** New book and Import from Hero mode: the book opens on the canvas. */
    const heroNewBook = () => layer.askText({
        title: 'New book', placeholder: 'Book name', ok: 'Create', check: n => library.nameProblem(n),
        done: async n => {
            try { heroOpen(await library.create(n)); } catch (e) { layer.toast(`Could not make ${n}: ${e.message}`); }
        },
    });
    const heroImport = () => importBook(heroOpen);
    function bookPicker() {
        const open = heroOpen;
        layer.sheet('Books', sh => {
            sh.append(layer.opt('New book', heroNewBook, { icon: 'plus', explain: { key: 'blocked.command', title: 'New book', text: 'Makes a new book.' } }));
            sh.append(layer.opt('Import a file…', () => { layer.close(); heroImport(); }, { icon: 'import', explain: { key: 'blocked.file', title: 'Import a file', text: 'Reads a lorebook file into a new book.' } }));
            sh.append(el('div', 'div'));
            for (const n of visibleNames()) {
                sh.append(layer.opt(n, () => { layer.close(); open(n); }, { cur: n === H.book, icon: 'book', val: olderBook(library.peek(n)) ? '⚠ Not Logic V2' : library.isGlobal(n) ? 'Global' : linkText(n) || undefined, explain: { key: 'nav.open', title: n, text: `Looks at ${n} on the canvas. Nothing is changed.` } }));
            }
        });
    }

    /** Export book row shared by Hero's book menu and its desktop ☰ Book section. */
    function exportBookItem(sh, book) {
        sh.append(layer.opt('Export book', async () => {
            layer.close();
            try {
                if (await library.exportBook(book) !== false) layer.toast(`${book}.json exported`);
            } catch (e) { layer.toast(`Could not export ${book}: ${e?.message || 'export failed'}`); }
        }, { icon: 'code', explain: { key: 'blocked.file', title: 'Export book', text: 'Downloads this book as a file.' } }));
    }

    /** Shared layout and tracker settings rows for the current Hero canvas, once per menu. */
    function layoutMenuRows(sh, book) {
        const g = graph()?.book === book ? graph() : null;
        if (!g) return;
        const state = g.layoutState?.();
        sh.append(layer.opt('Save shared layout', () => { layer.close(); g.saveSharedLayout(); }, { icon: 'canvas', explain: { key: 'blocked.command', title: 'Save shared layout', text: 'Copies the current arrangement into the book.' } }));
        if (state === 'valid') sh.append(layer.opt('Use shared layout', () => { layer.close(); g.useSharedLayout(); }, { icon: 'back', explain: { key: 'blocked.command', title: 'Use shared layout', text: 'Replaces the local arrangement with the book\'s shared layout.' } }));
        if (state && state !== 'absent') sh.append(layer.opt('Remove shared layout', () => { layer.close(); g.removeSharedLayout(); }, { icon: 'x', explain: { key: 'blocked.command', title: 'Remove shared layout', text: 'Removes the shared layout from the book.' } }));
        sh.append(layer.opt('Tracker syntax and instructions', () => { layer.close(); g.settings(); }, { icon: 'gear', explain: { key: 'blocked.setting', title: 'Tracker settings', text: 'Opens tracker syntax, teaching and new field defaults.' } }));
    }

    /** Hero's menu for the open book (the ⋮ by its name in the entry panel). */
    function heroBookMenu(book) {
        if (graph()?.stale()) render();
        layer.sheet(book, sh => {
            bookLinks.appendCharacterOpen(sh, book);
            switchRow(sh, 'Active globally', library.isGlobal(book), v => {
                library.setGlobal(book, v);
                render();
                layer.toast(v ? `${book} is active everywhere` : `${book} is no longer global`);
            }, { explain: { key: 'book.global', title: 'Active globally' } });
            sh.append(layer.opt('Linked to', () => linksSheet(book), { icon: 'chain', val: `${linkText(book) || 'Nothing'} ›`, explain: { key: 'menu.links' } }));
            const data = library.peek(book);
            if (data) {
                const issues = modelOf(book, data).issues;
                if (issues.length) sh.append(layer.opt(issueText(issues, { menu: true }), () => problemsSheet(book), { val: '›', cls: 'probs', explain: { key: 'menu.problems' } }));
                const unavailable = greetings().unavailable(book, data, { peek: true });
                if (unavailable.length) sh.append(layer.opt('Unavailable greeting rules', () => greetings().unavailable(book, data), { icon: 'chat', val: `${unavailable.length} ›`, explain: { key: 'menu.problems', title: 'Unavailable greeting rules', text: 'Shows stored greeting rules whose character or greeting is gone.' } }));
                menus().checkRows(sh, book, data);
            }
            exportBookItem(sh, book);
            layoutMenuRows(sh, book);
            sh.append(layer.opt('Snapshots', () => snapshotsSheet(book), { icon: 'snap', val: '›', explain: { key: 'menu.snapshots' } }));
            sh.append(el('div', 'div'));
            sh.append(layer.opt('Rename', () => renameBook(book), { icon: 'edit', explain: { key: 'book.rename', title: 'Rename' } }));
            sh.append(layer.opt('Duplicate', async () => {
                layer.close();
                let to;
                try { to = await library.duplicate(book); } catch (e) { layer.toast(`Could not duplicate ${book}: ${e.message}`); return; }
                copyBookSettings(settings, book, to);
                saveSettings();
                H.book = to; H.active = 'canvas'; H.insp = null; H.pick = [];
                render();
                layer.toast(`Made ${to}`);
            }, { icon: 'copy', explain: { key: 'book.duplicate', title: 'Duplicate' } }));
            sh.append(layer.opt('Delete', () => {
                layer.close();
                if (H.book === book) { H.book = null; H.panel = false; }
                deleteBooks([book]);
            }, { icon: 'trash', danger: true, explain: { key: 'book.delete', title: 'Delete' } }));
        });
    }

    /** Asks a pack's new name and renames it everywhere the book names it, and on the canvas (#21). */
    function renamePackAsk(book, from) {
        layer.askText({
            title: `Rename #${from}`, value: from, placeholder: 'Pack name (town/inn for one inside another)', ok: 'Rename',
            check: v => {
                const to = v.trim().replace(/^#/, '');
                if (!/^[A-Za-z0-9][A-Za-z0-9_.\-/]*$/.test(to)) return 'Letters, numbers, - _ . and / only';
                if (to !== from && packsOf(library.peek(book)).includes(to)) return `#${to} is already a pack`;
                return null;
            },
            done: v => {
                const to = v.trim().replace(/^#/, '');
                if (to === from) return;
                const mem = canvasMemory(bookSettings(settings, book));
                for (const k of Object.keys(mem.cards)) {
                    const name = k.startsWith('pack:') ? k.slice(5) : null;
                    if (name === from || name?.startsWith(`${from}/`)) { mem.cards[`pack:${to}${name.slice(from.length)}`] = mem.cards[k]; delete mem.cards[k]; }
                }
                saveSettings();
                if (library.change(book, d => renamePack(bookEditor(d), d, from, to))) layer.toast(`#${from} is now #${to}`);
            },
        });
    }

    function packSheet(book, data, name) {
        const m = canvasBook(data);
        const members = m.packMembers(name);
        const usesPack = rs => (rs ?? []).flat().some(r => r === `#${name}` || (typeof r === 'string' && r.startsWith(`#${name}:`)));
        const users = m.E.filter(e => usesPack(e.gate) || usesPack([e.gatesFor]) || usesPack(e.closeGate) || usesPack([e.closesFor]));
        layer.sheet(`#${name}`, sh => {
            sh.append(layer.opt('Rename', () => { layer.close(); renamePackAsk(book, name); }, { icon: 'edit', explain: { key: 'blocked.command', title: `Rename #${name}`, text: 'Renames this pack everywhere the book names it.' } }));
            sh.append(el('div', 'lbl', 'In this pack'));
            for (const e of members) sh.append(layer.opt(e.title, () => { layer.close(); inspect(book, e.id); }, { dot: strategyColor(e.entry), explain: { key: 'nav.open', title: e.title, text: `Inspects ${e.title} on the canvas. Nothing is changed.` } }));
            if (users.length) {
                sh.append(el('div', 'lbl', 'Used by'));
                for (const e of users) sh.append(layer.opt(e.title, () => { layer.close(); inspect(book, e.id); }, { dot: strategyColor(e.entry), explain: { key: 'nav.open', title: e.title, text: `Inspects ${e.title} on the canvas. Nothing is changed.` } }));
            }
        }, { help: 'A pack is a tag. Rules can wait for any, all, or a number of its entries.' });
    }

    // ---------------------------------------------------------------- the inspector (hero-inspector.js)
    // Built on first use: some of what it uses is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    let heroInspView = null;
    const heroInsp = () => (heroInspView ??= createHeroInspector({
        H, S, chatStatus, chatGreetings, ctx, dataSheet, deleteEntries, deskSettings, heroData, heroInspector, hooks, inspShown,
        layer, leave, library, linkable, main, modelOf, openGuide, openHeroTab, panelState, problemsOf, warningsOf, hasLogic,
        render: () => render(), saveSettings, settings, canvas: () => heroCanvas(), isRenderQueued: () => renderQueued,
        dropPiece: (...a) => dropPiece(...a),
        nickname: (book, avatar, n, fp) => greetings().nickname(book, avatar, n, fp),
    }));
    function dropInspector(...a) { return heroInsp().dropInspector(...a); }
    function revealCard(book, key, inspect) {
        if (H.explain && !onHeroCanvas(book, key)) return;
        if (S.mode !== 'hero') {
            leave();
            resetGreetView();
            S.mode = 'hero';
            S.select = S.search = null;
        }
        H.panel = false;
        if (graph()?.book !== book || H.active !== 'canvas') {
            H.book = book;
            H.active = 'canvas';
            render();
        }
        panelState();
        graph()?.place(key, null, inspect);
    }
    function inspect(book, key) { revealCard(book, key, true); }
    function inspectorFor(...a) { return heroInsp().inspectorFor(...a); }
    function showOnCanvas(book, key) { revealCard(book, key, false); }
    function onHeroCanvas(book, key) { return graph()?.book === book && graph().has(key); }

    /** The mode switch at the top of the ☰ menu: tap once to arm it, again to switch (LAYOUT "Modes"). */
    function modeButton(sh) {
        const target = S.mode === 'hero' ? 'Normal mode' : 'Hero mode';
        const b = btn('modebtn', html`${ic(S.mode === 'hero' ? 'entry' : 'canvas')}<span>Switch to ${target}</span>`, () => {
            if (!b.classList.contains('arm')) { b.classList.add('arm'); b.querySelector('span').textContent = `Tap again to switch to ${target}`; return; }
            switchMode();
        });
        explainNode(b, 'menu.mode', { title: `Switch to ${target}` });
        sh.append(b);
    }

    function switchMode(focusKey) {
        layer.close();
        if (S.mode === 'normal') {
            const p = page();
            if (focusKey && p.book) { showOnCanvas(p.book, focusKey); return; }
            leave();
            resetGreetView();
            if (p.book) H.book = p.book;
            S.mode = 'hero';
            S.select = null;
            S.search = null;
            H.active = 'canvas';
            H.panel = false;
            render();
        } else {
            S.mode = 'normal';
            if (H.book && visibleNames().includes(H.book)) {
                let t = S.tabs.find(x => !x.home && page(x).book === H.book && page(x).type === 'book')
                    ?? S.tabs.find(x => !x.home && page(x).book === H.book);
                if (!t) { t = { id: ++tabUid, history: [{ type: 'book', book: H.book }] }; S.tabs.push(t); }
                S.active = t.id;
            }
            render();
        }
    }

    function heroMenu(sh) {
        const book = H.book;
        // On phones the book's rows live in the entry panel's book menu (⋮ by its name).
        if (book && S.desk) {
            sh.append(el('div', 'lbl', 'Book'));
            switchRow(sh, 'Active globally', library.isGlobal(book), v => {
                library.setGlobal(book, v);
                render();
                layer.toast(v ? `${book} is active everywhere` : `${book} is no longer global`);
            }, { explain: { key: 'book.global', title: 'Active globally' } });
            sh.append(layer.opt('Linked to', () => linksSheet(book), { val: `${linkText(book) || 'Nothing'} ›`, explain: { key: 'menu.links' } }));
            exportBookItem(sh, book);
            sh.append(layer.opt('Switch book', bookPicker, { val: `${book}${olderBook(library.peek(book)) ? ' ⚠ Not Logic V2' : ''} ›`, explain: { key: 'menu.bookPicker' } }));
            const data = library.peek(book);
            if (data) {
                const issues = modelOf(book, data).issues;
                if (issues.length) sh.append(layer.opt(issueText(issues, { menu: true }), () => problemsSheet(book), { val: '›', cls: 'probs', explain: { key: 'menu.problems' } }));
                const unavailable = greetings().unavailable(book, data, { peek: true });
                if (unavailable.length) sh.append(layer.opt('Unavailable greeting rules', () => greetings().unavailable(book, data), { icon: 'chat', val: `${unavailable.length} ›`, explain: { key: 'menu.problems', title: 'Unavailable greeting rules', text: 'Shows stored greeting rules whose character or greeting is gone.' } }));
                menus().checkRows(sh, book, data);
            }
            sh.append(layer.opt('Snapshots', () => snapshotsSheet(book), { val: '›', explain: { key: 'menu.snapshots' } }));
        }
        sh.append(layer.opt('Guide', () => { layer.close(); openGuide(null); }, { icon: 'help', val: '›', explain: { key: 'menu.guide' } }));
        sh.append(layer.opt('Patch notes', () => { layer.close(); openPatchNotes(layer); }, { icon: 'entry', val: notesVersion, explain: { key: 'menu.notes' } }));
        sh.append(el('div', 'lbl', 'Canvas'));
        if (book) layoutMenuRows(sh, book);
        if (graph()) sh.append(layer.opt('Find card', () => { layer.close(); graph().directory(); }, { icon: 'search' }));
        if (graph()) sh.append(layer.opt('Take unconnected entries off canvas', () => { layer.close(); graph().clearLoose(); }, { icon: 'x' }));
        // A trackpad pans with two fingers when the wheel scrolls; Ctrl+wheel and a pinch zoom either way.
        if (S.desk) {
            menus().choiceRow(sh, 'Mouse wheel', [['zoom', 'Zoom', 'Node-editor style: two fingers on a trackpad zoom'], ['scroll', 'Scroll', 'For a trackpad: two fingers pan, pinch or Ctrl+wheel zooms']],
                deskSettings().wheel === 'scroll' ? 'scroll' : 'zoom', k => { deskSettings().wheel = k; saveSettings(); });
        }
        switchRow(sh, 'Show chat state', H.chatState, v => { H.chatState = v; render(); }, { sub: library.chatOpen() ? 'The open chat, at its latest message' : 'Open a chat to see it' });
        if (!S.desk) {
            sh.append(el('div', 'lbl', 'Entry list'));
            menus().choiceRow(sh, 'Sort by', Object.entries(SORT_NAMES), sortBy(), k => { settings.sortBy = k; saveSettings(); render(); });
        }
    }

    /** The entry's story logic as stored (extensions.wihero), read-only. */
    function dataSheet(e) {
        layer.sheet('Data', sh => {
            const pre = el('pre', 'data', JSON.stringify(e.extensions?.wihero ?? {}, null, 2));
            sh.append(pre);
            sh.append(layer.opt('Copy', async () => {
                try { await navigator.clipboard.writeText(pre.textContent); layer.toast('Copied'); } catch { layer.toast('Couldn\'t copy'); }
            }, { icon: 'copy', explain: { key: 'blocked.clipboard', title: 'Copy', text: 'Copies this data to the clipboard.' } }));
        }, { help: 'The story logic as it is stored in the entry. It travels with the book.' });
    }

    const sortBy = () => (SORT_NAMES[settings.sortBy] ? settings.sortBy : 'order');

    // ---------------------------------------------------------------- menus (menus.js)
    // Built on first use: some of what they use is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    let menusView = null;
    const menus = () => (menusView ??= createMenus({
        H, S, back, check, defaultsSheet, defaultsSummary, deleteBooks, deleteEntries, deskSettings, entryFolder, heroMenu, hiddenIn, inspect, layer, leave, library, main, modeButton, modelOf, newEntry, openIn, onCanvas: onHeroCanvas, page, render: () => render(), saveSettings, settings, showOnCanvas, snapshots, sortBy, tab, toggle, visibleNames,
        bookLinks,
    }));
    function bookFolderSheet(...a) { return menus().bookFolderSheet(...a); }
    function checkCounts(...a) { return menus().checkCounts(...a); }
    function checksSheet(...a) { return menus().checksSheet(...a); }
    function deadSheet(...a) { return menus().deadSheet(...a); }
    function clashesSheet(...a) { return menus().clashesSheet(...a); }
    let clashMemo = null;
    /** The book's keyword clashes for the entry panel, counted again only when a book or the setting changed. */
    function clashCount(book, data) {
        const sig = `${book}|${library.bookVersion(book)}|${[...hiddenIn(book)].join(',')}|${settings.markClashes !== false}`;
        if (clashMemo?.data !== data || clashMemo.sig !== sig) clashMemo = { data, sig, n: menus().clashCount(book, data) };
        return clashMemo.n;
    }
    function bookMenu(...a) { return menus().bookMenu(...a); }
    function duplicateBook(...a) { return menus().duplicateBook(...a); }
    function entryMenu(...a) { return menus().entryMenu(...a); }
    function folderSheet(...a) { return menus().folderSheet(...a); }
    function linksSheet(...a) { return menus().linksSheet(...a); }
    function moveToBookSheet(...a) { return menus().moveToBookSheet(...a); }
    function newEntryFolder(...a) { return menus().newEntryFolder(...a); }
    function openMenu(...a) {
        if (S.mode === 'hero' && graph()?.stale()) render();
        return menus().openMenu(...a);
    }
    function problemsSheet(...a) { return menus().problemsSheet(...a); }
    function renameBook(...a) { return menus().renameBook(...a); }
    function snapshotsSheet(...a) { return menus().snapshotsSheet(...a); }
    function switchRow(...a) { return menus().switchRow(...a); }
    function wiSettingsSheet(...a) { return menus().wiSettingsSheet(...a); }

    // ---------------------------------------------------------------- Hero mode on desktop (hero-desk.js)
    // Built on first use: some of what it uses is defined further down this closure. The wrappers keep the names
    // callable from anywhere above, as the functions were.
    let heroDeskView = null;
    const heroDesk = () => (heroDeskView ??= createHeroDesk({
        H, S, barAct, barApi, chatGreetings, createEntry, dataSheet, deskSettings, dropPiece, entriesShown, entryFolder, hide,
        inspect, inspectorFor, dropInspector, layer, leave, library, main, modelOf, nodeOf, openHeroTab, openStrip, packSheet,
        placePicker, render: () => render(), saveSettings, settings, shadow, showOnCanvas, onCanvas: onHeroCanvas, sortBy: () => sortBy(),
        startExplain, stopExplain, typing: () => typing(), canvas: () => heroCanvas(), deleteEntries,
        bulkEdit: (book, uids) => normal().bulkEdit(book, uids),
    }));
    function createEntryIn(...a) { return heroDesk().createEntryIn(...a); }
    function lassoFor(...a) { return heroDesk().lassoFor(...a); }
    function deskCanvas(...a) { return heroDesk().deskCanvas(...a); }
    function deskColumns(...a) { return heroDesk().deskColumns(...a); }
    function heroBackDesk(...a) { return heroDesk().heroBackDesk(...a); }
    function heroInspector(...a) { return heroDesk().heroInspector(...a); }
    function heroKey(...a) { return heroDesk().heroKey(...a); }
    function inspShown(...a) { return heroDesk().inspShown(...a); }
    function leaveEntry(...a) { return heroDesk().leaveEntry(...a); }
    function listShown(...a) { return heroDesk().listShown(...a); }
    function openHero(...a) { return heroDesk().openHero(...a); }
    function tidyNow(...a) { return heroDesk().tidyNow(...a); }

    const deskN = deskNormal({
        S, settings, library, layer, main, root, shadow, ctx, bookLinks,
        saveSettings: () => saveSettings(),
        tab, page, leave, render, renderTabs, closeTab, hide, need, loadingNote, modelOf, entriesShown, hiddenIn, entryFolder,
        problemsOf, warningsOf, linkText, countInto, sortBy, visibleNames, deleteBooks, deleteEntries, newBook, importBook, offHint, wiSettingsSheet,
        bookFolderSheet, folderSheet, snapshotsSheet, problemsSheet, renameBook, duplicateBook, newEntryFolder, openHero,
        createEntryIn, entryMenu, moveToBookSheet, applyParam, leaveEntry,
        hasLogic,
        nextTabId: () => ++tabUid,
        typing: () => typing(),
        renderEntryInto: (into, p, extra) => renderEntry(p, null, into, extra),
        heroBook: () => heroBook(),
        searchCache, searchLoad, searchCancel, searchGeneration,
        // Search in Hero mode: an entry is found on its canvas (or opened in a tab), a book or folder switches the canvas.
        heroOpen: (h, background) => {
            if (h.kind === 'entry') {
                if (background) { if (!H.tabs.some(t => t.book === h.book && t.uid === h.entry.uid)) H.tabs.push({ book: h.book, uid: h.entry.uid }); render(); layer.toast('Opened in a background tab'); return; }
                showOnCanvas(h.book, cardKey(h.entry));
                inspect(h.book, cardKey(h.entry));
                return;
            }
            if (h.book) { resetGreetView(); H.book = h.book; H.active = 'canvas'; H.insp = null; H.pick = []; }
            render();
        },
    });

    /**
     * Gives the editor back everything it owns (A4): every retained shell/list window, the canvas (frames, timers,
     * observers, document-level away listeners, node indexes), the layer, page/window listeners and the host itself.
     * It is terminal: later `show()`/`render()` calls do nothing, so a stale node cannot come back. `wihero.app` stays
     * readable after it; only a fresh page makes a new editor.
     */
    function destroy() {
        if (destroyed) return;
        keywordDrafts.flush();
        destroyed = true;
        if (!host.hidden) deps.onVisible?.(false);
        if (renderFrame) cancelAnimationFrame(renderFrame);
        renderFrame = 0;
        renderQueued = false;
        pendingRender = false;
        cancelCounts();
        loader.cancel();
        stopSearchDropWatch();
        searchCache.clear();
        life.dispose();
        try { layer.close(); } catch { /* a closing layer has nothing left to do */ }
        layer.dispose?.();
        heroShellView?.dispose?.();
        explainDispose?.();
        heroBarView?.dispose?.();
        heroPanelView?.dispose?.();
        heroInspView?.dispose?.();
        heroDeskView?.dispose?.();
        deskN.dispose?.();
        normalView?.dispose?.();
        if (history.state?.wihero) { ignorePop = true; try { history.back(); } catch { /* no history to step */ } }
        listPane = null;
        themeWatch = null;
        appRO = null;
        host.remove();
    }

    return {
        show, hide, toggle, isOpen, refresh, host, back, openBook, destroy,
        /** For the library (M2): Home's count from a summary, and the books it may not evict. */
        summarizeBook, pinnedBooks,
        /** For the in-ST checks. */
        get state() { return S; },
        get searchCacheSize() { return searchCache.size(); },
    };
}

