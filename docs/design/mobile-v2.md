# Logic V2 mobile editor roadmap

28 December 2026 · funny-branch

Use the [standalone study](../../e2e/mobile-v2/WI-Hero-Links.html) to try interactions on a phone. Reload to reset the example. Work in [the editable sources](../../e2e/mobile-v2/) and rebuild the standalone file with `node e2e/mobile-v2/build.mjs` (requires Webpack 5). This study has no access to SillyTavern books or chats.

The canvas shows relationships. The inspector puts the selected entry's own rules first. A deeper sheet edits one decision at a time. Keep empty sections hidden. A connection has one owner even when edited from its other end. See [Logic V2](logic-v2.md) for the story rules.

## First milestone

1. **Mobile baseline.** Start from the December 28 archive. Check narrow screens, focus transitions, back and dismissal, rotation and reduced motion. Restore the author's layout and camera after focus.
2. **Inspector.** Keep name, Edit and On/Off within reach. Show opening and closing groups, then owned features as they become available. Put outgoing conditions under a collapsed Affects count. Return to the same entry after editing.
3. **Connections.** Choose Once met or While true per opening group. Show AND groups inside OR alternatives in focus and on the canvas. Put a reply delay on the receiving entry. Support edits from either end. Explain invalid values and dependency loops. Check behavior in Preview.

## Following milestones

4. **[Trackers](tracker-porn.md).** Design field creation, editing and removal, text, numbers, append and lists. Try connecting fields, inserting values in lore, gating instructions, editing book syntax and reviewing repairs and rejections.
5. **Masks.** Order alternate texts, connect conditions, insert fields and show which mask wins.
6. **Packs and aliases.** Create scenes, manage members, collapse packs and explain inherited restrictions. Navigate between originals and aliases with different activation strategies.
7. **Moments and greetings.** Pick speakers and phrases, connect openings and show one-time events and broken references.
8. **Preview and debugging.** Test message sequences, rewind and reset. Explain state changes on cards and connections, including field writes and mask choices.
9. **Puppet Game.** Exercise the presentation, Edith's configuration and Anouk's and Jiho's scenes. Check long names, crowded graphs, shared characters and overlapping scenes.
10. **Production integration.** Resolve runtime and storage gaps, preserve legacy books and chat state, adapt for desktop and verify in a disposable host.

Keep switches, event pools and glue outside this pass.

## Trying the first milestone

Tap Edith, expand **Affects** and choose Mill. Edit Trust from either inspector. Choose **Road is Closed** under **Goes with** to require both conditions. **On its own** gives Trust its own alternative. Each alternative can remember qualification or require it to stay true.

Try **While true** on the Trust alternative with Mill delayed by two replies. In Preview, enter `[Trust: 70]` and tap **End turn** twice. Mill opens. Type `[Trust: 20]` and it returns to Waiting. **End turn** simulates an empty reply. **Reset** clears only the simulation.

The study uses a temporary entry in Preview to remember one-shot groups when mixed with live alternatives. It adds nothing to the canvas or a saved book. The production format still has one live flag per opening gate. The example fields are placeholders for stage 4.
