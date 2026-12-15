# WI Hero: cool features

What is planned next, in the order it is planned. This file replaces `AFTER_V1.md`, which is kept for its reasoning in [archive/AFTER_V1.md](archive/history/AFTER_V1.md). Last updated 2026-12-15.

The feature freeze for V1 is over. It was broken many times, and it still worked as a pressure cooker. What replaces it is the short set of rules in section 0, and a separate lane for fixes (section 3).

This file holds only features that have been thought through. Optimization has its own plan, [optimization-pass/PLAN.md](archive/optimization-pass/PLAN.md).

**Status marks:** ✅ done (merged; a release may still be pending) · 🔨 in progress · ☐ planned · 💭 concept written, details to settle · ⏸ parked.

## 0. Rules of the road

- **Order.** Features are built in the order of section 1 unless this file is edited to change it. The PR that changes the order edits the file.
- **Current order change.** Greetings are built. Guide and explain mode is the next focus, ahead of inactive-entry explanations and animations. The remaining items keep their relative order.
- **A feature starts when its concept is written here:** the idea, the catch, and one story it must support (an acceptance story, as the tavern is for switches).
- **Fixes go in their own lane** (section 3) and can land any time.
- **Optimization has landed.** Its structural work rewrote `canvas.js`, `normal.js` and `desk.js` and shipped in 0.47.2. Features touching those files now build on the optimized code; no second structural rewrite is waiting.
- **Animations stay optional and come last.** The plan's animation-readiness checklist (A5) is closed repo-side, but its device paint evidence and the plan's Hero tap/zoom paint follow-up are still open, so animations stay last.
- **Engine hazard.** The engine hot-paths PR shipped in 0.47.2. The model signature in `st-hooks.js` (`modelInput`) is a hand-kept list of the ST entry fields `buildModel` reads. A feature that makes `buildModel` read another ST field must add it there, or the model goes stale. New settings inside `extensions.wihero` are covered automatically.

## 1. Order of work

| # | Item | Status | Depends on |
|---|---|---|---|
| 1 | [Optimization](#21-optimization-work) | ✅ | none; shipped in 0.47.2 |
| 2 | [Patch notes](#22-patch-notes) | ✅ | none; shipped in 0.47.2 |
| 3 | [Greetings](#26-greetings) | ✅ | none; shipped in 0.49.0 |
| 4 | [Guide and explain mode](#23-guide-and-explain-mode) | ☐ | none |
| 5 | [Say why an entry is inactive](#24-say-why-an-entry-is-inactive) (proposed) | 💭 | none; unlocks 12 |
| 6 | [Animations](#25-animations) | ⏸ | A5 device evidence, Hero tap/zoom (plan §5.1) |
| 7 | [Trackers: values drive logic](#27-trackers-values-drive-logic) | 💭 | none |
| 8 | [Book management](#28-book-management) | ☐ | plan's loader work (M1–M2), landed |
| 9 | [Entry firing budget](#29-entry-firing-budget) | 💭 | 7, the visit idea in 12 |
| 10 | [Canvas control](#210-canvas-control) | ☐ | plan's Hero structural work, landed |
| 11 | [Editing](#211-editing) | ☐ | none |
| 12 | [Switches and the rotating pool](#212-switches-and-the-rotating-pool) | 💭 | 7, 4 |
| 13 | [Gate menu](#213-gate-menu) | ☐ | none |

The build order is the author's list, with inactive-entry explanations proposed. Items 1 to 13 are described in sections 2.1 to 2.13. Items 1 and 2 shipped in 0.47.2. Greetings shipped in 0.49.0; Guide and explain mode follows.

## 2. The features

### 2.1 Optimization work

**Released as 0.47.2 on 2026-11-27** (PR #48, merge commit `07cdcef`, straight to main). [optimization-pass/PLAN.md](archive/optimization-pass/PLAN.md) remains the record.

The pass covered six phases: engine hot paths, the clash-scan and A–Z hangs, the typing path, Hero per-draw work, Normal-mode retention and windowing, and loading/search/launch. The engine work cut generation overhead about 3× on large books (1,000 entries: 35.9 → 7.7 ms; 3,000: 91.3 → 28.8 ms). Opening an entry in a 1,000-entry shared-key book fell from ~17 s at 6× to 82–85 ms worst over three runs; typing to 50–79 ms worst; scrolling to 0 long tasks over three settled runs. The lazy editor, reduced motion and hidden-page pause, teardown, and the repo-side animation checklist (A5) also landed. The user-facing version of this is the 0.47.2 entry in ☰ → Patch notes.

**Not done**, and tracked only in the plan (§5.1), not as a feature: Hero open, tap and wheel zoom still exceed the 50 ms target at 6× because of paint/layout the browser owns, and the device paint/compositor traces and ST-host evidence (live boot and drawer, heap after settling, real chat-state badges, a real background switch) have not been run. Those are evidence and follow-up work, not a second pass.

### 2.2 Patch notes

**Built in 0.47.2.** A small menu in ☰ → Patch notes, in both modes, showing one entry per version newest first. Each line is written for users: what changed and where, with no internal names, timings or file paths.

The text lives in one file, [src/changelog.js](../src/changelog.js), written for each update by the agent; the menu imports it directly. `test/changelog.test.js` checks that versions are unique and newest first and that the top entry matches `manifest.json`.

**Decisions:** a separate changelog file, not generated from the roadmap rows; written by the agent at each update; started with the optimization pass (0.47.2); shown in both modes. The 0.47.2 entry also has a short **Known** group, so the notes do not claim more than the pass achieved.

### 2.3 Guide and explain mode

- Explain mode in Hero still needs work: cut unnecessary tooltips, make the behavior consistent, proofread the Guide.
- Bring explain mode to Normal mode, explaining ST's own entry settings (Sticky, Cooldown, Scan depth, the character filter and the rest) with a Guide page each. That is where newcomers need it most.

**Catch:** ST's settings need their own pages, written against ST's behavior. The Guide's piece pages come first.

### 2.4 Say why an entry is inactive

*Proposed; not yet on the author's list.* An entry with story logic that has not met its condition is effectively off: it sends nothing to the model, even when its keywords match. Today that is barely communicated (checked against the code, 2026-11-24):

- The entry page lists its rules ("Waits for", "Opens when") but never states the consequence.
- A Normal-mode row shows a small dot titled "Has story logic". That says logic exists, not that the entry is inert, and a hover title does not work on touch.
- Hero's waiting badge shows only when "Show chat state" is on (off by default) and a chat is open.
- In the chat itself, nothing shows that an entry matched but is waiting.
- Preview explains it only for a pretend message.

**Idea:** one plain vocabulary for inactive entries, each word saying what ends it. *Waiting* (hasn't started; opens when X) and *Closed* (finished; closed by Y), plus the reason when the rotating pool has not drawn it (see 2.12). And one sentence on the entry page: "Until then this entry sends nothing to the model, even when its keywords match."

**Also from the old list, now promoted:** the "Why didn't it fire?" explainer and the held-back chip in the chat bubble. **Catch:** the scan has to record "matched but blocked" as it goes.

### 2.5 Animations

The animations to make it all feel smooth and nice. They are optional (a setting, and `prefers-reduced-motion` respected), and they are built on top of an optimized core. A5 is closed repo-side (2026-11-25): 26 motion declarations audited, reduced motion and hidden-page pause in place. Still open before animation starts: the device paint/compositor traces and the Hero tap/zoom paint follow-up in the plan (§5.1).

### 2.6 Greetings

**Built.** Greetings are active (`GREETINGS` is true in `src/engine/model.js`). The selection behavior and implementation boundaries are in [GREETINGS_DESIGN.md](archive/greetings/GREETINGS_DESIGN.md) and [GREETINGS_IMPLEMENTATION.md](archive/greetings/GREETINGS_IMPLEMENTATION.md).

**Selection.** With a single-character chat open, Hero shows that chat's character's greetings for every book, even a book linked only to another character. With no chat, Hero starts without greetings and offers the book's linked characters for an explicit editing choice at the top of the canvas; that pick is transient and never fires a greeting. Unlinking removes a character from that offer but preserves its rules. Greeting nicknames ship with the core system; group chats are excluded.

**Runtime isolation.** Only the selected chat avatar's refs compile for a book. Other characters' refs are omitted from gates, close gates, mask rows, `gatedBy` and pack-aimed rules; a mixed AND row keeps its other conditions, and a row left with only those refs disappears. State keys are book-scoped (`<book>/@<avatar>:<n>`), so two books stay independent and old bare keys are inert. A rename migrates the keys. A changed fingerprint stays a failed condition with Re-pick; a missing character or greeting is dormant and listed in the book menu's Unavailable greeting rules sheet, where Repoint rewrites every matching ref through undo. No metadata World Info entry is written, and Moments are unchanged.

**Why they were retired, so it is not repeated.** Opening a chat used to load that character's greetings into whatever book was open, so logic written for one character's greeting could fire or break in another character's chat. The isolation above fixes that: the model compiles only the active avatar's refs, while the stored book data and other characters' rules stay readable. Group chats remain outside this feature.

### 2.7 Trackers: values drive logic

[Trackers V2](tracker-porn.md) records the current design. [TRACKERS.md](TRACKERS.md) covers the shipped whole-slot writer. V2 lets authors put several writable fields inside a note and connect them to gates later without rebuilding the note.

**Acceptance story.** Pip hides. A Moment opens a group of clues. “Bed” can now supply a hint even if the player refuses to look underneath. The model decides what happens. When the writer reports that Pip was found or the search was abandoned, close the clues. Simply firing the bed entry establishes neither outcome.

**Decisions.** Gates can compare text and author-declared numbers. Starting values count immediately. Several fields from one note can feed one destination. The receiving requirement chooses While true or Once met, including for a group of comparisons. Testing a value, receiving a write and firing an entry are distinct. A draw or dice roll can still name a route in chat state.

**Open.** Explore Else for live conditions and relative numeric writes (the model reports a change, WI Hero calculates the balance). Lists should support incremental edits. Item identity and logic need their own design. Keep “When X is written” available for discussion as a gate item.

### 2.8 Book management

Mainly for Normal mode, but could be global: improve search, merge books, split books.

- **Merge.** Pour book B into A, then list the clashes (same names, overlapping keywords, near-duplicate text, shared pack names), each with keep both / keep A / keep B. **Open question:** gates that point across books. ST attaches global, character and chat books on its own, but then story state and rewinds span books.
- **Split by pack.** The reverse of merging. It also gives quest modules (export a pack with its gates, switches and masks, drop it into another book as a side quest).
- **Search and find and replace** (from the roadmap's Later list).
- **Tiles.** Home's tile view on phones shipped in 0.47.0. Tiles for folders in Normal mode (#38) and for the book picker (#35) were parked in the old list; their state after 0.47.0 is unconfirmed.

### 2.9 Entry firing budget

An entry can fire N times and then retires. `Once` is a budget of 1, and the chat state already counts firings per entry.

**Decisions so far**
- Running out of budget is **always a hard close**, until a real book proves it needs something else. It is a reason shown next to the other close reasons, not a separate tier of closed.
- The old advice still holds: before building a third system, check whether a "ran out" mask and a tracker's per-chat counter can do it.

**What counts as one firing is open.** Per message the entry was touched at, or per visit. In an engine run (stand-in activation: a keyword in the last 4 messages), a hub entry fired on two consecutive messages for every single mention (messages 1–2, 7–8, then 13). A per-message budget of N therefore burns in about N/2 mentions. See "visit" in 2.12.

**Why it is needed now:** the tavern. Events leave the pool when played out (2.12).

### 2.10 Canvas control

- **Knife.** Drag across lines to cut every link it crosses.
- **Collapse.** Fold a pack (or a chain) into one card to tidy a big canvas.
- **Drag an entry into a pack** to make it part of it. **Catch:** leaving is the hard part. A frame wraps its members, so dragging a card away just stretches it. Leaving needs a clear gesture (a "pop" past the edge, or a held key), and pulling a card out of `town/inn` must not drop it from `town`.

### 2.11 Editing

- Auto-complete for `()`, `[]` and `{}`.
- The Android-back keyword loss is tracked as a fix (section 3).

### 2.12 Switches and the rotating pool

The author's first hand test of switches and dice was the tavern book (`sample1.json`, not in the repo); until then they had only been checked by the automated tests. It found two real limits and led to a redesign. The acceptance story for everything below is the tavern.

**The tavern (acceptance story).** A hub the story returns to again and again. Each visit one event, usually, from a pool plays out: two base events, and a third that opens only once the witch has been impressed on a dungeon raid. Events leave the pool when played out. It also points at a character-card idea: a tavern-events card.

#### What the engine does today (checked against the code and a simulation, 2026-11-24)

- A dice fork rolls **once**, on its first firing. Every other path closes for good, so there is no way back.
- The roll picks among paths that are not *blocked* (`turn.js`, `diceRoll`), not among paths whose gate is open now. CONCEPTS says "one open path". In 60 simulated openings (5 turns each, the witch never impressed), the roll kept the witch in 23, and in exactly those 23 no event ever fired.
- The rolled path only appears if its keywords match, or if the paths are Permanent and gated on the fork.
- With a Permanent root the roll happens on the first reply of the chat. The screen flash the author saw is a UI matter and has not been reproduced.
- The hub itself works: the Tavern re-fires on every return.

#### The switch, redesigned (concept)

A switch handles commitment. A live condition can change eligibility on every check. A switch responds to a decision and can keep that route even if the underlying field changes later. See [route timing in V2](tracker-porn.md#choosing-a-route-when-a-field-is-written).

- **Root.** A regular entry with the setup and hints about the routes. It must be *open*, not *fired*, so nobody has to say anything matching for the fork to exist (a parameter to configure). It can be Permanent, so the hints stay in the prompt while the fork is undecided.
- **Options**, one per route. Short entries triggered by keywords. Each carries just enough for the model to avoid inventing facts about the route and to judge whether the player has committed. Matching an option only injects its text and closes nothing. No match means the player is improvising, which is valid. Options retire once a route is chosen (usually).
- **Commitment.** A named value (2.7) that names the chosen route, for example `Route: mine`. The model writes it when it judges the player has committed; it rewinds with swipes. One value names one route, so routes exclude each other by construction. No value means no decision yet. **A commitment is locked by default** (a point of no return).
- **Route content**, one entry or pack per route. It opens when the switch selects its route. A locked choice survives later updates to the source field.
- **Dice** write the commitment value instead of the model.

**Known limits.** The commitment arrives one reply late: the reply in which the player commits runs on the hints. If the model never writes the line, the fork stays open, and a hand-pick (like the mask hand-pick) is the fallback. The design needs gating on a named value.

#### The rotating pool (concept)

A pool can draw again and again. A player request and a visit to a hub are two ways to start a draw.

**On-demand progress.** The conversation stalls. The player presses *Move story forward* without seeing the options. Draw one eligible event and make its information available for the next reply. A beginner can put a few ordinary events in a pool and use the button without wiring a hub. An author can later add gates, tracker comparisons, retirement rules and relative weights. For example, a letter can always arrive while a visit from the witch depends on the earlier raid.

**Open questions.** Should a manual request always pick something if possible? Weights choose among candidates, while independent chances can leave no winner. Decide what to show for an empty pool, a second press or a swipe. A draw, the text reaching the prompt and the event playing out are separate facts. Test a drawn entry that misses the prompt budget before deciding when to consume it.

**Automatic draws on visits**

- **Hub.** A regular entry (keywords, Permanent or Vectorized). It marks a visit.
- **Events.** Regular entries with their own gates. An event is **eligible** when its gate is met and it is not closed. This is the test the engine already applies to riders (`mayFire`). An event leaves the pool for good through the usual closes: Once, a close gate, or a firing budget.
- **The draw.** When a new visit starts, the engine draws N eligible events (N is a setting, usually 1), seeded like the dice so a swipe or regenerate keeps the same draw. The draw is saved in the chat state. An event opens only while the draw names it; the next visit draws again.
- **A visit starts when the hub fires after a gap**, since a keyword stays in the scan window for a couple of messages. That needs the gate reading **since it last fired**. Today an entry in a gate means "has fired at least once", and waits count from the first firing (`itemTime` in `rows.js`). The chat state already stores the latest firing (`lastAt`), so this is a new way of reading, not new data.
- **Possible shape (not prototyped):** events as riders of the hub with a draw filter. Riders fire in the same scan as their host, so an event would arrive on the visit's first message.

#### Two kinds of "not now"

**Closed** keeps its one meaning: it is over. It is stored, and permanent for this branch of the story. Causes: Closes for, a close gate, Once, a switch commitment, an exhausted budget.

**Waiting** is the temporary kind. The entry is not closed, its gate is just not met, so it cannot be drawn or fire. Nothing is stored for it: each turn the engine asks again whether the gate is met. So it comes back by itself, and a swipe or rewind fixes it, because it is worked out from the saved history and not from a flag.

A gate can wait on engine-counted conditions (messages since an entry last fired, how many times it fired, visits so far; deterministic and rewound with the chat) or on model-written ones (a tracker; for meaning, not counting).

#### Decisions recorded

- **Closed is absolute.** The temporary "not now" is Waiting.
- **Considered and dropped (2026-11-23/24):** a *soft close* (a flag on a close that something can later undo) and a *force open* (an override of the closed status). Each needs a stored flag plus something to clear it; a waiting gate clears itself. Three tiers of closed were dropped for the same reason; a budget is a reason, not a tier.
- Field comparisons follow 2.7. A manual draw does not depend on detecting a visit.

#### To settle later

- What ends a visit: the event finishing, a number of messages, or a player action. Probably a setting offering all three.
- Whether a cooldown is set per event or once on the hub.
- Whether a gate that goes false again puts an event back to waiting mid-event (probably yes, but deliberately).
- Default to locking the first nonempty decision. Settle the control for allowing later nonempty writes to choose again.
- Migration of existing dice forks (the sample book uses one).
- What exactly counts as a firing for the budget (2.9).

### 2.13 Gate menu

When placing it, it looks bad, on the phone at least. Tracked as a fix (section 3).

## 3. Fixes

A separate lane: no ordering, and none waits for a feature.

| Fix | What | State |
|---|---|---|
| Android back loses keywords | Canvas, entry, editing key words, press Android back without leaving the keyword editor: the key words are not saved. A data loss. | Not verified; treat as a bug |
| Hero cannot export a book | Every `exportBook` caller is in the desktop and Normal-mode menus; nothing in `hero-shell.js` reaches it (read from the code). | Open |
| Dice can roll a path that is not open | See 2.12, "what the engine does today". Decide: patch now, or wait for the switch redesign. | Open |
| Permanent switch root looks wrong | The roll happens on the first reply; the screen flash needs a repro. | Needs repro |
| Gate menu looks bad when placing it | Seen on the phone. | Open |

## 4. Shipped

Do not rebuild these. The feature plan's shipped items are at the top; the old list's ideas follow.

| Idea | Where it went |
|---|---|
| Optimization pass | 0.47.2: engine hot paths, clash scan, typing, Hero, Normal lists, loading/search and memory. Device paint evidence stays in [PLAN](archive/optimization-pass/PLAN.md). |
| Patch notes | 0.47.2: ☰ → Patch notes, from [src/changelog.js](../src/changelog.js). |
| Dice for switches | Built (CONCEPTS 3.5). A swipe keeps the roll; going back past the message before it rolls again. |
| Lasso to make a pack | Built: drag a box and press P, or long press and drag on a phone. |
| Sticky notes on the canvas | Built: one per card, stored as `note` in `extensions.wihero`, never sent to the model. |
| Keyword clash finder | Built (CONCEPTS 5), in both modes. |
| Dead branch report | The book-alone pass is built (CONCEPTS 5); the saved-chats pass waits (section 5). |
| Granular undo | Built in 0.42.0 as a freeze exception. |
| Masks the model writes | Became Trackers, built in 0.37.0 ([TRACKERS.md](TRACKERS.md)). |
| Canvas controls | Right button moves the view, box select, P to pack, the card menu, zoom and fit (0.44.0). |
| Tile view on phones | Home's tile view, 0.47.0. |

## 5. Parked

Ideas without a date. Each line is the idea plus any catch.

**Story logic**
- **Authored consequences (first to revisit).** An author sets the price of an apple. The model reports a purchase and WI Hero deducts the price. This differs from a [relative write](tracker-porn.md#relative-writes-proposal), where the model supplies the amount. Explain who updates Gold and Inventory so the writer and engine never charge twice. Distinguish two identical purchases from replaying one reply, including edits and swipes.
- **Anchor entries and packs.** While an anchor is open, a pack could temporarily admit broad keywords such as *bed* for Pip's search. Reading “is open” differs from “has fired”. Explore shared pack gates, circular dependencies and whether repeated scenes need fresh history before adding a Scene piece.
- **Local player choices.** The model offers choices, the player picks locally and WI Hero sends the result back into the conversation. A separate player-facing project. Consider free text, cancellation and options left over after a swipe.
- **Endings.** An ending is a gated entry; the one new rule: when it fires, it closes the rest of the book. Then a counter ("ending 2 of 4"), the player view and the dead branch report all know what an ending is.
- **Pack kinds.** Chapters (ordered: opening the next closes the last) and arcs (span chapters, show progress). Catch: a pack is only a tag today (CONCEPTS 3.9), so kinds need somewhere to live.
- **Chapters in the chat.** When a chapter's first entry opens, a quiet "Chapter: The Mill" divider appears.
- **Cycles, event-driven only.** Masks that rotate (dawn, day, dusk, night) when the story says so: a lock phrase, or a named value the model writes. Counting turns does not work, because 100 messages can be one scene. The named value and waiting gates (2.7, 2.12) may cover this with no new mechanism.
- **Glue hold that starts on a condition (#25).** Hold begins once gate X happens. Waits because a start condition is a new system on top of glue.
- **Locks that match by meaning.** Match by ST's vector service instead of exact words. Waits because the lock check would wait on the embedding service, needs a threshold someone must tune, must save its result so swipes agree, and Preview could not predict it.

**Canvas and editor**
- **Minimap.** **Select linked.** **Align and distribute.** **Copy between books** (links come along only between the copied cards). **Bookmarks** (saved views of a big canvas).
- **Folders in Hero mode, with motifs,** and **folder symbols with a far zoom** (a card becomes a circle with its folder's symbol). Catch: portrait cards change where pieces sit and how links route.
- **Pattern recipes.** A shelf of ready-made shapes to drag onto the canvas: chain, fork, key and door, hub with three keys. The tavern would be a good one.
- **Tile views for the book picker (#35) and folders (#38).** Greeting nicknames (#13) ship with greetings (2.6).

**Analysis and play**
- **Dead branch report, saved-chats pass** ("never fired in 14 chats").
- **Weight of the story right now.** A small bar with the tokens the open and held entries would inject.
- **Player view.** A spoiler-free canvas for someone playing a book they did not write.
- **Quest modules** (see split by pack in 2.8).
- **Preview over several turns,** a **timeline scrubber** across branches, **group chats,** a **helper for converting an existing book.**

**Product**
- **Ship the editor and Hero mode separately.** Only marked, not worked out.
- **Configurable behavior.** A Behavior section in ☰ (whether the mode switch asks for a second tap, whether opening from the list uses this tab or a new one, how long an armed explain control stays armed). Waits because each setting doubles the cases to test.

**Beyond WI Hero** (a separate chat-display extension, "ChatHero", sharing the tracker engine): a time dial, floating trackers, an in-story phone, and an Obsidian bridge.

## 6. Set aside or dropped

| Idea | Status | Why |
|---|---|---|
| Soft close / force open | Dropped (2026-11-24) | Needs a stored flag plus something to clear it; a waiting gate clears itself |
| Three tiers of closed | Dropped | Closed has one meaning; a budget is a reason, not a tier |
| Clocks (countdown of N turns) | Dropped | ST's delay and cooldown count turns; gates with waits cover "after X happens" |
| Turn-based cycles | Dropped | Turns do not measure story time; kept only as event-driven cycles |
| Entry type field | Dropped | Duplicates packs; folder motifs do the job |
| Your run as a story path | Dropped | Too much to expect players to export and compare runs |
| Closed markers (stamped cards, chat dividers) | Set aside | |
| Time travel view (canvas as of any message) | Set aside | |
| Swipe diff | Set aside | |
| Rehearsal (pretend message, no generation) | Set aside | |

The held-back chip and the "Why didn't it fire?" explainer were set aside here before; they are back in 2.4.

## 7. Keeping this file honest

- When an item ships, add it to section 4 with its version; the order table keeps its ✅ row so the numbering stays put. When it is dropped, move it to section 6 with the reason. When it is merged ahead of a release, mark it ✅ in section 1 and say so in its section 2 entry.
- This file is the only list of planned features. The roadmap links here.
