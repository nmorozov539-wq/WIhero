# Suite A: real local SillyTavern integration

Test date: 2026-11-13, Asia/Yekaterinburg. Exact versions and commands are in `README.md`, `setup.sh`, `run-existing.sh`, and `revisions.json`. This is a bounded compatibility test, not a universal compatibility claim.

## Configurations and method

SillyTavern **1.19.0** (`7e8663cd9c184a550b37238218bdd32c6efc68e9`) with WI Hero **0.44.0** (`d281be0670f31e033884250e3f23030298cee316`). The original checkout is one workflow-only commit later and was not checked out, reset, or edited. A source archive, fresh default config, fresh data, copied Hero, eventually private dependencies, new Playwright browser contexts, localhost ports 8101/5101, and suite-local logs isolate this suite from user data and Suite B. No third-party extensions other than Hero. No paid service or credentials.

Actual `/version`, browser initialization, `wihero.health.ok`, mock connection, and successful chat exchanges were checked. Evidence includes final request bodies received by the mock, server-persisted books, saved chat messages/snapshots, independent HTTP reads in host-saves, and desktop/390px screenshots. Mock text is not used as evidence that activation succeeded: assertions inspect requests and state directly.

Configurations compared:

1. ST without Hero: disabled through ST's extension manager, full browser reload, assertion that `window.wihero` is absent; native WI, Regex, QR Automation IDs, Summarize and Vector Storage baselines.
2. Hero loaded with story logic paused: plain native WI constants, disabled entries and probability compared against the enabled engine with identical fixtures.
3. Hero alone: existing live e2e activation, editor, tracker, lifecycle and persistence scenarios.
4. Hero plus individual built-in features, then Regex + Quick Replies + Summarize + Vector Storage together.

Chat Completion uses the custom OpenAI-compatible localhost endpoint, model `mock`, non-streaming except the explicit SSE case. Text Completion uses ST generic OpenAI-compatible mode, instruct off and ChatML separately. Vector Storage uses the supported vLLM source with alternate localhost endpoint and deterministic embeddings; threshold 0 deliberately makes retrieval permissive so Hero exclusion is tested independently of similarity. Its chat retrieval and WI matching are tested separately. Chat vectorization is explicitly completed before asserting retrieval. Automatic Summarize uses the main model, interval 1 in its isolated case; the combined stack uses interval 2. Regex placement flags distinguish display, stored text and outgoing prompt transformations. QRs use distinct Automation IDs and chat-variable counters.

The diagnostic book has ordinary, constant, disabled, probability-zero, gated/vectorized entries and a hold tracker. N1 supplies chained gates, locks, ride-along, hold and mask fixtures; N8 supplies a Moment. Native and Hero edits use independent markers. Unknown top-level and entry-extension metadata is retained and checked on disk.

## Required case coverage

| Case | Tested workflows and evidence | Scope of conclusion |
|---|---|---|
| A1 | `n2.txt` (18 checks): mobile Normal editor, create/edit/duplicate/import/rename/delete/Undo/snapshots and reload. `n9.txt`: Hero tracker inspector edits. `n1.txt`: character-card embedded book round trip. `host-saves.txt`: real native debounce, independently persisted native + Hero edits, HTTP 500 flush/retry, failed rename and delete retention. Supplemental unknown-field persistence, browser export, native entry points and desktop/mobile editor checks are listed below. | Book-data integrity and UI are evaluated separately. |
| A2 | `n1.txt` (11 checks), `n8.txt` (9 checks), and supplemental sources/activation cases: global/character/chat/persona sources, constant/disabled/probability-zero, closed gates, forced activation, recursion, ST delay, insertion positions and native budget cap. Actual outgoing markers and Hero snapshots checked. | Specific deterministic cases; not exhaustive combinations of all ST probability/timing/group/budget options. |
| A3 | Display-only AI Regex changes rendered text while raw message and tracker retain 7; saved AI Regex changes 7→8 before tracker parsing; saved user Regex changes lily→orchid before scan; outgoing-only user Regex preserves raw lily while ST's WI scan sees orchid; WI prompt Regex changes the outgoing marker. | The exact transformed/raw boundary matters; see ordering notes. |
| A4 | Native STscript `/setentryfield` writes persist alongside Hero changes; actual Quick Reply `/send ... | /trigger`; allowed Automation ID increments once and gated ID stays zero in the isolated case; forced activation cannot bypass the Hero gate. | Single active QR set; background generations are separate activation opportunities. |
| A5 | Main-model manual chat summary and automatic summary are actually generated and stored; Hero state remains unchanged during quiet work, and one ordinary generation fires an entry once. | Main-source default prompt builder; Extras/WebLLM not tested. |
| A6 | Actual localhost embeddings; vectorized WI eligibility/forced activation, chat indexing and retrieval (`Past events` insertion), and combined background vector summaries/indexing. | Deterministic vLLM-compatible mock, not transformer models or external embedding services. |
| A7 | Existing N1/N6/N9/edge checks plus explicit regenerate, swipe back/forward, continue, branch, new chat, full reload, persona and character switches, message edits/deletes, and aborted generation. | Branch ID explicit; auto-load and auto-connect enabled for reload-dependent tests. |
| A8 | `n9.txt` (8 checks), `n9-text.txt` (7), `n9-instruct.txt` (7): instructions/start/latest values, history stripping, swipe, masks, continue and quiet generation. Separate Chat Completion streaming response is parsed and its next prompt uses the new tracker value. | Text Completion instruct off/ChatML; other templates/models and streaming Text Completion remain outside the tested matrix. |
| A9 | All four built-ins configured, real ordinary sends, summaries, embedding/retrieval work, swipe, external write + Hero flush and reload. Final settings, requests, state and UI screenshots retained. | One representative combined stack, not all possible settings or load-order permutations. |

## Initial assertion failures and corrections

The first extended run is retained (`builtins-initial-results.json`, `builtins-initial.txt`). It must not be read as a list of Hero defects:

- The initial outgoing-only Regex expectation assumed WI keyword scanning used raw stored text. ST builds its WI scan input after prompt Regex; the corrected test asserts outgoing orchid, stored lily, and ordinary entry activation. Hero story rules use their documented raw chat input; users must not assume a prompt-only Regex rewrites stored story history. Display-only Regex never changed the tracker state in the tested case.
- A vector fixture containing only a closed entry produced no embeddings because Hero excluded it before Vector Storage saw candidates. Adding an eligible vector entry proves actual embedding/matching while still withholding the closed one.
- Automatic chat synchronization was not a deterministic indexing barrier. The corrected retrieval case waits for the real Vectorize All UI operation before querying.
- Tracker labels in the fixture are lower-case `gold`; the first streaming assertion incorrectly searched for upper-case `Gold` in the next prompt. State already held `6 coins`; the corrected request assertion passes.
- Recreating an existing Quick Reply set and adding it without removing its old active link produced duplicate `SuiteA` config references, observed in saved settings. The first clean profile passed once; a repeat incremented twice. The fixture now removes old links before replacing/re-enabling the set. This was test setup contamination through ST's set-replacement behavior, not evidence that Hero emitted the activation twice.
- Fresh ST defaults `auto_load_chat=false` and `auto_connect=false`. A reload therefore returned to the welcome chat/disconnected model; that is not lost Hero state. The corrected profile enables both settings and verifies the selected chat and tracker after a full reload.
- The initial dependency symlink caused ST's file-fetch guard to reject image codec WASM outside the isolated server directory. Persona upload succeeded after privately copying dependencies. No production guard was bypassed or edited.
- Tool-session mock termination caused `ECONNREFUSED` in an interrupted run. A supervised mock and browser sequence replaced it; those infrastructure failures are not counted as product failures.

## Boundaries and gaps

Group-chat Hero support is **unsupported in V1**, as the plan specifies. It was not classified as an integration regression. No mutually exclusive feature pair was established in this suite.

Results apply to ST 1.19.0, the pinned Hero, and the recorded settings. There was no real external model, paid provider, real semantic embedding quality evaluation, Extras/WebLLM, all instruct templates, cross-tab concurrent edits to the same field, or exhaustive probability/sticky/cooldown parameter matrix. Those remain unverified. The sticky/cooldown sequence was additionally compared against plain ST; the full timing parameter cross-product remains unverified. Text Completion coverage focuses on the tracker/prompt contract rather than repeating the entire combined stack. Desktop and phone checks use Chromium viewports; no physical touch device was used in this suite.

No production fixes or commits were made. The private profile and copied source remain under `/tmp/wihero-suite-a` for reproduction; the reports contain selected persisted artifacts. Final run statuses and any confirmed findings follow below.

## Final disposition

**No new Hero-specific integration defect was isolated.** There are two confirmed native ST findings, reproduced with Hero fully disabled; see `DEFECTS.md`. Attribution does not turn their failed acceptance checks into passes.

| Required case | Final status | Disposition |
|---|---|---|
| A1 | **PASS** | Tested UI workflows, persistence, unknown metadata, actual export, native character/chat/persona entry points, desktop and phone passed. |
| A2 | **PASS** | Tested sources, eligibility, forced/recursive activation, budget, probability, delay, sticky/cooldown and insertion checks passed. Sticky/cooldown activation sequence was identical with Hero paused and enabled (`timing-sequences.json`). |
| A3 | **PASS** | Tested transformations preserve their documented stored/display/prompt boundaries. Outgoing Regex affects native keyword scan, not stored text. |
| A4 | **PASS** | Single active QR set executes eligible ID once; closed ID stays zero, including forced activation. Native STscript edits and scripted generation passed. |
| A5 | **PASS** | Actual manual/automatic main-model summaries preserve Hero state. |
| A6 | **FAIL for Chat Completion chat-retrieval no-duplicate criterion; PASS for WI matching and state preservation** | Retrieval duplicates a sentence with and without Hero (ST-A-01). Closed WI does not resurrect; actual embeddings and background vector summaries preserve story state. |
| A7 | **PASS with explicit branch message ID** | All tested lifecycle/state checks pass; bare native branch command has ST-A-02. Reload profile explicitly auto-loads chat and auto-connects the local mock. |
| A8 | **PASS for tested modes** | Chat Completion nonstream/stream; Text Completion instruct off and ChatML tracker contracts pass. |
| A9 | **PASS with restriction** | Combined send/swipe/summary/vector work/save/reload/UI checks passed. Unrestricted chat retrieval inherits ST-A-01, so use Vector Storage WI matching **on**, chat retrieval **off** in the verified restricted configuration. `restricted-results.json`: both cases passed. |
| Group chats | **UNSUPPORTED** | Hero V1 boundary, not a new failure. |

The restriction is concrete and retested: Regex, QR Automation IDs, automatic/manual Summarize and Vector Storage WI matching remain active. Multiple sends, swipe, background summary, save and full reload passed with chat retrieval off. No claim is made that disabling all of Vector Storage proves compatibility.

Final supplemental status files (failures are deliberate acceptance assertions for the native findings):

| Result file | Pass | Fail |
|---|---:|---:|
| `builtins-results.json` | 18 | 0 |
| `lifecycle-results.json` | 13 | 0 |
| `baseline-results.json` | 5 | 1 |
| `combined-results.json` | 9 | 0 |
| `followup-results.json` | 2 | 0 |
| `duplication-results.json` | 0 | 2 |
| `restricted-results.json` | 2 | 0 |

The existing live scenarios all completed successfully: N1 11 checks; N2 18; host-saves 4; N8 9; N9 8; Text Completion off 7; Text Completion ChatML 7; N6 8; tracker-edge individual outcomes are all `ok`. The detailed `*.txt` logs and final result JSON files provide exact per-check outcomes. Earlier failed setup attempts are retained separately and explained above.

UI verification: inspected actual `desktop-editor.png` and `mobile-editor.png` after successful browser assertions. Both show the intended book and reachable controls. `desktop-entry.png`, `native-entrypoints.png`, and existing N2/N9 screenshots retain additional UI evidence. UI success is separate from the confirmed retrieval prompt duplication.

Suite A server and supervised mock were stopped after final evidence capture. No unrelated listener/process was stopped. Production sources and the original ST checkout remain unchanged.


## Native follow-up (2026-11-13)

See [follow-up/README.md](follow-up/README.md) for semantic triage, fresh native baseline reproduction and reviewable fixes on the exact pinned base. ST-A-01 is an adjacent-message removal defect in the shared vector interceptor, not specific to Chat Completion. The no-duplicate acceptance criterion is justified. ST-A-02 is confirmed empty-argument coercion. Original results and unpatched restrictions above remain historical evidence; focused patched checks do not constitute a full patched Suite A rerun.
