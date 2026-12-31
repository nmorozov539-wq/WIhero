// WI Hero: story logic for SillyTavern's World Info. Entries open as the story reaches them and close once it
// moves past. The engine and its ST wiring (N1), and the editor that opens from ST's World Info button (N2).
// The editor is a separate chunk (L1): it is imported when the drawer opens, not while ST launches.
// See docs/archive/spec/BUILD_SPEC.md.
import { MODULE, getSettings } from './src/settings.js';
import { ensureSettings, filterChoices } from './src/ui/data.js';
import { createLibrary } from './src/ui/st-books.js';
import { createSnapshots } from './src/ui/snapshots.js';
import { createLazyApp } from './src/ui/lazy-app.js';
import { mountPanel, renderNotice, renderWhenVisible } from './src/panel.js';
import { createHooks } from './src/st-hooks.js';
import { hasManifestProperty } from './src/engine/manifest.js';
import { perf } from './src/ui/perf.js';
import { createCatchUpDialog } from './src/catch-up-dialog.js';
import { createBubble } from './src/bubble.js';
import { createChatHider, createQueue } from './src/show-in-chat.js';
import { checkHealth, createHealth, EVENTS, standDownText, stVersion } from './src/compat.js';
import * as st from './src/st.js';

const ctx = () => SillyTavern.getContext();
/**
 * The editor's view of getContext(): ST builds a new, large object on every call, and a draw asks dozens of times.
 * One object serves one synchronous run (a draw). It is dropped in a microtask, so code after any await reads a
 * fresh one (fields like chat and characterId can change while it waits).
 */
let ctxNow = null;
const uiCtx = () => {
    if (!ctxNow) { ctxNow = SillyTavern.getContext(); queueMicrotask(() => { ctxNow = null; }); }
    return ctxNow;
};
const { eventSource, eventTypes, extensionSettings, saveSettingsDebounced } = ctx();
const settings = ensureSettings(getSettings(extensionSettings));

let refreshTimer = null;
/** ST refreshes often during a generation, so the panel is redrawn at most every 150 ms. */
function refresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { renderWhenVisible(() => hooks.view()); app?.refresh(); bubble?.render(); }, 150);
}
let app = null;
let bubble = null;

// ---- Compatibility (BUILD_SPEC 17.2): the ST version, and every thread WI Hero pulls. A problem stands the engine
// down (World Info runs as plain ST); a version WI Hero isn't tested on is only a warning.
const warned = new Set();
function showHealth(h) {
    const lines = [h.versionText, h.ok ? null : standDownText(h.problems)];
    renderNotice(lines);
    for (const line of lines) {
        if (!line || warned.has(line)) continue;
        warned.add(line);
        globalThis.toastr?.warning(line, 'WI Hero', { timeOut: 12000 });
    }
    refresh();
}
const health = createHealth(showHealth);
for (const problem of checkHealth(ctx(), st.internals())) health.problems.push(problem);

/** ST's World Info scan settings, read live (they change in ST's settings). */
const { scanGlobals } = st;

const hooks = createHooks({
    ctx,
    settings,
    health,
    saveSettings: () => saveSettingsDebounced(),
    onChange: refresh,
    st: {
        getSortedEntries: st.getSortedEntries,
        getStringHash: st.getStringHash,
        parseRegexFromString: st.parseRegexFromString,
        scan_state: st.scan_state,
        personaAvatar: st.personaAvatar,
        characterFilterModern: st.characterFilterModern,
        globals: scanGlobals,
    },
});

mountPanel({
    settings,
    handlers: {
        onToggle(value) {
            settings.enabled = value;
            saveSettingsDebounced();
            refresh();
            hider.all();
            if (value) offerCatchUp();
        },
        onBubble(value) {
            settings.bubble = value;
            saveSettingsDebounced();
            refresh();
        },
        onReopen: key => hooks.reopenEntry(key),
        onFixGap: how => fixGap(how),
    },
});

/** /wihero-mask entry=<id> [name]: picks a mask from the latest message on; no name clears the pick. */
function registerCommands() {
    const { SlashCommandParser, SlashCommand, SlashCommandNamedArgument, SlashCommandArgument, ARGUMENT_TYPE } = ctx();
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wihero-mask',
        helpString: 'Picks a WI Hero mask for an entry from the latest message on (it rewinds with the chat). '
            + 'Without a name, the pick is cleared and the masks follow their gates again.',
        namedArgumentList: [SlashCommandNamedArgument.fromProps({
            name: 'entry', description: 'WI Hero id of the entry (or book/id)', typeList: [ARGUMENT_TYPE.STRING], isRequired: true,
        })],
        unnamedArgumentList: [SlashCommandArgument.fromProps({
            description: 'mask name', typeList: [ARGUMENT_TYPE.STRING], isRequired: false,
        })],
        callback: async (args, value) => {
            const ref = String(args.entry ?? '').trim();
            const name = String(value ?? '').trim();
            const node = hooks.findNode(ref);
            const problem = !node ? `no entry "${ref}" in the loaded books (or more than one: use book/id)`
                : name && !node.masks.some(m => m.name === name) ? `${node.id} has no mask "${name}"`
                    : !ctx().chat?.length ? 'open a chat first' : null;
            if (problem) toastr.warning(`WI Hero: ${problem}.`);
            else await hooks.pickEntryMask(node.key, name);
            return '';
        },
    }));
    SlashCommandParser.addCommandObject(SlashCommand.fromProps({
        name: 'wihero-set',
        helpString: 'Sets the value of a WI Hero tracker (text the model writes) from the latest message on; it rewinds '
            + 'with the chat. Without text, the value is cleared.',
        namedArgumentList: [
            SlashCommandNamedArgument.fromProps({ name: 'entry', description: 'WI Hero id of the entry (or book/id)', typeList: [ARGUMENT_TYPE.STRING], isRequired: true }),
            SlashCommandNamedArgument.fromProps({ name: 'mask', description: 'the written mask, if not the main text', typeList: [ARGUMENT_TYPE.STRING], isRequired: false }),
        ],
        unnamedArgumentList: [SlashCommandArgument.fromProps({ description: 'the value', typeList: [ARGUMENT_TYPE.STRING], isRequired: false })],
        callback: async (args, value) => {
            const ref = String(args.entry ?? '').trim();
            const mask = String(args.mask ?? '').trim();
            const node = hooks.findNode(ref);
            const key = node && (mask ? `${node.key}|m:${mask}` : node.key);
            const problem = !node ? `no entry "${ref}" in the loaded books (or more than one: use book/id)`
                : !hooks.model.slots?.has(key) ? `${mask ? `mask "${mask}" of ${node.id}` : node.id} is not written by the model`
                    : !ctx().chat?.length ? 'open a chat first' : null;
            if (problem) toastr.warning(`WI Hero: ${problem}.`);
            else await hooks.setSlotValue(key, String(value ?? ''));
            return '';
        },
    }));
}
registerCommands();

/**
 * Subscribes to an ST event by name, only if this ST has it. The engine's own events are in the health check
 * (compat.js EVENTS), which stands the engine down without them; the rest only keep panels and the editor fresh,
 * so a missing one is named in the console and skipped.
 */
function on(type, fn) {
    if (eventTypes[type]) { eventSource.on(eventTypes[type], fn); return; }
    if (!EVENTS.includes(type)) console.warn(`[WI Hero] SillyTavern has no ${type} event; what follows it may not refresh.`);
}
on('GENERATION_STARTED', hooks.onGenerationStarted);
on('GENERATION_AFTER_COMMANDS', hooks.onAfterCommands);
on('WORLDINFO_ENTRIES_LOADED', hooks.onEntriesLoaded);
on('WORLDINFO_SCAN_DONE', hooks.onScanDone);
on('WORLD_INFO_ACTIVATED', hooks.onWorldInfoActivated);
on('MESSAGE_RECEIVED', hooks.onMessageReceived);
on('MESSAGE_EDITED', hooks.onMessageEdited);
// Show in chat (TRACKERS 4): hidden trackers' lines come out of the messages on screen.
const hider = createChatHider({ ctx, model: () => hooks.model, active: () => hooks.active() });
// One render per message per task: a turn can send several of these events for the same id.
const hideQueue = createQueue(ids => { for (const id of ids) hider.hide(id); });
for (const type of ['CHARACTER_MESSAGE_RENDERED', 'USER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED']) on(type, id => hideQueue.add(id));
let rehideTimer = null;
// A chat or book change reloads the model: the memo's rendered text may no longer be what it would produce.
const rehide = () => { clearTimeout(rehideTimer); hider.clear(); hideQueue.clear(); rehideTimer = setTimeout(() => hooks.loadModel().then(hider.all, () => {}), 400); };
on('CHAT_CHANGED', rehide);
on('WORLDINFO_UPDATED', rehide);
// ST's formatting settings can change how a message renders without changing its text. Drop the memo so the next
// render rewrites the box; do not re-render every message on every settings save. Optional: older ST may lack it.
if (eventTypes.SETTINGS_UPDATED) eventSource.on(eventTypes.SETTINGS_UPDATED, () => hider.clear());
// ST's generate interceptor (manifest.json): tracker lines out of the prompt in WI Hero's own mode (TRACKERS 3.3).
globalThis.wiheroInterceptor = (chat, _size, _abort, type) => hooks.stripPrompt(chat, type);
on('GENERATION_STOPPED', hooks.dropPending);
on('CHAT_CHANGED', hooks.dropPending);
for (const type of ['CHAT_CHANGED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED', 'MESSAGE_EDITED', 'MESSAGE_RECEIVED']) on(type, refresh);

// ---- Catch-up (BUILD_SPEC 17.1): replies that ran with WI Hero off leave the story state behind.
const FIXED = { catchUp: n => `Caught up on ${n} ${n === 1 ? 'reply' : 'replies'}, oldest first.`, keep: () => 'Kept the old story state.', fresh: () => 'The story state starts again from the newest reply.' };
async function fixGap(how, current) {
    const n = await hooks.fixGap(how, current);
    const problem = hooks.gapProblem?.();
    if (problem) globalThis.toastr?.warning(problem, 'WI Hero');
    else if (n) globalThis.toastr?.success(FIXED[how](n), 'WI Hero');
    refresh();
}
const catchUpDialog = createCatchUpDialog({ ctx, hooks, refresh, fixGap });
const offerCatchUp = () => catchUpDialog.offer();
on('CHAT_CHANGED', catchUpDialog.chatChanged);

// ---- The editor (N2)
let snapshots = null;
const library = createLibrary({
    ctx: uiCtx, WI: st.WI, powerUser: ctx().powerUserSettings, settings, saveSettings: saveSettingsDebounced,
    currentCharacterWorld: () => {
        if (document.getElementById('form_create')?.getAttribute('actiontype') !== 'editcharacter') return null;
        const c = ctx().characters?.[ctx().characterId];
        const input = document.getElementById('character_world');
        return c?.avatar && input ? { avatar: c.avatar, world: input.value } : null;
    },
    onFirstSeen: (name, data, o) => snapshots.seed(name, data, o),
    onChange: () => app?.refresh(),
    onSaveError: (name, e, final, what = 'save') => {
        console.error(`[WI Hero] Could not ${what}`, name, e);
        globalThis.toastr?.error(what === 'export' ? `Could not export ${name}.`
            : final ? `Could not save ${name}. Your edits are kept here; the next change tries again.`
                : `Could not save ${name}. Trying again in a few seconds.`, 'WI Hero');
    },
    onMerged: (name, conflicts) => {
        if (conflicts) globalThis.toastr?.warning(`${name} was also changed outside WI Hero while an edit was waiting to save. `
            + `${conflicts === 1 ? 'One entry' : `${conflicts} entries`} changed in both places keep${conflicts === 1 ? 's' : ''} WI Hero's version; the rest take the outside changes.`, 'WI Hero');
    },
    // M2: Home draws a book's count from this summary instead of loading the book, and the library keeps the open
    // book and any book with undo states loaded. The editor may not be loaded yet (L1), so the fallback answers the
    // entry count alone; once it is, the app adds the visible count and tokens.
    summarize: (name, data) => (app ? app.summarizeBook(name, data) : { entries: Object.values(data?.entries ?? {}).filter(e => !hasManifestProperty(e)).length }),
    pinned: () => app?.pinnedBooks?.() ?? [],
});
// An edit still inside its save delay is lost if the page goes away (a reload, or a phone switching apps): save it
// now. Best effort, since the page may not live to see the save finish (review 2026-11-09, finding 5).
const flushNow = () => library.flush().catch(() => {}); // a failed save is reported by the library
globalThis.addEventListener?.('pagehide', flushNow);
globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
const seedWarned = new Set();
snapshots = createSnapshots({
    ctx, settings, saveSettings: saveSettingsDebounced, library,
    // Users are told to count on this copy, so a failed one is said once per book and session, not only logged.
    onSeedError: book => {
        if (seedWarned.has(book)) return;
        seedWarned.add(book);
        globalThis.toastr?.warning(`Could not keep the "As imported" copy of ${book}. WI Hero tries again the next time you open it; take a snapshot or export the book to be safe.`, 'WI Hero');
    },
});

// ---- ST's World Info button (LAYOUT "Opening the editor"). The button and its drawer stay ST's: ST opens and closes
// the drawer, lights the button, and closes the drawer when another top bar drawer opens, the same for every way in
// (the button, a card's lorebook just imported, the character's, chat's and persona's lorebook buttons). WI Hero only
// follows: it shows while the drawer is open, with the drawer itself hidden under it (.wihero-under).
const wiDrawer = document.getElementById('WorldInfo');
const drawerOpen = () => !!wiDrawer?.classList.contains('openDrawer');
const clickWiButton = () => globalThis.jQuery?.('#WI-SP-button .drawer-toggle').trigger('click');
/** While ST's own editor is asked for ("More settings ›"), the drawer shows as itself until it closes. */
let native = false;
function openStEditor() {
    native = true;
    if (wiDrawer?.classList.contains('wihero-under')) wiDrawer.classList.remove('wihero-under');
    app?.hide();
    if (!drawerOpen()) clickWiButton();
}
/** WI Hero opened or closed itself (its Back, Escape): ST's drawer goes with it, through ST's own button. */
function followEditor(open) {
    if (!native && wiDrawer && open !== drawerOpen()) clickWiButton();
}
/** The book ST just picked in its editor's dropdown (it opens the drawer on a book), for WI Hero to open on. */
let askedBook = null;
let askedTimer = null;

bubble = createBubble({ ctx, settings, pools:hooks.poolInfo, trackers:hooks.fieldInfo, draw:hooks.requestDraw, saveSettings: saveSettingsDebounced, gap: () => (hooks.active() ? hooks.gap() : null), onFixGap: fixGap, slotOf: key => hooks.model.slots?.get(key) });
stVersion().then(v => health.setVersion(v));
if (!health.ok) showHealth(health);

// ---- The editor, loaded on first need (L1). ST's launch parses only the engine side; the editor chunk (app.js and
// the canvas, lists, panels and sheets behind it) arrives when the drawer first opens. A placeholder fills the
// drawer's place while it does, so the screen is never blank and ST's own editor never flashes underneath.
let editorLoading = null;
function showEditorLoading() {
    if (editorLoading || !document.body) return;
    editorLoading = document.createElement('div');
    editorLoading.id = 'wihero-loading';
    editorLoading.setAttribute('role', 'status');
    editorLoading.textContent = 'Opening WI Hero…';
    document.body.append(editorLoading);
}
function hideEditorLoading() {
    editorLoading?.remove();
    editorLoading = null;
}
/** The chunk or its wiring failed: report it, put ST's own drawer back, and let a later open try again. */
function editorFailed() {
    hideEditorLoading();
    if (!drawerOpen() || native) return; // a prefetch failure: the next open reports it to the reader
    native = true;
    if (wiDrawer?.classList.contains('wihero-under')) wiDrawer.classList.remove('wihero-under');
    globalThis.toastr?.error('WI Hero could not open its editor. SillyTavern\'s World Info is shown instead.', 'WI Hero');
}
// The side-panel class syncs are created below; the loaded editor applies the current state once.
const sidePanelSyncs = [];
const editor = createLazyApp(() => import('./src/ui/app.js').then(({ createApp }) => {
    const instance = createApp({
        ctx: uiCtx, library, snapshots, hooks, settings, saveSettings: saveSettingsDebounced,
        entryTemplate: st.newWorldInfoEntryTemplate,
        cssUrl: new URL('./src/ui/app.css', import.meta.url).href,
        openStEditor,
        onVisible: followEditor,
        scan: { globals: scanGlobals, parseRegexFromString: st.parseRegexFromString },
        characterFilterModern: st.characterFilterModern,
        personaAvatar: st.personaAvatar,
    });
    app = instance;
    // ST closes its open drawers on any touch or mouse press outside them (script.js, on <html>). WI Hero stands for
    // the drawer, so a press inside it stays inside: it doesn't reach that handler. Passive: a touch listener that
    // could cancel makes the phone wait for the page's script before every scroll starts.
    for (const type of ['touchstart', 'mousedown']) instance.host.addEventListener(type, e => e.stopPropagation(), { passive: true });
    for (const sync of sidePanelSyncs) sync();
    return instance;
}), {
    onError: error => console.error('[WI Hero] Could not load the editor.', error),
});

/** Shows or opens the book the drawer asked for; shared by the already-loaded and just-loaded paths. */
function showEditor(instance) {
    if (askedBook) {
        const name = askedBook;
        askedBook = null;
        clearTimeout(askedTimer);
        instance.openBook(name);
    } else {
        instance.show();
    }
}

// Every drawer change takes a ticket: an open that finishes after the drawer closed (a quick open/close, or a
// superseded sync) must not show the editor.
let drawerSync = 0;
function syncWithDrawer() {
    if (!drawerOpen()) {
        drawerSync++;
        native = false; // the class stays on while the drawer closes, so its closing animation isn't seen
        hideEditorLoading();
        if (app) app.hide();
        else if (wiDrawer?.classList.contains('wihero-under')) wiDrawer.classList.remove('wihero-under'); // never shown: don't hide ST's drawer next time
        return;
    }
    if (native) { hideEditorLoading(); return; }
    if (!wiDrawer.classList.contains('wihero-under')) wiDrawer.classList.add('wihero-under');
    if (app) {
        hideEditorLoading();
        try { showEditor(app); } catch (error) { console.error('[WI Hero] Could not show the editor.', error); editorFailed(); }
        return;
    }
    const ticket = ++drawerSync;
    showEditorLoading();
    editor.load().then(instance => {
        if (ticket !== drawerSync) return;
        if (!drawerOpen() || native) { hideEditorLoading(); return; }
        try {
            showEditor(instance);
            hideEditorLoading();
        } catch (error) { console.error('[WI Hero] Could not show the editor.', error); editorFailed(); }
    }, error => {
        if (ticket !== drawerSync) return;
        editorFailed();
    });
}
if (wiDrawer) {
    new MutationObserver(syncWithDrawer).observe(wiDrawer, { attributes: true, attributeFilter: ['class'] });
    syncWithDrawer();
}
// Desktop at drawer size (LAYOUT "Desktop: normal mode", Size and place): WI Hero sits in the middle, so ST's side
// panels (AI Response Configuration on the left, Characters on the right) open beside it instead of closing it.
// ST closes every open drawer that isn't pinned when another one opens (doNavbarIconClick), so for that one click
// the World Info drawer counts as pinned. Its handler reads the classes at once, before its first await. The press
// itself is covered too: ST's "click outside closes drawers" runs on mousedown when it misses the icon.
const SIDE_PANELS = new Set(['left-nav-panel', 'right-nav-panel']);
const keepBesideSidePanel = e => {
    const toggle = e.target.closest?.('.drawer-toggle');
    const panel = toggle?.parentElement?.querySelector('.drawer-content');
    if (!panel || !SIDE_PANELS.has(panel.id) || panel.classList.contains('openDrawer')) return;
    if (!app?.isOpen() || !app.host.classList.contains('desk') || app.host.classList.contains('wide') || !drawerOpen()) return;
    const icon = document.querySelector('#WI-SP-button .drawer-icon');
    const pinned = wiDrawer.classList.contains('pinnedOpen');
    if (pinned) return;
    wiDrawer.classList.add('pinnedOpen');
    icon?.classList.add('drawerPinnedOpen');
    setTimeout(() => { wiDrawer.classList.remove('pinnedOpen'); icon?.classList.remove('drawerPinnedOpen'); }, 0);
};
for (const type of ['mousedown', 'touchstart', 'click']) document.addEventListener(type, keepBesideSidePanel, { capture: true, passive: true });
// Widened, WI Hero keeps clear of an open side panel (pinned, or opened beside normal mode): app.css insets it.
for (const [id, cls] of [['left-nav-panel', 'pl'], ['right-nav-panel', 'pr']]) {
    const panel = document.getElementById(id);
    if (!panel) continue;
    const sync = () => app?.host.classList.toggle(cls, panel.classList.contains('openDrawer'));
    new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
    sidePanelSyncs.push(sync);
    sync();
}
globalThis.jQuery?.('#world_editor_select').on('change', function () {
    if (native || library.busy?.()) return; // WI Hero's own book changes refresh that list too
    const name = st.WI.world_names?.[Number(globalThis.jQuery(this).val())];
    if (!name) return;
    if (app?.isOpen()) { app.openBook(name); return; }
    // The drawer can open a moment later (ST waits for another drawer to close first).
    askedBook = name;
    clearTimeout(askedTimer);
    askedTimer = setTimeout(() => { askedBook = null; }, 1500);
    // Or it is already open (ST programmatically picked a book): start the edit now, asking for this book.
    if (drawerOpen() && !native) syncWithDrawer();
});

on('WORLDINFO_UPDATED', library.onWorldInfoUpdated);
// The character filter's choices are cached (data.js), and so is the book → links index (st-books.js): clear both
// before refresh draws, not after it. CHARACTER_PAGE_LOADED covers ST reloading the character list in place (an
// import), which swaps no array and fires no CHARACTER_EDITED.
for (const type of ['CHARACTER_EDITED', 'CHARACTER_PAGE_LOADED', 'CHAT_CHANGED', 'PERSONA_CREATED', 'PERSONA_RENAMED', 'PERSONA_DELETED', 'PERSONA_UPDATED', 'TAG_RENAMED', 'TAG_DELETED']) if (eventTypes[type]) eventSource.on(eventTypes[type], () => { filterChoices.invalidate(); library.invalidateLinks(); });
for (const type of ['WORLDINFO_SETTINGS_UPDATED', 'CHARACTER_EDITED', 'CHARACTER_PAGE_LOADED', 'CHAT_CHANGED', 'PERSONA_CHANGED', 'PERSONA_CREATED', 'PERSONA_RENAMED', 'PERSONA_DELETED', 'PERSONA_UPDATED']) if (eventTypes[type]) eventSource.on(eventTypes[type], refresh);
// Import Card Lore changes this hidden input before ST's delayed character save completes.
globalThis.jQuery?.('#character_world').on('change', () => { library.invalidateLinks(); app?.refresh(); });

globalThis.wihero = {
    /** The editor, or null until the chunk has loaded (await `ready`). */
    get app() { return app; },
    /** Resolves with the editor; rejects if the first open's import or wiring failed. */
    ready: editor.ready,
    /** Terminal teardown for tests and host page unload: the editor's listeners, observers, timers and host go. */
    dispose: () => app?.destroy?.(),
    library,
    snapshots,
    perf,
    get model() { return hooks.model; },
    get state() { return hooks.state(); },
    get pending() { return hooks.pending; },
    health,
    bubble,
    hooks,
    settings,
    module: MODULE,
};

// L1: the first open on a capable device should be instant, but ST's launch must not pay for the editor. Ask for the
// chunk on an idle callback a few seconds in; a page teardown drops the pending request.
editor.prefetch();
globalThis.addEventListener?.('pagehide', event => { if (!event.persisted) editor.cancel(); });
