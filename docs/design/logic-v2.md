# Logic V2

Working specification, 27 December 2026. This records design decisions for the next version. The [mechanics pages](../README.md#mechanics) describe shipped behavior. The earlier discussion is available with `git show d86e311:docs/design/logic-v2.md`.

## What Hero is for

An author brings a lorebook to Hero and programs a scenario by connecting entries on the canvas. Normal mode handles book management and ordinary World Info editing. Hero can add entries as the author works, but the main work is building, tracing and testing the logic.

Once the author finishes, the scenario runs during play without anyone tending the graph. The author can deliberately give the player a control, such as drawing an event. Otherwise the player should be able to leave the editor closed. Runtime views are primarily for debugging.

## Objects and ownership

**The affected object always owns the rule.** The direction in which the author draws a line and the inspector they use to edit it make no difference.

| What the author connects | Where the rule lives |
| --- | --- |
| Mill opens when Road is Closed | Mill's opening gate |
| Road closes when the journey begins | Road's closing gate |
| Storm changes Tower's mask | The mask on Tower |
| A greeting opens Search | The Search pack |
| Search gates the clue under the bed | The clue's parent pack reference |

Retire **Gates for** and **Closes for** as separate mechanics. The editor can still show and edit everything Road affects by finding the rules that refer to Road. There is only one copy of each rule. Editing a relationship from the pack side follows the same principle.

The canvas represents those relationships. A gate can have its own controls on the canvas without needing its own stored entry.

### What travels with the book

Keep the book usable as ordinary SillyTavern World Info with WI Hero switched off. The scenario may read awkwardly without its gates. Native entry fields still hold ordinary lore and activation settings.

| Owner | Stores |
| --- | --- |
| Ordinary ST entry | Its own logic, fields, masks and aliases in `extensions.wihero` |
| Functional ST entry | An independent object such as a pack or Moment, including its own rules |
| [Book manifest](tracker-porn.md#book-manifest) | Portable settings shared by the whole book, such as tracker syntax |
| Extension settings | Personal editor preferences |
| Chat and swipe | Live values, firing history, closures and remembered decisions for that branch |

Functional entries are useful when they simplify the design. Give each pack its own definition. Keep the manifest small. It has no reason to collect every gate, field or pack in the book.

A single accidental toggle must not put setup data into the prompt, even with WI Hero disabled. The manifest starts disabled, uses keyword activation and has no keywords. Keep machinery in extension metadata. A Moment needs phrases to listen for and supplies no lore text. The native disabled flag protecting a functional entry is separate from the logical state of the object it stores.

**Edits outside WI Hero are out of scope for V2 logic.** We won't try to infer the author's intent or repair and synchronize scenario relationships after external edits. This leaves existing book-save safeguards for concurrent writes and unconfirmed edits intact.

## Four entry states

These rules apply to ordinary entries. An enabled entry with no restrictions starts Open, even if its keywords never match.

| Capability | Off | Waiting | Open | Closed |
| --- | :---: | :---: | :---: | :---: |
| Supply lore under ST activation rules | No | No | Yes | No |
| Evaluate gates and change masks | No | Yes | Yes | No |
| Accept tracker writes | No | No | Yes | No |
| Eligible to supply tracker instructions | No | No | Yes | No |
| Let other gates read current field values | No | No | Yes | No |
| Answer a state query | No | Waiting | Open | Closed |

- **Off** is the author's saved disable switch. Stop all participation. Keep the wiring. Disabling a source never removes a requirement on another entry.
- **Waiting** and **Open** can alternate as live requirements change. A closing condition can retire a Waiting entry before it first opens.
- **Closed** retires the entry for this branch. The only current fact it exposes is that it is Closed. Closure is final for both entries and packs. There is no force open or Reopen in V2. Rewinding to before the closure restores the earlier history.

**Blocked** describes an error. Withhold the invalid entry and explain the problem separately. Masks, previous deliveries and timers do not add states. Chat decisions never rewrite the book's enable switches.

### Waiting and conditions

Trackers follow their owner's effective state, including restrictions inherited from packs. Only Open entries accept writes, expose field values to gates and qualify to send tracker instructions. Returning to Waiting preserves stored values. They become available again when the entry reopens.

A gate can still test whether the owner is Waiting. A mask can change while the entry waits, ready for its next delivery. [When to send tracker instructions](tracker-porn.md#prompt-caching-and-cost) remains an architecture question.

### Tracker timing

User writes can affect the immediate reply. Writes from a completed reply affect the next generation. [Combine each message's writes](tracker-porn.md#timing-and-checks-before-implementation) before evaluating gates. All gates read the same snapshot of the resulting values, with the usual field access rules. Evaluate every consequence before applying the resulting state changes together.

### Three different questions

| Question | Evidence |
| --- | --- |
| Can this entry supply lore now? | Its current state |
| Has it fired? | The chat's firing history, including counts and first and last times |
| Did the story advance? | The evidence the author chose, such as a Moment or a reported outcome |

**Every send counts as one firing.** If the same entry reaches the model in four consecutive requests, that counts as four firings. It says nothing about how many encounters took place. Existing records can stay in chat and swipe history. Disabling or closing an entry preserves those records. Rewinding restores the earlier history.

**Firing history is shelved as an authoring tool.** No *Has fired*, *Never fired*, count or timing gates. Revisit this only when a real book needs it. Authors can use state changes, Moments and tracker outcomes to establish progression. A Moment records a trigger without sending lore.

Keep activation distinct from confirmed delivery. Today [the ST hooks](../../src/st-hooks.js) derive both fired and sent lists from the World Info activation event. Check final requests under budget pressure before promising proof of delivery. [Catch up](../mechanics/catch-up.md) reconstructs earlier turns and cannot prove what a past request contained.

## Gates on entries and packs

The existing grouping rule is AND within a row, OR between rows. For example, two alternative greetings belong in separate rows.

Entries and packs can test another object's effective state. Road can close without ever being sent. Mill's “Road is Closed” requirement then qualifies. Neither Waiting nor Off satisfies it.

[Memory](tracker-porn.md#what-a-gate-remembers) belongs to the receiving requirement. **Once met is the default.** It remembers that the whole requirement qualified together, even if the receiving entry never fired. A red coat yesterday and a brass badge today do not establish that both were worn together. Remembered facts rewind with the branch.

Choose **While true** explicitly for live conditions. A pack available while Tae is on floor 7 returns to Waiting when he leaves. Its members inherit that restriction even if their own gates have already qualified.

General gates have no Else branch. Authors specify each alternative explicitly. [Else for tracker writes](tracker-porn.md#choosing-a-route-when-a-field-is-written) is deferred. Puppet Game has no use for it yet.

### Dependency validation

Allow loops that can resolve, such as a chain with an independent opening row. Block impossible or unstable dependencies and show the offending chain in Problems. Validation must keep generation running and give the same result in any book order. Detection algorithms belong in the technical design.

## Moments and Delay

**One narrative step per message. Resolve its logical consequences together.** A link adds no time. A Moment in the user's message can open Consultation, make its members eligible and activate Anouk through an alias for the immediate reply. If Ko triggers the Moment in that reply, the same consequences apply to the next generation. Resolve dependencies before selecting lore, regardless of book order.

When one event opens several entries, connect them directly to that event or put them in a pack. Use a chain when each later entry depends on the preceding entry's actual state. With no delays or unmet requirements, the whole chain can open in the same step.

A **Moment** is a one-time trigger per branch. It listens for any of its phrases, optionally restricted to one speaker. Off disables it. Waiting means its prerequisites are unmet. Open means it is listening. When it triggers, record the occurrence in chat history and close the Moment. A closing condition can also retire it before it happens. Rewinding restores the earlier state and history.

**Locks are shelved.** For a phrase that only counts after another event, give a Moment that prerequisite. Revisit Locks if a real book needs more.

**Delay** replaces Waits on individual gate rows. Set it on the receiving entry. The default is zero. Once all opening requirements hold, including an Open parent pack if present, the entry stays Waiting for the specified number of generated replies. Extra user messages do not advance the count. If the requirements stop qualifying, the count resets. Rewinding restores the count for that point in the chat.

**Delay postpones the transition to Open.** All Waiting rules apply during the countdown. A winning alias can grant effective Open during this time. The underlying countdown continues independently. A dependent delay starts only when its own requirements qualify. A remembered requirement stays met if its source changes during the countdown. Losing a required live condition or an Open parent resets the countdown.

Count completed replies from the triggering Moment, with all requirements staying met.

| Wiring | A opens | B opens | C opens |
| --- | --- | --- | --- |
| All three depend on the Moment, with delays of 2, 3 and 1 | Reply 2 | Reply 3 | Reply 1 |
| A depends on the Moment, B requires A Open, C requires B Open, with the same delays | Reply 2 | Reply 5 | Reply 6 |

These are the points **after** each reply when the entries open. No entry has to fire to start the next countdown.

## Scenes and packs

**An entry can have zero or one parent pack. Packs cannot nest.** Several packs can be Open at once. A gate can refer to an object across a pack boundary without making it a member.

A pack carries rules that its members inherit. It has its own opening and closing gates and a WI Hero enable switch independent of the native disabled flag on its functional entry. It has no lore, masks, tracker fields or ST activation strategy. Put writable fields on an ordinary entry inside the pack. For a scene description, use a Permanent entry.

### Inherited state

Membership has one meaning. The parent supplies a second gate. Opening it never bypasses a member's own gate or changes its ST activation strategy. Drop the earlier *Only during*, *Always during* and *Except during* modes.

| Parent pack ↓ / Member's own state → | Off | Waiting | Open | Closed |
| --- | --- | --- | --- | --- |
| **Off** | Off | Off | Off | Off |
| **Waiting** | Off | Waiting | Waiting | Closed |
| **Open** | Off | Waiting | Open | Closed |
| **Closed** | Off | Closed | Closed | Closed |

Read the table in order of precedence **Off → Closed → Waiting → Open**. An unpacked entry uses its own state.

- Switching a pack Off stops all member participation, including tracker writes and teaching. Each member keeps its saved enable setting. Switching the pack back on preserves prior closures and history.
- Closing a pack makes enabled members effectively Closed. The closure belongs to the pack. It does not write separate closures onto every member.
- All state queries see only the effective state. A parent has no special access to a member's underlying state or hidden fields.

Members can influence their own pack. For example, an Open member can report an outcome that closes its parent. Once closed, the parent stays Closed even though the field is now inaccessible. A live opening gate that needs a member's field to open that same member can leave both waiting. Check the dependency itself, including any alternative rows, before declaring it impossible.

A pack supplies no lore and never fires. The old **Any**, **All** and **At least N** tests over member firings are shelved with the other firing gates. Gates can still test the pack's own state.

### A search at home

A greeting or Moment opens *Search*. The bed clue needs only the pack, so “bed” can now trigger it. The window clue also waits for a repair notice outside the pack. Starting the search leaves the window clue Waiting until the notice qualifies.

“I refuse to look under the bed” might trigger the bed clue. That proves nothing about finding Pip. An Outcome field on an entry inside *Search* can report *found* or *gave up*. Either result can end the search. On *found*, the closing gate and the follow-up’s *Once met* requirement both see the write. Search closes and the follow-up remembers success. It cannot read the closed member’s field afterward.

### Questions for implementation

- Verify that reversing book order leaves both the Search closure and the remembered follow-up unchanged.
- How should the editor explain the difference between a member waiting on its parent and one waiting on its own gate?
- How should existing nested or multiple pack tags migrate?
- How should existing books with firing gates be handled? Replacing “has fired” with “is Open” would change their progression.

## Greetings and packs

A greeting is a one-time event at message zero. It can satisfy an opening condition on an entry or pack. It cannot close anything. The receiving object owns the condition. Its other requirements still apply.

Keep the [existing identification rules](../mechanics/greetings.md#how-the-opening-is-identified). The character's avatar filename and greeting number together identify the opening. The [fingerprint](../mechanics/greetings.md#storage-export-and-repair) checks a stored reference. Identical text or a matching number alone cannot link two characters' openings.

**Keep unmatched conditions in the gate.** If Shipwreck requires Alice's Alt 3, Bob's Alt 3, another Alice greeting and a group chat all leave Shipwreck Waiting. A missing or broken reference stays unmet and raises a warning. Shared lore without a greeting requirement remains available under its usual rules.

Another opening row can still qualify. For example, put Alice's Alt 3 and Bob's Alt 3 in separate rows to allow either. A Moment in a third row could open Shipwreck later. Preserve grouping when migrating older outgoing rules. Drawing direction never determines AND or OR.

## Masks and aliases

**A mask changes what the entry says. An alias replaces how a scene activates it.** Both live on the original entry. Further mask design and editing are shelved.

### Masks

Use the main text for Margaux before she knows the truth. Give her three gated masks for learning it, getting past the shock and settling into her new life. The last qualifying mask in authored order wins. If none qualifies, use the main text. All scenes see the same version.

A mask can depend on the presentation being Closed. If the presentation can end without Margaux learning the truth, use a tracker confirming disclosure instead. Put temporary details such as her headphones and blindfold in a small Permanent entry inside the presentation pack.

### Aliases

A placed original can have an alias inside each pack, even if the original itself belongs to a pack. Its dashed card has no sockets, content, tracker values or lifecycle of its own. The pack provides the timing. A scene can replace the activation strategy, keywords, secondary keyword test and probability. See [authoring and storage](../mechanics/logic-v2.md#pack-aliases).

Among Open packs, the highest priority wins. Resolve ties by the order of the original's alias list. Only the winner supplies activation settings, even if its own keywords fail to match. The next eligible alias takes over when the winner retires.

Waiting means the original path is unavailable. The winning alias temporarily grants Open for outgoing links, field reads, writes and teaching. Keep evaluating the original's gates and delay. Remove the grant when all eligible packs close. Remembered consequences and written values survive. Off, Closed and blocked take precedence, including restrictions inherited from the original's parent. An alias cannot change its original's gates or select a mask.

### Puppet Game example

An enabled, unrestricted Margaux with keyword activation and an empty keyword list is Open. She has no keywords of her own to bring her into context.

| Scene | Alias strategy |
| --- | --- |
| Presentation | Permanent |
| Consultation | Permanent |
| Private conversation | Keywords specific to the conversation |

Give Presentation priority 200 and Consultation 100. If both are Open, Presentation wins. When Presentation closes, Consultation takes over. A Waiting Margaux can participate in either scene. A Closed Margaux stays unavailable.

## Sticky

SillyTavern owns the Sticky timer. Only Open entries can supply content. If an entry returns to Open while ST's original timer is still active, ST can resume delivery for the remaining time. WI Hero never pauses, restarts or extends the timer.

## Deferred mechanics

Glue stays shelved.

**Switches are shelved entirely.** Keep the [proposal](switches-v2.md) for future reference. V2 adds no switch piece or tracker setting to lock a route.

**[Event pools](switches-v2.md#the-rotating-pool-concept) come after the base is usable.** Puppet Game needs them eventually. Its authored scenes can exercise the core engine first. Keep the tavern example for later discussion of eligibility, selection, delivery and an event playing out.
