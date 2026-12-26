# WI Hero working notes

For Riv and the agents working on WI Hero. Start with the question at hand.

| Question | Where to look |
| --- | --- |
| What have we decided to do or investigate? | [TODO](TODO.md) |
| Could we try something? Why did we drop it last time? | [Cool features](COOL_FEATURES.md) |
| How do I work on the code and verify a change? | [Agent notes](../AGENTS.md) |
| What shipped in a release? | [In-app patch notes](../src/changelog.js) |

## Mechanics

These describe the implementation. Add a page when we revisit a piece.

- [Greetings](mechanics/greetings.md) covers the opening event, links, character selection and repairs.
- [Trackers](mechanics/trackers.md) covers the current whole-slot writer, syntax, teaching and rewind.
- [Catch up](mechanics/catch-up.md) covers replaying skipped replies and the limits of historical filter context.

## Design

These are working discussions. A decision here can still be waiting for implementation.

- [Logic V2](design/logic-v2.md) covers the four entry states, firing history, [state gates](design/logic-v2.md#gates-on-entries-and-packs) and [scenes as packs](design/logic-v2.md#scenes-and-packs).
- [Tracker porn](design/tracker-porn.md) explores writable fields and the conditions they feed.
- [Switches and rotating pools](design/switches-v2.md) uses the tavern to explore commitment, event selection and firing budgets.

A sentence in the idea bank is enough to start. Move the detailed discussion into design when it needs space. When a change ships, update the relevant mechanics and remove the completed task. Keep the reason for a rejected idea in the bank.

The [old specifications](archive/README.md) explain historical decisions and section numbers in code comments. Check current code and tests before relying on them.
