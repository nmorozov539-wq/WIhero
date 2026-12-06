# WI Hero — Roadmap

The build steps N1–N6 in [BUILD_SPEC.md](../spec/BUILD_SPEC.md) are done. The finished
milestones are in the git history.

Since then (also in the history): the phone rounds (#7, #8, #9, #10), the piece
bar (#11, LAYOUT "Piece bar", `e2e/n7.mjs`), locks on their line (#12), and
following ST's World Info drawer with greetings first and a canvas that grows
down (#13 and after), the desktop layout (#15, #16), the desktop testing
round (#17), and the fixes from the external review (#18).

The UI audit came in four phases, each with its own decisions in BUILD_SPEC:

| Version | PR | What |
|---|---|---|
| 0.19.0 | #19 | One direction rule for links (D27), a readable phone canvas, quieter Normal mode, warnings counted apart (D19) |
| 0.20.0 | #20 | Import through ST (D28), the Off hint, every ST entry setting on the entry page (D29) |
| 0.21.0 | #21 | Moments (D30, CONCEPTS 3.13) |
| 0.22.0 | #22 | The Guide and explain mode (D31) |

After it:

| Version | PR | What |
|---|---|---|
| | #24 | Docs in step with 0.22.0, the AGPL-3.0 license, a short README for testers |
| 0.25.0–0.26.0 | #25–#27 | Fixes from the 2026-11-09 review: book data safety, runtime fixes, tests on every PR (CI) |
| 0.28.0–0.33.0 | #28–#33 | `src/ui/app.js` split into modules (review finding 11) |
| 0.34.0 | #34 | The link engine: smooth links around cards, shaped by hand ([LINK_ENGINE.md](../spec/LINK_ENGINE.md)) |
| 0.36.0 | #36 | Small additions: dice for switches, the keyword clash finder, the dead branch report, lasso to make a pack, sticky notes, New book and Duplicate in Hero mode |
| 0.37.0 | #37 | Trackers: text the model writes ([TRACKERS.md](../../TRACKERS.md)) |
| 0.38.0 | #38 | Health check fixes and the weekly ST drift check (`tools/st-drift.mjs`) |
| 0.39.0 | #39 | Delayed closing (D32, CONCEPTS 3.3) |
| 0.40.0 | #40 | Playtest polish |
| 0.41.0 | #41 | UI polish from the impressions list; greetings retired for V1 (CONCEPTS 3.12) |
| 0.42.0 | #42 | Feature freeze polish: undo history (Ctrl Z, canvas arrows; freeze exception), ST timing in the Hero inspector with a badge on cards and warnings under it, the checks chip on the canvas, Mark keyword clashes, List order and Prompt order sorts with drag to reorder and Order on each row, New entry below; docs checked against the code |
| 0.43.0 | #43 | The 2026-11-11 review's polish (D33): one name per relation (Opens / Closes, Waits for / Closes when), the inspector's rules before its settings, the Guide's When a card fires and Tabs, one guarded mode door, phone titles on two lines and tap to focus, light theme piece colors, the piece bar's scroll arrow, Place an entry here after a long press, the Tracker chip's toast with Undo, ☰ for the menu, the book's size and Largest first; docs in step with 0.42.0 and 0.43.0 |
| 0.44.0 | #44 | Canvas controls (D34): the right button moves the view, box select by drag, P to pack, the card menu on ⋯, the trackpad-friendly wheel with a Zoom/Scroll switch, F fits the selection, 100% by Shift 0 or the zoom label, links dropped on empty canvas or a double-click add an entry there, the drop magnet, line hover, Ctrl D, Esc never closes on desktop; on phones two fingers pan and zoom, two-finger tap undoes, the inspector reordered. Canvas input split by pointer |
| 0.44.0 | (main, 2026-11-12) | Bug fixes from the code health review ([CODE_HEALTH_REVIEW.md](CODE_HEALTH_REVIEW.md)): book saves, rename and delete as one transaction each, outside edits kept and Undo reset after them, failed deletes keep the book and its backups, unique snapshot ids, Reopen arming locks again, the sticky check on a swipe, Moments in Preview, the catch-up popup kept to its chat, mobile editor navigation. Fixes only, so no new version |
| 0.45.0 | #45 | The 2026-11-13 UI changes (D35): no × in the tab row, the desktop book picker in the entry list above its footer, Rename / Duplicate / Delete on a book by right-click or long press, Delete in an entry row's menu, stacked pack name bands, a strategy stripe for the desktop grip, an unlinked Moment taken off the canvas is deleted (with Undo); e2e and docs in step. Then the owner's Features note (2026-11-21): Select in the entry panel (Place, Move, On, Off, Edit…, picked cards lit on the canvas), nested folders there, a drag ghost the size of the card it drops, the list keeping its scroll place, a lassoed group dragged together on a phone without the keyboard, keyword clashes counted in the entry panel instead of on the canvas, no ST timing badge on cards, Edit parameters… for a desktop canvas selection, and the Guide no longer stuck after jumping to a topic |
| 0.47.0 | #47 | SillyTavern 1.19.1 counted as tested (a security patch; nothing WI Hero uses changed), Home's tile view on phones (a List/Tiles button in the header and in the menu, kept apart from desktop's choice), rounded corners for every boxy icon, a check mark in the entry panel's picked checkboxes; explain mode reworked: a first activation arms a control and shows its one-line tooltip, a second follows it only when that is navigation, the mode stays on through menus, sheets, Preview and the inspector, a long press opens the Guide on canvas concepts, Done and Escape end it, the canvas still pans, and what has no explanation fades and stays inert |
| 0.47.1 | (main) | The Explain-mode proofreading pass: tooltips say what a control does and one uniform line carries the Explain caveat; the copy table (zoom, undo/redo, grip, glue hold, Moment, tracker, Tidy, legend, search, entry row and dot, book actions); the phone banner fits 320 px; a press anywhere but the armed control clears it; closed sheets leave no marks; the tracker value line explains; the entry panel dot is the canonical place/find affordance; Tidy gets its first tests (idempotence, overlaps, packs, undo, cycles) |
| 0.47.2 | (main, 2026-11-27) | The optimization pass (PR #48, [PLAN.md](../optimization-pass/PLAN.md)): engine hot paths, an indexed clash scan, one A–Z collator, the typing path, Hero per-draw work, Normal-mode retention and windowing, loader/memory/search, the lazy editor, reduced motion and hidden-page pause, teardown, and the repo-side animation checklist A5. Large books open and scroll without the freeze; device paint/compositor and ST-host evidence remain in the plan. Patch notes now live in ☰ → Patch notes ([src/changelog.js](../../../src/changelog.js)) |

| 0.49.0 | #49 | Greetings restored with character-specific rules, display nicknames, preview starts and missing-rule repair. Hero selects greeting characters in the drawer below search, automatically uses a sole available linked character, and keeps the canvas free of the selection notice. |

The V1 feature freeze is over; the order of new work is in
[COOL_FEATURES.md](../../COOL_FEATURES.md).

## Tested by hand

In a real SillyTavern, by the author: **Gates** and **Closes** have been tried
in actual play, and the playtest of 2026-11-10 led to delayed closing and the
playtest polish (0.39.0, 0.40.0). Trackers have also run against a real model
(DeepSeek, `e2e/trackers-real.mjs`). Every other piece (packs, locks, waits,
masks, switches, dice, glue, Once, Gates for, Closes for, Story moves on,
Moments) has only been checked by the automated tests in `test/` and `e2e/`.
The same goes for Import of non-ST formats (NovelAI, Agnai, Risu), the entry
Parameters, the Guide and explain mode. Try them in real chats before calling
them done, and note here what was tried.

## Later

Preview over several turns, greetings in group chats, a timeline scrubber
across branches. From the 2026-11-11 review, ranked: "When *X*
is written" as a row item (a tracker or written mask being written is a
stronger signal than a key word), Preview over several turns, held-back entries
folded into the chat bubble, a helper for converting an existing book (shaped
by notes from converting a real one), find and replace. Bigger ideas are in
[COOL_FEATURES.md](../../COOL_FEATURES.md).
