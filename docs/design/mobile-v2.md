# Logic V2 mobile editor roadmap

28 December 2026 · funny-branch

Use the [standalone study](../../e2e/mobile-v2/WI-Hero-Links.html) to try interactions on a phone. Reload to reset the example. Work in [the editable sources](../../e2e/mobile-v2/) and rebuild the standalone file with `node e2e/mobile-v2/build.mjs` (requires Webpack 5). This study has no access to SillyTavern books or chats.

The canvas shows relationships. The inspector puts the selected entry's own rules first. A deeper sheet edits one decision at a time. Keep empty sections hidden. A connection has one owner even when edited from its other end. See [Logic V2](logic-v2.md) for the story rules.

## First milestone

1. **Mobile baseline.** Start from the December 28 archive. Check narrow screens, focus transitions, back and dismissal, rotation and reduced motion. Restore the author's layout and camera after focus.
2. **Inspector.** Keep name, Edit and On/Off within reach. Show opening and closing groups, then owned features as they become available. Put outgoing conditions under a collapsed Affects count. Return to the same entry after editing.
3. **Connections.** Choose Once met or While true per opening group. Show AND groups inside OR alternatives in focus and on the canvas. Put a reply delay on the receiving entry. Support edits from either end. Explain invalid values and dependency loops. Check behavior in Preview.

## Following milestones

4. **[Trackers](tracker-porn.md).** Design field creation, editing and removal, text, numbers, append and lists. Try connecting fields, inserting values in lore, editing book syntax and reviewing repairs and rejections.
5. **Masks and aliases (frozen until after the first update).** Skip this stage for now. Keep the [design](logic-v2.md#masks-and-aliases) for a later update, including mask ordering, conditions, field insertion, Preview and navigation between originals and aliases.
6. **Packs.** Wire gates to the title and tap it for the pack inspector and member list. Explain inherited restrictions there. Highlight a pack when a dragged entry would join it on release. Keep a drop area below the title even when empty. Packs stay expanded in the first update.
7. **Moments and greetings.** Pick speakers and phrases, connect openings and show one-time events and broken references.
8. **Authoring in SillyTavern.** Load a V2 book, edit a gate on the canvas, save through the book editor and reopen it. Start with a copy of Search in a disposable profile. Preserve native settings, unrelated V2 data and legacy books. Keep the existing save confirmation and undo safeguards.
9. **Puppet Game.** Build a playable sequence on a copy of the book. Connect a greeting or Moment to the presentation pack, give a member an additional requirement, then use a tracker outcome to close the pack and open the next scene. Check the saved graph after reopening and the result in chat.
10. **First downloadable build.** Verify installation, book round trips, swipes and rewind. Record known limitations before sharing a test build.

Preview improvements and Guide writing can wait until after the first build. Keep switches, event pools and glue outside this pass.

### First integration check

[Gate conversion](../../src/ui/v2-gates.js) maps the editor's event cards to V2 conditions. [The round-trip tests](../../test/v2-gates.test.js) exercise an in-memory copy of Search. The extension still needs to call the adapter from the editor, resolve greetings from the current character library and save through the host. A successful JSON round trip alone does not confirm a SillyTavern save.

The study supports mixed Once met and While true alternatives via a temporary helper. The current book format has one flag per opening gate. Preserve each group's meaning before enabling mixed saves. Keep the temporary helper out of real books. Also check the runtime against the Open-only tracker decision before using the Puppet Game sequence.

## Trying the first milestone

Tap Edith, expand **Affects** and choose Mill. Edit Trust from either inspector. Choose **Road is Closed** under **Goes with** to require both conditions. **On its own** gives Trust its own alternative. Each alternative can remember qualification or require it to stay true.

**Edit** opens the strategy, keywords and lore text. The **Enabled** switch applies to the whole entry. **Parameters** uses Normal mode’s controls for placement, timing, matching and limits. The character picker uses sample characters.

Open **Parameters → Chance and timing → Delay**. SillyTavern counts messages from the beginning of the chat. Hero counts completed replies from the moment the entry qualifies. All opening groups share that timer. Switching between qualifying groups keeps the count. Losing all qualification resets it. Setting either delay to zero skips that wait. Preview shows Hero state only. It does not simulate SillyTavern delivery.

Try **While true** on the Trust alternative with Mill delayed by two replies. In Preview, enter `[Trust: 70]` and tap **End turn** twice. Mill opens. Type `[Trust: 20]` and it returns to Waiting. **End turn** simulates an empty reply. **Reset** clears only the simulation.

The study uses a temporary entry in Preview to remember one-shot groups when mixed with live alternatives. It adds nothing to the canvas or a saved book. The production format still has one live flag per opening gate.

## Trying tracker authoring

Open [Tracker notes](../../e2e/mobile-v2/WI-Hero-Trackers.html) for the standalone study. Choose **Done** to keep changes in memory or the back arrow to discard them and see the other sample notes. Reloading resets everything.

- **Edith** starts in Trackers mode. Tap “blue coat” for Outfit. Select the 40 beside “gold” and tap the diamond below the note. Pick **Gold** from the formula menu. The preset supplies the type and an editable prompt. The selected words supply the starting value.
- **Anya** has ordinary prose. In Text mode, select “a blue dress”, switch to Trackers and tap the diamond below the note. Edit the label beside the starting value. A dotted underline marks a missing prompt. **Add prompt** opens a separate editor.
- **Blank note** accepts a tap or a dropped diamond. A field without a starting value shows its label in Trackers mode. The List editor takes one item per line and keeps commas inside an item.

The canvas study uses the same note editor. **Edit** opens Text. Drop the **Tracker** piece on an entry to open Trackers mode. The drop creates nothing. The inspector lists labels and marks **Needs prompt** until a prompt is set. Tap a label to edit that field in the note.

Each field has a diamond along the bottom of its source card, in note order. Try adding Edith’s Outfit to the same Mill gate as Trust. The two wires meet at AND, then join the alternative from Road at OR. Each receiving entry has one endpoint for Opens and a separate one for Closes. In the inspector, tap a neighbouring card to see its connections.

Moving a field or renaming its label preserves the ID used by gates. Remove its links before converting a linked field to prose. Parameters sits below Affects.

The pen selects **Text**. A highlight marks each tracker. Move the caret into a highlight to edit its starting value as `{{blue coat}}`. The label appears above the active value, outside the editable prose. The label and braces disappear when the caret leaves the field. If a brace is missing, **Restore** returns to the last valid value. **Keep as text** is also available for unlinked fields.

The toolbar diamond selects **Trackers**. Tap the diamond below the note to turn selected words into a field, or drag it to insert an empty field. Drag a collapsed field by its diamond. Tap the value to edit the label and starting value. Open the `{{field: value}}` menu to choose a preset. The generic formula means Custom. Presets keep the existing value and any custom prompt. **Links** lists dependent entries. An unlinked field offers **Plain text** instead. The checkmark folds the field back into the paragraph.

The two standalone files have independent in-memory sessions. The note study uses estimated token counts. Book syntax, chat feedback and mask authoring are outside this prototype.

## Trying packs

Open [the canvas](../../e2e/mobile-v2/WI-Hero-Links.html). **Wayside** contains Inn. Road opens and closes Wayside through separate sockets on the title. Tap the title for gates, the enable switch, Rename and the member list. Tap Inn to see its parent and **Leave pack**. **Add entry** can transfer an entry from another pack.

- Tap **Pack**, then tap a clear spot or an entry. You can also drag the piece there. Name the pack. An empty frame remains available after its last member leaves.
- On touch, hold a card until it lifts, then drag. On desktop, drag directly. The frame lights up when the card centre enters it. Release to join, transfer or leave. When needed, the frame grows to make room. Undo restores membership and placement together.
- Drag the title to move the group. The title stays centered directly above the dashed zone. Drag the striped corner to resize the frame. The corner stops at the members and the border turns red if another card blocks expansion. Dragging empty space pans the canvas.
- Use **Opens** or **Closes** on the title as you would on an entry. Try **Preview → Use detour**. Road closes, Wayside closes and Inn inherits the closure. Reset, then try using Inn being Open to close Wayside. A member can end its own scene.

The study uses temporary canvas cards for pack titles and the V2 pack and parent rules for Preview. Frames stay expanded. Reloading resets names, membership and layout.


## Trying Moments and greetings

Scroll the piece bar in [the canvas](../../e2e/mobile-v2/WI-Hero-Links.html) to **Moment** or **Greeting**. Tap the piece and a destination, or drag the piece onto it. An empty spot places a standalone card.

- **Moment** on Wayside. Name it Alarm, enter “ring the bell” and choose User and Close Wayside. Confirm **Happened** in the condition editor. A Moment can close without happening, so **Closed** is a separate choice. Tap the Moment to edit its phrases and speaker. Wire another source to it to restrict when it listens.
- **Greeting** on Mill. Select Edith’s main greeting and add it as its own opening alternative. The offline sample assumes that greeting started the chat. Alt 1 is a different opening. Alt 2 demonstrates a missing reference. Tap the greeting card and choose **Change greeting** to repair its connections. Greetings can only open things.
