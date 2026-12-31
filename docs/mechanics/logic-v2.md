# Logic V2 runtime

Hero opens on the Logic V2 canvas. See the [design](../design/logic-v2.md) for the authoring decisions. Legacy pieces stay separate. No migration runs on load.

## Setting up the canvas

A plain book starts empty on the canvas. Drag a drawer dot onto the grid or tap the dot to place an entry. Creating an entry in the drawer opens its note and leaves it off the canvas. Long-press empty space to place an existing entry or create one there. Placement lives in the editor settings. The entry can still activate in SillyTavern when it's off the canvas.

Use **Take off canvas** on a card or selection. For a mixed selection, the editor lists the protected cards and offers to take off just the unconnected ones. To clean up a saved layout from 0.50.0 or 0.50.1, open the menu and choose **Take unconnected entries off canvas**. Undo restores those positions. Linked cards and pack members stay visible.

Select entries in the drawer or Shift-click cards and tap **Pack** to wrap them. With no selection, tap **Pack** and then tap empty space, tap an entry or draw a rectangle. The rectangle picks entries and Moments by their centres. Drop a selection into an existing pack to add the group in one step. A Moment inside a pack listens while open and can close its own pack. Packs and greetings stay outside packs.

Tap a branch and choose **Shape link** to move its sockets, drag a hollow point into a bend or change the style of a segment. Socket sides are shared by all links on that socket. **Done** saves the shape in local layout settings. **Cancel** discards the edits.

## Pools

A **Pool** draws one random eligible candidate per signal. Each draw belongs to the current chat branch. There are no weights, refills or timers for how long a draw lasts.

1. Choose **Pool**. Tap empty space, draw around entries or start with a selection.
2. Drop entries into the zone to put them under pool control. To keep an entry available elsewhere, use **Alias** instead. The alias takes part in normal priority resolution once drawn.
3. For a whole pack, use **Alias** on its title and tap the pool, drag the title with Alias armed or use **Add pack alias**. The original shows its controlling pool. Only the title appears inside the pool. The pack keeps its own gates, entries and layout. Its conditions make it eligible, but it opens only when drawn. A pack can belong to one pool.
4. Connect an **Opens** link to **Draw when**, or use **Draw next** in the chat bubble under **Pools**. A condition draws when it becomes true. A Moment can request a draw on every matching message. Use a Moment outside the pool as the trigger.

A drawn pack stays Open until its closing conditions apply. Include a Permanent entry in it if the scene needs immediate context. For an entry or entry alias, Hero requests inclusion on the next generation even without a keyword match. If SillyTavern leaves it out, it becomes available for another draw. After delivery, normal activation settings apply.

By default, requests during an Open episode are ignored. Enable **Allow simultaneous episodes** to accumulate scenes. When all candidates have been drawn, the pool reports **Closed** without closing the episodes. You can connect this output to the next pool. **Delete pool** releases membership and removes its aliases while preserving the original entries and packs.

The bubble separates **Activated**, **Pools** and **Trackers**. Pools lists the candidates, remaining count and last request. A pending draw is distinct from confirmed delivery. Rewinding restores the earlier branch state.

## Pack aliases

Place the original and the pack on the canvas. Choose **Alias**, tap the original and tap the pack, or drag the original into the pack with Alias selected. The original stays in place. Select several placed originals first to create inherited aliases together. Tap a dashed ↗ card or the pack row under its original in the drawer to edit or remove it. The original and the pack both list their aliases.

Drag a dashed alias card to rearrange it inside its pack. On touchscreens, hold briefly before dragging. Leave room for the card or enlarge the pack first. Moving an alias changes only its local position and supports Undo. Pack titles use the top and side edges for links so external routes can go around the pack body.

For example, Margaux can be Permanent during Presentation and listen for specific keywords during Consultation. The highest priority among Open packs wins. Ties use the first alias in the original's list. A failed keyword or probability check never falls back to another alias or the original. Outside those packs the original strategy resumes.

The winner temporarily makes a Waiting entry Open, including outgoing state checks, tracker reads, writes and teaching. This works even if the original's own parent is Waiting. Off, Closed and blocked still win, including a closed parent. When access ends, a live condition follows the new state. A latched condition stays met and tracker values survive.

The original owns the ordered array. For example, the following replaces the primary keys and requires at least one secondary key.

```json
{
  "aliases": [
    { "pack": "presentation", "priority": 200, "permanent": true },
    { "pack": "consultation", "priority": 100, "keys": ["Margaux"], "secondary": ["doctor", "appointment"], "selectiveLogic": 0, "probability": 80 }
  ]
}
```

Priority defaults to 100. Omit strategy settings to inherit. Use `keys` for keywords and optionally `vectorized: true` for vector matching. Secondary matching uses native ST modes. An empty secondary list clears inherited restrictions. Omit probability to inherit. Aliases have no independent sockets. Older saved alias conditions remain readable. The editor creates pack-only aliases.

WI Hero passes a temporary copy to SillyTavern before hashing and scanning. The stored entry and native UID stay intact. Changes to effective native settings can change ST's timed-effect hash. Preview remains an approximation and can show the original activation alongside an alias.

## Try Search

Import [WIHero-Search-V2.json](../../examples/WIHero-Search-V2.json) as a World Info book, enable it in a fresh chat with WI Hero active and say “I look for Pip under the bed.” Anouk helps, the bed clue can match, and the model receives an Outcome instruction. Anouk's original keyword remains usable outside Search.

A reply containing `[Outcome: found]` ends Search and unlocks the address on Pip's collar. Swipe that reply to one without a write and Search stays open. A reply with `[Outcome: gave up]` ends the search without the address. You can also send the write yourself to affect the immediate generation. The original book stays unchanged.

## Book format

Each object has a book-local ID and a `logic` object under `extensions.wihero`. A plain `{ "id": "road", "logic": {} }` uses the ordinary ST disable switch and starts Open when enabled. Its ST keywords or Permanent setting still determine whether it is requested.

| Setting in logic | Meaning |
| --- | --- |
| `when`, `until` | Opening and closing gates. A flat array is one AND row. An array of arrays gives OR alternatives. Omit a gate for no restriction. |
| `live: true` | Recheck the opening gate each step. Otherwise remember qualification on this branch. Mixed alternatives store a boolean array in row order. A complete false row latches the opening, while true rows qualify only while satisfied. |
| `delay: 2` | Wait two completed replies from qualification. A continuation recomputes the combined reply once. |
| `pack: true` | Functional entry with no lore. An entry or Moment references the pack with `parent: "search"`. No nested packs. |
| `moment: true` | One occurrence per branch. Native keywords are the phrases. Optional `by` is `user` or `char`. A close without occurrence never satisfies a Moment test. |
| `enabled: false` | Turn off a functional pack or Moment. Store functional ST entries disabled with empty content. |
| `masks` | Ordered array of objects with unique `name`, `content`, optional `when` and `live`. The last qualifying mask wins. |
| `aliases` | Ordered [pack overrides](#pack-aliases) on an ordinary entry. Each names a pack. |
| `text`, `fields` | Put the template in `text` and ordinary fallback prose in native content. A template or mask can include `{{field:gold}}` anywhere. |
| `manifest` | The book's hidden v1 metadata entry (`logic.manifest`), found by that own property, never by ID or order. It stays disabled, keywordless and out of lore, lists, canvas, counts and references. Omitted settings use v1 defaults: tracker syntax `[{label}: {value}]` / `<{label}>` / `</{label}>`, teaching on at depth 1, and new fields `{by:'char',shape:'line'}`. |

### Book manifest

The [v1 schema](../design/manifest/v1.schema.json) describes the hidden metadata record. WI Hero creates it on the first V2 edit or book settings save. Opening a book leaves it alone. Editing a book with an unnumbered record upgrades that record in the same save and preserves the existing tracker settings.

Open the Hero canvas menu to manage the book.

- **Tracker syntax and instructions** sets book-wide syntax and teaching. The speaker and format defaults apply only to new fields. Existing fields without a speaker still accept both.
- **Save shared layout** copies card positions, pack sizes, pinned sockets, edited routes and greeting references into the book. WI Hero lists placed native entries that need stable IDs and asks before assigning them. Unplaced entries stay untouched.
- **Use shared layout** replaces your local arrangement in one undoable step. A new device uses the shared layout automatically if it has no local arrangement. Even an intentionally empty local canvas takes precedence.
- **Remove shared layout** clears the snapshot in the book. Local dragging, zoom, exact alias positions and personal preferences stay on your device.

Problems lists affected entries when a record is malformed, duplicated or unsupported. WI Hero suspends V2 logic, teaching and writes for that book. Native lore and other books keep working. If only the layout is damaged, story rules continue working. Replace or remove the damaged layout before changing book settings.


### Gate items

- `{"id":"road","state":"closed"}` reads effective state. The other testable states are `open` and `waiting`.
- `{"moment":"begin"}` tests an occurrence. It sends no lore.
- `{"char":"Alice.png","greeting":3,"fp":"…"}` tests an opening. Use the existing greeting fingerprint. A broken or inactive reference stays unmet.
- `{"id":"purse","field":"gold","op":">=","value":100}` compares an Open owner's field. Equality is the default. Text supports `=` and `!=`. Numeric fields also support `<`, `<=`, `>` and `>=`.

### Fields

Each field needs `id` and `label`. Optional settings include `start`, `prompt`, `shape` (line or block), `by` (both when omitted). The editor creates character-only, single-line fields. **Advanced** sets who can write and displays an example in the book's syntax. Older field teaching settings are retained as metadata. Only effectively Open owners listen, supply instructions or expose values. Waiting preserves prior values. Labels and prompts expand `{{user}}`. Two listeners resolving to the same label in one book skip the ambiguous write. An empty write clears the value and renders as empty text.

- Replacement takes the final write. `append: true` concatenates all additions in order, without adding whitespace.
- `numeric: true` accepts signed decimals, simple units such as `100 coins` and basic English integers through 999. A rejected write leaves the prior value. A signed amount is an absolute balance.
- `list: true` starts with an array of strings. `[Inventory: + a small, damaged compass]` appends one item, including the comma. A minus removes the first exact match. Duplicates are allowed. List comparisons are deferred.

These syntax and rendering choices are provisional. Write results are in the snapshot's `fieldEvents`. The V2 note editor manages fields and the book menu on the graph manages tracker syntax and instructions. The legacy chat bubble does not display V2 writes.

## Runtime checks

Run `node test/logic-v2.test.js` for focused cases or `node --test` for the whole suite. [The host test](../../e2e/logic-v2.mjs) uses the [disposable ST setup](../../e2e/README.md) with the mock model. It creates a temporary book from the example and changes the test chat.

Preview and Catch up use the same state transitions. Alias keywords use Hero's chat-window matcher. They cannot reproduce all of ST's recursive matching and external scan sources. ST still controls budgets, timed effects and filters. Activation history is based on the host activation event. A recorded activation alone cannot establish what survived final prompt construction.
