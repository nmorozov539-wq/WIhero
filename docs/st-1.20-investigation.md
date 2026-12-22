# WI Hero on SillyTavern 1.20.1

Investigated on 2026-12-21 with WI Hero 0.49.1 plus the local working changes. The host moved from 1.19.1 at `82b64a45c` to 1.20.1 at `591f1ebe6` on the release branch. The results below cover that build.

## Use the native editor for character filters

SillyTavern now stores an array of character filenames, tag IDs and persona avatar IDs. Each item has a state. Any matching `excluded` item vetoes the entry, every `required` item must match, and any nonempty `oneOf` group needs at least one match.

WI Hero's [parameter reader and writer](../src/ui/data.js) and [Characters picker](../src/ui/entry-page.js) expect the old object with names, tags and one exclusion flag. The reader shows **Any** even for a restricted entry. Changing this field replaces the entire filter. Viewing the field alone did not remove the rule.

I tested a constant entry with a unique marker in a Seraphina chat. The table shows whether the captured model request contained the marker. Each edit started from a separate book with the same required persona. I used the editor's parameter functions and library save path, checked the server via `/api/worldinfo/get`, then evicted the book from the host cache and loaded it again.

| Filter | Before reload | After reload |
| --- | --- | --- |
| Required persona absent from chat | No | No |
| WI Hero edit to Only Absent | No | No |
| WI Hero edit to All but Absent | Yes | Yes |

Both edits dropped the persona on disk. The native scan normalizes legacy objects, so the simpler replacement worked immediately. On a fresh load ST converted the object to an array and queued a save. Even opening a legacy book can therefore rewrite it. Back up books before trying the new host.

## A migration difference in SillyTavern itself

With an inclusive name list and multiple tags, 1.19.1 checked the character and accepted an intersection with the selected tags when tag data was present. The [new migration](https://github.com/SillyTavern/SillyTavern/blob/591f1ebe607ef8939317be695b4c6235b98ae4fc/public/scripts/world-info-character-filter.js) makes each tag required. I ran the host migration and evaluator with character A and tags red and blue. A with only red failed. Review these books even if WI Hero is disabled. A flat filter with one shared OR group cannot express every combination of two independent OR groups.

## Other scan changes

- [External activation priority](https://github.com/SillyTavern/SillyTavern/commit/1d62c2d9a) now follows scan order within sticky groups. Hero's holds and riders use external activation. The comparison below covers a tight token budget.
- [Outlet insertion](https://github.com/SillyTavern/SillyTavern/commit/3764b2571) now prepends content. [Missing fields](https://github.com/SillyTavern/SillyTavern/commit/1bcdb57ce) are filled after the entries-loaded event and hash calculation.
- The one drift failure is the old `coreChat = chat.filter(...)` anchor. [Host generation](https://github.com/SillyTavern/SillyTavern/blob/591f1ebe607ef8939317be695b4c6235b98ae4fc/public/script.js#L4663-L4678) can now expand tool calls attached to swipes into extra messages. [WI Hero's sticky timer](../src/timers.js) counts non-system chat messages and subtracts one for swipes. This can disagree with the host's scan length. The follow-up below reproduces the effect. All monitored exports and events were present.
- Preview has its own [keyword simulation](../src/ui/preview.js) without native character filter evaluation. A Preview hit alone cannot establish that the entry will reach the model.

## Checks and next steps

The 54 Node test files passed. A disposable copy of the release ran in desktop Chrome with a fresh profile and local mock model. All 11 N1 checks passed, including swipe, delete, hold, rider and card round trip. All four host save checks passed, covering native debounce, failed writes and retry, failed rename and failed delete. All eight N9 tracker checks passed with chat completions, including prompt stripping, swipe rewind and edits. The card check covered Hero logic only.

Also plan lossless filter display and editing, including a regression for preserving mixed states and personas through unrelated saves. Keep 1.19 behavior for older hosts. Keep a permanent tool-call swipe regression before replacing the drift anchor. The compatibility list and fingerprints remain unchanged.

## Follow-up tests with one character

I compared disposable desktop Chrome sessions on 1.19.1 and 1.20.1 with the same WI Hero working tree, a mock model and synthetic entries. I inspected the messages sent to the model and recorded each World Info scan pass. A test listener stopped scans after six passes if they still requested another. I also ran a temporary browser-only version of [st-hooks.js](../src/st-hooks.js) to check two potential fixes on 1.20.1. The repository code is unchanged.

### A rejected Ride Along can stall generation on both releases

Set the World Info budget cap to 60 tokens. Give a keyword entry and its rider about 35 tokens each. The host fit, the rider did not. On passes two through six the budget stayed exhausted, yet WI Hero requested another pass every time. Both releases did this. With the default unlimited recursion setting there is no built-in pass limit to break the cycle. At 500 tokens both entries reached the model normally. On 1.20.1 a rider restricted to a missing persona also caused repeated scans even at 500 tokens.

The proposed fix tracks which riders WI Hero already requested in the current scan, keyed by the host's activated entries Map. Request each rider once, including on dry runs. Leave the host free to finish its own recursion. A newly eligible rider can still get a turn, and the next scan starts fresh. In the prototype, the over-budget and persona cases both finished in two passes with only the host. The next roomy generation included both entries. Keep rejected entries out of the fired list.

### Once and Sticky can disagree when a reply contains tool history

I set Once and Sticky 3 on one entry and added a synthetic tool call with preceding text to the active reply. Tool support was enabled and the text reached the mock request. No real tool ran. The sticky started at message 14 and expired at 17. On the next generation WI Hero counted 16 visible messages, while ST scanned 18. Repeating the keyword sent the closed entry again and started a new sticky.

The prototype kept the generation interceptor's message list on the pending generation and read its length when ST loaded the scan entries. The repeated keyword and subsequent swipe both left the expired entry out. Use the existing estimate before interception and as a fallback. Only use the intercepted length for that generation's actual scan. Test cancellation, other interceptors, normal sticky expiry and a swipe replacing a tool-bearing reply before shipping. Update the drift check to cover the interceptor-to-scan handoff.

### Hold still works when another entry takes its place

Rain had Hold and Order 20. Wind had Order 90. Both entries were in the same book. After Rain started holding, I triggered Wind with space for one entry. On 1.19.1 Rain won. On 1.20.1 Wind won. Rain stayed marked as holding and returned to the next quiet prompt on both releases.

Keep the new host priority. For critical held entries, give them a higher Order than competing entries in their book. Reserve Ignore budget for exceptional cases because it consumes space elsewhere in the prompt. In the editor, distinguish an active Hold from an entry actually sent on the last turn. A missing entry alone does not establish why ST skipped it.

### Inclusion groups

In one chat I put a rider and an ordinary entry in the same inclusion group, then activated the ordinary entry and the rider's host together. The ordinary entry won the group. WI Hero kept asking for the blocked rider through the sixth pass even with ample budget. The user had no character or persona filters on either entry.

With the prototype the scan finished after two passes. The host and the group winner reached the model and the rider stayed out.

### Outlet order and missing positions

With an explicit `{{outlet::probe}}` in the main prompt, the captured request contained the Order 20 entry followed by the Order 100 entry, matching ST's outlet array. The same test without that macro omitted both outlet entries as expected. An entry with no position in the book received position 0 during the scan and reached the model. Leave both behaviors to ST.
