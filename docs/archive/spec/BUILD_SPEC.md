# WI Hero — Build spec

The document the coding thread builds from. It sits on top of
[CONCEPTS](CONCEPTS.md), [LAYOUT](LAYOUT.md) and [VISUAL](VISUAL.md) (what the
product does, where things are, how it looks) and says **how** to build it, so
that building needs as few decisions as possible.

- Checked against SillyTavern **1.19.0** (`06bde939f`). Line numbers are in
  `public/scripts/world-info.js` unless noted.
- Where this page and the other docs disagree, this page wins. The changes it
  made (marked **[spec change]** and **[layout change]**) are already applied to
  CONCEPTS, LAYOUT, VISUAL and TECHNICAL_NOTES (section 14).
- The new visuals (greeting cards, chat state, the half-height inspector, mask
  chips, color vision modes) are drawn in
  sketch 7 (in the git history).
- Status: built. This page matches the code as of **0.47.1** (2026-11-22).
  Decisions D1–D32 are agreed with the owner: D1–D23 in planning, D24–D26 with
  N6, D27–D31 with the UI audit (#19–#22), D32 with delayed closing (#39).
  Greetings (D23, section 15) are active: greeting refs compile only for the
  open single-character chat's character, and Hero shows that character's
  greetings for editing.
- Trackers (text the model writes) have their own spec,
  [TRACKERS.md](../../TRACKERS.md), and the link engine has
  [LINK_ENGINE.md](LINK_ENGINE.md).
- Building followed N1–N6 (section 13); what came after is in
  [ROADMAP.md](../history/ROADMAP.md).

### Start here (for a coding thread)

1. Read section 1 (the decisions), then sections 2–7 (the engine).
2. Section 9 maps the code: which file holds what, and where the tests are.
3. Run the tests with `node --test`. The in-ST checks are in
   [e2e/](../../../e2e/README.md), against SillyTavern 1.19.0.
4. Keep the decisions as they are. If something here turns out impossible in
   ST, stop and ask the owner rather than choosing a different behavior.

Contents: [1 Decisions](#1-decisions) · [2 Data](#2-data-on-the-book) ·
[3 Model](#3-the-model) · [4 Story state](#4-story-state) ·
[5 Rows](#5-evaluating-a-row) · [6 One turn in ST](#6-one-turn-in-st) ·
[7 Manual actions](#7-manual-actions) · [8 Editor and canvas memory](#8-editor-and-canvas-memory) ·
[9 Code layout and tests](#9-code-layout-and-tests) · [10 Known limits](#10-known-limits) · [11 Snapshots](#11-snapshots-d21) ·
[12 Screens](#12-screens) · [13 Build order](#13-build-order) · [14 Docs to update](#14-docs-to-update) ·
[15 Greetings](#15-greetings-d23) ·
[17 Safety and the chat bubble](#17-safety-and-the-chat-bubble-n6)

---

## 1. Decisions

Agreed with the owner in the planning thread. User-visible, so they are not
to be changed while building.

| # | Decision |
|---|----------|
| D1 | **Locks open in the same reply.** A lock phrase in the message the user just sent opens its gate (or meets its close gate) for the reply to that message. A phrase in the character's reply can only count from the next message, since ST picks the lore before the reply exists. **[spec change]** to CONCEPTS 2.1: locks are the second exception to "from the next message". |
| D2 | **Opening is one step per message.** Anything opened by an entry firing opens from the next message. A chain can't run ahead of the chat (no spoilers). |
| D3 | **An entry closed this turn didn't happen.** It doesn't fire, opens nothing and closes nothing. Example: Tunnel closes Mill and Mill closes Bridge, all three mentioned: Mill is closed, Bridge stays open. Entries that close each other in a loop all close. Not configurable. |
| D4 | **The on/off switch is a pause.** An entry that is off injects nothing, glue included. Switching it changes no story state, and a hold carries on when it's turned back on. Its close gates and locks still follow the story while it's off, so it can come back closed. The switch belongs to the book, so rewinding the chat never touches it. |
| D5 | **Reopen restores the entry as it was just before it closed** (holding again if it was holding, waiting if it was waiting), and its close gate counts afresh from the Reopen. It rewinds like everything else. |
| D6 | **After a page reload WI Hero starts on Home** (normal mode), like ST starts on its main screen. Tabs are not restored. Closing WI Hero while ST stays open only hides it, so reopening returns to exactly where it was. |
| D7 | **Each book's canvas remembers how it was left**, across reloads: card positions, port sides, the mask layer shown on each card, and the camera (pan and zoom). |
| D8 | **Canvas placement.** A book with no pieces opens to an empty canvas; the user places entries by hand. A book with pieces gets its linked entries arranged automatically once, then every card stays put. A newly linked card goes in the nearest free spot beside the card it was linked from. Only Tidy rearranges, and Tidy has Undo. |
| D9 | **Layout is local.** Positions live in this ST install's extension settings, never in the book. A book exported or imported elsewhere gets the automatic arrangement there. |
| D10 | **Export is ST's file.** Exporting a book from WI Hero downloads the same JSON file ST would. Story logic travels with it (section 2); layout doesn't. |
| D11 | **Card-embedded books keep their story logic** (section 2). ST's own "import the embedded lorebook?" prompt is left alone: yes gives a normal book with working story logic, no means the book is never used. |
| D12 | **Links are always drawn in full**, however far they run across the canvas. No stubs or cut-off links (explored in the sketches and dropped: it trades one kind of clarity for another). Links are laid out by the link engine (`src/link-engine`, docs/archive/spec/LINK_ENGINE.md): smooth lines that go around cards, and can be shaped by hand. |
| D13 | **Preview runs the real engine** (the same `src/engine/` code as the chat) for every rule, never a separate rule checker, so it can't disagree with what happens in a chat. Only keyword matching is its own, since it doesn't run ST's scan. It follows D1: a lock phrase in the pretend reply shows as "from the next message". |
| D14 | **The inspector opens half height** with the card visible above it. Top: the first two lines of the entry's text (tap to open the entry). Then one plain sentence per piece, the same sentences as the entry page's Story logic; tapping one expands it for editing, one at a time. Tapping a port opens the inspector with that piece expanded. Help lines sit behind a small "?". Drag up for full height. **[layout change]** to LAYOUT "Inspector" (was: every piece expanded with its help line). |
| D15 | **Mask text is written on the entry page** through a row of chips above Content: "Main · ruined · rebuilt". A chip switches the text box to that version, with its own token count; a dot marks the version active in the open chat. The inspector's mask block has "Edit text", which opens the entry on that chip. **[layout change]** to LAYOUT "Entry page" (was: mask blocks stacked under Content). |
| D16 | **Mask text is stored in the book**, in `extensions.wihero.masks[].content`, so it travels with export and cards. Not as extra hidden ST entries. Accepted: ST's vector search only knows the main text. |
| D17 | **"Show chat state"** is a switch in ☰ (Canvas section), off by default. When on, cards show the open chat's state at its latest message: fired count, closed (dimmed and struck), holding (glue bar lit), waiting on the gate (hollow). |
| D18 | **Reopen lives in the inspector.** A closed entry's inspector starts with one line: "Closed in this chat by *Tunnel* · Reopen" (or "by a rule that no longer exists"). Shown only with a chat open in which the entry is closed. |
| D19 | **Problems** put a red "!" on the card and on the entry's row in normal mode. ☰ gets "Problems (n) ›", a sheet listing them; tapping one opens that entry's inspector. Warnings are listed there in yellow, without badges. Problems and warnings are counted apart wherever they are counted ("2 problems · 1 warning", "Warnings (1)"). |
| D20 | **Editing story logic mid-play is safe.** The chat's state is mostly history (what fired and when); after an edit, the next message is worked out with the new rules on the same history. Deleted entries' history is ignored. Closed stays closed even when the rule that closed it is removed; Reopen (D18) is the way back. |
| D21 | **Snapshots are manual.** A "Snapshot" button saves a named copy of the whole book; nothing is copied automatically except one "As imported" copy, kept the first time WI Hero opens or changes a book. Restore puts the book back (with Undo) and leaves the chat's story state alone. Saving stays automatic. Details in section 11. |
| D22 | **No color customizing.** No pickers and no documented overrides. WI Hero's own colors (pieces, strategies) are fixed; everything else follows the user's ST theme. The only choice is a **color vision mode** in ☰ Display: Standard · Red-green safe · Blue-yellow safe. Each mode is a second set of the same named colors (VISUAL.md 2), chosen so opens, closes, glue, masks and packs stay apart under that kind of color blindness, checked with a simulator. Shapes already back up the colors (closes are dashed with an arrow and bar), and stay as they are. Saved in the extension settings as `colorMode`. |
| D23 | **Greetings are active** (`GREETINGS` in `src/engine/model.js` is true). **Greetings are node points on the canvas.** A greeting card is not an entry and copies nothing: it stands for one greeting of a character and counts as fired from the chat's first message when the chat structurally opened with that greeting. Other entries use it like any entry (gates, close gates, mask rows), and it can carry Gates for and Closes for, so each greeting can start its own scenario. Named like ST: Greeting, Alt 1, Alt 2…; a nickname can replace the label while the canonical name stays secondary. **Only the open single-character chat's character's refs compile**, for every book, global, chat-linked or character-linked. With no chat, Hero starts with no greeting cards; the drawer uses one available linked character automatically or offers several as an editing-only choice. Cards appear only when placed or linked. Unlinking removes the source but keeps the rules. Runtime state is book-scoped (`<book>/@<avatar>:<n>`); old bare keys are inert. Greeting nicknames live in settings, never in the book. Group chats get no greeting UI or runtime behavior. Details in section 15. |
| D24 | **A chat that ran without WI Hero is caught up on request.** Replies with no snapshot after the last one that has one (WI Hero switched off, or not yet installed) leave the story behind. When WI Hero is switched on or the chat opens, it asks once: **Catch up** replays the skipped turns through the engine, oldest first, each starting from the one before, with Preview's keyword matching (ST doesn't save what it sent); **Keep as is** carries the old state on; **Start from here** starts the state again; **Not now** leaves the choice on the chat bubble and the panel. Details in section 17.1. |
| D25 | **WI Hero checks it still fits ST, and stands down when it doesn't.** It reads ST's version from `/version` and compares it with the versions it is tested on; any other version gets one plain line, "Versions drifted: … WI Hero is not recommended on it", and keeps working. A health check at load (every event, context member and ST internal the engine needs) and probes of the scan's arguments at runtime catch a missing thread; then the engine stands down and World Info runs as plain ST, with a line saying what is missing. ST internals are imported as namespaces, so a missing export can't stop the extension from loading. Details in section 17.2. |
| D26 | **A chat bubble shows what reached the model.** A book in a circle over the chat, with how many World Info entries were sent with the last reply (from WORLD_INFO_ACTIVATED, all books, also with the engine off). Tap it for their names (and mask). Stored per reply and swipe; on by default, with a "Chat bubble" switch in the extension settings. Details in section 17.3. |
| D27 | **One direction rule for links.** For Opens and Closes the first card picked is always the source, the one doing the verb: *Road* opens *Mill*, *Storm* closes *Mill*. Taps, chip drags, the loose end and hover handles all agree. The strip says it source first ("Road opens Mill · Mill waits for Road"), and an armed chip's banner asks for the source ("Tap the card that opens something"). **[layout change]** to LAYOUT "Piece bar" (was: with Opens the card tapped first waited). Glue keeps its own order: the card tapped is the rider. |
| D28 | **Import goes through ST.** WI Hero's Import (Home) calls ST's own `importWorldInfo`, so it takes the same files (ST's JSON, NovelAI JSON and PNG, Agnai, Risu), converts them the same way and asks the same question before replacing a book. WI Hero then opens the book. While WI Hero makes, copies, renames, deletes or imports a book, ST's book dropdown changes are not taken as the user picking a book (`library.busy()`). |
| D29 | **Nothing ST stores is hidden.** Every ST entry setting has a control on the entry page's Parameters; a value WI Hero has no control for is still named in the folded summary ("Also set: …"). The character filter is stored as ST stores it (`characterFilter: { isExclude, names, tags }`, names being character file names), and generation types as `triggers`. |
| D30 | **Moments are entries that are never sent.** A Moment (CONCEPTS 3.13) is stored as an entry flagged `moment: true`, with its phrases as `key`, empty content, `disable: true` and the title "Moment: *name*". The model gives it happen rows: each of its gate rows (or one empty row) plus a lock on its phrases, with its `by`. The engine checks them with the locks (D1): in `stateForScan` against the newest user message and reply, in `advance` against the new reply. When one is met it writes the Moment as fired at that message, once, so everything that reads fired entries (rows, Gates for, Closes for, Preview, rewind) works unchanged. `keepAtLoad` never keeps a Moment. Hidden from Normal mode and Hero's entry list; the panel has a Moments group. |
| D31 | **One Guide, reached from everywhere.** The pieces are explained in one data file (`src/ui/guide.js`, kept in step with CONCEPTS) and shown in a Guide tab (`guide-page.js`). Explain mode is navigation only, and recursive: ordinary controls carry explicit metadata in `src/ui/explain-meta.js` (a stable key, its sentence, whether following it is navigation and an optional Guide anchor), while canvas concepts keep the selector mapping and named `TIPS` in `explain.js`. One activation arms the canonical control and shows its tooltip; a second follows it only when navigation permits, through exactly one native click (or opens its Guide page for a concept). Blocked controls, switches, inputs, searches, selection, Tidy, clipboard and file actions, Preview input and every book edit stay blocked on every activation. Menus, sheets, drawers, Preview and inspector layers are entered without leaving explain mode; a layer change clears the old arm. A long press on a canvas concept opens the Guide; the inspector's "?", the strip's "?" and "+ Add logic" open the same anchors directly. |
| D32 | **Delayed closing.** An entry may name itself in its own close gate (still not in its gate). The item is compiled as Once's `self` item: it counts from the entry's first firing and never in the turn it fires, so `[["fog", {"wait": 3}]]` closes Fog three messages after it first fires. The inspector's close gate picker offers "This entry"; the canvas draws no self link and shows a `+N` badge instead. CONCEPTS 3.3. |
| D33 | **One name per relation, and the review polish** (2026-11-11, 0.43.0). User-facing text says Opens / Closes for the action and Waits for / Closes when for the reading; Gate, Gates for, Close gate and Closes for stay the stored fields' names, shown only in Data and the specs (CONCEPTS 3). The inspector puts a card's rules first and folds Who triggers, Once, Tracker and ST timing into one Settings row below them. The mode switch is one guarded door in ☰ on both sides (no desktop Normal mode button, no book menu row). Polish only: no new piece or stored field |
| D34 | **Canvas controls** (2026-11-11, 0.44.0). With a mouse, the right button only moves the view (so do the middle button and Space-drag) and the left one works on things: a drag on empty canvas or a line box-selects, P packs the selection, the card menu is the ⋯ after the hover handles (or the Menu key, Shift F10), and the canvas has no right-click menu. The wheel zooms by the size of the scroll, or pans (☰ › Canvas › Mouse wheel); a link let go on empty canvas or a double-click there opens Add to canvas here; a 24px magnet (32px for a finger) snaps a drop to a card. On phones two fingers pan and zoom at once and a two-finger tap undoes; the inspector leads with Edit text and Add note. Esc never closes WI Hero on desktop. Polish only: no new piece or stored field (LAYOUT "Canvas tab", "Canvas: mouse") |
| D35 | **Book and card housekeeping** (2026-11-13, 0.45.0). The tab row has no ×: WI Hero closes by ST's World Info button (or Esc in Normal mode). On desktop Hero the book picker sits in the entry list above its footer, and comes back to the tab row when the list is hidden or another tab is open. A book in the picker's list takes Rename, Duplicate and Delete by right-click (desktop) or long press (phone); + New book stays at its top. An entry row's menu has Delete (with Undo). Packs with the same bounds stack their name bands. Desktop cards show a slim strategy stripe instead of the six-dot grip. A Moment exists only on the canvas, so taking an unlinked one off deletes it, with Undo, and a book opened with Moments left off the canvas by older versions drops them. Polish only: no new piece or stored field (LAYOUT "Tab row", "Canvas tab", "Moment inspector") |

---

## 2. Data on the book

### 2.1 Where it lives

**[spec change]** Story logic is stored at **`entry.extensions.wihero`**, not
in a top-level `wihero` field (CONCEPTS 8 and TECHNICAL_NOTES 8 said top level).

Why: when ST embeds a book in a character card
(`convertWorldInfoToCharacterBook`, `src/endpoints/characters.js` 663) it
rebuilds every entry from ST's known fields plus `...entry.extensions`, and on
import (`convertCharacterBook`, 5617) it again keeps `extensions:
entry.extensions ?? {}`. A top-level field is dropped both ways; a key inside
`extensions` survives both ways. Plain book export and import copy the whole
file, so either place works there.

- Native entries may have no `extensions` object yet: create it when writing.
- Never replace `extensions`, only set or delete its `wihero` key, since other
  tools keep data there too.
- For books imported from a card, keep `originalData` in sync the way section 9
  of TECHNICAL_NOTES describes: also set `originalData.entries[i].extensions.wihero`.

### 2.2 Fields

As CONCEPTS 8, unchanged: `id`, `gate`, `gatesFor`, `closeGate`, `closesFor`,
`glue`, `switch`, `masks`, `packs`, `once`, `by`. A ref is an entry id, a pack
reading (`#town`, `#town:all`, `#town:2`), `{lock: [...], by?}` or `{wait: n, by?}`.

### 2.3 Reading older books

On load, normalize in this order, in memory only. The book is rewritten only
when it is next saved from WI Hero.

1. A top-level `entry.wihero` (the old build) is read as `extensions.wihero`;
   on the next save it is moved there and the top-level field deleted.
2. Old field names, as TECHNICAL_NOTES 12: `gates` → `gate` (with old
   `gateMode: 'any'` meaning one row per item, otherwise one row), `closes` →
   `closesFor`, `labels` → `packs`, `closeGates: true` → `closesFor` links to
   the gate's entries, old glue end conditions → `{mode: 'hold'}` plus close
   gate rows, masks' `gates`/`gateMode` → `gate` rows.
3. `folder` and `color` (old UI fields) move to the extension settings
   (section 8) on the next save.

### 2.4 Ids

- Entries refer to each other by `wihero.id`, never ST's `uid`, so renumbering
  on import or a move between books doesn't break links.
- An entry gets an id the first time it gets a piece: a slug of its title,
  made unique within the book (`mill`, `mill-2`).
- Duplicating an entry copies its id. That's caught as "two entries with the
  same id" (CONCEPTS 5), and WI Hero's own Duplicate gives the copy a fresh id.

---

## 3. The model

`buildModel(entries)` turns the books' entries into the structure every other
step reads. It is pure, built once per change of the books (on
`WORLDINFO_ENTRIES_LOADED` when the books changed, and in the editor).

### 3.1 Expansion

Everything is reduced to two kinds of rule per entry, so that evaluation has
one path:

- **Open rules** (`opens[id]`): the entry's own `gate` rows, and on top (AND)
  every Gates for that targets it, directly or through a pack it is in.
- **Close rules** (`closes[id]`): a list of rows. They come from
  - its own `closeGate` rows,
  - each Closes for that targets it (directly or through a pack): one row
    `[source]`,
  - each Switch it is a path of: one row `[otherPath]` per other path,
  - `once`: a row `[{self: true}]`, met once the entry has fired (it closes
    from the next message, D2).
- Each close row remembers where it came from (`{kind: 'closeGate' |
  'closesFor' | 'switch' | 'once', source}`) so Preview and the entry page can
  say why something closed.
- Masks get their own `opens` and `closes` from their `gate` and `closeGate`.
- Ride-along glue: `riders[host] = [ids]`.

### 3.2 Problems

Exactly CONCEPTS 5. An entry with a blocking problem never fires (it is
removed at load, section 6.3). A malformed mask is skipped, the entry keeps
its content. Warnings are listed, never block. Loops are found with a
depth-first search over gate edges, Gates for and pack membership (the old
`findCycles` does this).

---

## 4. Story state

### 4.1 Where

On every chat message that a counted generation produced, at
`message.extra.wihero`, and on the current `swipe_info[swipe_id].extra.wihero`
(TECHNICAL_NOTES 7). The state for a scan is the snapshot on the last message
that has one, or the initial state.

### 4.2 Shape (version 2)

```js
{
  v: 2,
  at: 14,                      // chat index this snapshot was written at
  fired:   { mill: 2 },        // times fired
  firstAt: { mill: 3 },        // chat index of the first firing
  lastAt:  { mill: 9 },        // chat index of the latest firing
  closed:  { road: { at: 9, by: 'closesFor:mill', wasHolding: false } },
  holding: { storm: { since: 7 } },
  latches: { 'gatehouse|g|<rowhash>|0': 12 },   // lock matched, at chat index
  baseline:{ storm: 20 },      // Reopen: close rules count from here (D5)
  masks:   { closed: { 'inn/night': 11 }, pick: { inn: 'night' } },
  round:   ['Book.12', 'Book.4'],  // world.uid keys that fired this turn, for the panel
  rolls:   { fork: { path: 'left', at: 6 } }   // dice switches: the path rolled, and when (CONCEPTS 3.5)
}
```

- **Row keys**: `<entry id>|g|<hash>` for gate rows, `|c|` for close rows,
  `|m:<mask name>|g` / `|m:<mask name>|c` for masks, where `<hash>` is ST's
  `getStringHash` of the row's canonical JSON. Editing a row changes its key,
  so its latches are forgotten and it starts over. That is intended.
- **Version 1 snapshots** (old build) are read as v2 with `firstAt` and
  `lastAt` set to the snapshot's own index for every fired entry, `glued`
  becoming `holding`, and no latches. Waits counted from those entries may run
  out a little late; nothing else changes.
- Chat indexes count every message in `chat`, so swipes and deletes line up
  with ST's own `mesId`.
- **Keys are per book.** Several books can be active in one chat, and ids are
  only unique within a book, so every key in the state is `<book>/<id>`
  (`Eldoria/mill`), greetings `<book>/@<char>:<n>`. Renaming a book records
  `renamed: { old: new }` in the extension settings, and `readState` maps old
  keys through it, so existing chats keep their state. A rename ends as soon
  as a book under the old name exists again (made, copied or imported in WI
  Hero, or seen in a scan however it was made): from then on the name is a
  new book with its own state. `round` holds ST keys (`book.uid`), so only the
  whole name before the last `.<uid>` is renamed.
- **Size.** A snapshot only lists entries that have fired, closed, held or
  latched, never every entry, and `round` holds only this turn. With a few
  hundred entries fired it stays a few KB per message. If chats grow too big,
  the later fix is storing only the changes from the previous snapshot; not
  needed now.

---

## 5. Evaluating a row

`rowMet(row, ctx)` where `ctx = { state, now, key, texts, baseline }`.

1. Split the row into **plain items** (entries and pack readings), **waits**
   and **locks**.
2. **Plain items** are met when:
   - entry `x`: `fired[x] > 0`, and for close rules after a Reopen, `lastAt[x] >= baseline`;
   - `#p`: any member met; `#p:all`: every member; `#p:n`: at least n members.
   Their **done time** is when the last of them became true: the entry's
   `firstAt` (or `lastAt` when `firstAt` is before the baseline); for packs the
   member time that satisfied the reading (the earliest, the latest, or the
   n-th earliest). A row with no plain items has done time 0, the start of the chat.
3. **Waits** run out when, counting from the plain items' done time, at least
   `n` messages have been added since (only user messages for `by: 'user'`,
   only replies for `by: 'char'`). Counted from `chat` directly, so it rewinds
   by itself. The wait's done time is the index of the message that ran it out.
4. **Locks** are armed once the plain items and waits of the row are met. An
   armed lock is met if its latch exists, or if one of its phrases is found
   now in `texts` (then the caller writes the latch). Phrases are matched as
   whole words, case-insensitive, against the side `by` says (both if unset).
   Several locks in one row latch independently; the row needs all of them.
5. The row is met when all its parts are. A gate opens when any row is met; a
   close rule closes when any row is met.

`texts` is what a lock may see at that moment (section 6): the newest user
message and the newest reply in the chat.

---

## 6. One turn in ST

ST events in the order they happen during one chat generation. Every step is
idempotent, since ST may scan more than once per generation (dry runs, token
counting, the extra pass below).

### 6.1 `GENERATION_STARTED (type, options, dryRun)`

Remember whether this generation **counts**: `normal`, `swipe`,
`regenerate`, `continue`, and not a dry run (TECHNICAL_NOTES 6). Rules still
**apply** to every generation, counted or not, so a summary never sees
spoilers.

### 6.2 Before the scan: `stateForScan(chat)`

A pure function of the chat, recomputed whenever needed (cheap):

1. Take the last snapshot (4.1), or the initial state.
2. Latch every lock that is armed and whose phrase is in the newest user
   message or the newest reply (**D1**: the user's just-sent message counts now).
3. Apply close rules whose rows are now met (locks just latched, waits that
   ran out): those entries are **closed before the scan**, and their holds end.
4. Return the working state. It is saved in the pending turn (6.7) so the
   latches and closes made here end up in the snapshot.

In `GENERATION_AFTER_COMMANDS`, also call `getSortedEntries()` and emit
`WORLDINFO_FORCE_ACTIVATE` with the processed copies of every entry that is
**holding**, not closed, not off and without a blocking problem (TECHNICAL_NOTES 3).

### 6.3 `WORLDINFO_ENTRIES_LOADED`: remove what may not fire

Only ever **remove** entries (`splice`), never edit them, because of ST's hashes
(TECHNICAL_NOTES 1–2). Remove an entry when, in the working state:

- it has a blocking problem, or
- it is closed, or
- its open rules aren't met (gate not open, a Gates for source not fired),
- **unless** ST is about to hold it by sticky (`timers.js` from the old build):
  a running sticky finishes.

Ride-along entries whose own gate is open are **kept** here even though they
may only fire with their host: the filter happens after the scan, and keeping
them gives the processed copy needed to force them in.

WI Hero's own read of the books (`loadModel`: a chat opened, the Enabled
switch, catch-up) goes through the same event and must keep every entry, so
it is skipped then. A generation's read can land while that read waits (a
Quick Reply on chat load, a quick send), and the two can't be told apart: with
a generation pending the event is handled as usual, and `loadModel` takes the
books from the unfiltered list kept in the handler.

### 6.4 `WORLDINFO_SCAN_DONE`: settle the turn

Runs after every scan loop. `args.activated.entries` is the Map of everything
activated so far (TECHNICAL_NOTES 4). Work out the whole turn again each time
from that Map, in this order:

1. **Switch ties.** For each switch, of its paths in the Map only the first in
   switch order stays; the others are victims (dropped and closed).
2. **Who triggers.** For an entry with `by`, keep it only if at least one of
   its primary keywords is found, within its scan depth, in messages from the
   allowed side (case and whole-word settings as the entry's, regex keys with
   ST's exported `parseRegexFromString`). Entries in by sticky, by glue or as
   Permanent are exempt. Entries that only matched through recursion are
   dropped. This is a filter on ST's own match, so ST still does the real
   matching.
3. **Closing (D3).** Let T be the entries left. Decide which of them are
   victims:
   - An entry is **safe** once every close rule that could close it this turn
     is impossible: a row that isn't met even counting every undecided entry
     in T as fired, or whose this-turn items include a victim.
   - An entry is a **victim** once one of its close rows is met using only
     entries that fired before (`state.fired`) and safe entries of T.
   - Repeat until nothing changes. Entries still undecided are in a loop:
     they are all victims.
   - Example: T = {Tunnel, Mill, Bridge}. Tunnel has no close rule: safe.
     Mill's row `[Tunnel]` is met by a safe entry: victim. Bridge's only row
     `[Mill]` now includes a victim: safe. Bridge stays.
   - Victims are deleted from the Map, unless held by sticky (they are closed
     but finish their sticky). Glued victims are dropped too.
   - Entries **not** in T whose close rows are met by safe entries are closed
     as well (recorded, nothing to drop).
4. **Ride-along.** For each safe host, each rider that may fire (not closed,
   own gate open, not off) and isn't in the Map: emit
   `WORLDINFO_FORCE_ACTIVATE` with the rider's copy from `args.sortedEntries`,
   and if `args.state.next` is `scan_state.NONE`, set it to
   `scan_state.MIN_ACTIVATIONS` (3) so ST runs one more pass. That pass doesn't
   read the recursion buffer (line 323) or activate delayed-recursion entries
   (4860), so it only adds the riders, and ST's own cooldown, delay,
   probability and budget still apply to them. A rider in the Map whose host
   isn't a safe member of T is dropped (it may only fire with its host).
5. **Masks.** For each activated entry with masks, set `entry.content` on the
   Map's copy to the chosen text (CONCEPTS 3.7): a hand pick wins, else the
   last mask whose open rules are met and that isn't closed (counting masks
   closed in step 3's way by safe entries this turn), else main. Never write
   to the book; the copies are ST's clones (TECHNICAL_NOTES 4).
   ST substitutes macros (`{{char}}`, `{{user}}`…) in the content before this
   event (line 5058), so run mask text through `substituteParams` from
   `getContext()` when swapping it in. ST's regex scripts run later (5204) and
   apply to mask text by themselves.
6. Store the victims, closes, rides and mask choices in the pending turn.

### 6.5 `WORLD_INFO_ACTIVATED`

The final Map, after budget. If the generation counts, store the fired keys in
the pending turn. Dropped entries are not in it, so they don't count as fired.

### 6.6 `MESSAGE_RECEIVED (mesId, type)`: write the snapshot

`advance(working, pending, model, chat)`:

1. Fired entries: increase `fired`, set `firstAt` if unset, set `lastAt`.
2. Closes recorded in 6.4 go into `closed` (`by` says why, `wasHolding` set).
3. New holds: a fired entry with `{mode: 'hold'}` that isn't closed starts
   holding.
4. Latch locks that are now armed and whose phrase is in the **new reply**
   (they act from the next message, D1).
5. Close rules met now (Once after a first firing, close rows met by this
   turn's fires or the new latches) close their entries from the next message.
   Closing ends a hold (CONCEPTS 2.2 rule 3) and records `wasHolding`.
6. Masks whose close rows are met are closed the same way.
7. Write the snapshot on `chat[mesId].extra.wihero` and on the current
   `swipe_info` entry.

**Continue** lands on the same message: start again from the state before
that message, with the fired set being the union of what fired in the first
generation and in the continue. **Swipe** and **regenerate** start from the
state before the replaced reply, automatically, because that's the last
snapshot. A generation that ends without a message (`GENERATION_ENDED` with
nothing received, a stop, an error) drops the pending turn.

A reply WI Hero writes no snapshot for (the engine off or stood down, or no
working state) has any snapshot on it removed, except on a continue: ST starts
a new swipe as a copy of the current one's `extra`, which would otherwise
carry the old swipe's snapshot and hide the reply from catch-up (17.1).

### 6.7 The pending turn

One object per generation, created in 6.1, filled by 6.2–6.5, written in 6.6,
dropped on chat change or an aborted generation. Dry runs and uncounted
generations never create one; they still use `stateForScan`.

---

## 7. Manual actions

Written onto the **latest message** in the chat (creating its snapshot from
the current state if it has none), so they rewind like everything else.

- **Reopen (D5)**: delete `closed[id]`; if `wasHolding`, put it back in
  `holding`; set `baseline[id]` to the current chat length, so close rules
  only count fires and latches from now on.
- **Pick a mask**: `/wihero-mask entry=<id> <name>` sets `masks.pick[id]`;
  without a name it deletes it.
- **On/off switch (D4)**: ST's own `disable` field on the entry. The switch
  writes no state; the engine doesn't read `disable`, so close rules and locks
  are evaluated as for any entry. A disabled entry is skipped by ST before
  external activation (4800–4890), so a hold pauses by itself.

---

## 8. Editor and canvas memory

### 8.1 The editor overlay (D6)

- WI Hero is one element on `document.body`. It follows ST's World Info
  drawer (`#WorldInfo`) instead of taking over its button: a `MutationObserver`
  on the drawer's class shows WI Hero while the drawer has `openDrawer`, with
  the drawer hidden under it (`.wihero-under`), and hides it when the drawer
  closes. So every way ST opens the drawer opens WI Hero (the button, a card's
  lorebook just imported, the character's, chat's and persona's lorebook
  buttons), on the book ST picked in `#world_editor_select`, and ST keeps
  lighting the button and closing its top bar drawers in step.
- WI Hero closing itself (Back, Escape) clicks ST's own button, so the drawer
  closes with it.
- ST closes open drawers on any `touchstart` or `mousedown` outside them.
  Presses inside WI Hero stop there, so touching it doesn't close it.
- On screens without hover, a closed top bar button no longer stays lit after a
  tap (`@media (hover: none)`; ST's own classes still decide which one is lit).
- Closing **hides** it (`display: none`), keeping all its DOM and in-memory
  state: tabs, scroll positions, open sheets closed.
- Nothing about the open tabs is saved. On a page reload it starts on Home.

### 8.2 What is saved, and where

All in `extension_settings.wihero`, saved with ST's `saveSettingsDebounced`:

```js
{
  enabled: true,                     // the panel's Enabled switch (engine on)
  bubble: true,                      // the chat bubble (17.3)
  bubblePos: { side: 'left', up: 0 }, // where the bubble was dragged
  openInHero: false,                 // "Open books in Hero mode"
  contentFont: 'serif',
  colorMode: 'standard',            // D22: 'standard' | 'red-green' | 'blue-yellow'
  markClashes: true,                 // ☰ Display, Mark keyword clashes (unset counts as on)
  sortBy: 'order',                   // Sort by: 'order' (List order, displayIndex) | 'prompt' (the Order parameter) | 'az' | 'size' (Largest first, rough tokens) | 'keys' | 'perm' | 'vec'
  renamed: { 'Old name': 'New name' },  // book renames, for chat state (4.2)
  desk: { },                         // desktop: column widths, Home view, widened
  bookFolders: { 'Fantasy': ['Eldoria', 'Tavern'] },
  books: {
    'Eldoria': {
      defaults: { ... },             // New entry defaults
      folders: { 'id:mill': 'Places/Town' },
      canvas: {
        camera: { x: 0, y: 0, zoom: 1 },
        cards: { 'id:mill': { x: 120, y: 80, ports: { gate: 'left', close: 'top' }, layer: 'night' } },
                                     // a card also keeps the shapes of the links it starts (LINK_ENGINE.md)
        placed: true                 // the one-time arrangement (D8) has run
      }
    }
  }
}
```

- Cards are keyed `id:<wihero id>`, or `uid:<n>` for an entry that has no id
  yet (renamed to `id:` when it gets one).
- **Renaming a book** moves its key. **Deleting a book** removes it.
  **Duplicating** copies it.
- The camera is saved when panning or zooming stops (debounced).
- Nothing here is in the book, so arranging never changes an entry's hash or
  ST's timers.

### 8.3 Placement (D8)

- **First open in Hero mode**, when `placed` is false: if the book has pieces,
  run the automatic layout on the linked entries (the old `layout.js`: break
  loops by depth-first search, rank by longest path, four barycentre sweeps,
  stack each column), save every position, set `placed`. If it has no pieces,
  just set `placed`. Phone first, the canvas grows down: a layer wider than
  two cards wraps onto more rows.
- **A newly linked entry** that has no position: put it at the nearest free
  spot beside the card it was linked with (scan outward on a grid of
  card-sized cells). A card that card leads to goes below it first (then
  right, left, above); a card that leads to it goes above it first. A lone
  card goes in the middle of the view, or below it when that is taken.
- **Pack frames** are drawn for every pack a rule reads or targets (all its
  members are pulled onto the canvas) and for every pack with at least one
  member on the canvas (`withFrames` in `canvas-graph.js`; the others stay
  off). Layout, placement and routing treat both kinds the same.
- **Phones fit the width** on first open, never below 80% zoom, from the top
  of the canvas. Fit zooms out until every card shows.
- **Tidy**: rerun the layout on everything on the canvas, keep the old
  positions for Undo.
- **Link routing** around cards is the link engine (docs/archive/spec/LINK_ENGINE.md):
  smooth curves, lanes apart, and hand shaping in a line's strip.

---

## 9. Code layout and tests

### 9.1 Starting point

*How N1 started; kept for history.* Restore the old build from git history (`git checkout 02adbda~1 -- src test
index.js manifest.json package.json`) and change it, rather than starting over
or using glue-v1, which is older. Keep `timers.js`, `chat-state.js`,
`generation.js`, the save path in `editor.js` and `entry-model.js`, and
`layout.js`. Replace `engine.js`.

### 9.2 Engine files (pure, no ST imports)

| File | Holds |
|------|-------|
| `src/engine/model.js` | `normalize` (2.3), `buildModel` (3), problems and warnings, `isMoment` |
| `src/engine/dead.js` | `deadBranches`: the dead branch report, from the model and the book alone (CONCEPTS 5) |
| `src/engine/rows.js` | `rowMet`, done times, lock matching (5) |
| `src/engine/state.js` | v2 shape, `readState` (with v1), `initialState` |
| `src/engine/turn.js` | `stateForScan`, `mayFire`, `keepAtLoad`, `settleScan` (6.4 steps 1, 3, 4, 5 as data in, decisions out), `advance`, `entryStatus`; Moments happen here (`happenMoments`, D30), dice switches roll (`rollDice`), and tracker values are read |
| `src/engine/written.js` | Trackers: written slots, the book's syntax compiled, lines read from messages (TRACKERS.md) |
| `src/engine/manual.js` | `reopen`, `pickMask` |
| `src/engine/util.js` | ST's string hash, slugs and ids, phrase and regex matching |

### 9.2a The ST side

| File | Holds |
|------|-------|
| `index.js` | Startup: settings, the health check (17.2), the hooks, the editor, following ST's World Info drawer (TECHNICAL_NOTES 13) |
| `src/st-hooks.js` | One turn in ST (6): reads ST's events, calls the engine, applies its decisions to ST's arrays and Map |
| `src/st.js` | The only module importing ST internals that `getContext()` doesn't expose, as namespaces (D25) |
| `src/chat-state.js` | Snapshots on messages and swipes (4.1) |
| `src/generation.js` | Which generations move the story (6.1) |
| `src/timers.js` | ST's sticky, read so gating never cuts it short (TECHNICAL_NOTES 2a) |
| `src/book.js` | Writing story logic onto entries (2) |
| `src/catch-up.js`, `src/compat.js`, `src/bubble.js` | Catch-up (17.1), compatibility and health (17.2), the chat bubble (17.3) |
| `src/show-in-chat.js` | Hiding a tracker's lines in the chat on screen (TRACKERS 4) |
| `src/panel.js` | The small panel in ST's Extensions drawer: the Enabled and Chat bubble switches, notices, and a status table from N1 testing |
| `src/settings.js` | The extension settings object |

### 9.2b The editor (`src/ui/`)

| File | Holds |
|------|-------|
| `app.js`, `app.css` | The editor overlay (8.1): its state, render, navigation, open and close, creating and deleting; it wires the modules below together, each built from an explicit context object as `desk.js` is (split in 0.28–0.33, review 2026-11-09 finding 11) |
| `desk.js` | Normal mode on desktop (LAYOUT "Desktop: normal mode") |
| `entry-page.js` | The entry page, with every ST setting (D29) |
| `canvas-graph.js`, `canvas.js` | The canvas as data (layout, placement, port sides, pack frames) and on screen |
| `canvas-input.js`, `canvas-mouse.js`, `canvas-touch.js` | The canvas's input: the shared core, then a mouse's and a finger's rules |
| `../link-engine/` | The link engine that draws every link (LINK_ENGINE.md) |
| `tracker-ui.js` | The Tracker piece, a value with Edit and Clear, the syntax builder (TRACKERS.md) |
| `piecebar.js`, `links.js` | The piece bar and the links it writes (D27) |
| `inspector.js`, `pieces.js` | The inspector and the piece editing behind it, including Moments |
| `logic-text.js` | The plain sentences for each rule |
| `preview.js`, `preview-page.js` | Preview on the real engine (D13) and its tab |
| `guide.js`, `guide-page.js` | The Guide's text and its tab (D31) |
| `preview-view.js` | Hero mode's Preview tab: where it starts from (15.5) and running it (N5) |
| `hero-panel.js` | Hero mode's entry panel: every entry, greetings and Moments, placing by dot or drag |
| `hero-shell.js` | Hero mode's shell: the book it shows, its tab row and entry tabs, Back, drawing the canvas (kept between draws when unchanged) with what sits around it. Owns the mounted canvas |
| `hero-desk.js` | Hero mode on desktop: the three columns, the canvas's mouse and keys, Back |
| `normal.js` | Normal mode's views on phones: Home, the book page with its bottom bar and selection, search, the entry page |
| `hero-inspector.js` | Hero mode's inspector wiring (N4): opening a card's inspector, closed reasons, Take off canvas, Show on canvas |
| `hero-bar.js` | The piece bar's wiring (`piecebar.js` is the bar itself): edits checked on a copy, canvas taps seen by the bar, new entries and Moments, the place picker |
| `menus.js` | The ☰ menu and the book and entry menus, with their sheets: snapshots, folders, links, problems, keyword clashes, dead branches (and the canvas's checks chip counts), colors, World Info settings |
| `explain.js` | Explain mode and the Guide tab in Hero mode: the capture-phase first/second activation state machine, canvas concept tooltips (`explainAnchor`, `explainTip`, `TIPS`), opening the Guide (D31) |
| `explain-meta.js` | Explain mode's explicit catalogue and metadata: `explainNode`, `blockRegion`, canonical-target resolution, descriptors and the activation contract (D31) |
| `st-books.js` | WI Hero's way into ST's books: working copies, saving, create, rename, import (D28), export, global |
| `snapshots.js` | Snapshots (11) |
| `history.js` | The undo history: per book, over its entries and its WI Hero settings (not the camera), by comparing with a last seen copy; outside saves start it over |
| `clashes.js` | `keywordClashes`: key words that fire two or more entries (CONCEPTS 5) |
| `data.js`, `dom.js`, `html.js`, `icons.js` | Helpers over book data and settings, sheets and toasts, safe markup, the icon set |

### 9.3 Tests (`node:test`)

`.github/workflows/test.yml` runs `node --test` on every push to main and every
PR (Node 22). Each rule gets a test, using the sample book where possible:

- Gate rows: AND inside, OR between; pack readings any/all/n; Gates for adds
  AND; Gates for through a pack.
- Locks: not armed before the rest of the row; armed lock latches; latch
  survives later messages; user-message lock opens the same turn (D1);
  reply lock opens next turn; `by` on a lock.
- Waits: counted from the row's done time; alone from the chat start; `by`
  counts one side; wait then lock.
- Closing: close gate; Closes for; switch; Once from the next message;
  delayed closing (own entry in the close gate, with a wait);
  closing beats opening; D3 chain (Bridge stays open); D3 loop (both close);
  closed stays closed; sticky still finishes; glue ends on any close.
- Glue: hold starts on first firing and stays; hold ends via close gate;
  rider fires only with its host; rider stops when its host closes; rider
  dropped when its host is a victim.
- Masks: last open mask wins; mask close gate; hand pick wins; mask without a
  gate only by hand; malformed mask skipped.
- Who triggers: kept only for the allowed side; recursion-only match dropped.
- State: rewind on swipe and delete; continue unions; v1 snapshot reads; row
  edit forgets its latch.
- Greetings: fires at index 0 for the opening swipe only, for every book that
  compiled a ref (`<book>/@<avatar>:<n>`); swiping the greeting before the first
  reply switches the scenario; a fingerprint mismatch blocks it; Gates for
  through a pack reaches a member added later; other avatars' refs are omitted,
  including from close and mask rows and pack-aimed rules; old bare keys stay
  inert and a book rename migrates the scoped keys.
- Manual: Reopen restores holding and resets the close baseline (D5); on/off
  leaves state alone, and an off entry's close gate still closes it (D4).
- Data: top-level `wihero` and old field names normalize (2.3); a book run
  through `convertWorldInfoToCharacterBook` and `convertCharacterBook` keeps
  `extensions.wihero` (copy the two functions into a test fixture).

- Moments: same-reply and next-message timing, who says it, its own gate,
  swipe rewind, problems and warnings, Preview (`test/moments.test.js`).

- Trackers: reading lines and blocks, values in the state, rewind, the
  instruction and stripping (`test/trackers.test.js`).

The tests live in `test/`, one file per area (`engine`, `moments`, `trackers`,
`greetings`, `timers`, `chat-state`, `generation`, `st-hooks`, `compat`, `st-drift`,
`preview`, `pieces`, `links`, `canvas`, `link-engine`, `book`, `st-books`,
`snapshots`, `history`, `explain`, `html`, `cheap`, `sample`, `ui`); `test/sim.js` plays
turns and `test/fixtures/card-book.js` holds ST's card conversion. The in-ST
and browser checks are in `e2e/` ([e2e/README.md](../../../e2e/README.md)).

---

## 10. Known limits

Accepted for now, listed so nobody rediscovers them:

- A dropped entry's text was already added to the recursion buffer in its
  loop, so it can still trigger other entries by recursion (TECHNICAL_NOTES 4).
- Masked text doesn't drive recursion; the base text does.
- If ST's "max recursion steps" is reached, the extra pass for riders doesn't
  run and the rider misses that turn.
- Who triggers checks primary keywords only; secondary keyword logic is
  ST's, applied before. Only chat messages count: an entry with `by` that ST
  matched through recursion or an extra scan source (character card, persona,
  scenario) is dropped. The Guide says so on its Who triggers page.
- A book renamed in ST's own editor ("More settings ›") isn't recorded in
  `renamed`, so chats lose that book's story state. Rename books in WI Hero;
  the README says so.
- The budget is measured on base content, not on mask text.
- Preview (N5) finds keyword matches itself, since it doesn't run ST's scan
  (the rules are the real engine's, D13). Small differences from ST's own
  matching are possible there: regex keys, secondary keys and scan depth are
  approximated.

---

## 11. Snapshots (D21)

### 11.1 Where

- In the book's menus: normal mode's book page name ▾ and book ⋯, and Hero
  mode's ☰ (Book section): **Snapshots ›**.
- The Snapshots sheet: **Take snapshot** (asks for a name, prefilled with the
  date and time), then the list, newest first, with "As imported" pinned at the
  bottom. Each row: name, date, entry count; tap for **Restore** · Rename ·
  Delete. "As imported" can be restored but not renamed; it can be deleted.

### 11.2 Storage

- Each snapshot is the book's full JSON, written with ST's
  `POST /api/files/upload` (`{ name, data: base64 }`, `src/endpoints/files.js`
  28) into the user's `files` folder, named
  `wihero-snap-<book slug>-<timestamp>.json`. Read back with `fetch` on the
  returned path; removed with `POST /api/files/delete` (`{ path }`).
- ST has no listing endpoint for that folder, so the index lives in
  `extension_settings.wihero.books[book].snapshots`:
  `[{ name, at, entries, path, imported? }]`. Renaming or deleting a book
  carries or deletes its snapshots.
- **As imported**: taken the first time WI Hero opens or changes a book it has no
  record of (a new import, a card's embedded book, or any existing book on the first
  run of WI Hero). One per book. The book counts as seen (`books[book].seen`)
  only once the copy is uploaded: a failed upload shows a toast (once per book
  and session) and is tried again when the book is next opened or changed, a
  minute on at the earliest.

### 11.2a Saving a book

- WI Hero edits a working copy of each book and saves it 350 ms after the last
  change (5 s after a failed save, three tries). A book whose save failed for
  good shows **Not saved** on its Home tile or row and its tab until a save
  works; the next change, or any flush, tries again.
- Pending saves are flushed when the editor closes and when the page is
  hidden (`pagehide`, `visibilitychange`), best effort.
- **Outside saves** (ST's editor, STscript, another extension) with no WI Hero
  save waiting drop the working copy, so the next read is fresh. With one
  waiting, the outside save is merged into the working copy against the book
  as WI Hero last loaded or saved it: every entry WI Hero hasn't changed takes
  the outside version (added and deleted entries too); an entry changed on
  both sides keeps WI Hero's, and a toast says how many did. An outside save
  also starts that book's undo history over (`history.js`), so Undo never
  writes over it.

### 11.3 Restore

- Load the snapshot, then save it over the book through the usual save path
  (TECHNICAL_NOTES 9: `saveWorldInfo(name, data, true)` → `reloadWorldInfoEditor`).
  Keep the replaced book in memory for the Undo toast.
- The chat's story state is not touched (D20): the next message is worked out
  with the restored rules on the same history.
- Canvas positions are left as they are; cards of entries that don't exist
  in the restored book are dropped, new ones are placed as in 8.3.

---

## 12. Screens

LAYOUT.md is the map and stays it; VISUAL.md sets the look. *How N2–N5
started, kept for history:* the demo (`demo/wihero-demo.html`, in the git
history) was the reference for anything drawn (ports, AND/OR pills and lock
tags, mask stacks, pack frames, the Preview highlights); its rule checker was
not reused (D13), and its grid router was later replaced by the link engine.

Changes and additions to LAYOUT, on top of what it says (all applied to
LAYOUT since):

| Where | Change |
|-------|--------|
| Inspector | D14: half height, entry text preview on top, one sentence per piece, expand one at a time, help behind "?". The first line of a closed entry is the Reopen line (D18). |
| Inspector, Masks block | Each mask gets "Edit text", which opens the entry on that mask's chip (D15). |
| Entry page, Content | D15: chips "Main · *mask* · …" above Content (Hero mode only, as now); one text box; token count per version; a dot on the version active in the open chat. Replaces the stacked mask blocks. |
| Entry page, Story logic | A closed entry adds "Closed in this chat by *X*" with Reopen, as in the inspector. |
| ☰ Display, both modes | "Colors": Standard · Red-green safe · Blue-yellow safe (D22). |
| ☰, Hero mode | Canvas section: "Show chat state" switch (D17). Book section: "Problems (n) ›" (D19) and "Snapshots ›" (section 11). |
| ☰ / book menus, normal mode | Book page name ▾ and book ⋯: "Snapshots ›". The Problems row shows on the book page's ☰ when the book has problems. |
| Cards | Red "!" badge for a blocking problem (D19). With chat state on: fired count, closed dimmed and struck, glue bar lit while holding, hollow while waiting (D17). |
| Normal mode rows | Red "!" after the name for an entry with a blocking problem. |
| Preview | A lock phrase in the pretend reply reads "opens the lock from the next message" (D1). |
| Canvas, first open | D8: arrange once, or the empty-canvas line when the book has no pieces. |

Everything else (tabs, ☰ structure, sheets and Undo toasts, Home, book page,
selection, entry panel, Back order, Preview layout) is built as LAYOUT says.

---

## 13. Build order

*All done; kept for history.* The build steps, each ending with something
testable.

| Step | Contents | Done when |
|------|----------|-----------|
| **N1 Engine** | Sections 2–7 and 10: `extensions.wihero`, normalizing old books, the model, state v2, rows, the turn in ST, manual actions. No new UI; the old panel can show state for testing. | The tests in 9.3 pass, an old-build book loads with the same behavior, and in ST a chain advances, a swipe rewinds it, a rider rides, a lock opens in the same reply, and a card round trip keeps the logic. |
| **N2 Shell and normal mode** | LAYOUT's shared parts and normal mode, the color vision modes (D22), D6 (hide, start on Home), section 8.2 settings, Snapshots (11), problem badges on rows. | A snapshot can be taken and restored with Undo. |
| **N3 Canvas** | Canvas drawing lifted from the demo, 8.3 placement, D7 memory, D17 chat state, problem badges. | Camera and mask layers survive a reload, and chat state matches the open chat. |
| **N4 Inspector** | D14, D15 (entry page chips), D18 Reopen, D19 Problems sheet, target picker, Story moves on, greeting cards and their inspector (15.4). Greeting refs in the engine (15.1–15.3) go in N1. | Reopen works and rewinds, and mask text is edited through the chips. |
| **N5 Preview** | LAYOUT's Preview on the real engine (D13). | Preview and a real chat agree on the sample book. |
| **N6 Safety and the bubble** | Section 17: catch-up (D24), compatibility and health (D25), the chat bubble (D26). | Replies written with WI Hero off are caught up oldest first and land where always-on play would; an untested ST version is named; a missing thread stands the engine down to plain World Info; the bubble counts and names what reached the prompt. |

After N6 came the phone rounds, the piece bar, the desktop layout, the UI
audit's four phases (D27–D31) and everything since. [ROADMAP.md](../history/ROADMAP.md)
lists them with their PRs.

---

## 14. Docs updated

*Applied together with this page before N1; kept for history.* So the repo
didn't contradict it:

- **CONCEPTS.md**: 2.1 (locks in the user's message count in the same reply,
  D1); 2.2 (an entry closed this turn didn't happen, D3; the on/off switch is a
  pause, D4); 6 (Reopen restores holding and restarts the close gate, D5;
  editing mid-play, D20); 8 (`extensions.wihero`, mask text in the book,
  snapshots); a new section for greetings (D23); 9 (Reopen and the problem list are decided: D18, D19; the canvas
  state filter is D17).
- **LAYOUT.md**: Inspector (D14), Entry page (D15, Reopen line), ☰ menu rows,
  cards, and the list of what the demo left out (since removed with the demo).
- **TECHNICAL_NOTES.md**: section 8 (where config lives, with the card
  round trip), 12 (point here for the turn order), add the scan-loop extra
  pass for riders and the macro substitution for masks.
- **VISUAL.md**: 6 (the two color vision sets next to the standard piece and
  strategy colors, D22).
- **ROADMAP.md**: N1–N5 point to this page.
- **README.md**: points to this page as the place to start building.

---

## 15. Greetings (D23)

Greetings are active (CONCEPTS 3.12, COOL_FEATURES 2.6 "Greetings"). This
section is how they work. The product design is in
[GREETINGS_DESIGN.md](../greetings/GREETINGS_DESIGN.md); implementation boundaries are in
[GREETINGS_IMPLEMENTATION.md](../greetings/GREETINGS_IMPLEMENTATION.md).

### 15.1 What a greeting is

- In ST a chat's first message is the character's greeting, and the alternate
  greetings are that message's swipes (`chat[0].swipes`, `swipe_id` 0 is the
  main greeting). A greeting card stands for one of them.
- It is a **ref**, not an entry: nothing is added to the book or the card,
  nothing is copied, nothing is sent to the model. It has no keywords, never
  injects, and never fires again after the start.
- The opening greeting is recognised structurally: `chat[0]` must be the
  character's message, its swipe list must match the character's greeting list
  (including ST's no-main-greeting offset) and `swipe_id` must be a valid index.
  Text is never compared, so an edited first message, or a chat whose swipe list
  predates a card edit or reorder, keeps its greeting identity. With no swipe
  identity, only a sole main greeting is recognised, by its exact text.
- It counts as **fired at chat index 0** when the chat opened with that
  character and `swipe_id`. ST only lets the last message be swiped, so the
  greeting can change only until the first reply, and the story state follows it
  with the usual rewind.
- A chat whose first message isn't a greeting (deleted, or a chat started
  otherwise) fires no greeting.

### 15.2 The ref

```js
{ greeting: 2, char: 'Seraphina.png', name: 'Seraphina', fp: '9f3a1c' }
```

- `greeting`: 0 for the main greeting, n for Alt n.
- `char`: the character's avatar file name, ST's unique key for a character
  (display names can repeat). `name` is kept for display when the character
  is missing.
- `fp`: `getStringHash` of the greeting's first 200 characters, trimmed. A
  mismatch means the greeting was edited or the greetings reordered: the ref
  stays a condition that cannot be met and is reported for **Re-pick** from the
  inspector, which rewrites `greeting` and `fp`. Hero never searches by
  fingerprint or reattaches a ref. A missing character or greeting number stays
  dormant.
- The book is the scope: the ref stays clean, without a book name. In the model
  a greeting ref's state key is `<book>/@<char>:<n>`, and only the selected
  chat avatar's refs compile. Old bare `@<char>:<n>` state keys stay inert.
  Book renames translate the book-scoped keys in saved snapshots. No
  metadata-only World Info entry is written.

### 15.3 Where its rules are stored (book only)

A greeting has nowhere of its own to store data, so every rule involving it is
written on the entries:

- **Read by an entry** (gate, close gate, mask on/off rows): the ref is a row
  item, like an entry id.
- **Gates for** from a greeting: a row item added on top (AND) of each target's
  open rules, stored as `extensions.wihero.gatedBy: [ref]` on each target.
- **Closes for** from a greeting: a close gate row `[ref]` on each target.
- **Aimed at a pack**: written on every current member with `via: '#pack'`. In
  the model, a rule found on any member with `via` applies to every member of
  that pack, so entries joining the pack later get it too; WI Hero's editor also
  writes it onto them when they join.
- A greeting takes no gate, close gate, glue, mask, once or who-triggers.

For runtime, common to all books: an inactive character's ref is read as if it
were not written. In an AND row the other items remain; a row left with only
inactive refs disappears. The same applies to close gates, mask rows, `gatedBy`
and pack-aimed rules. A ref for the active character whose fingerprint fails
stays and is reported, not silently dropped.

### 15.4 On the canvas and in the panel

- **Selection.** With a single-character chat open, that character wins for
  every book: global, chat-linked or character-linked. The entry panel has a
  **Greetings** group, first in the list and closed until opened, with that
  character's greetings (Greeting, Alt 1, …, with their opening words). A
  greeting card appears only when its drawer dot places it or a stored rule
  links it; finding a character's greetings does not spawn cards.
- **No chat open.** Hero starts with no greeting cards. The Greetings drawer is
  the only source selector. One available linked character is automatic and
  starts collapsed; several with none chosen show `Choose character`. The
  character-name control opens the avatar-and-name picker, and a manual choice
  expands immediately. It is editing-only and transient: it places no cards,
  never marks a greeting fired or reaches runtime, is cleared when the book
  view changes, a chat opens, or the character is unlinked, and is never saved.
  Collapsing replaces Hide and preserves explicitly placed cards. Search keeps
  the source row visible and an expanded empty result says `No matching
  greetings`; a selected source with none says `<name> has no greetings`.
- **Unlinking** a character removes it from the no-chat offer and picker. Its
  rules stay in the book, and opening that character's chat makes them live
  again.
- **Other characters' refs** are absent from the canvas, links and
  greeting-specific inspector controls. Their data remains in the book and the
  runtime ignores them in this chat.
- **Group chats** show no greeting cards, panel rows, picker, Preview starts or
  runtime greeting behavior.
- **Nicknames.** The Greetings group gives each row a Rename action. It opens a
  compact input prefilled with the current nickname, with Save and Clear; names
  are trimmed to at most 40 characters and empty input clears. The nickname is
  primary text and `Greeting`/`Alt n` stays secondary on the drawer row, canvas
  card, inspector, link chips, target picker and Preview. A changed greeting
  text shows the canonical label with a review indicator until the nickname is
  saved again or cleared. Nicknames live at
  `settings.books[book].greetingNames[avatar][number]`, move/copy/delete with
  the book's other settings, and are never written into the book JSON or export.
  They do not affect logic, hashes, refs or chat state.
- A greeting card has only out ports (Gates for, Closes for), a distinct
  start-card shape (VISUAL 7.5, sketch 7), and its display name: the nickname
  when one matches, otherwise "Greeting" or "Alt n". Its position is saved like
  a card's, keyed `greet:<char>:<n>`.
- Inspector: nickname heading with the canonical name as a secondary line, the
  opening words (tap to read the whole greeting, read only), Gates for, Closes
  for, "Used by" (entries that read it), and **Re-pick** when its fingerprint no
  longer matches.
- **Unavailable greeting rules** in the book menu lists refs whose character or
  numbered greeting is gone, with their stored character/alternate and affected
  entries. **Repoint** rewrites every matching ref in the book through the normal
  edit/undo path. A fingerprint-only change is Re-pick, not Repoint.
- Moments are unchanged. A greeting is not a Moment and is never migrated into
  one.

### 15.5 Preview

- The "starts from" chip offers the open chat's state, **Fresh start**, and each
  greeting of the selected character ("Start at Alt 2"), so each scenario can be
  tried without starting a chat. The selected character is the open chat's
  character, the sole available linked character, or the transient no-chat
  editing pick.
- A greeting start seeds the pretend first message and its `@<char>:<n>`
  greeting; **Fresh start** fires no greeting. With no chat and no available or
  chosen source, only Fresh start is offered and no greeting refs compile.

### 15.6 Later

Group chats (several characters' greetings mixed in one chat).

## 17. Safety and the chat bubble (N6)

### 17.1 Catch-up (D24)

- **The gap**: the replies after the last message with a snapshot that have
  none, not counting a greeting before the first user message
  (`src/catch-up.js` `findGap`). Only shown when the loaded books have story
  logic, and only while the engine runs.
- **Asked once** per chat and gap, in an ST popup, when WI Hero is switched on
  or a chat opens. The panel and the chat bubble keep the same three actions
  until the gap is resolved.
- **Catch up**: for each skipped reply j, oldest first, the generation's chat
  is `chat[0..j-1]`; the turn is simulated as Preview runs it
  (`simulateTurn`: keyword matches, permanent, holds, Who triggers, settling,
  riders), then `advance` writes the snapshot on reply j. Each turn reads the
  snapshot the one before wrote, so the order is the order of play. Approximate
  where Preview is (10): regex and secondary keys, scan depth, no recursion,
  sticky, cooldown, probability or vectors.
- **Keep as is** writes the last snapshot's state on the newest reply; **Start
  from here** writes the initial state there. Either way the gap is closed.
- WI Hero reads the books itself (`getSortedEntries`) for this; its own
  WORLDINFO_ENTRIES_LOADED handler leaves those reads alone, so no entry is
  dropped from them.

### 17.2 Compatibility and health (D25)

- `TESTED_ST` in `src/compat.js` lists the versions the e2e checks pass on
  (now 1.19.0 and 1.19.1). Add a version only after running them on it.
- At load, `checkHealth` looks for the events (GENERATION_STARTED,
  GENERATION_AFTER_COMMANDS, WORLDINFO_ENTRIES_LOADED, WORLDINFO_SCAN_DONE,
  WORLD_INFO_ACTIVATED, MESSAGE_RECEIVED, GENERATION_STOPPED, CHAT_CHANGED,
  WORLDINFO_FORCE_ACTIVATE), the context members (eventSource, eventTypes,
  chat, saveChat, substituteParams, characters, chatMetadata) and the
  internals of `src/st.js`. It also hashes a probe text with ST's
  `getStringHash` and the engine's copy (`src/engine/util.js`, used for
  greeting fingerprints): if they differ, that is a problem too. At runtime, the first argument of
  WORLDINFO_ENTRIES_LOADED and WORLDINFO_SCAN_DONE is checked on every call.
- Any problem stands the engine down for the session (`active()` is false):
  nothing is removed from the scan, nothing forced, no snapshots written, and a
  warning says what is missing. The editor and the bubble keep working.
- The lines show as a toast once per session and stay in the extension panel.
- The check covers the engine only. The editor and panels also use other ST
  events (WORLDINFO_UPDATED, MESSAGE_DELETED, MESSAGE_SWIPED, MESSAGE_EDITED,
  WORLDINFO_SETTINGS_UPDATED, CHARACTER_EDITED), context members and DOM ids;
  standing the engine down wouldn't help those. Every subscription goes
  through `on()` in `index.js`, which skips an event this ST doesn't have and
  names it in the console.

### 17.3 The chat bubble (D26)

- On each counted reply, `message.extra.wiheroSent` (and its swipe's) holds
  `[{ world, uid, title, mask? }]` from WORLD_INFO_ACTIVATED; a continue adds
  to the list. Older replies have none, and the bubble shows "–".
- The bubble sits at the bottom left of the chat, above the input. Drag it to
  move it up or down either edge; it lands on the nearer edge and keeps its
  spot. A dot on it means a gap (17.1); its menu then starts with the three actions.

