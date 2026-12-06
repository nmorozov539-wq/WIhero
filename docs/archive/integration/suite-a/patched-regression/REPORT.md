# Patched Suite A regression — 2026-11-14

**Both prepared patches resolve their original defects with Hero. Full unrestricted Suite A does not pass: a further native Vector Storage/Summarize prompt defect remains. Keep chat retrieval off for the verified combined configuration.** No new Hero-specific regression or persisted chat/book/state corruption was isolated.

## Exact tested setup

ST 1.19.0 `7e8663cd9c184a550b37238218bdd32c6efc68e9`, plus BOTH `branch-default-last.patch` and `vectors-remove-adjacent.patch`; Hero `d281be0670f31e033884250e3f23030298cee316`. SHA-256 patch hashes are in `revisions.json`. `source-verification.json` compares all 1,010 ST files: only the two patch targets differ. `patch-verification.json` verifies those targets byte-for-byte against the pinned base plus the supplied patches. `hero-verification.json` compares all 144 installed Hero files, with no differences.

Fresh ST default data/config and archived source were created under `/tmp/wihero-patched-regression/{st,data,config.yaml}`. Dependencies are a private copy from the earlier disposable install; Hero is a private archive, not a mutable symlink. ST used localhost 18373, deterministic mock 15373. Both ports bound successfully; unrelated listeners, including prior Suite B services, were not stopped. Each scenario used new nonpersistent Playwright browser storage and existing Chromium 1187. Actual Hero health, enabled state, model requests and saved data were checked. For example `evidence-retrieval-stack-audit-reload.json` records health `ok=true`, version 1.19.0 and Hero enabled.

No production source/data/config edits, external models, API keys, publishing, commits, merges or Suite B UI changes. Original Suite A and native follow-up evidence remain unchanged. Only this run's server, mocks and identified failed browser/runner children were stopped. Final test services are stopped; the disposable install remains for reproduction.

## Outcomes

| Case | Result | Evidence / scope |
|---|---|---|
| A1 editor/persistence | PASS | N2 18 checks, host-saves 4 checks, combined UI/export/native entry points. Create/edit/duplicate/import/export/rename, external native writes, unknown metadata, real HTTP save failure/retry, failed rename/delete handling, desktop and 390px views. |
| A2 sources/activation | PASS | Global/character/chat/persona sources; plain versus Hero constants/disabled/probability; forced activation, recursion, delay, sticky/cooldown, budget and insertion. N1/N8, builtins, lifecycle, followups. |
| A3 Regex | PASS | Display-only, stored AI/user, prompt-only user and WI transformations; actual stored messages, tracker values and requests. |
| A4 QR/STscript | PASS | Eligible Automation ID once, closed ID zero, forced closed ID zero, scripted send and native WI writes. Native baseline also passes. |
| A5 Summarize | PASS alone; FAIL with chat-retrieval request integrity | Actual manual/automatic main-model summaries leave Hero state unchanged. Quiet summaries after retrieval duplicate history; see ST-A-03. |
| A6 Vector Storage | PASS ordinary retrieval and WI matching; FAIL quiet-summary boundary | Eligible WI matched without its keyword; closed WI withheld. Actual embeddings/indexing, normal chat retrieval once in both completion modes, vector background summaries preserve state. Quiet summary overlap fails with and without Hero. |
| A7 lifecycle | PASS | Send, swipe back/forward, regenerate, continue, edit/delete (existing scenarios), stop, branch, new chat, chat/character/persona switch and full reload. Default/explicit branch snapshots verified. |
| A8 formats | PASS tested normal prompt/tracker contracts; FAIL summary overlap in both modes | Chat Completion nonstream/stream, Text Completion instruct off and ChatML. Ordinary retrieval has exactly one marked sentence and retains tracker instructions in both completion modes. |
| A9 combined | FAIL unrestricted; PASS with chat retrieval off | All four built-ins enabled, WI matching AND chat retrieval on: normal send/swipe/save/reload/post-reload send and state checks pass, but actual automatic/manual summary requests duplicate retrieved history. Retrieval-off combined restriction retested successfully. |

These are bounded outcomes, not a universal compatibility claim. Group chats remain unsupported in Hero V1. No physical touch device, external model/semantic embedding quality, Extras/WebLLM, exhaustive probability/timing/instruct matrix, or simultaneous cross-tab conflicting edit was tested. Full combined-stack matrix was not repeated in Text Completion; its ordinary retrieval and isolated background-summary boundary were tested separately. Deterministic replies cannot establish downstream real-model effects of duplicated summary context.

## Original defects

**ST-A-01:** ordinary Chat Completion and Text Completion final requests contain the archived sentence exactly once, with Hero enabled and fully absent. `duplication-results.json` and `duplication-text-results.json` each have two passes. `request-duplicate-{hero,native}.json` and `request-duplicate-text-{hero,native}.json` are actual mock-received payloads. Hero requests retain `Story trackers.` and `gold:` instructions and exclude `A-CLOSED`. The actual extracted interceptor also passes adjacent, nonadjacent, protected and no-match removal checks (`interceptor-regression.txt`).

**ST-A-02:** the native baseline now passes bare `/branch-create`. Hero lifecycle tests verify default length/story state, then explicit last ID. `branch-matrix-results.json` additionally verifies bare default and explicit 4 preserve the five-message/latest tracker state; explicit 2 restores the three-message/earlier `7 coins` state from `3 coins`; explicit 0 gives the greeting only and no tracker value. Corresponding `evidence-branch-matrix-*.json` snapshots retain state and metadata. The supplementary matrix's initial script extraction error is recorded as a harness failure under `attempts/`, not a product failure.

## Newly isolated failure: ST-A-03

After normal vector retrieval, Summarize's main-model quiet generation includes a retained `Past events:` extension prompt AND un-rearranged original history. The marked sentence occurs twice in the actual summary request. A normal request immediately before it contains one copy. This reproduces manually in both completion modes with Hero enabled and fully disabled, and automatically in the combined stack. See `DEFECTS.md`.

The initial combined assertions correctly failed; they inspected the latest actual generation, which was an automatic summary. The follow-up audit identifies normal versus summary requests explicitly, while retaining a separate strict failing assertion across summary requests. No duplicate-content expectation was relaxed. `retrieval-stack-results.json` retains the initial two failures; `retrieval-stack-audit-results.json` records two normal/lifecycle passes and one summary-integrity failure. In the audit, reload preserves the exact stored message texts and Hero state, then a new ordinary send still contains one archive copy, tracker instructions, and no closed WI.

`background-retrieval-results.json` and `background-retrieval-text-results.json` each retain two genuine failing summary-integrity assertions. Hero state before/after manual summary is equal. Native evidence records null Hero state, and the script asserts `typeof wihero === 'undefined'` after disabling/reloading. This is a native boundary, not an isolated Hero regression.

The quiet interceptor returns before clearing existing vector prompts. That code is unchanged by either patch. `quiet-interceptor-repro.json` demonstrates the same retained-prompt behavior using the actual extracted base and patched functions. The base file was verified against the exact pinned Git object. This is source-level pre-existence evidence; a new full unpatched live suite was not run here. No production fix was made for ST-A-03.

## Execution and evidence integrity

Existing live scripts were copied with suite-local paths/ports/logs. `run.sh`, `run-builtins.sh`, `run-retry.sh`, and `run-focused.sh` record executed scenario groups; N1 was run directly. Initial localhost/browser sandbox restrictions were resolved through authorized local execution. Chromium cached full reloads then repeatedly failed with `ERR_INSUFFICIENT_RESOURCES`, leaving ST at initialization. The failed attempts and cascading undefined-Hero checks are preserved in `attempts/pre-cache-control/`. Disabling only Chromium's network cache through CDP made the same N6/lifecycle/full combined reload assertions pass. The application and patches were unchanged. `/api/ping` cancellation messages are native request aborts and did not prevent generation/assertions.

One copied supplementary result writer overwrote the lifecycle JSON index; its erroneous output is retained under `attempts/`. The final index was rebuilt from all 13 PASS lines in the untouched successful `lifecycle-sources.txt`; its rows name that source. The copied writer is corrected. Neither error changed a product assertion. Result JSON statuses, not shell exit zero, determine test success: supplemental helpers intentionally retain failures without setting a nonzero process exit.

Actual mock-received requests, including embeddings and summary requests, are numbered under `log/`. Named `request-*.json` identify relevant payloads; `request-marker-audit.json` records marker counts and modes. Independently copied server books, chats, settings, QR sets, characters and vectors are in `persisted/`, with SHA-256 manifest. `independent-persistence-checks.json` parses saved chat JSONL and verifies ten stored marker fixtures each contain exactly one original message. Unknown-field and export checks independently read server book files. No secrets file was copied. Desktop/mobile editor screenshots were visually inspected.

Existing scenarios: N1 11, N2 18, host-saves 4, N8 9, N9 8, Text Completion off 7, ChatML 7, N6 retry 8, tracker-edge individual checks all `ok`. Final supplemental pass/fail totals are indexed in `outcome-summary.json`; raw logs and archived attempts retain the full execution history.

## Decision

Both original patches work with the pinned Hero in the tested setup. No new Hero-specific regression was isolated. The required unrestricted combined no-duplicate acceptance fails on ST-A-03, so **the prior chat-retrieval restriction cannot be lifted for this exact patched setup**. Keep WI vector matching on and chat retrieval off for the retested combined configuration. A separate native fix and focused/full combined retest are needed before an unrestricted pass.
