# Suite B — local WI extension integration results

Run date: 2026-11-13, Asia/Yekaterinburg. Results apply to the pinned revisions and executed configurations below; no unrestricted compatibility claim is made.

## Environment and evidence

Actual server: allocated `/home/Riv/SillyTavern-link`, `/version` and package report **1.19.0**. This copy has no Git repository, so its upstream commit cannot be honestly supplied. `revisions.json` pins the actual source digest; `st-hashes.txt` pins package/lock/server files. Hero revision **d281be0670f31e033884250e3f23030298cee316** was copied into a fresh suite-local extension installation. No production edits or commits were made.

Fresh data/config live under `/tmp/wihero-suite-b`, ports **8102/5102**. The existing ST data/config and the existing Hero symlink were left unused. `data-symlinks.txt` is empty: fresh mutable data/extensions have no symlinks into Suite A. Each browser case used fresh storage. All model generations used deterministic local replies; no existing credentials or paid models were used. ST's default Seraphina and newly created test chats/books belong to this fresh data root.

Hero-only health passed (`none-combined.json`: `health.ok=true`, version 1.19.0, no health problems). Actual baseline requests include ordinary WI; Hero withholds the closed gate and sends tracker instructions. Mock-backed responses and Hero snapshots were saved. Native ST alone sends the same diagnostic closed entry because it does not implement Hero gates. This difference is expected, not a baseline failure.

Raw browser request bodies are in each case JSON; independently received model requests are in `log/`. Saved books are read from the server filesystem, not inferred from model prose. Settings, before/after data, console logs and screenshots accompany each case. See `README.md` for exact launch/reproduction commands and isolation details. `verification.json` is a machine-derived index; “completed” there means execution completed, not every subcase passed.

## Pinned candidates

| Candidate | Exact repository | Revision |
|---|---|---|
| StatefulLore | cgstever/StatefulLore | b03dac39fd82d75bc1a3f17f4f0b23e956838946 |
| WorldInfoDrawer | LenAnderson/SillyTavern-WorldInfoDrawer | 2b3c8051eafc8421f5f1bf2d4b1952d07c37f018 |
| Memory Books | aikohanasaki/SillyTavern-MemoryBooks | 5a79f6672a5fdb1172c550131f8174470aac4048 |
| Lorebook Ordering | aikohanasaki/SillyTavern-LorebookOrdering | c593986c315c60292f8f4b888d1fdda65517ba6c |
| World Info Info | aikohanasaki/SillyTavern-WorldInfoInfo | 13f53e0ccfe5e05d695caffb1f7a96de2eecd5a7 |
| World Info Locks | aikohanasaki/SillyTavern-WorldInfoLocks | 91cb6afba44748d5ddb5e633f56583db8c7c9adc |
| WI Bulk Mover | leandrojofre/SillyTavern-WI-Bulk-Mover | 68ff2113d6183073f2848dc0e7318df32bf0b65f |
| WorldInfo Recommender | bmen25124/SillyTavern-WorldInfo-Recommender | 357e80f1dbd8b694f09910f01c5469b0899f2d02 |
| Model Injection | aikohanasaki/SillyTavern-ModelInjection | 4e4c3d0c6cf1bf2f4f5a3fa2c805221ddeccf197 |

Upstream Drawer was installable; no fork substitution was used. All nine actual codebases were installed into independent canonical-named extension directories. Pairwise runs enable only the named candidate and, in combined runs, Hero. Other third parties remain disabled. The representative stack is explicitly separate.

## B1 — WorldInfoDrawer

**UI: restricted ownership. Runtime: passing ordinary mock chats; data checks below.** Default Drawer CSS displays its replacement native editor over Hero's visible host. Hit testing in `drawer-edit-combined.json` identifies the native content control at Hero's center. This blocks simultaneous access to Hero controls; it does not prove incompatible WI activation.

Candidate-alone and combined desktop/390px UI were exercised, including entry selection, native content editing, focus and a real CDP touch. Candidate source uses ST's own entry editor and save functions. Both modes preserved Hero and unknown fields in independent before/after book reads. The upstream supported World Info heading toggle removes `body.stwid--`; the observed result is Hero's normal editor becoming accessible (`drawer-combined.png`). This ownership choice must be reapplied after reload because the extension initializes its replacement view again.

Classify as **compatible with an explicit editor-ownership restriction**, with a fixable default UI overlap; not mutually exclusive runtime features. Reproduce with `drawer-pair.mjs` and `drawer-edit.mjs`. Native toolbar, close/reopen, desktop/phone/focus/touch/save, rename and reload were tested. Both final rename runs remove the source book, retain the renamed data, and complete an ordinary chat after reload. Character/chat/persona-specific entry-point permutations and exhaustive keyboard navigation are separately listed in coverage gaps below.

## B2 — StatefulLore

**Default Scene Page: FAIL for full Hero runtime. Fallback/native-history mode: PASS for tested workflows. UI/module import and state persistence: PASS.**

A pinned local `minimal-lore.js` module deterministically returns its own header/brief and turn/response counters, without remote updates. It was imported through the actual file chooser, uploaded to the isolated ST server, and activated. Both candidate-alone and combined cases run Chat Completion, initially Scene Page on, then off.

Default Scene Page rebuilds the outgoing messages and retains only the first native system message. In this pinned configuration, ordinary WI and Hero's tracker instruction are absent from the final received request. Hero can still record a scan/parse an explicitly queued tracker line, so a successful reply does not establish full runtime compatibility in this mode. The same ordinary-WI loss occurs candidate-alone; this is overlapping prompt ownership, not proof that either extension corrupts books.

Turning **Scene Page Mode off** is a supported and retested restriction. Native WI, StatefulLore header and Hero tracker instructions then coexist. Closed gates remain withheld. Streaming and nonstreaming send, swipe, quiet generation, continue, regenerate, new chat, exact-chat reopen and page reload ran in both baselines. Quiet requests omit Hero's tracker instruction; the new chat starts with empty Hero state. StatefulLore counters persist in message `variables[swipe].state` independently of Hero's `extra.wihero` snapshots. There were no console errors in the final lifecycle runs.

The supplemental `stateful-tracker-*.json` module records the raw assistant text and `sawGold=true` in both modes; combined Hero records the Gold write at turns 2 and 4. This proves both response handlers receive the queued tracker line, while default Scene Page still lacks the required prompt instruction.

Evidence: `stateful-alone.json`, `stateful-combined.json`, matching console logs, final requests and saved chat JSONL. Reproduce: `node docs/integration/suite-b/stateful.mjs`.

StatefulLore's documented Chat Completion requirement is pinned. Text Completion is **UNSUPPORTED by the documented candidate contract**, not a Hero defect. No claim is made that every user-authored lore module preserves WI: a module supplying a replacement system prompt/scrubbed history can deliberately change ownership again.

## B3 — writers

### Memory Books

**Manual creation, side prompts and consolidation: PASS alone and combined.** Separate books gain a real generated entry; shared books retain existing Hero entries and unknown fields. The side prompt saves its Status entry without changing Hero story state. Consolidation creates an ARC summary and disables its selected source memories. These verdicts use independent persisted entries containing the queued markers, not slash-command success alone. **Automatic creation: PASS alone and combined** at the supported minimum interval of five; an earlier interval of two was normalized to 100 by the candidate and is not a Hero failure.

An optional first-run Chat Top Bar notice was observed and dismissed with the supported preference. Chat Top Bar was not installed; its optional job-queue UI is outside this tested configuration. Memory Books initialization is asynchronous; the final harness waits for commands and initialization rather than treating early unknown-command results as compatibility failures.

Evidence/reproduction: `memory.mjs`, `memory-extra.mjs`, `memory-*.json`, `memory-extra-*.json`. No production fix was attempted.

### WI Bulk Mover

Copy/move checks use actual extension popup controls. The normal entry point is accessible candidate-alone and hidden under Hero's takeover in combined mode; the combined data test invokes the installed extension's real click handler and records this restriction rather than pretending it was an accessible UI click.

Fresh source/destination books include preexisting UID 0 and Hero gates/unknown fields. Independent reads inspect UID allocation, preservation of Hero IDs/gate references, copy, transfer, emptied source and reload; the destination is then used for a real chat. **PASS for fresh copy/move in both modes:** destinations retain their existing UID 0, receive five entries with preserved Hero metadata, and survive reload; move empties the source. Combined ordinary generation with the moved book still withholds the closed gate. A first-install candidate-alone initialization failure (`extensionSettings` captured before defaults exist) required initialized settings/reload; this is a candidate baseline restriction. Reproduce: `node docs/integration/suite-b/bulk.mjs`.

Do not assume cross-book copy rewrites Hero IDs or references. Copying the same Hero entries repeatedly into one destination can produce duplicate Hero IDs; fresh copy/move and already-populated duplicate-ID destinations are distinct configurations.

### WorldInfo Recommender

**Separate-book creation and shared-book update: PASS in candidate-alone and combined runs.** An actual local ST connection profile points at the mock. The mock returns valid XML through the actual `/world-info-recommender-run` workflow. The shared update changes entry 0 and preserves both `extensions.wihero` and the unknown `suite_b_unknown` field. Reloaded server data, not a recommendation preview, establishes the save.

Reproduce: `node docs/integration/suite-b/recommender.mjs`. Evidence: `recommender-alone.json`, `recommender-combined.json`. **Different-entry concurrent saves: PASS alone and combined.** The candidate save is held while a native/Hero edit is queued, then released; both edits survive. The save queue serializes the intervening write. **Injected write failure: FAIL in the candidate baseline and combined run.** HTTP 500 leaves server data unchanged, yet Recommender returns success and reports “Updated: 1”; the native client cache contains the failed-write content. This false-success defect is not introduced by Hero. **Same-field serialized conflict: PASS with last queued edit winning**, matching the native baseline (`writer-samefield-*.json`); no automatic conflict merge is claimed. **Undo after external write: PASS** (`undo-external.json`). Desktop keyboard positive controls first restore original content with Undo and the seed edit with Redo. Recommender then updates another entry; Hero increments its external revision, clears history, reports “Nothing to undo”, and preserves both saved edits. Background editing prompts intentionally include whole lorebook source data; a gated marker in that editing context is not an ordinary-chat activation bypass.

## B4 — activation modifiers

### Lorebook Ordering

Required insertion strategy is **evenly (0)**. Default priority/budget and then priority 5/fixed one-token per-book budget were tested through its real settings modal. Candidate-alone final requests demonstrate budget trimming. Combined ordinary activation keeps Hero's closed gates withheld; eligibility is not bypassed to meet a priority or budget.

The native settings button is hidden under Hero; `/stlo <book>` remains an accessible supported entry point to the modal. Optional `en-us.json` locale lookup 404s fall back and did not prevent settings saving. **Configured-budget edit → next send: BLOCKED by a repeatable combined browser/driver stall.** Default generation and modal save complete, but the next generation does not return even through bounded browser waits; an identified renderer used about 109% CPU. The runner was terminated after recording `ordering-stall.json`. Candidate-alone configured generation completed. This is an unresolved combined failure, not a PASS; no causal source fix is claimed. **Fresh preconfigured runtime: PASS alone and combined.** `ordering-preconfigured-*.json` each contains an actual received generation; the one-token budget removes ordinary WI and closed entries, and the combined prompt retains Hero’s tracker instruction. Thus the recorded stall is specific to the edit → next-send sequence in this harness/configuration.

Evidence/reproduction: `activation.mjs`, `model-budget.mjs`, `LorebookOrdering-*.json`, `ordering-retry.log`.

### World Info Locks

**Preset activation and exact-chat lock restore: PASS, alone and combined.** Named book-only presets are created through the installed extension's own `Preset`/`Settings` classes, activated with `/wipreset`, and checked against actual selected global books and outgoing chats. A saved chat lock restores `B Target` after exact-chat reopen and reload in both modes. New chat has no inherited chat lock, although the last global selection remains; absence of a new lock does not imply automatic clearing of the global selection.

The candidate's native lock/preset controls are accessible alone and hidden under Hero's editor. `/wipreset` provides preset activation but does not replace every lock-management control. Treat this as **UI-restricted**, separately from passing binding/runtime checks. Character-specific locks across multiple characters and book rename/delete propagation are listed separately in unresolved coverage.

Evidence/reproduction: `locks.mjs`, `locks-alone.json`, `locks-combined.json`, persisted chat metadata.

### Model Injection

**PASS for tested model-name scan and Hero eligibility.** Actual `/listinjects` shows one stable scan-only injection `STMI-model-tag: mock`, position NONE, scan true. It is not sent as prompt prose. The pinned extension's pipeline produces `mock` on this ST version; testing `MODEL=mock` as the actual scan text would be incorrect here.

A book keyed on `mock` activates its ordinary model entry both alone and combined. The same injected scan input does **not** activate a gated model entry with Hero. Repeat generation keeps one stable tag. Model selection in all tests is the local `mock`, with no paid or credential-backed switch.

Evidence/reproduction: `model-budget.mjs`, `ModelInjection-detail-alone.json`, `ModelInjection-detail-combined.json`, screenshots and final model requests.

## B5 — observer/editor links

### World Info Info

**Activation report: PASS for the tested ordinary scan.** Candidate-alone lists the native closed entry; combined report omits it and lists Open/Gold, matching actual final chat requests. Before/after filesystem reads establish that observing did not mutate the book. The floating entry list remains accessible with Hero. **Exact-entry navigation is restricted:** the combined entry link opens the correct Hero book, but its recorded navigation history contains a book page rather than an entry page. The user must select the entry manually. This is a fixable editor-link issue, separate from passing activation reporting.

Reproduce: `activation.mjs` (WorldInfoInfo cases), `info-links.mjs`. Screenshots and `report` text distinguish display behavior from final prompt correctness.

## Representative combined stack

**PASS for normal send → generated memory → next send** with Memory Books + Lorebook Ordering + World Info Info + Hero. `stack.json` independently reads an actual saved `001 - Stack memory` entry containing `SUITE_B_STACK_MEMORY`; the following ordinary chat succeeds. Hero's state index moves from 2 to 4 across the two ordinary exchanges, without a synthetic ordinary turn for the background memory generation. The observer remains accessible and closed entries stay out of ordinary requests.

This is a representative stack with default per-book budgeting; it is not an all-nine configuration or a claim that all settings commute. Reproduce: `node docs/integration/suite-b/stack.mjs`.

## Unsupported and unresolved boundaries

- Hero group-chat story logic is outside V1; group workflows were not treated as regressions.
- StatefulLore Text Completion is outside its documented supported mode.
- No real paid model, remote provider, embeddings service, or user credentials were used.
- Browser tests use Chromium and 390px touch emulation, not physical iOS/Safari.
- Character/chat/persona WI entry-point permutations, every keyboard shortcut/load-order permutation, character-specific preset locks across multiple characters, candidate-specific rename/delete propagation require explicit coverage before a blanket compatibility claim.
- The exact upstream ST commit remains unavailable for this nongit copy; actual version plus source hashes are provided instead. Missing preexisting dev dependencies were not repaired because real runtime checks succeeded.

The final supplemental table below distinguishes executed PASS/FAIL from BLOCKED/UNSUPPORTED coverage. No feature is labeled mutually exclusive solely because a UI control is hidden.

| Executed scope | Verdict | Practical restriction |
|---|---|---|
| Hero-only baseline | PASS | Local mock, ordinary gated WI and saved state |
| Drawer edits / rename / reload / chat | PASS with UI restriction | Choose editor ownership; default overlay obstructs Hero |
| StatefulLore default Scene Page | FAIL for full Hero prompt behavior | WI/instruction loss also occurs standalone |
| StatefulLore native-history fallback + lifecycle | PASS | Chat Completion; deterministic tested modules |
| Memory Books manual / automatic / side / consolidation | PASS | Supported interval ≥5; optional Top Bar UI excluded |
| Bulk Mover fresh copy / move / metadata / chat | PASS with UI restriction | Hidden launch control with Hero; baseline startup restriction |
| Recommender sequential and serialized concurrent saves | PASS | Same field uses last queued write; no merge claim |
| Recommender injected HTTP 500 | FAIL in baseline and combined | False success and unsaved client-cache content |
| Hero Undo after external write | PASS | Positive Undo/Redo controls; external change invalidates history |
| Ordering default and fresh fixed-budget generation | PASS | Evenly insertion strategy |
| Ordering modal budget edit → next generation | BLOCKED | Repeatable combined browser/driver stall; unresolved cause |
| Locks preset / exact-chat restore | PASS with UI restriction | Native lock controls hidden under Hero |
| Model Injection scan / gates / stable tag | PASS | Only local mock model tested |
| World Info Info activation report | PASS | Exact-entry link lands at book page in Hero |
| Representative four-extension stack | PASS | Two ordinary sends with a real intervening memory write |
| Group stories / StatefulLore Text Completion | UNSUPPORTED | Outside documented V1/candidate contract |
| Remaining permutations listed above | NOT RUN | No blanket compatibility claim |
