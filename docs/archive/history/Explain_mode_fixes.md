# Explain mode & tooltips — review handoff (0.47.0, first implementation pass)

- **Reviewed:** `main` @ `2862bbb` (0.47.0). Line numbers pinned to that commit; re-locate by symbol on newer code.
- **Source:** Riv's testing note ("Proofreading explain.md"). Scope is the Explain-mode pass and its
  tooltips — **not** the Guide's content.
- **Headline:** the concepts Riv questioned (Lock/Wait/Moment, Glue, Undo scope) are already the
  spec's design. The fixes are wording, discoverability, and a handful of real bugs — **no engine
  changes**.

## Work order

1. §2 tooltip rule + §3 copy table (one PR — kills most of the note).
2. §4 banner + §5 armed-state fix (small, immediate feel).
3. §6 bug list (reproduce first, then patch).
4. §7 canvas-dot feature move + §8 Tidy tests (separate small PRs).
5. §5 decision point and §7 scope question need Riv's answer before coding those parts.

---

## 1. Concept decisions (settled — do not change the engine)

### 1.1 Lock / Wait / Moment are one idea at three scales
`CONCEPTS.md` 3.13 opens: *"A Moment is a lock that stands on its own card."* Riv's proposed
solution **is the implemented design**:

- **Lock** (3.10): a phrase condition *inside a rule row* (gate, close-gate, mask row). Injects
  nothing; holds its row until the phrase appears in the newest user message or reply. Armed only
  once the rest of its row has fired; alone in a row, always armed.
- **Wait** (3.11): the same shape, counting messages instead of matching a phrase.
- **Moment** (3.13): a lock promoted to a named, reusable node. Happens once, stays happened,
  rewinds with the chat; can carry Gates for / Closes for; its own gate arms it; **never sends
  anything**.

A bare lock on an entry correctly refuses to save: locks exist only in rows; a free-standing phrase
detector is by definition a Moment. The promotion path already exists — **"Make it a Moment"**
(`piecebar.js:630–640`, `hero-bar.js:121`): moves the lock's phrases to a new Moment and turns the
lock into a link from it in the same row.

**Actions (discoverability only):**
- Word the three tooltips as a family (§3).
- Find the lock-on-card refusal path in `piecebar.js` (the drop Riv attempted) and make the
  refusal point somewhere: a toast/hint like *"A lock lives on a rule. Make a Moment for a
  stand-alone phrase."* — ideally offering the Moment directly.
- Precision for wording: locks modify **rule rows**, not "links" as such (a row can hold entry
  refs + locks + waits; the link is the row item's drawing). Keep "this rule" phrasing.

### 1.2 A Moment is an event, not a floating keyword
Correction to the note's mental model, for tooltip wording:
- A **keyword** is ST's scan: matches anywhere in the scan window, can re-fire, injects the entry.
- A **Moment** is WI Hero's own watch on the **newest** message: fires once, stays happened,
  injects nothing.

Riv's use case (information arrives late, with no hint it's coming) works precisely because of this:
a gated entry is kept out of ST's list until it opens, and the Moment itself sends no text — zero
foreshadowing. Recipes (for tooltip/Guide-adjacent copy, not engine work):
- Phrase trigger → entry gate row `[["the-moment"]]`.
- Pure time delay → no Moment needed: `[["storm", {"wait": 5}]]` opens five messages after the
  storm fires. A Moment's own gate can also arm it later ("only counts after The kiss").

### 1.3 Glue: one piece, two modes (`CONCEPTS.md` 3.6)
The note's either/or ("permanent on a condition, or attached to another's trigger?") — **both**:
- **Ride along** (glue link from a host): fires only when the host fires; stops when the host closes.
- **Hold** (glue on the card): from first firing, stays in every turn until something closes it.
  A hold with nothing that can close it stays on for the chat; WI Hero warns.

The ride-link tip is already mode-aware (`explain.js:72`, first branch). The generic/hold tip
(second branch) is what Riv flagged. **Action:** mode-aware copy (§3); no behavior change.

### 1.4 Undo scope (answered from `history.js:1–37`)
**Per book**, over everything WI Hero keeps for it: entry text, parameters, story logic, card
positions, link shapes, folders, new-entry defaults (`TRACKED`, line 25). **Camera excluded**
("looking around is not an edit"). Typing merges into ~1 s steps (`MERGE_MS`); a piece-bar strip is
one step on Done, none on Cancel; external edits reset the stack; limit 100. Not canvas-only, not
cross-book. Copy in §3.

---

## 2. The tooltip rule (systemic fix — do this before editing individual strings)

**Diagnosis:** in the `EXPLAIN` catalogue (`explain-meta.js:12–133`), the *substance* of most texts
is "Explain mode will not do it", and the generic `blocked.*` keys (lines 18–29) give every book
action the identical sentence. That is the pattern the note keeps hitting.

**Rule:**
1. `text` always says **what the thing does**, in one short sentence. Never mention Explain mode.
2. The Explain caveat is rendered **once, uniformly**, derived from `navigate: false` — a suffix
   line or badge in the tooltip UI (e.g. "Explain mode won't run this"), not part of `text`.
3. Strip every "Explain mode …" clause from existing `text` values.
4. Replace generic `blocked.command` / `blocked.setting` markers on book actions with dedicated
   per-action descriptors carrying real copy (§3). Keep `navigate: false` on them.
5. Keep the `navigate` classification exactly as is — this is a copy refactor, not a behavior
   change (behavior decision is §5).

---

## 3. Copy table

Current texts cited where they live; "→" is the proposed `text` (caveat comes from the rule above).

### Canvas
| Thing | Where | Current → Proposed |
|---|---|---|
| Zoom in / out | `shell.zoom` (meta:42); canvas tip `explain.js:156` | "Changes the size… The book is not changed." → **"Zoom in." / "Zoom out."** (per-button title; the pinch/wheel hint can stay as a second line on first show only, or go) |
| Zoom label | `shell.zoomLabel` (meta:43), `canvas.zoomLabel` (meta:128) | → "Back to 100%." |
| Undo / Redo | `shell.undo` (meta:45); TIPS.undo (explain.js:86) | → **"Undo the last change to this book — text, rules, or card layout. Moving the view doesn't count."** Redo: "Step forward again through what you undid." |
| Grip handle | explain.js:143 | "Drag it to move the card." → **"Drag to move the card. Its color is the strategy: green keywords, blue permanent, purple vectorized, gray off."** See §3.1 for the zoom question. |
| Glue — ride link | explain.js:72 (first branch) | Already good: "Sends {rider} every time {host} fires, key words or not." Keep. |
| Glue — hold | explain.js:72 (second branch) | "Keeps an entry going…" → **"Once this entry first fires, it stays in every reply until a rule closes it."** |
| Lock | TIPS.lock (explain.js:77) | Already row-worded; keep: "Holds its rule until someone says '{phrase}' in the chat." |
| Wait | TIPS.wait (explain.js:78) | Keep: "Holds its rule until N more messages pass." |
| Moment | TIPS.moment (explain.js:79) | Keep, tighten: **"An event marked by a phrase in the chat. Sends nothing; entries can wait on it or close on it."** |
| Tracker | TIPS.tracker (explain.js:75) exists; coverage gap in §6.3 | **"A value the model writes in its replies; the newest one is what gets sent."** |
| Tidy | `shell.tidy` (meta:44), `canvas.tools.tidy` (meta:127), TIPS.tidy (85) | → **"Tries to lay the cards out so the story reads better, and resets link ports. Undo puts it back."** |
| Legend | `shell.legend` (meta:47) | → **"The legend: what the line colors and card marks mean."** |

### Entry drawer (Hero panel)
| Thing | Where | Proposed |
|---|---|---|
| Search | `shell.search` (meta:38) | "Searches entries. Explain mode does not type." → **"Searches every book's entries and key words."** |
| Entry row | `shell.panel.row` (meta:56, no text today) | **"This entry. The colored dot is its strategy — and its handle to the canvas."** |
| Canvas dot | `shell.panel.dot` (meta:57) | → **"Lit when the entry is on the canvas. Drag it to place or move the card."** |

### Book actions
| Thing | Proposed |
|---|---|
| Active globally | **"Global = every chat uses this book when a key word matches."** |
| Linked to | `menu.links` (meta:76) → **"The characters and chats this book is linked to — they always use it, global or not."** |
| Rename | **"Renames this book. Its story progress carries over to the new name in every chat."** (accurate per README — rename in WI Hero, not ST) |
| Duplicate | **"Makes a copy of this book."** |
| Delete | **"Deletes this book and its snapshots. Undo for a few seconds; after that it's gone."** (accurate per `app.js:677–700`: hidden + Undo toast, then `library.remove` + `snapshots.removeAll` + settings cleanup) |

### 3.1 Grip at low zoom (note's "probably active only at a certain zoom level")
**Recommendation:** keep the grip explainable at every zoom — Explain mode should never have
targets that silently disappear. If it's too small to tap reliably at low zoom, enlarge its
*hit area* in Explain mode (e.g. padding on `[data-grip]` under `.explaining`), don't gate it.
Flag to Riv if he meant gating as a requirement.

---

## 4. Banner fix

**Location:** text `hero-shell.js:230`; CSS `app.css:1180–1181`.

**Problem:** `.explainban` is `white-space: nowrap` + centered absolute (`left:50%;
transform:translateX(-50%)`), so on a narrow phone the pill is wider than the viewport, clips both
edges, and visually covers buttons. (It's `pointer-events:none` except the button, so it doesn't
block taps — the complaint is visual.)

**Fix:**
- Cut the first hint as Riv asked. Phone: `'Tap anything outlined · tap again to follow · hold a
  piece for the Guide'` → **`'Tap again to follow · hold for the Guide'`** (adjust to whatever §5
  decides). Desktop text can lose its first clause too.
- CSS: `max-width: calc(100% - 24px); white-space: normal; text-align: center;` (or keep nowrap
  with the shorter copy if it fits at 320 px — verify). Keep it clear of the bottom bar.

---

## 5. Tooltip interaction consistency

**Current model** (`explain.js:293–382`): tap → tooltip + control becomes `armed`; second tap on
the same control → *follows* it (`navigate:'native'` lets the gesture through — the 0.47.0
navigation feature); tap on nothing → dismiss; long-press a canvas concept → Guide.

**Bug (fix regardless of the decision below):** after panning the canvas, `armed` persists —
canvas gestures return early at `explain.js:338` without clearing it. So a later tap on the same
control still *executes*, which reads as "I touched the screen to dismiss and it did something."
**Rule to implement:** any `pointerdown` whose canonical target is not the armed control clears
`armed` and hides the tip.

**Decision point — Riv picks one:**
- **Option A (recommended, keeps 0.47.0 navigation):** tap → tip; tap the *same* thing again →
  follow, but only when the tooltip explicitly offers it (show "Tap again to open" in the tip for
  `navigate:'native'`); tap anywhere else → dismiss. Consistent, and following never feels
  accidental.
- **Option B (the note's literal model):** any second touch dismisses; following happens via an
  explicit button inside the tooltip ("Open ›"). Maximally predictable, but trades away
  tap-to-follow as shipped.

---

## 6. Bug list (reproduce first, then patch)

### 6.1 Menu button not outlined
It **is** marked: `app.js:82–83` (`explainNode(menuBtn, 'shell.menu')`), the descriptor exists
(`explain-meta.js:31`, `navigate:'native'`), and the CSS covers it (`app.css:1170`,
`[data-xkey].xok` / `button.xok`). So this is a regression in the marking pass, not a missing
descriptor. **Start at:** `mark()` (`explain.js:274–285`) — the `canonicalTarget(n) !== n` filter at
line 280 is the prime suspect; check what `canonicalTarget` resolves the menu button to, and
whether `describeFor` returns its descriptor in Hero mode. Repro: enter Explain on a phone, inspect
`menuBtn.classList` for `xok`.

### 6.2 Two entry outlines linger after closing book actions
**Probable mechanism (verify):** `layer.close()` (`dom.js` `createLayer`) empties the layer and runs
closers but does **not** re-run `mark()`/render — `.xok`/`.xno` classes applied while a sheet was
open can linger on elements whose context changed. Second candidate: the "Show on canvas" flash
(`centerOn`, `canvas.js:713–727`) sets `hit` and clears it on a 1600 ms timer that a remount can
orphan. **Repro:** Explain mode → open book actions → close → observe which elements keep
`xok`/`hit`. **Fix direction:** call `scheduleMark()` after `layer.close()`; make
`endExplainState`/`stopExplain` sweep **all** `.xok`/`.xno` under the root (including `layerBox` and
tabbar); guard the flash timer against remounts.

### 6.3 Trackers "have no tooltips"
The tip exists (`TIPS.tracker`, `explain.js:75`) and `written → tracker` is mapped
(`guide.js:224`), so chips/ports/inspector pieces should already explain. **Likely gap:** the
written-value line on a tracker card (`.k.wval`, drawn at `canvas.js:259`) is not in `MARKABLE`
(`explain.js:445`) and has no `describeFor` path — tapping it falls through to the generic card tip.
**Fix:** mark the value line (add to `MARKABLE` + a `describeFor` branch returning the tracker tip
with the slot's name), and verify the piece-bar chip and inspector piece paths on a phone.

---

## 7. Feature move: the canvas dot is the entry's "Show on canvas"

The note: the presence-indicator + drag-handle dot should be the affordance, and the buried
menu action removed. Current state: the dot already exists in the Hero panel
(`shell.panel.dot`); "Show on canvas" also appears in entry/book actions and in the inspector
(`inspector.showOnCanvas`, meta:109) and Preview (`preview-page.js:168`).

**Task:** make the panel row's dot the canonical place/find affordance (tooltip per §3, drag to
place, lit when on canvas), and remove the duplicate from the actions menu Riv found. **Keep** the
inspector and Preview jumps — those are navigation, not placement. **Confirm with Riv** which menu
he means before deleting anything. Fix §6.2 first — the lingering outlines are attached to this
flow.

---

## 8. Tidy — algorithm review (invited in the note)

`tidy()` (`canvas.js:1091–1109`): re-runs `layout()`, resets every port (`delete c.ports`), saves,
redraws, fits, returns an undo closure restoring positions **and camera**.

`layout()` (`canvas-graph.js:200–302`) is a layered / Sugiyama-style layout:
- Units = packs (as one box) or single cards; predecessors from **Opens edges only** (close and
  mask edges excluded, line 215).
- Longest-path depth by relaxation, capped at `units.length` (finite on cycles, but **no explicit
  cycle breaking** — placement inside a loop is iteration-order dependent; at least deterministic).
- One barycenter ordering pass per layer (TB: rows sorted by predecessors' mean x, wide layers wrap
  downward for phones; LR: columns, loose cards wrap every `LOOSE_COL`).
- Unlinked cards go to the last layer.

**Verdict:** sound, deterministic, fine at canvas scale (O(V·E) relaxation, hundreds of cards max).
Known soft spots: residual crossings (single ordering pass — a cheap reverse sweep would improve
it), and close-links ignored by layering → long backward lines (already mitigated by the faint
close-line rendering on phones). **No rewrite needed.**

**Add tests (it was never tested):**
1. Idempotence: tidy twice → identical positions.
2. No card overlaps; pack members stay inside their frame.
3. Undo restores positions, ports, and camera exactly.
4. A cyclic book terminates and is stable across runs.

---

## 9. Out of scope / leave alone

- **Guide content** — the note explicitly excludes it.
- **Preview** — untested this pass, no feedback; leave as is.
- **Engine semantics** of Lock/Wait/Moment/Glue/Undo — §1 settles them as designed.
- The `navigate` classification and the long-press-to-Guide shortcut — unchanged unless §5 Option B
  is picked.

## 10. Verification

- `node --test`: `test/explain.test.js`, `test/explain-meta.test.js` (catalogue changes will need
  fixture updates — the rule in §2 changes many `text` values).
- `e2e/explain.mjs` (the Explain pass), `e2e/polish.mjs`, `e2e/controls.mjs`.
- Manual phone checks: banner at 320 px and 390 px wide; tap-dismiss consistency after a pan;
  menu button outlined; book actions open/close leaves no marks; tracker value line explains;
  grip tappable at the phone's default fit zoom.
- New e2e assertions worth adding: §5's armed-clear rule; §6.2's no-lingering-marks check; §8's
  tidy tests.