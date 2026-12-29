# Cool features

A bank of ideas for WI Hero. A rough thought belongs here as much as a worked example. Add it wherever it fits. [TODO](TODO.md) holds the work we’ve decided to take on.

## Ideas

### Canvas and editing

- A minimap and named bookmarks for jumping around a big canvas.
- Select a card’s neighbours or a whole chain. Align or evenly space a selection.
- A knife that cuts every link crossed by a stroke.
- Fold a pack or chain into one card.
- Copy cards between books, keeping links whose two ends were copied together.
- Drag a ready-made chain, fork, key and door, or tavern hub onto the canvas.
- Give folders motifs and show their symbols on cards when zoomed far out.
- Show folders and the book picker as tiles. Home already has its own tile view.
- Find and replace across entries. Help convert an existing lorebook into a story.
- Tap a link to jump to the other end.

### Playing and inspecting a story

- Preview several turns. Scrub a timeline across branches or inspect the canvas as it was at a particular message.
- Compare swipes. Rehearse a pretend message without generating a reply.
- Show which branches never fired across a collection of saved chats.
- Estimate how many tokens the currently open and held entries would inject.
- Mark closed cards or add a divider to the chat when a chapter opens.
- Give players a spoiler-free view. Explore group chats and group greeting selection.
- Let a player pick from model-generated choices locally. What happens to unused choices after a swipe? Can the player cancel or write a different answer?

### Product experiments

- Ship the editor and Hero mode separately.
- A separate ChatHero extension could use tracker values for a time dial, floating displays, an in-story phone or an Obsidian bridge.
- Preferences for confirming a mode switch, opening an entry in a new tab and the second-tap timeout in Explain mode. Each setting adds combinations to test.

## Explored

**Per-field teaching gates (shelved).** Restricting instructions separately from writes adds wiring for a narrow use case. A writer may lack the context to track a hidden event anyway. [Trackers follow their entry](design/tracker-porn.md#when-a-field-listens), so ordinary gates can cover scene-specific tracking.

### Orphaned books

Riv imports characters and their books to read them, then deletes the characters. The books stay behind. A “Delete its book too?” prompt could solve the problem at deletion time. A remembered link history could help with later cleanup, but only for links observed since installation.

An unlinked book might be a template. A formerly linked book might still be shared, global, attached to a persona or used in another chat. WI Hero only sees the open chat’s attachment. Keep those cases distinct before offering deletion.

### Book management

- **Merge.** Bring B into A. Show collisions in names, keywords, near-duplicate text and pack names. Offer keep both, keep A or keep B. How do references and chat history survive?
- **Split by pack.** Export a quest with its gates, switches and masks. Decide what to do with links that cross the boundary.
- **Drag into a pack.** Entering a frame is easy. Pulling a card away currently stretches the frame. Try a deliberate gesture past the edge or a modifier. Leaving `town/inn` should preserve membership in `town`.

### Composing entries

Let an author assemble one piece of prompt text from separately maintained entries. Emilie’s outfit could sit inside her lorebook description without editing the character card. [Writable fields](design/tracker-porn.md) may already cover that example. A banquet hall description with sections for present guests, ongoing events and relevant secrets would test whether we need more.

SillyTavern already joins ordinary entries in the same Before or After group with newlines. The potential gain is control over placement inside a larger passage. Decide how to handle a missing parent, duplicate delivery, recursive references, token budgets and structured formats. Respect the [entry availability rules](design/logic-v2.md#four-entry-states).

### Why didn’t it fire?

An entry can match a keyword and still send nothing. Use **Waiting** for a condition that can become true and **Closed** for an entry that has finished on this branch. Explain what will open it or what closed it. An entry page could explain the consequence without needing an open chat.

A “held back” chip in the chat bubble would need the scan to record matches that were blocked. A pool would also have to distinguish an eligible event that lost a draw. Preview only explains its own pretend exchange.

### Story logic

- **Authored consequences.** An apple costs five. The model reports a purchase and WI Hero deducts the price. With [relative writes](design/tracker-porn.md#relative-writes-proposal) the model supplies the amount instead. Who updates Gold and Inventory? How do we distinguish two purchases from replaying a reply?
- **Anchor entries.** While Pip’s search is open, a pack could admit broad keywords like *bed*. An open anchor may never have fired. Explore shared pack gates, circular dependencies and fresh history for repeated scenes.
- **Endings.** A gated ending closes the rest of the book when it fires. That could support an ending counter, a player view and a dead branch report.
- **Pack kinds.** Chapters could close the previous chapter. Arcs could track progress across chapters. Today a pack is a tag.
- **Event-driven cycles.** Rotate dawn, day, dusk and night masks when a phrase or a written value marks a change in the story. Can ordinary gates cover it?
- **Conditional glue.** Start holding a rider only after a gate opens. Until then, let it follow its own rules.
- **Semantic locks.** Matching by meaning needs an embedding service, a threshold, a saved result for rewind and an answer for Preview when the service is unavailable.
- **Reuse a value.** A `{{wihero::label}}` macro could quote the same value inside another entry or Author’s Note. A phrase like “the storm ends” could clear a slot.
- **Explicit writes.** Could “when X is written” be a gate item even if the value stays the same? See [tracker conditions](design/tracker-porn.md#what-a-condition-can-read).
- **On-demand events.** A player presses Move story forward without seeing the options. The [tavern design](design/switches-v2.md) explores repeat visits, weighted draws and retiring events.

### Explain mode in Normal

Explain SillyTavern settings such as Sticky, Cooldown, Scan depth and character filters where people edit them. Guide pages would need examples verified against ST’s actual behavior.

## Rejected

| Approach | Why we dropped it |
| --- | --- |
| Readers tailored to individual presets | Presets change often. A configurable template can follow those changes. |
| Soft close and force open | Both need a stored override and a rule for clearing it. A waiting gate can become true on its own. |
| Three tiers of closed | A spent firing budget is another reason to close an entry. One meaning of Closed is enough. |
| Turn countdowns as a new piece | ST delay and cooldown already count turns. A gate with a wait covers “after X happens”. |
| Turn-based story cycles | A hundred messages can describe one scene. Use story events to mark the passage of time. |
| An entry type field | Packs already group entries. Folder motifs could provide the visual distinction. |
| Export each playthrough as a story path | Comparing routes would ask players to export and compare too many runs. |
