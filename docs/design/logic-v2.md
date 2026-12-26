# Logic V2

Working design. The [mechanics pages](../README.md#mechanics) describe shipped behavior.

## What an entry is for

Authors can prepare a whole scenario ahead of time and let the player take it in an unexpected direction. The player should be able to start partway through, skip an encounter or change their mind without opening the editor to fix the story.

Entries carry the information the model needs. Gates control when it is available. Masks can change what it says. A pack lets the author share conditions across entries, including ordinary SillyTavern entries with no WI Hero rules of their own.

## Four entry states

Agreed working model for ordinary entries. Keep these distinctions explicit even if the implementation eventually derives some of them from other facts.

| State | What WI Hero does | Can the entry supply content? |
| --- | --- | --- |
| **Off** | The author disabled it in SillyTavern. Stop its participation. Keep the wiring and history. | No |
| **Waiting** | Keep evaluating relevant logic. The entry can change internally in response to the conversation. Other gates may explicitly test for Waiting. | No |
| **Open** | Allow the entry to participate under its activation rules. Unguarded ordinary lore starts here. | Yes, if selected |
| **Closed** | Retire the entry for this branch. Stop further participation, including tracker writes. Preserve what already happened. | No |

**Blocked** describes an error. Withhold an invalid entry and explain the problem separately. Holding, the selected mask and previous deliveries also have their own meanings without adding states.

- **Waiting ↔ Open** can happen repeatedly. A live requirement such as “the search is under way” can stop qualifying and qualify again.
- **Closed** is for a decision that should survive later changes in circumstances. Examples include rejected routes, Once, spent events and exhausted firing budgets. A rewind or explicit Reopen can revisit that decision.
- **Off** belongs to the saved book. WI Hero should withhold entries for a particular chat without writing its decisions to the book’s enable switches. In A → B → C, disabling B preserves C’s requirement. If C needs B to have fired, it keeps waiting unless B already fired. Turning B off cannot erase that fact.

Closing an entry stops future delivery. It cannot remove information already present in chat history. If a meeting moves, a mask can supply the new address. Suppressing the old directions alone leaves the model without the correction.

## Three different questions

| Question | Evidence |
| --- | --- |
| Is the information available? | The entry’s current state. |
| Did the model receive it? | Delivery history. We want this generation, ever, first and last time, and count. |
| Did the story advance? | Whatever evidence the author considers sufficient for this particular consequence. |

During a search for a lost pet, “I refuse to look under the bed” might trigger a clue. Even if the model receives the clue, the pet may still be missing. The author can ask a tracker to report a discovery or a decision to give up. An empty room alone settles neither question.

Today [the ST hooks](../../src/st-hooks.js) take both fired and sent lists from the World Info activation event. [Chat state](../../src/engine/state.js) already tracks firing counts, times and the last round. Verify actual prompt delivery against final requests, especially under budget pressure, before treating activation as confirmation. [Catch up](../mechanics/catch-up.md) reconstructs earlier turns and cannot prove what a past request contained.

## Gates on entries and packs

Keep gates that read firing history. Add tests for the current state of an entry or pack. Entries and packs can both use these gates. A gate can ask whether another entry is Open, Waiting or Closed before that entry has ever fired. “Is Closed” is a specific test. Waiting and Off do not satisfy it.

**Where does the first state come from?** An enabled ordinary entry with no restrictions starts Open, even if its keywords never match. Give it just a closing condition and it stays available until that condition is met. Another entry can require the first to be Closed. Neither needs to fire for the second to open.

A greeting can establish the opening circumstances, including a start midway through the story. A Moment, a distinctive keyword with a speaker lock, an entry firing or a tracker confirming a decision can establish a later change. The author chooses the evidence. Mentioning a plan may be enough to offer information about it. Acting on that plan may need a separate confirmation.

## Scenes and packs

A scene is a use of a pack. The pack has its own conditions and state, supplies no prose and needs no anchor entry. If the scene needs a description throughout, use an ordinary Permanent entry. Several packs can be Open together. Packs can nest, and gates can cross their boundaries in either direction.

The author can set a relationship from the pack side and leave the entry untouched. These are working names. “Usual rules” includes the entry’s own gates and SillyTavern activation settings.

| Relationship | Pack Open | Pack inactive |
| --- | --- | --- |
| **Only during** | Use the entry’s usual rules | Withhold it |
| **Always during** | Request constant delivery while the entry itself is Open | Use its usual rules |
| **Except during** | Withhold it | Use its usual rules |

Only Open entries may supply content. A pack cannot revive a Closed entry or enable an Off one. Apply these relationships in the chat. Leave saved settings, masks and history intact. Ending a restriction lets the entry follow its current rules, including changes made while it was withheld.

### A search at home

A greeting opens *Search*. The author could also start the search later with a Moment. No entry has to fire to announce that the search is under way.

- **Only during** lets ordinary clues use broad keywords like *bed* and *curtains*. Once the search ends, talking about making the bed no longer brings in a clue.
- **Always during** keeps a description of the pet available. Outside the search, the same entry responds to its usual keywords.
- **Except during** withholds a suggestion for the usual evening walk. Ending the search lifts that restriction. The entry’s own conditions still apply.

A clue about an open window also depends on a repair notice outside the pack. If the repair is complete, the author can close the clue or change its mask. The rest of the search continues. A tracker can close *Search* on either outcome. A follow-up that requires a successful search also checks the outcome.

### Questions for implementation

- If two Open packs affect the same entry in conflicting ways, which rule applies? Check nested packs as well as independent ones.
- Which state does another gate see while a pack withholds an otherwise Open entry? How should the editor flag circular dependencies?

## Sticky and Glue

**Sticky** may prolong delivery while the entry is Open. A remaining timer cannot override withholding, Waiting, Closed or Off. Whether an interrupted timer resumes is unresolved.

**Glue is shelved for V2.** Revisit it if an author needs behavior that Sticky, gates and pack relationships cannot express.

## Waiting and conditions

A conversation event can switch a waiting entry’s mask from A to B. The next time the entry is delivered, the model receives B. No background simulation is required.

Still to settle for Waiting entries:

- Which tracker writes can they accept? Separately, can WI Hero teach the model how to write those fields without revealing withheld information?
- May another entry directly read a changed field on a Waiting entry? Keep field access separate from testing the entry’s state.
- Can a closing condition retire an entry before its first opening?

**Memory and Else.** [Trackers V2](tracker-porn.md#what-a-gate-remembers) puts memory on the receiving requirement. *While true* follows the current result. *Once met* remembers that the whole requirement qualified together, even if its entry never fired. Explore applying this to gates generally. Remembered facts rewind with the branch.

For “if A is Open”, Else could include Waiting as well as Closed. Decide what Off, a missing reference or an unset value means before enabling a fallback. Disabling A should not accidentally bypass a requirement. A [write-triggered Else](tracker-porn.md#choosing-a-route-when-a-field-is-written) has different timing. Silence supplies no new decision.

## Greetings and packs

[Current greeting mechanics](../mechanics/greetings.md) expose two surprises worth testing before redesigning gates.

1. A chat omits greeting references belonging to another character. If one of those greetings was the only gate, the entry can become unrestricted. For material exclusive to that opening, the desired outcome is withholding. Preserve shared ordinary lore in the same book.
2. Two alternative Waits for rows can mean Greeting 1 **or** Greeting 2. Two Gates for links drawn from those greetings accumulate as **and** in [the model](../../src/engine/model.js). A single opening cannot satisfy both. Decide how to express the author’s intent consistently from either direction.

A greeting may supply one accompanying entry or open a pack. Shared information should remain available across openings. Decide how long an accompanying entry should stay in context when the author only wants to establish the opening circumstances.

For [event pools](switches-v2.md), distinguish eligibility, selection, delivery and the event playing out. An invitation can reach the player and still be declined.

## Storage boundaries

The [book manifest](tracker-porn.md#book-manifest) exists to preserve portable book configuration on export. Keep it disabled, keywordless and out of the prompt. Keep entry rules and fields on their owners, local preferences in extension settings, and live values and commitments in chat and swipe history. The manifest’s role in repair and the storage of independent pack definitions remain open.

Moments are authored tests for an event. Today they use disabled ST entries as storage. Applying ordinary Off semantics blindly would break them. Explore Waiting for prerequisites and Open for listening, with “happened” recorded as history. A Moment supplies no lore text. Its storage and migration still need a decision.

## What changes in the engine?

| Current behavior | V2 review |
| --- | --- |
| [Entry status and scan rules](../../src/engine/turn.js) treat Holding and Blocked as statuses. Sticky and Hold can bypass ordinary checks. | Separate errors and delivery behavior from availability. Check the Open boundary at delivery. |
| Some locks and closing rules still run on disabled entries. Waiting trackers generally cannot listen. | Enforce Off and Closed consistently. Decide Waiting behavior separately for each piece. |
| [Gate rows](../../src/engine/rows.js) read firing times. | Keep historical tests alongside entry and pack state tests. Check circular dependencies. |
| [Manual actions](../../src/engine/manual.js) and snapshots support reopening and rewind. | Preserve explicit overrides and historical facts. Storage versus calculation of state remains an implementation choice. |

## Related idea

[Composing entries](../COOL_FEATURES.md#composing-entries) concerns how selected information fits together in the prompt. Keep that question separate from permission to supply it.
