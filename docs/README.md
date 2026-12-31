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

- [Logic V2 runtime](mechanics/logic-v2.md) covers the opt-in book format and the Search example on this branch.
- [Greetings](mechanics/greetings.md) covers the opening event, links, character selection and repairs.
- [Trackers](mechanics/trackers.md) covers the current whole-slot writer, syntax, teaching and rewind.
- [Catch up](mechanics/catch-up.md) covers replaying skipped replies and the limits of historical filter context.

## Design

These are working discussions. A decision here can still be waiting for implementation.

- [Mobile editor roadmap](design/mobile-v2.md) covers the phone study and the path to integration.
- [Logic V2](design/logic-v2.md) records [who owns each rule](design/logic-v2.md#objects-and-ownership), the four states, firing history, [single-parent packs](design/logic-v2.md#scenes-and-packs) and [masks and aliases](design/logic-v2.md#masks-and-aliases).
- [Book Manifest v1](design/manifest/README.md) defines the hidden record, version rules, tracker defaults and optional shared layout.
- [Tracker porn](design/tracker-porn.md) explores writable fields and the conditions they feed.
- [Switches and rotating pools](design/switches-v2.md) preserves the shelved switch proposal and the tavern example for revisiting event pools after the base engine is usable.

A sentence in the idea bank is enough to start. Move the detailed discussion into design when it needs space. When a change ships, update the relevant mechanics and remove the completed task. Keep the reason for a rejected idea in the bank.

The [old specifications](archive/README.md) explain historical decisions and section numbers in code comments. Check current code and tests before relying on them.
