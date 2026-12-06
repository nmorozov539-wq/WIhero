# WI Hero integration test plan

Status: proposed plan, 2026-11-13. No compatibility results claimed yet.
Two independently reported suites: built-in SillyTavern functionality and
third-party extensions that modify World Info. Real-play book testing is separate.

## Shared method and evidence

- Use disposable ST data, browser storage and characters. Pin ST, Hero,
  candidate extension and any loaded module to exact revisions; record settings.
  Begin with Hero's tested ST 1.19.0. Test additional ST versions separately.
- For each case compare ST/feature alone, Hero alone, and both together.
  Existing failures in a baseline are not integration regressions.
- Use a deterministic mock model and a small diagnostic book: ordinary entries,
  an open and a closed gate, a Moment, a tracker, and unique prompt markers.
  Give candidate-owned data different markers. Record expected results before execution.
- Inspect the final outgoing request, independently read persisted server books,
  and check state after reload. Screenshots and model answers alone are insufficient.
- Exercise Normal and Hero editing. Test desktop and phone for UI cases.
  Test streaming and non-streaming for response-processing cases.
- Start with pairwise cases; only then run combined stacks. No claim of universal
  compatibility from one successful configuration.
- Check startup after install/reload and supported disable/re-enable flows.
  Investigate load ordering when relevant and reproducibly controllable; record it.
- Reuse existing unit and e2e coverage where it proves the same contract. Add live-ST
  integration scenarios for the missing boundaries, not another copy of every engine test.

## Suite A: built-in ST functionality

No third-party extensions except Hero. Built-in extensions belong here.

| ID | Area | Required checks |
|---|---|---|
| A1 | WI editor and persistence | Create, edit, duplicate, import/export and rename books; native entry points open the intended Hero view; external native writes survive Hero saves; unknown entry/extension fields survive. Check saved data and reload. |
| A2 | WI sources and activation | Global, character, chat and persona books; budget, recursion, probability, constant/disabled entries, timing and insertion positions. Establish plain-ST behavior first; Hero applies its documented additional rules. Forced/recursive activation must not bypass those rules. |
| A3 | Regex | Display-only, saved-message and outgoing-prompt transformations separately; user input, AI response and WI content. Verify the exact text Hero scans and tracker parsing/stripping order. Display-only transformations must not silently change stored state. |
| A4 | Quick Replies / STscript | Scripted sends, WI edits, forced activation and Automation IDs. Allowed entries trigger the expected automation; withheld entries do not trigger it spuriously; no double execution or event loop. |
| A5 | Summarize | Automatic and manual background generations preserve summary behavior without accidentally advancing Hero turns or tracker state. Ordinary replies still work afterward. |
| A6 | Vector Storage | Test chat retrieval separately from WI vector matching. Retrieved WI respects documented Hero eligibility; no duplicate content or resurrection of closed entries. Background embedding/summary work does not alter story progress. Use deterministic retrieval fixtures where possible. |
| A7 | Chat lifecycle | Send, swipe back/forward, regenerate, continue, edit/delete messages, stop generation, new chat, branch, switch chat/character/persona and reload. Verify state against Hero's documented semantics and no cross-chat leakage. |
| A8 | Prompt formats | Chat Completion and Text Completion, including instruct mode, for applicable cases. Check final content, placement and tracker instructions. Mark unsupported candidate modes separately. |
| A9 | Combined built-in setup | Regex + Quick Replies + Summarize + Vector Storage enabled with representative settings; repeat send, swipe, background generation, reload and save checks. |

Group-chat Hero support is outside V1. Record that boundary rather than treating
an unsupported group workflow as a newly discovered integration regression.

## Suite B: third-party extensions that modify WI

The selected pool is nine extensions, researched on 2026-11-13. These cover WI
overlap, not a claimed popularity ranking. Pin actual installable revisions and
read their documentation/source before finalizing each scenario.

| Extension / repository | Main integration boundary |
|---|---|
| [StatefulLore](https://github.com/cgstever/StatefulLore) | Request interception, independent state and scene/history replacement |
| [WorldInfoDrawer](https://github.com/LenAnderson/SillyTavern-WorldInfoDrawer) | Editor DOM and drawer ownership; if upstream is unavailable, record that and test the named lazuli-s fork separately |
| [Memory Books](https://github.com/aikohanasaki/SillyTavern-MemoryBooks) | Generated lorebook entries, side prompts, consolidation and external writes |
| [Lorebook Ordering](https://github.com/aikohanasaki/SillyTavern-LorebookOrdering) | Activation priorities and per-book budgeting |
| [World Info Info](https://github.com/aikohanasaki/SillyTavern-WorldInfoInfo) | Activation reporting and links back into the editor |
| [World Info Locks](https://github.com/aikohanasaki/SillyTavern-WorldInfoLocks) | Book presets/bindings changing across characters and chats |
| [WI Bulk Mover](https://github.com/leandrojofre/SillyTavern-WI-Bulk-Mover) | Cross-book entry copying/moving, IDs, references and metadata preservation |
| [WorldInfo Recommender](https://github.com/bmen25124/SillyTavern-WorldInfo-Recommender) | Model-assisted WI management, background requests and external edits |
| [Model Injection](https://github.com/aikohanasaki/SillyTavern-ModelInjection) | Model-name scan input and model-specific WI activation |

The official ST extension catalog also identifies Memory Books, Lorebook Ordering,
World Info Info, World Info Locks, Model Injection and WorldInfo Recommender:
https://github.com/SillyTavern/SillyTavern-Content/blob/main/extensions.json

Test each against a passing Suite A baseline, initially without other third parties.

| ID | Candidate / boundary | Targeted checks |
|---|---|---|
| B1 | WorldInfoDrawer: editor ownership | Open WI from toolbar, character, chat and persona; open/close/reopen drawers; resize, navigate, edit, save, rename and reload. Check competing DOM changes, hidden controls, focus, shortcuts and touch. Determine which native-editor additions remain accessible in Hero. Independently verify data/runtime even when UI fails. |
| B2 | StatefulLore: prompt and state ownership | Pin a minimal deterministic lore module. In Chat Completion, compare both systems' prompt markers before and after request interception. Check whether ordinary WI and Hero instructions survive, whether tracker lines remain available to the intended response parser, and whether scene/history replacement changes Hero behavior. Exercise send, swipe, regenerate, continue, quiet generation, chat switch and reload; verify each system's state against its own baseline. |
| B3 | WI writers | Separate books first, then separate entries in one book, then overlapping edits. Check external updates, concurrent saves, preservation of Hero metadata, Undo invalidation, failed writes, rename and delete. Explicitly define conflict handling for simultaneous edits to the same field. |
| B4 | Ordering / activation modifiers | Determine activation precedence, forced activations, exclusions, ordering and budget effects. An extension must not silently bypass Hero rules. Shared-resource conflicts need a documented ownership rule or restriction. |
| B5 | WI observers / debuggers | Verify reports describe final activation accurately, do not mutate books, and remain accessible with Hero's UI. Distinguish an obsolete display from an actual prompt error. |

WorldInfoDrawer upstream: https://github.com/LenAnderson/SillyTavern-WorldInfoDrawer
There are forks, including https://github.com/lazuli-s/SillyTavern-WorldInfoDrawer;
results apply only to the exact tested repository/revision. Inspect its source before
finalizing expected UI behavior.

StatefulLore: https://github.com/cgstever/StatefulLore
Its README describes request interception, independent state persistence and a
scene-page mode, and currently requires Chat Completion. These are test hypotheses
from documentation, not evidence that it disables ST WI or conflicts with Hero.
Text Completion unsupported by StatefulLore is not a Hero integration failure.

For B1/B2 test default settings first, then supported configurations that separate
ownership. Report full coexistence separately from Hero editor-only use or disabling
an overlapping feature. Hero's Enabled switch pauses story logic; disabling Hero in
ST is a different baseline because it also removes the editor takeover.

## Classification and acceptance

Record two independent dimensions for every finding:

- Impact: cosmetic UI, blocked UI workflow, book-data integrity, prompt/activation,
  story-state integrity, or lifecycle/performance. Multiple impacts may apply.
- Disposition: compatible, compatible with restrictions, integration bug,
  mutually exclusive feature, or unverified/blocked.

A UI failure can block use without implying runtime incompatibility. A runtime
failure can exist with perfect UI. Neither automatically proves mutual exclusion.
Use “mutually exclusive” only after identifying contradictory requirements over
the same resource and checking supported configuration workarounds; scope the
conclusion to the affected feature. A difficult or unfixed bug is still a bug.

Silent data loss, cross-chat leakage, and bypassed Hero eligibility block a
compatibility claim for that configuration. Blocked essential controls also block
an unrestricted claim. Cosmetic issues may be recorded without failing runtime.
A restriction must be explicit and retested; disabling the candidate entirely is
not evidence of compatibility. Unavailable services or failing baselines are unverified.

Each result records: case ID, exact revisions/settings, steps, expected/actual result,
UI outcome, data/runtime outcome, classification, restriction, logs/request/data
evidence and reproduction command. Fixes receive targeted regression checks.

Execution order: A1/A2/A7, remaining individual A cases, A9, B1, B2, remaining B
candidates, then a selected combined third-party stack. Report the two suites
separately so a third-party conflict never obscures a base-ST regression.

## Parallel execution allocation

- Suite A owns `/home/Riv/SillyTavern`, suggested ST port 8101 and mock port 5101.
- Suite B owns `/home/Riv/SillyTavern-link`, suggested ST port 8102 and mock port 5102.
- Check real paths, symlinks, process command lines and actual data directories:
  the two installations must not share mutable data, extension directories or config.
  Suite B's directory currently has no Git repository; establish its actual version.
- Use fresh per-suite data/config and separate browser profiles and mock logs.
  Never overwrite existing user data/settings or kill unrelated ST processes.
- Copy Hero at the recorded revision into each suite's isolated extension directory;
  do not share a mutable Hero install between suites.
- Reports and test assets belong in `docs/integration/suite-a/` and
  `docs/integration/suite-b/`, respectively. Do not change shared production code
  while both suites run; record defects and reproductions for a later fix pass.
- The existing mock and e2e helpers hardcode a shared `e2e/log/`; make suite-local
  copies or parameterize suite-local helpers rather than running both against it.
  Extend the local mock for streaming/embeddings/structured replies as needed.
- Each chat must launch and validate its actual ST server, install/enable the
  applicable extensions, confirm Hero health and model connection, create fixtures,
  and execute browser-level tests. Unit checks alone do not satisfy either suite.
