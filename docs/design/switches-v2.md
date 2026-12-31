# Switches and the rotating pool

**Switches are shelved for Logic V2.** The switch redesign and its commitment settings remain proposals only. The earlier rotating pool proposal below is historical. See [Pools](../mechanics/logic-v2.md#pools) for the implemented rules. The tavern simulation below describes existing dice behavior.

See [Logic V2](logic-v2.md#three-different-questions) for the distinction between availability, delivery and commitment.

Riv’s first hand test of switches and dice was the tavern book (`sample1.json`, not in the repo); until then they had only been checked by the automated tests. It found two real limits and led to a redesign. The acceptance story for everything below is the tavern.

**The tavern (acceptance story).** A hub the story returns to again and again. Each visit one event, usually, from a pool plays out: two base events, and a third that opens only once the witch has been impressed on a dungeon raid. Events leave the pool when played out. It also points at a character-card idea: a tavern-events card.

## Behavior before the rework (checked against the code and a simulation, 2026-11-24)

- A dice fork rolls **once**, on its first firing. Every other path closes for good, so there is no way back.
- The roll picks among paths that are not *blocked* ([rollDice](../../src/engine/turn.js)), not among paths whose gate is open now. CONCEPTS says "one open path". In 60 simulated openings (5 turns each, the witch never impressed), the roll kept the witch in 23, and in exactly those 23 no event ever fired.
- The rolled path only appears if its keywords match, or if the paths are Permanent and gated on the fork.
- With a Permanent root the roll happens on the first reply of the chat. The screen flash the author saw is a UI matter and has not been reproduced.
- The hub itself works: the Tavern re-fires on every return.

## The switch, redesigned (concept)

A switch handles commitment. A live condition can change eligibility on every check. A switch responds to a decision and can keep that route even if the underlying field changes later. See [route timing in V2](tracker-porn.md#choosing-a-route-when-a-field-is-written).

- **Root.** A regular entry with the setup and hints about the routes. It must be *open*, not *fired*, so nobody has to say anything matching for the fork to exist (a parameter to configure). It can be Permanent, so the hints stay in the prompt while the fork is undecided.
- **Options**, one per route. Short entries triggered by keywords. Each carries just enough for the model to avoid inventing facts about the route and to judge whether the player has committed. Matching an option only injects its text and closes nothing. No match means the player is improvising, which is valid. Options retire once a route is chosen (usually).
- **Commitment.** A named value that names the chosen route, for example `Route: mine`. The model writes it when it judges the player has committed; it rewinds with swipes. One value names one route, so routes exclude each other by construction. No value means no decision yet. **A commitment is locked by default** (a point of no return).
- **Route content**, one entry or pack per route. It opens when the switch selects its route. A locked choice survives later updates to the source field.
- **Dice** write the commitment value instead of the model.

**Known limits.** The commitment arrives one reply late: the reply in which the player commits runs on the hints. If the model never writes the line, the fork stays open, and a hand-pick (like the mask hand-pick) is the fallback. The design needs gating on a named value.

## The rotating pool (concept)

A pool can draw again and again. A player request and a visit to a hub are two ways to start a draw.

**On-demand progress.** The conversation stalls. The player presses *Move story forward* without seeing the options. Draw one eligible event and make its information available for the next reply. A beginner can put a few ordinary events in a pool and use the button without wiring a hub. An author can later add gates, tracker comparisons, retirement rules and relative weights. For example, a letter can always arrive while a visit from the witch depends on the earlier raid.

**Open questions.** Should a manual request always pick something if possible? Weights choose among candidates, while independent chances can leave no winner. Decide what to show for an empty pool, a second press or a swipe. A draw, the text reaching the prompt and the event playing out are separate facts. Test a drawn entry that misses the prompt budget before deciding when to consume it.

**Automatic draws on visits**

- **Hub.** A regular entry (keywords, Permanent or Vectorized). It marks a visit.
- **Events.** Regular entries with their own gates. An event is **eligible** when its gate is met and it is not closed. This is the test the engine already applies to riders (`mayFire`). An event leaves the pool for good through the usual closes: Once, a close gate, or a firing budget.
- **The draw.** When a new visit starts, the engine draws N eligible events (N is a setting, usually 1), seeded like the dice so a swipe or regenerate keeps the same draw. The draw is saved in the chat state. An event opens only while the draw names it; the next visit draws again.
- **A visit starts when the hub fires after a gap**, since a keyword stays in the scan window for a couple of messages. That needs the gate reading **since it last fired**. Today an entry in a gate means "has fired at least once", and waits count from the first firing (`itemTime` in `rows.js`). The chat state already stores the latest firing (`lastAt`), so this is a new way of reading, not new data.
- **Possible shape (not prototyped):** events as riders of the hub with a draw filter. Riders fire in the same scan as their host, so an event would arrive on the visit's first message.

## Two kinds of "not now"

**Closed** keeps its one meaning: it is over. It is stored, and permanent for this branch of the story. Causes: Closes for, a close gate, Once, a switch commitment, an exhausted budget.

**Waiting** is the temporary kind. The entry is not closed, its gate is just not met, so it cannot be drawn or fire. Nothing is stored for it: each turn the engine asks again whether the gate is met. So it comes back by itself, and a swipe or rewind fixes it, because it is worked out from the saved history and not from a flag.

A gate can wait on engine-counted conditions (messages since an entry last fired, how many times it fired, visits so far; deterministic and rewound with the chat) or on model-written ones (a tracker; for meaning, not counting).

## Decisions recorded

- **Closed is absolute.** The temporary "not now" is Waiting.
- **Considered and dropped (2026-11-23/24):** a *soft close* (a flag on a close that something can later undo) and a *force open* (an override of the closed status). Each needs a stored flag plus something to clear it; a waiting gate clears itself. Three tiers of closed were dropped for the same reason; a budget is a reason, not a tier.
- Field comparisons follow [Trackers V2](tracker-porn.md). A manual draw does not depend on detecting a visit.

## To settle later

- What ends a visit: the event finishing, a number of messages, or a player action. Probably a setting offering all three.
- Whether a cooldown is set per event or once on the hub.
- Whether a gate that goes false again puts an event back to waiting mid-event (probably yes, but deliberately).
- Default to locking the first nonempty decision. Settle the control for allowing later nonempty writes to choose again.
- Migration of existing dice forks (the sample book uses one).
- What exactly counts as a firing for the budget.

## Entry firing budget

An entry can fire N times and then retires. `Once` is a budget of 1, and the chat state already counts firings per entry.

**Decisions so far**
- Running out of budget is **always a hard close**, until a real book proves it needs something else. It is a reason shown next to the other close reasons, not a separate tier of closed.
- The old advice still holds: before building a third system, check whether a "ran out" mask and a tracker's per-chat counter can do it.

**What counts as one firing is open.** Per message the entry was touched at, or per visit. In an engine run (stand-in activation: a keyword in the last 4 messages), a hub entry fired on two consecutive messages for every single mention (messages 1–2, 7–8, then 13). A per-message budget of N therefore burns in about N/2 mentions. See the visit definition above.

The tavern needs events to leave the pool once they have played out.
