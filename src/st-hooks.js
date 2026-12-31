import { drawPool, poolViews } from './engine/logic.js';
import { scanEntry } from './engine/aliases.js';
import { displayValue, fieldValue, listeners } from './engine/fields.js';
// The ST side of one turn (BUILD_SPEC 6): reads ST's events, calls the engine, applies its decisions to ST's
// entry lists and activated Map. SillyTavern is reached only through `ctx()` and the `st` functions passed in,
// so this can be tested with a stand-in.
import { buildModel, FIELD, rawConfig, stKey } from './engine/model.js';
import { hasManifestProperty } from './engine/manifest.js';
import { advance, baseState, rereadReply, slotOpen, slotValues, entryStatus, holdingKeys, keepAtLoad, keywordOnSide, settleScan, stateForScan } from './engine/turn.js';
import { pickMask, reopen, setSlot } from './engine/manual.js';
import { readState } from './engine/state.js';
import { instruction } from './engine/written.js';

/** The key of WI Hero's one extension prompt: the trackers' instruction (TRACKERS 3.2). */
export const TEACH_KEY = 'wihero_trackers';
import { greetingFpOf, greetingSignature, openingGreeting, writeSnapshot } from './chat-state.js';
import { isCounted, scanChat } from './generation.js';
import { entryHash, scanLength, stickyHeld } from './timers.js';
import { probeEntriesLoaded, probeScanDone } from './compat.js';
import { findGap, resolveGap } from './catch-up.js';
import { filterContextForTurn, missingContextText } from './filters.js';

/** Where the entries sent with a reply are kept: message.extra.wiheroSent, and on its swipe (the chat bubble). */
export const SENT_FIELD = 'wiheroSent';

/** Takes WI Hero's snapshot off a message and its current swipe. */
export function dropSnapshot(message) {
    if (message.extra) delete message.extra[FIELD];
    const swipe = message.swipe_info?.[message.swipe_id ?? 0];
    if (swipe?.extra) delete swipe.extra[FIELD];
}

/** Stores what was sent with a reply on the message and its current swipe. */
export function writeSent(message, sent) {
    message.extra ??= {};
    message.extra[SENT_FIELD] = sent;
    const swipe = message.swipe_info?.[message.swipe_id ?? 0];
    if (swipe) {
        swipe.extra ??= {};
        swipe.extra[SENT_FIELD] = sent;
    }
}

/**
 * @param {object} deps
 * @param {() => object} deps.ctx SillyTavern.getContext
 * @param {object} deps.st { getSortedEntries, getStringHash, parseRegexFromString, scan_state, globals() }
 * @param {object} deps.settings extension_settings.wihero
 * @param {() => void} [deps.onChange] Called when the panel should refresh.
 * @param {object} [deps.health] src/compat.js createHealth(): runtime problems stand the engine down.
 * @param {() => void} [deps.saveSettings] Saves extension_settings (a rename left behind by a new book is dropped).
 */
export function createHooks({ ctx, st, settings, onChange = () => {}, health = null, saveSettings = () => {} }) {
    /** Whether the engine runs: switched on, and SillyTavern still has everything it needs (BUILD_SPEC 17.2). */
    const active = () => settings.enabled && (health?.ok ?? true);
    /** Model of the books ST loaded last, and its signature to skip rebuilding. */
    let model = buildModel([]);
    let signature = '';
    /** The entries ST loaded last, before any were removed, and the ST hashes of those that needed one, by world.uid. */
    let loaded = [];
    let hashes = new Map();
    const scanCopies = new Map();
    let hashWarned = false;
    let hashChecked = false;
    /**
     * ST's hash of an entry (timers.js entryHash), worked out when asked for and kept until the next load. It is only
     * asked for while ST holds a sticky effect, and then only for entries with a sticky: hashing every entry of every
     * book on every generation (a JSON.stringify each, twice per generation) was the biggest cost of a load.
     */
    const hashOf = e => {
        const key = stKey(e);
        let h = hashes.get(key);
        if (h === undefined) { h = entryHash(scanCopies.get(key) ?? e, st.getStringHash); hashes.set(key, h); }
        return h;
    };
    /**
     * The generation in progress (BUILD_SPEC 6.7): { type, uncounted, working, chat, sticky, forced, victims, fired }.
     * Dry runs never create one; only a counted one is written as a snapshot.
     */
    let pending = null;
    /** Base content of the scan's copies whose content a mask replaced, so a later pass can restore it. */
    const baseContent = new WeakMap();
    /** Riders already requested during one ST scan, keyed by the host's activated-entries Map (fresh per scan). */
    const scanAttempts = new WeakMap();
    /** Why the last Catch up wrote nothing (missing historical filter context), cleared on the next attempt. */
    let gapProblem = null;

    const character = () => {
        const c = ctx();
        if (c.groupId) return null;
        // No chat is no runtime scope: the editor's manual greeting pick must never reach the engine.
        if (!c.chatId && !c.getCurrentChatId?.()) return null;
        return c.characters?.[c.characterId] ?? null;
    };
    /** The one character whose greetings count in this chat; null for no chat, a group chat, or no avatar. */
    const activeAvatar = () => character()?.avatar ?? null;
    const stateOptions = chat => ({ greeting: openingGreeting(chat, character()), renamed: settings.renamed ?? {} });
    const greetingFp = greetingFpOf(() => ctx().characters, st.getStringHash);

    /** The fields of an ST entry that buildModel reads (src/engine/model.js, step 1), plus its story logic. */
    const modelInput = e => [e.world, e.uid, e.comment, e.key, e.keysecondary, e.content, e.constant, e.disable, e.vectorized, e.useProbability, e.probability, e.cooldown, rawConfig(e)];

    function rebuild(entries) {
        // A loaded book under a name a rename left behind is a new book: its state is its own (review finding 2).
        let dropped = false;
        for (const book of new Set(entries.map(e => e.world))) {
            if (settings.renamed && Object.hasOwn(settings.renamed, book)) { delete settings.renamed[book]; dropped = true; }
        }
        if (dropped) saveSettings();
        // Compare the inputs buildModel reads: every field of it that an entry with story logic has, ordinary ST fields
        // included (`disable`, key words, probability…). Entries without story logic never reach the model, and ST's
        // `hash` and `decorators` (present when the entries come from getSortedEntries, not from the load event)
        // aren't read, so the same books give the same signature from either path. The active avatar and every
        // greeting fingerprint are part of it: a chat switch or a same-length greeting edit rebuilds the model.
        const who = character();
        const avatar = activeAvatar();
        const user = ctx().name1;
        const sig = JSON.stringify(user) + JSON.stringify(entries.filter(e => rawConfig(e) != null).map(modelInput))
            + `\n${avatar === null ? '\u0000no-avatar' : avatar}\n${greetingSignature(who, st.getStringHash)}`;
        if (sig === signature) return;
        signature = sig;
        model = buildModel(entries, { greetingFp, activeAvatar: avatar, user });
    }

    const sticky = (type, intercepted = null) => {
        const timed = ctx().chatMetadata?.timedWorldInfo;
        if (!Object.keys(timed?.sticky ?? {}).length) return new Set(); // nothing held: no hash is needed
        return new Set(stickyHeld(loaded, timed, scanLength(ctx().chat ?? [], type, intercepted), hashOf).keys());
    };

    // 6.1
    function onGenerationStarted(type, _options, dryRun) {
        if (dryRun) return;
        // An uncounted generation (quiet, impersonate) still gets the rules; it just never writes a snapshot.
        pending = { type, uncounted: !isCounted(type), working: null, chat: null, messages: null, sticky: new Set(), forced: new Set(), victims: new Map(), fired: [], sent: [], masks: new Map() };
    }

    /**
     * The trackers' instruction (TRACKERS 3.2): one system message in the chat at the books' depth, built from the
     * open slots of every book in WI Hero's own mode. Cleared when there is nothing to teach.
     */
    function teach(chat, type, working) {
        const c = ctx();
        if (typeof c.setExtensionPrompt !== 'function') return;
        // Only for replies that land in the chat: a quiet generation (/gen, a summary, an image prompt) or an
        // impersonation would otherwise write tracker lines into text that isn't a reply.
        const books = active() && isCounted(type) ? [...model.trackers.values(), ...model.writers.values()].filter(t => t.teach.on && t.reader) : [];
        let text = '';
        let depth = Infinity;
        if (books.length) {
            const state = working ?? stateForScan(chat, model, stateOptions(chat));
            const values = slotValues(model, state, chat);
            const parts = [];
            for (const t of books) {
                const fields = model.writers.get(t.book) === t;
                const open = fields
                    ? [...listeners(t, state, 'char').values()].filter(f => f && state.logic[f.entryKey].teach.includes(f.key))
                    : t.slots.filter(sl => !sl.bad && slotOpen(sl, state, chat, model));
                if (fields) for (const f of open) values.set(f.key, displayValue(fieldValue(state, f)));
                const part = instruction(t, open, values);
                if (part) { parts.push(part); depth = Math.min(depth, t.teach.depth); }
            }
            text = parts.join('\n\n');
        }
        c.setExtensionPrompt(TEACH_KEY, text, 1, Number.isFinite(depth) ? depth : 1, false, 0);
    }

    /**
     * ST's generate interceptor (TRACKERS 3.3): in WI Hero's own mode, tracker lines are taken out of the messages
     * the prompt is built from, so the model reads each value once, from its entry. ST's list holds the chat's own
     * message objects: changed ones are replaced by copies, never edited. A continue keeps the message it continues.
     */
    function stripPrompt(list, type) {
        if (!Array.isArray(list)) return;
        // The same array ST turns into its World Info scan messages (after every interceptor has run).
        if (pending && pending.type === type) pending.messages = list;
        if (!active()) return;
        const books = [...model.trackers.values(), ...model.writers.values()].filter(t => t.teach.on && t.reader);
        if (!books.length) return;
        for (let i = 0; i < list.length; i++) {
            const m = list[i];
            if (!m || typeof m.mes !== 'string' || (type === 'continue' && i === list.length - 1)) continue;
            let mes = m.mes;
            for (const t of books) mes = t.reader.strip(mes);
            if (mes !== m.mes.trim()) list[i] = { ...m, mes };
        }
    }

    /**
     * Whether our hash of an entry is ST's (a sign ST changed how it hashes). ST hashes every entry the same way, so
     * the first few entries and those with decorators (the part most likely to drift) are enough, once a session.
     * @returns {boolean} whether any entry was compared (if none was, the next generation tries again)
     */
    function checkHashes(entries) {
        const raw = new Map(loaded.map(e => [stKey(e), e]));
        let checked = 0;
        for (const e of entries) {
            const mine = raw.get(stKey(e));
            if (!mine || e.hash === undefined || !(checked < 10 || String(mine.content ?? '').startsWith('@@'))) continue;
            checked++;
            if (hashOf(mine) !== e.hash) {
                hashWarned = true;
                console.warn('[WI Hero] Entry hashes differ from SillyTavern\'s; sticky entries may be cut short when they close.');
                return true;
            }
        }
        return checked > 0;
    }

    // 6.2, glue: force-activate holds before the scan. ST clears forced entries after every scan.
    async function onAfterCommands(type, _options, dryRun) {
        if (dryRun) return;
        try { teach(scanChat(ctx().chat ?? [], type), type); } catch (e) { console.error('[WI Hero] Could not build the trackers\' instruction', e); }
        if (!active()) return;
        const entries = await st.getSortedEntries();
        if (!hashChecked) hashChecked = checkHashes(entries);
        const chat = scanChat(ctx().chat ?? [], type);
        const keys = new Set(holdingKeys(model, stateForScan(chat, model, stateOptions(chat))));
        const holds = entries.filter(e => keys.has(stKey(e)) && !e.disable);
        if (pending) for (const e of holds) pending.forced.add(stKey(e));
        if (holds.length) await ctx().eventSource.emit(ctx().eventTypes.WORLDINFO_FORCE_ACTIVATE, holds);
    }

    // 6.3: ST hashes the effective scan copies immediately after this event.
    function onEntriesLoaded(lore) {
        const bad = probeEntriesLoaded(lore);
        if (bad) { health?.fail(bad); return; }
        // Our own read of the books (loadModel) must keep them all. But a generation's read can land while ours is
        // waiting, and the two can't be told apart: with a generation pending, the event is handled as usual and
        // loadModel takes the books from `loaded`, as they were before anything was removed (review finding 4).
        if (selfLoading && !pending) return;
        if (selfLoading) selfSpliced = true;
        loaded = Object.values(lore ?? {}).filter(Array.isArray).flat();
        scanCopies.clear();
        hashes = new Map();
        rebuild(loaded);
        // A book manifest is metadata, never native lore, even while switched off or enabled by hand.
        for (const list of Object.values(lore ?? {})) {
            if (!Array.isArray(list)) continue;
            for (let i = list.length - 1; i >= 0; i--) if (hasManifestProperty(list[i])) list.splice(i, 1);
        }
        if (!active()) return onChange();
        const chat = scanChat(ctx().chat ?? [], pending?.type);
        const working = stateForScan(chat, model, stateOptions(chat));
        for (const entry of loaded) {
            const k = stKey(entry);
            const copy = scanEntry(entry, model.byStKey.get(k), working);
            if (copy !== entry) scanCopies.set(k, copy);
        }
        // ST skips timed effects on dry runs, and a dry run never has a pending turn.
        const held = pending ? sticky(pending.type, pending.messages) : new Set();
        if (pending) Object.assign(pending, { working, chat, sticky: held });
        if (pending && model.writers.size) teach(chat, pending.type, working);
        for (const list of Object.values(lore ?? {})) {
            if (!Array.isArray(list)) continue;
            for (let i = list.length - 1; i >= 0; i--) {
                const entry = scanCopies.get(stKey(list[i])) ?? list[i];
                if (!keepAtLoad(entry, model, working, chat, held)) list.splice(i, 1);
                else list[i] = entry;
            }
        }
        onChange();
    }

    // 6.4: settle the turn after every scan loop, from the whole Map each time.
    async function onScanDone(args) {
        if (!active()) return;
        const bad = probeScanDone(args);
        if (bad) { health?.fail(bad); return; }
        const map = args.activated.entries;
        const chat = pending?.chat ?? scanChat(ctx().chat ?? [], pending?.type);
        const working = pending?.working ?? stateForScan(chat, model, stateOptions(chat));
        const held = pending?.sticky ?? new Set();
        const forced = pending?.forced ?? new Set();
        const globals = st.globals();
        // A manifest is never lore, even if a host forced it into the scan.
        for (const [k, entry] of map) if (hasManifestProperty(entry)) map.delete(k);
        // 2. Who triggers: a filter on ST's own match. Sticky, glue and Permanent entries are exempt.
        const byDropped = new Set();
        for (const [k, entry] of map) {
            const node = model.byStKey.get(k);
            if (!node?.by || entry.constant || held.has(k) || forced.has(k)) continue;
            if (!keywordOnSide(entry, chat, node.by, { ...globals, parseRegexFromString: st.parseRegexFromString })) byDropped.add(k);
        }
        const out = settleScan(model, working, { activated: [...map.keys()], byDropped, sticky: held, chat });
        for (const k of out.drop) map.delete(k);
        if (pending) { pending.victims = out.victims; pending.masks = out.masks; pending.text = out.text; }
        // 4. Ride-along: force each rider in at most once per scan, and ask ST for one more pass only when
        // there is a genuinely new rider. ST still decides whether it activates (budget, filters, groups).
        let attempts = scanAttempts.get(map);
        if (!attempts) { attempts = new Set(); scanAttempts.set(map, attempts); }
        const riders = [];
        for (const k of out.force) {
            if (attempts.has(k)) continue;
            const entry = args.sortedEntries?.find?.(e => stKey(e) === k);
            if (!entry || entry.disable) continue;
            attempts.add(k);
            riders.push(entry);
        }
        if (riders.length) {
            for (const e of riders) forced.add(stKey(e));
            await ctx().eventSource.emit(ctx().eventTypes.WORLDINFO_FORCE_ACTIVATE, riders);
            if (args.state && args.state.next === st.scan_state.NONE) args.state.next = st.scan_state.MIN_ACTIVATIONS;
        }
        // 5. Masks and written text (TRACKERS 2.2): on the scan's own copies, never the book.
        for (const k of new Set([...out.masks.keys(), ...out.text.keys()])) {
            const entry = map.get(k);
            if (!entry) continue;
            if (!baseContent.has(entry)) baseContent.set(entry, entry.content);
            const name = out.masks.get(k);
            const mask = name && model.byStKey.get(k).masks.find(m => m.name === name);
            const text = out.text.get(k);
            // Written text is the model's own: sent as it is, no macros.
            entry.content = typeof text === 'string' ? text
                : mask && text === undefined ? ctx().substituteParams(mask.content) : baseContent.get(entry);
        }
    }

    // 6.5
    function onWorldInfoActivated(entries) {
        if (!pending || pending.uncounted) return;
        const list = (Array.isArray(entries) ? entries : []).filter(e => !hasManifestProperty(e));
        pending.fired = list.map(stKey);
        // What reached the model, for the chat bubble. Recorded whether or not the engine runs.
        pending.sent = list.map(e => {
            const mask = pending.masks?.get(stKey(e));
            const written = typeof pending.text?.get(stKey(e)) === 'string';
            return { world: e.world, uid: e.uid, title: e.comment || e.key?.[0] || `uid ${e.uid}`, ...(mask ? { mask } : {}), ...(written ? { written: true } : {}) };
        });
    }

    // 6.6
    function onMessageReceived(mesId) {
        const turn = pending;
        if (!turn || turn.uncounted) return;
        const chat = ctx().chat ?? [];
        const message = chat[mesId];
        if (!message || message.is_user) return;
        let sent = turn.sent;
        if (turn.type === 'continue') {
            const before = message.extra?.[SENT_FIELD] ?? [];
            sent = [...new Map([...before, ...sent].map(x => [`${x.world}.${x.uid}`, x])).values()];
        }
        writeSent(message, sent);
        if (!turn.working || !active()) {
            pending = null;
            // No snapshot for this reply. A new swipe starts as a copy of the one before it, snapshot and all, which
            // would make this reply look covered (review finding 13): take it off so catch-up sees the gap.
            // A continue keeps its own: it is still the reply the snapshot was written for, only longer.
            if (turn.type !== 'continue') dropSnapshot(message);
            onChange();
            return;
        }
        pending = null;
        let fired = turn.fired;
        if (turn.type === 'continue') fired = [...new Set([...(message.extra?.[FIELD]?.round ?? []), ...fired])];
        const next = advance(turn.working, { fired, victims: turn.victims }, model, chat.slice(0, mesId + 1), mesId);
        // A continue is one combined message for writes and Delay, but each request
        // has its own activation list. Legacy firing gates still count the union.
        const prior = turn.type === 'continue' && message.extra?.[FIELD];
        if (prior && model.logic.length) {
            const sentNow = new Set(turn.fired);
            for (const n of model.logic) {
                if (prior.lastAt?.[n.key] !== mesId) continue;
                next.fired[n.key] = prior.fired[n.key] + Number(sentNow.has(n.stKey));
                next.firstAt[n.key] = prior.firstAt[n.key];
                next.lastAt[n.key] = mesId;
            }
        }
        writeSnapshot(message, next);
        onChange();
    }

    function dropPending() { pending = null; }

    /** Writes a manual action onto the latest message and saves the chat (BUILD_SPEC 7). */
    async function editState(edit) {
        const chat = ctx().chat ?? [];
        if (!chat.length) return false;
        const { state } = baseState(chat, model, stateOptions(chat));
        const next = edit(state, chat.length);
        next.at = chat.length - 1;
        writeSnapshot(chat[chat.length - 1], next);
        await ctx().saveChat();
        onChange();
        return true;
    }

    function poolInfo() {
        if (!active() || !model.pools?.length) return [];
        const chat = ctx().chat ?? [];
        return poolViews(model,stateForScan(chat,model,stateOptions(chat)));
    }

    function fieldInfo() {
        if (!active() || !model.writers.size) return [];
        const chat = ctx().chat ?? [];
        const state = stateForScan(chat,model,stateOptions(chat));
        return [...model.writers.values()].flatMap(t => t.slots.map(f => ({
            book:t.book, label:f.label, value:displayValue(fieldValue(state,f)),
            status:state.logic[f.entryKey].status,
        })));
    }

    let drawing = false;
    async function requestDraw(key) {
        const c = ctx(), chat = c.chat;
        if (!active() || pending || drawing || !chat?.length || gap()) return false;
        const state = stateForScan(chat, model, stateOptions(chat));
        if (!drawPool(state,model,key,chat)) return false;
        const message = chat.at(-1);
        const previous = message.extra?.[FIELD];
        const snapshot = baseState(chat,model,stateOptions(chat)).state;
        Object.assign(snapshot,{at:chat.length-1,logic:state.logic,opening:state.opening,fieldEvents:previous?.fieldEvents ?? state.fieldEvents});
        for (const n of model.logic) if (state.closed[n.key]) snapshot.closed[n.key] = state.closed[n.key];
        drawing = true;
        writeSnapshot(message,snapshot);
        try {
            await c.saveChat();
            return true;
        } catch (error) {
            if (message.extra?.[FIELD] === snapshot) {
                if (previous) writeSnapshot(message,previous);
                else dropSnapshot(message);
            }
            throw error;
        } finally {
            drawing = false;
            onChange();
        }
    }

    const reopenEntry = key => model.nodes.get(key)?.logic !== undefined ? Promise.resolve(false) : editState((state, now) => reopen(state, key, now));
    const pickEntryMask = (key, name) => model.nodes.get(key)?.logic !== undefined ? Promise.resolve(false) : editState(state => pickMask(state, key, name));
    /** Sets a tracker's value by hand, or clears it (no text), from the latest message on (TRACKERS 2.3). */
    const setSlotValue = (key, text) => editState((state, now) => setSlot(state, key, text, now - 1));

    /** Every tracker's value the next generation starts from: slot key → text. */
    function values() {
        const chat = ctx().chat ?? [];
        return slotValues(model, stateForScan(chat, model, stateOptions(chat)), chat);
    }

    /** An edit of the latest reply reads its trackers again (TRACKERS 2.4); older edits change nothing. */
    async function onMessageEdited(mesId) {
        if (!active() || (!model.slots?.size && !model.logic.length)) return;
        const chat = ctx().chat ?? [];
        const id = Number(mesId);
        const message = chat[id];
        if (id !== chat.length - 1 || !message || message.is_user) return;
        const snapshot = readState(message.extra?.[FIELD], { at: id, renamed: settings.renamed ?? {} });
        if (!snapshot) return;
        const before = chat.slice(0, id);
        const working = stateForScan(before, model, stateOptions(before));
        writeSnapshot(message, rereadReply(snapshot, working, model, chat, id));
        await ctx().saveChat();
        onChange();
    }

    /** Finds an entry by `book/id`, or by id alone when only one loaded book has it. */
    function findNode(ref) {
        if (model.nodes.has(ref)) return model.nodes.get(ref);
        const found = [...model.nodes.values()].filter(n => n.id === ref);
        return found.length === 1 ? found[0] : null;
    }

    /** Rebuilds the model from the books ST would load now (for a chat just opened, before any generation). */
    let selfLoading = false;
    /** A generation's read was handled while loadModel waited: what came back may have had entries removed. */
    let selfSpliced = false;
    async function loadModel() {
        let entries;
        selfLoading = true;
        selfSpliced = false;
        try { entries = await st.getSortedEntries(); } finally { selfLoading = false; }
        if (selfSpliced) return loaded; // already rebuilt from it in onEntriesLoaded
        if (Array.isArray(entries)) rebuild(entries);
        return entries ?? [];
    }

    /** Replies of the open chat that ran without WI Hero, when the loaded books have story logic; else null. */
    function gap() {
        const chat = ctx().chat ?? [];
        if (!model.nodes.size || !chat.length) return null;
        const g = findGap(chat);
        return g.skipped.length ? g : null;
    }

    /**
     * Resolves the open chat's gap (BUILD_SPEC 17.1) and saves the chat.
     * @param {'catchUp' | 'keep' | 'fresh'} how
     */
    async function fixGap(how, current = () => true) {
        gapProblem = null;
        const before = ctx();
        const chat = before.chat ?? [];
        const id = before.getCurrentChatId?.() ?? before.chatId;
        const last = chat.at(-1);
        const characterId = before.characterId, groupId = before.groupId;
        const entries = await loadModel();
        const after = ctx();
        if (!current() || after.chat !== chat || chat.at(-1) !== last
            || (after.getCurrentChatId?.() ?? after.chatId) !== id
            || after.characterId !== characterId || after.groupId !== groupId) return 0;
        const group = !!after.groupId;
        const activeChar = group ? null : after.characters?.[after.characterId] ?? null;
        const avatar = activeChar?.avatar ?? null;
        const filterHost = st.characterFilterModern === false ? 'legacy' : 'modern';
        const filterContextFor = (seen, j) => filterContextForTurn(after, chat, j, { avatar, group });
        let unresolved = null;
        const n = resolveGap(how, {
            chat, entries, model, options: stateOptions,
            globals: { ...st.globals(), parseRegexFromString: st.parseRegexFromString },
            filterContextFor, filterHost,
            onUnresolved: list => { unresolved = list[0] ?? null; },
        });
        if (unresolved) {
            const names = unresolved.entries.map(e => `"${e.title}"`).join(', ');
            const missing = [...new Set(unresolved.entries.flatMap(e => e.missing ?? []))];
            gapProblem = `Couldn't catch up safely: ${names} need${unresolved.entries.length === 1 ? 's' : ''} ${missingContextText(missing)}, `
                + `which can't be rebuilt for the skipped reply at message #${unresolved.index}. Nothing was changed; use Keep as is or Start from here.`;
        }
        if (n) await ctx().saveChat();
        onChange();
        return n;
    }

    /** What the panel shows: the state the next generation starts from. */
    function view() {
        if (!loaded.length && !model.nodes.size) return null;
        const chat = ctx().chat ?? [];
        const { index } = baseState(chat, model, stateOptions(chat));
        const state = stateForScan(chat, model, stateOptions(chat));
        // Every tracker's value, read once: each entry with a written mask needs them to pick its mask.
        const values = model.slots?.size ? slotValues(model, state, chat) : null;
        const rows = [...model.byStKey.values()].map(node => {
            const s = node.key ? entryStatus(node, state, chat, model, values) : { status: 'blocked', text: 'has a problem', mask: null };
            return {
                key: node.key, id: node.id, book: node.book, label: node.label,
                status: s.status, text: s.text + (s.mask ? ` · mask: ${s.mask}` : ''),
                fired: node.key ? state.fired[node.key] ?? 0 : 0,
                lastRound: state.round.includes(node.stKey),
            };
        });
        const runtimeIssues = model.logic.filter(n => state.logic[n.key].reason?.startsWith('unstable dependency')).map(n => ({
            key: n.key, stKey: n.stKey, book: n.book, id: n.id, label: n.label, message: state.logic[n.key].reason,
        }));
        return { rows, issues: runtimeIssues.length ? [...model.issues, ...runtimeIssues] : model.issues, enabled: settings.enabled, from: index, roundSize: state.round.length, gap: gap() };
    }

    return {
        onGenerationStarted, onAfterCommands, onEntriesLoaded, onScanDone, onWorldInfoActivated, onMessageReceived, dropPending,
        poolInfo, fieldInfo, requestDraw, reopenEntry, pickEntryMask, setSlotValue, values, onMessageEdited, stripPrompt, findNode, view, loadModel, gap, fixGap, active,
        gapProblem: () => gapProblem,
        get model() { return model; },
        get pending() { return pending; },
        get loaded() { return loaded; },
        state() { const chat = ctx().chat ?? []; return stateForScan(chat, model, stateOptions(chat)); },
    };
}
