# Logic V2

Working design for Riv and agents, 2026-12-22. This records the discussion so far. The [mechanics pages](../README.md#mechanics) describe shipped behavior.

**Where we left off.** Only Open entries may supply their content to the model. Sticky must respect that boundary. Riv proposed that Glue itself can open the attached entry. The next question is [what happens when the letter is still sealed](#the-sealed-letter).

## What an entry is for

An entry is a piece of information the author can give the model. WI Hero lets the author change when that information is available and what it says as the conversation develops. Ordinary lore should work untouched. A book can mix permanent facts, keyword entries and a few entries with story logic.

The original greeting use case needs only one accompanying entry. The opening can describe a royal banquet in good prose. On the first generation, the model also needs to know that the wine is poisoned. Another opening should leave that information out. The author may also want to open a whole branch of related material. These are separate intentions.

## Four entry states

Agreed working model for ordinary entries. Keep these distinctions explicit even if the implementation eventually derives some of them from other facts.

| State | What WI Hero does | Can the entry supply content? |
| --- | --- | --- |
| **Off** | The author disabled it in SillyTavern. Stop its participation. Keep the wiring and history. | No |
| **Waiting** | Keep evaluating relevant logic. The entry can change internally in response to the conversation. Waiting alone cannot advance the story past this entry. | No |
| **Open** | Allow the entry to participate under its activation rules. Unguarded ordinary lore starts here. | Yes, if selected |
| **Closed** | Retire the entry for this branch. Stop further participation, including tracker writes. Preserve what already happened. | No |

**Blocked** describes an error. Withhold an invalid entry and explain the problem separately. Holding, the selected mask and previous deliveries also have their own meanings without adding states.

- **Waiting ↔ Open** can happen repeatedly. A live requirement such as Gold ≥ 100 can stop qualifying and qualify again.
- **Closed** is for a decision that should survive later changes in circumstances. Examples include rejected routes, Once, spent events and exhausted firing budgets. A rewind or explicit Reopen can revisit that decision.
- **Off** belongs to the saved book. WI Hero should withhold entries for a particular chat without writing its decisions to the book’s enable switches. In A → B → C, disabling B preserves C’s requirement. If C needs B to have fired, it keeps waiting unless B already fired. Turning B off cannot erase that fact.

Closing an entry stops future delivery. It cannot remove information already present in chat history. If Aldric dies, a mask or an Else branch can update *Ruler of the kingdom* to explain that Emilie succeeded him. Simply suppressing the old entry leaves the model without that correction.

## Three different questions

| Question | Evidence |
| --- | --- |
| Is the information available? | The entry’s current state. |
| Did the model receive it? | Delivery history. We want this generation, ever, first and last time, and count. |
| Did the story advance? | Whatever evidence the author considers sufficient for this particular consequence. |

An author can let delivery of *Old mill* unlock *Basement*, then *Hidden passage*. That whole chain should work without trackers. A different author might use a keyword, a lock limited to one speaker, a named Moment, or a tracker write reporting a decision. Different consequences can use different evidence from the same entry.

In [Finding Pip](tracker-porn.md#finding-pip), “I refuse to look under the bed” can bring a clue into the prompt. That alone establishes neither discovery nor abandonment. A writer can report either outcome. Likewise, learning about a sealed letter does not establish that the player accepted it.

Today [the ST hooks](../../src/st-hooks.js) take both fired and sent lists from the World Info activation event. [Chat state](../../src/engine/state.js) already tracks firing counts, times and the last round. Verify actual prompt delivery against final requests, especially under budget pressure, before treating activation as confirmation. [Catch up](../mechanics/catch-up.md) reconstructs earlier turns and cannot prove what a past request contained.

## Sticky and Glue

**Sticky.** It may prolong delivery while the entry is Open. If the entry becomes Waiting, Closed or Off, a remaining Sticky duration cannot justify sending it. Whether an interrupted timer resumes is unresolved.

**Glue proposal.** For ride-along Glue, attachment does two jobs. When the host activates, Glue can open the attached entry and request delivery alongside the host. The author needs no duplicate opening gate, keyword or Permanent setting on the attached entry. An Open host whose keywords did not match has yet to activate.

### The sealed letter

A stranger carries a letter. Its contents are glued to the stranger. Assume the letter entry is enabled and has never closed.

| This generation | Proposed result for the letter |
| --- | --- |
| Stranger available but absent | Waiting |
| Stranger activates, no other requirement | Glue opens the letter and requests delivery with the stranger |
| Stranger stops activating | Back to Waiting |
| Stranger activates, explicit “letter unsealed” requirement still unmet | **Undecided** |

The candidate rule is **host activates AND all additional requirements pass**. Under that rule the sealed letter stays Waiting. Glue alone suffices when there are no other requirements. Test this against greeting and pack restrictions before settling it. Keep Off and Closed authoritative. Review Hold glue separately, including what happens when a requirement ceases to hold.

## Waiting and conditions

A conversation event can switch a waiting entry’s mask from A to B. The next time the entry is delivered, the model receives B. No background simulation is required.

Still to settle for Waiting entries:

- Which tracker writes can they accept? Separately, can WI Hero teach the model how to write those fields without revealing withheld information?
- May another entry directly read a changed field on a Waiting entry? Distinguish that from automatically progressing a chain through an entry that never fired.
- Can a closing condition retire an entry before its first opening?

**Status tests.** A gate referring to an entry today generally reads firing history. We want to explore asking whether it is currently Open, Waiting or Closed. An anchor could make tavern lore available while the tavern is Open, even before anyone mentions it.

**Memory and Else.** [Trackers V2](tracker-porn.md#what-a-gate-remembers) puts memory on the receiving requirement. *While true* follows the current result. *Once met* remembers that the whole requirement qualified together, even if its entry never fired. Explore applying this to gates generally. Remembered facts rewind with the branch.

For “if A is Open”, Else could include Waiting as well as Closed. Decide what Off, a missing reference or an unset value means before enabling a fallback. Disabling A should not accidentally bypass a requirement. A [write-triggered Else](tracker-porn.md#choosing-a-route-when-a-field-is-written) has different timing. Silence supplies no new decision.

## Greetings and packs

[Current greeting mechanics](../mechanics/greetings.md) expose two surprises worth testing before redesigning gates.

1. Bob’s chat omits Alice’s greeting references. If Alice’s Alt 2 was the only gate, the entry can become unrestricted. For material exclusive to that opening, the desired outcome is withholding. Preserve shared ordinary lore in the same book.
2. Two alternative Waits for rows can mean Greeting 1 **or** Greeting 2. Two Gates for links drawn from those greetings accumulate as **and** in [the model](../../src/engine/model.js). A single opening cannot satisfy both. Decide how to express the author’s intent consistently from either direction.

**Packs V2 is a candidate.** A shared requirement on *Royal banquet* could govern a Permanent briefing, a nested group of keyworded guests and a pool of incidents. A shipwreck opening could have its own pool. Geography and currency stay available across openings. A newly added member should inherit the intended restriction. Test nested and overlapping packs before deciding whether scenarios need a dedicated piece.

Immediate context still needs a duration decision. Try the first generation only, every generation, and until a resolving event. For [the tavern](switches-v2.md), distinguish an eligible event, a draw, delivery and the event playing out. A returning visit may allow another draw. A committed switch may retire alternatives permanently.

## Storage boundaries

The [book manifest](tracker-porn.md#book-manifest) exists to preserve portable book configuration on export. Keep it disabled, keywordless and out of the prompt. Keep entry rules and fields on their owners, local preferences in extension settings, and live values and commitments in chat and swipe history. The manifest’s role in repair and the storage of independent pack definitions remain open.

Moments are authored tests for an event. Today they use disabled ST entries as storage. Applying ordinary Off semantics blindly would break them. Explore Waiting for prerequisites and Open for listening, with “happened” recorded as history. A Moment supplies no lore text. Its storage and migration still need a decision.

## What changes in the engine?

| Current behavior | V2 review |
| --- | --- |
| [Entry status and scan rules](../../src/engine/turn.js) treat Holding and Blocked as statuses. Sticky and Hold can bypass ordinary checks. | Separate errors and delivery behavior from availability. Check the Open boundary at delivery. |
| Some locks and closing rules still run on disabled entries. Waiting trackers generally cannot listen. | Enforce Off and Closed consistently. Decide Waiting behavior separately for each piece. |
| [Gate rows](../../src/engine/rows.js) read firing times. | Keep historical tests alongside any new live status tests. Check circular dependencies. |
| [Manual actions](../../src/engine/manual.js) and snapshots support reopening and rewind. | Preserve explicit overrides and historical facts. Storage versus calculation of state remains an implementation choice. |

## Related idea

[Composing entries](../COOL_FEATURES.md#composing-entries) concerns how selected information fits together in the prompt. Keep that question separate from permission to supply it.
