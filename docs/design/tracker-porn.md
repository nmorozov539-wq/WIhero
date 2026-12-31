# Trackers V2 — writable fields and conditions

Design discussion, 2026-12-15. See [current tracker mechanics](../mechanics/trackers.md) for the shipped system. V2 records the agreed direction, with proposals and open questions marked below. The examples illustrate writes in one possible book syntax.

## Where the model writes

A field is an area of an entry or mask the model can update. It can occupy the whole note or sit inside authored prose alongside other fields. Updating one preserves the rest. A tracker is what an author builds with these fields.

An author writes “Anya is wearing a blue dress” and makes “a blue dress” writable. The note can still use keywords or be Permanent. If the author later connects a condition to Outfit, the field keeps its identity, prompt and chat history. There is no conversion step between Normal and Hero mode.

Keep four things separate:

| What | Outfit example |
| --- | --- |
| The note stores a reference at the chosen position | Anya is wearing *[field ID]*. |
| The chat holds the current value for this swipe | a red coat |
| The note can render the value in prose | Anya is wearing a red coat. |
| The book defines how the model writes a change | `[Outfit: a red coat]` |

Authors should rarely have to see the syntax. Whether the model also sees a labelled value in the injected note is open. The write instructions must still explain how to address the field.

Ordinary writes replace the value. With **Append only**, WI Hero adds the supplied text after the existing content. The writer supplies only the addition. Numbers and lists have further rules below.

## Placing a field in a note

The proposed note editor has Text and Trackers modes. The control at the top of the note and a Tracker piece dropped onto a canvas entry both lead into Trackers mode. Turning selected text into a value field preserves the entire selection as its authored starting value.

A field can also be placed directly in a blank note. Dropping Gold inserts a numeric field at the chosen position and leaves the amount to the author. Dropping a plain writable field inserts a highlighted line where the model's text will appear. Placement keeps the author in the note. The prompt editor opens only when the author deliberately taps its control.

The author supplies the field prompt explaining what to record and when. A Custom field starts with the book's syntax. A preset such as Gold can supply an editable prompt, numeric settings and a write format. The starting value comes from the author, including any selected text. A preset never decides how much gold someone has.

Flag an empty prompt quietly in Trackers mode. The prompt editor can show an example as placeholder text. Keep that hint out of the model's instructions.

## Book manifest

See the [Book Manifest v1 design](manifest/README.md) for the versioned storage contract and migration rules.

WI Hero silently creates a book's manifest when the author places the first WI Hero logic piece in that book. Until then, the book has no manifest. WI Hero reads the manifest first to recognize the book and load its book-wide settings, such as tracker syntax, before interpreting individual entries. Fields, masks, gates and other entry-specific logic travel with their owning entries in their extension metadata.

The manifest is disabled, has no keywords and stays hidden in WI Hero's normal book and canvas views. In native World Info its first visible text should explain its purpose: “WI Hero book manifest. Keep this entry disabled. Enabling it can add setup data to the model's context.” That warning belongs in a human-readable comment or header so the manifest data can still be parsed as structured data.

The manifest and per-entry metadata should both survive standalone lorebook and embedded character-card round trips, including edits to a book originally imported from a card. Personal display preferences belong to the user, and live field values belong to the chat and swipe.

## How a write finds its field

Each field has a stable internal ID and a short, editable label. The entry or mask holds a reference to the ID wherever the value belongs in its text. Conditions and saved chat values refer to that same ID. Moving a field within the sheet, editing nearby prose, or renaming its label preserves those connections.

The model addresses the field by its label in the book's syntax. With one balance, `Gold` is enough. With two, the author might use `{{user}} gold` and `Anya gold`. If the persona is Riv, WI Hero teaches and recognizes `Riv gold` using the same expansion. A field's description explains ownership and what to record, so a literal label like `Player gold` can also carry the instruction “Gold coins carried by {{user}}.”

On each write, WI Hero matches the resolved label among the fields listening for that reply. If only Anya's balance changes, `[Anya gold: 35]` updates her field on that chat snapshot. The other fields keep their values. If the persona is also named Anya and the two labels resolve to the same address, WI Hero flags the collision and skips the ambiguous write.

## Forming prompts for the writer

WI Hero should be able to form instructions from the fields currently listening. The author supplies the meaning of each field and can explain when the model should update it. WI Hero knows its resolved label, expected write form and current value. For example, two gold fields can each give the writer the owner's name and current balance. Editable samples for common uses such as inventory and location would give authors a starting point.

The exact prompt wording and delivery are deferred. Whether to send one message or several, where instructions belong in the preset, and whether SillyTavern variables could help assemble or place them remain open.

## When a field listens

In [Logic V2](logic-v2.md#waiting-and-conditions), trackers work only while their owner is effectively Open. Waiting pauses writes, instructions and access to field values. Reopening restores access to the stored values. For example, put a Clues tracker on the Open investigation entry if its value unlocks a Waiting quest.

We shelved per-field teaching gates. Ordinary entry and pack gates can already limit tracking to a scene. See the [shipped rules](../mechanics/trackers.md) for the current whole-slot implementation.

### Prompt caching and cost

Does rotating tracker instructions in and out actually save money? Compare sending instructions for every Open entry with sending them only for Open entries whose lore reaches the model on that request. An Open entry can miss a keyword match or lose its place under the lore budget. It still accepts writes under either policy.

Replay the same turns with a permanent inventory and a cast of occasional characters. Compare total billed cost across the chat, including cache writes, cache reads and uncached input where the provider reports them. Check how much of the prompt stays reusable when instructions change, including changes to current tracker values. A shorter prompt could cost more if it breaks reuse of a long prefix.

Also check whether the writer has enough context to update each field when its owner's lore is absent. Leave delivery and placement to the architecture pass. The mobile editor needs no control for this decision.

## What a condition can read

An authored starting value counts as soon as its owner is Open. If the owner starts Open, Gold starting at `120` satisfies `Gold ≥ 100` before the first reply. The writer can omit an unchanged balance indefinitely. A later write of `120` is a write even though the balance did not change. Starting a chat with that balance does not itself choose a write-triggered route.

An explicit clear leaves the value unset for live comparisons. A remembered qualification survives. Resetting to an authored value would restore its comparisons. How to expose reset and render a cleared field, especially a written mask with fallback text, remains open.

A condition reads a specific field by ID. Several conditions can read the same field. Text supports whole-value comparisons such as `Route = mine`. Authors can mark a field numeric to enable comparisons such as `Gold ≥ 120`.

Text conditions compare the whole value, ignoring capitalization, surrounding whitespace and a single trailing period. The field keeps the original text for display. For `Outcome = success`, `Success.` matches. The values `success?`, `partial success` and `unsuccessful` all fail that comparison.

### Finding Pip

Pip disappears. A Moment opens the entries for the bed, wardrobe and curtains. Now even a broad keyword like *bed* can bring a clue into the prompt. “I refuse to look under the bed” might earn a joke, a hint or silence. The writer decides. The entry firing proves only that the clue was supplied.

Put an Outcome field on an entry that can listen throughout the encounter. Ask the writer to report `found` when Pip is discovered or `gave up` when the search ends unsuccessfully. Either result closes the remaining clues. An empty wardrobe alone ends nothing. The opening and closing gates already delimit the search, so the author need not maintain a separate Searching flag.

## Tracing fields on the canvas

Several fields on one sheet can feed the same destination. Store each condition's source field independently. A dependency on the sheet firing can coexist with them. A compact canvas may bundle those connections into one line. Selecting it or the gate should reveal every field, test and group without changing the underlying rules.

The sketch gives each field its own connection point on the entry. A dependency on the entry firing starts at the entry's ordinary connection point. A dependency on Gold starts at Gold, even when both links lead to the same gate.

A single field could show its label at rest. Several fields could fold down to individual dots and unfold into named rows when their entry is selected. On a busy canvas, field links could dim until either end is selected. Selecting a field or a receiving gate should make the relevant relationships traceable. Placement and styling are open.

## What a gate remembers

Memory belongs to the receiving requirement. **Once met** is the default. Authors can choose **While true** for a live comparison. Two gates can read the same field with different memory settings.

Take a disguise described on one sheet by `Coat = red AND Badge = brass`.

- **While true.** A note about how guards address uniformed couriers is eligible while both match. Taking off the coat makes it wait. Putting it back on restores eligibility. No close gate is needed.
- **Once met.** A later witness can describe the complete disguise if both pieces were ever worn together. Qualification counts even if the guards' note never fired.

Remembering each comparison independently would count wearing the coat yesterday and the badge today. Remembering the group requires both at once. Remembered qualifications rewind with the story.

## Choosing a route when a field is written

A quest author asks the model to write the Outcome field when the quest concludes. WI Hero uses that write to choose what will await the player at the inn. The field prompt describes how to report the outcome. The mapping and both possible inn events stay out of the model's prompt while it writes the quest. The chosen event can enter the prompt when the player returns.

**Deferred proposal for tracker writes only.** An `if Outcome = success` branch takes a write matching `success`. Its `else` takes every other nonempty written status, including one the author never anticipated. The author only has to name the success case. Omitting Outcome leaves the routes alone, even if the field already holds a value. An explicit empty write tells WI Hero to hold the route decision.

The [shelved switch proposal](switches-v2.md) considered a commitment parameter. A switch can lock the route chosen by the first nonempty write or allow later nonempty writes to choose a different route. In both modes the field keeps its latest value for other uses. Gate memory still belongs to each requirement.

## Receiving a numeric write

The author controls numeric typing. A text field containing `120` can stay text. Once marked numeric, a field stays numeric until the author changes it. Adding or removing a gate never changes the source type.

| Incoming value | Result |
| --- | --- |
| `100` | Accept 100 |
| `One hundred` or `100 coins` | Normalize to 100 and report the repair |
| `190 and 79` or `90 or 100` | Reject, keep the last usable balance and skip routing |
| Explicit empty write | Clear |

Without a previous usable balance, rejection leaves the field unset. The aim is to repair unambiguous forms. Accepted formats and whether to preserve the original wording for display remain open.

### Relative writes (proposal)

After buying an apple, the writer reports a deduction of five. WI Hero applies it to 120 and stores 115. The model supplies the amount. The author need not define a purchase rule. Automated consequences are a [separate parked idea](../COOL_FEATURES.md#explored).

`[Gold: -5]` illustrates the ambiguity with setting a negative balance. Decide how to distinguish those operations, whether to allow both and what happens without a balance. Test two distinct purchases of five against processing one purchase twice.

## Lists

**Agreed direction.** Keep a structured collection behind an ordinary field. Authors can add or remove items incrementally without seeing JSON. Losing an apple from a five-item inventory should leave the four other items untouched. A compass described as “small, slightly damaged” must survive as one item. Display punctuation need not define item boundaries.

**Illustrative syntax.** `[Inventory + A small, slightly damaged compass]` supplies one item. `[Inventory - Apple]` asks to remove one. The starting-value editor, boundaries, duplicate handling and removal matching need a separate design pass.

**Logic deferred.** V2 does not specify list comparisons or individual item connections. Decide what a wire to a Silver key would follow if the key disappeared and another arrived. A fixed equipment slot may have an identity that a changing list member lacks.

## Showing field writes in the chat bubble

Report repairs, unexpected input and rejections alongside ordinary updates, appends and clears. Let the user choose which kinds to show. Expand “Gold write rejected” to see the original `90 or 100` and the retained `120`. A repair should show both the incoming words and the accepted number. Defaults and controls remain open.

## Timing and checks before implementation

An eligible user write can affect the reply to that message. Read the character's writes together once the reply is complete. The next generation sees the result.

- **Replacement** uses the last match for the field. Three successive Gold writes of 120, 115 and 110 expose only 110 to gates.
- **Append and list operations** apply every valid operation in message order. Gates see only the final result.

All gates evaluate against the same snapshot of the updated values before any resulting state changes take effect. Swapping the order of writes to different fields cannot create a temporary match. A single write can both [close Search and qualify a follow-up](logic-v2.md#a-search-at-home).

Test editing, continuing, regenerating, swiping and rewinding. Reprocessing the same reply must not apply a change twice, and two distinct identical changes must both count. Relative writes remain a proposal. Prompt delivery, field lifetime, exact syntax and implementation order remain open.
