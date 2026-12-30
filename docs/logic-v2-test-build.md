# WI Hero 0.50.0 local test build

29 December 2026

## Install and try

Use a disposable SillyTavern profile or a backup. Stop the test server, extract the WIHero folder under public/scripts/extensions/third-party and restart. Keep one installed copy. Reload the browser and enable WI Hero. Import the included examples/WIHero-Search-V2.json under a new name, or start with an empty book. Activate the book in a fresh chat.

Open the book in WI Hero and choose **☰ → Logic V2**. Tap the book name to find a card or configure tracker syntax and instructions after creating a field. Instructions default to off. The plus button creates an ordinary entry. Tap **Edit** for text and keywords. Select words, switch to Trackers and tap the diamond to make a field. Tap a card to add a requirement or place a piece from the bottom strip. Hold a card before dragging on touch. Use **Done** to apply note edits. Changes autosave. **Save** waits for confirmation or retries a failed write.

Try “look for Pip under the bed” and then “[Outcome: found]” in Search. A swipe back to a reply without the outcome should leave Search open. The example contains existing mask and alias settings which the graph preserves.

## Scope and limitations

- The V2 graph is separate from the legacy Hero canvas. It shows ordinary native entries and V2 objects. Legacy pieces remain in their original editor. Use Logic V2 for notes with fields. Native edits to fallback prose do not update a field template.
- A mixed Once met and While true gate uses a new boolean array. Older builds cannot run that combination. Keep an unedited backup. A greeting stores its character, number and fingerprint on each receiver. Unconnected greeting cards and canvas positions are personal settings.
- Preview reads the current opening and simulates user messages with empty replies. It does not predict SillyTavern budgets, filtering, or model output. Tracker write feedback in the legacy chat bubble is outside this build.
- The editor has no controls for teaching gates, masks, aliases, collapsing packs, switches, event pools or glue. Old field teaching settings are preserved in the book. Tracker participation follows effective Open status.
- Browser checks used desktop Chrome and emulated touch. Physical phone behavior and large-book performance remain unverified. SillyTavern 1.20.1 displays a compatibility version warning.
