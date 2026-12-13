# Trackers, writable fields and conditions

Open design discussion, 2026-12-08. [TRACKERS.md](TRACKERS.md) describes the shipped system. This draft records the direction so far. The names and canvas controls are provisional.

## Where the model writes

“I built an inventory tracker” describes something an author made. The piece they give the model is a **writable field**. It can occupy the whole text of an entry or a mask, as a written slot can today. The proposal also lets an author place fields inside that text. A single character sheet could hold fixed prose and several independently writable fields. Updating one field preserves the prose and the other fields.

The author chooses how specific each field should be. *Purse* might hold “a bent silver key, some loose coins and a letter.” That’s useful story content on its own. The same sheet can have a *Gold* field that holds a number. For gold, silver and copper, an author can keep one free-form account of the purse or use a separate field for each balance they want to compare.

The book author can enable **Append only** for a field. Each model write to that field adds new text after the existing content. WI Hero applies the configured behavior automatically. The model only supplies the text to add.

## Placing a field in a note

The proposed note editor has Text and Trackers modes. The control at the top of the note and a Tracker piece dropped onto a canvas entry both lead into Trackers mode. Turning selected text into a value field preserves the entire selection as its authored starting value.

A field can also be placed directly in a blank note. Dropping Gold inserts its template at the chosen position. Dropping a plain writable field inserts a highlighted line where the model's text will appear. Placement keeps the author in the note. The prompt editor opens only when the author deliberately taps its control.

Value templates can supply an editable prompt. For custom fields the author decides what belongs there. An empty prompt gets a quiet cue in Trackers mode so the author can discover it before opening the editor. Inside the editor, dim placeholder text can illustrate what to write. The placeholder is an editing hint and stays out of the model's instructions.

## Book manifest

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

## What a condition can read

The author's starting value supplies entry content. Field logic waits for a write. Gold authored as `120` can appear in the opening prompt while a gate on `Gold ≥ 100` still waits. A later write of `120` qualifies even though the displayed balance looks the same.

Clearing Gold leaves it unset for live comparisons until the next numeric write, even if the entry displays its starting text again. A qualification already remembered by a gate survives the clear.

A **condition** can read a field directly. On the canvas the connection might come out of the character sheet, but the author needs to be able to say which field it reads. A text condition can test an exact value such as `Route = mine`. A number condition can make a comparison such as `Gold ≥ 120`. Several conditions can read the same field.

Text conditions compare the whole value, ignoring capitalization, surrounding whitespace and a single trailing period. The field keeps the original text for display. For `Outcome = success`, `Success.` matches. A question mark carries meaning, so `success?` takes the `else` route if one is wired. The same applies to distinct values such as `partial success` and `unsuccessful`.

The model supplies any judgment about the fiction. For example, an author can ask it to write `mine` when the player commits to taking that route. WI Hero can then test the recorded value. Likewise, using `Location = market` requires an author to create a Location field and tell the model whose location to record and when to update it. Writing on arrival and departure can suffice. The field holds the last reported location. The Market entry firing establishes only that it fired.

## Tracing fields on the canvas

An entry can hold any number of fields. For each source and destination entry pair, WI Hero allows at most one distinct field from the source to supply logic to that destination. Gold can feed both Deal and Toll. Once Gold feeds Deal, trying to wire Location from the same sheet to Deal raises an author notification and leaves the existing wiring intact. The notice identifies both fields and the destination, for example “Deal already uses Gold from Character Sheet. Choose which field should feed Deal.” A link from the sheet's own firing is an entry dependency and can coexist with the field link.

The sketch gives each field its own connection point on the entry. A dependency on the entry firing starts at the entry's ordinary connection point. A dependency on Gold starts at Gold, even when both links lead to the same gate.

A single field could show its label at rest. Several fields could fold down to individual dots and unfold into named rows when their entry is selected. On a busy canvas, field links could dim until either end is selected. Selecting a field or a receiving gate should make the relevant relationships traceable. Placement and styling are open.

## What a gate remembers

The author chooses how to use a comparison or a combined requirement. Take `Gold ≥ 120 AND Location = market`.

- **While true.** A merchant's deal is eligible while both comparisons hold. If the player spends down to 80 gold, the deal waits. It can become eligible again on a later visit. Falling below the threshold needs no explicit else or close gate. Closing the deal would retire it for this story branch.
- **Once met.** A guild invitation requires the player to have held 120 gold at the market. WI Hero remembers the first time the whole requirement holds. A courier can deliver the invitation later, after the player has left. The qualification counts even if the deal never fired.

The scope of memory matters. If the author remembers **each comparison independently**, having 130 gold at home and later arriving at the market with 80 satisfies the two milestones. If the author remembers **the combined requirement**, that sequence never qualifies. Remembered qualifications rewind with the story. A gate that specifically needs the deal to have fired can still use the existing firing condition.

## Choosing a route when a field is written

A quest author asks the model to write the Outcome field when the quest concludes. WI Hero uses that write to choose what will await the player at the inn. The field prompt describes how to report the outcome. The mapping and both possible inn events stay out of the model's prompt while it writes the quest. The chosen event can enter the prompt when the player returns.

An `if Outcome = success` branch takes a write matching `success`. Its `else` takes every other nonempty written status, including one the author never anticipated. The author only has to name the success case. Omitting Outcome leaves the routes alone, even if the field already holds a value. An explicit empty write tells WI Hero to hold the route decision.

The [switch rework](COOL_FEATURES.md#212-switches-and-the-rotating-pool) gives the author a commitment parameter. A switch can lock the route chosen by the first nonempty write or allow later nonempty writes to choose a different route. In both modes the field keeps its latest value for other uses. Gate memory still belongs to each requirement.

## Receiving a numeric write

A numeric field gives WI Hero a chance to handle small drifts in the model's output. Suppose the book expects `Gold: 120` and receives `Gold: one hundred and twenty.` The proposed reader can recognize the field using the book's syntax and interpret the number words as 120. Comparisons can use that number. An author may want amounts written in words, so recognition and rewriting the displayed or prompted value as digits are separate concerns. Making normalization optional is an idea to tune.

The intended repair is an unambiguous change of form. If Gold holds `120` and the model writes `90 or 100`, WI Hero keeps the last usable balance and skips routing for that write. A field awaiting its first usable number stays unset. An explicit empty write still clears the field. Accepted numeric formats and the precise effect of the normalization control remain open. Testing a balance also leaves arithmetic such as deducting a price as a separate design question.

## Showing field writes in the chat bubble

Users can choose which field interactions appear in the chat bubble, including updates, clears, appends and rejected writes. They can show all of them or select the kinds they care about. Each interaction gets a short summary with details available in place. For example, “Gold write rejected” can expand to show that the model wrote `90 or 100` and WI Hero kept `120`. The default selection and exact controls are open.

## Where the discussion paused

WI Hero reads a completed reply's writes together. The next generation's gate checks use the resulting values. This also gives a defined result if an existing book contains conflicting field wiring: line order across fields cannot create a temporary qualification.

Field editing, write syntax and instructions still need design against the shipped behavior. The sketch illustrates where a field and its outgoing condition might appear. The UI and implementation order remain open.
