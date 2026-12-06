# Confirmed native ST findings (not newly introduced Hero regressions)

## ST-A-01: Chat Completion vector chat retrieval duplicates retrieved history

- **Impact:** prompt/content integrity; repeated history consumes context and can overweight retrieved events. This is not book corruption or Hero story-state leakage.
- **Disposition:** native ST 1.19.0 defect reproduced both with Hero and with Hero fully disabled. A6's no-duplicate criterion fails for the tested Chat Completion + Vector Storage chat-retrieval configuration. The unrestricted combined setup cannot receive a clean compatibility claim.
- **Revisions:** ST `7e8663cd9c184a550b37238218bdd32c6efc68e9`; Hero `d281be0670f31e033884250e3f23030298cee316` when present.
- **Settings:** Chat Completion/custom/mock/nonstreaming; Vector Storage vLLM alternate endpoint `http://127.0.0.1:5101`, model mock, chat vectors on, WI vectors off for the minimal reproduction, protect 1, insert 2, threshold 0, summaries off. Main Summarize frozen, Regex empty.
- **Repro:** `scripts/duplication.mjs`. Start new chat; send `A_UNIQUE_ARCHIVE orchid is in the old archive.`; send `We leave the archive.`; click Vectorize All and wait for completion; send `Where is the orchid?`.
- **Expected:** original archived user sentence appears once in final request, moved to the retrieval insertion.
- **Actual:** exact sentence appears **twice**: in system `Past events:` insertion and as its original user-role history message. Stored chat contains one original sentence; duplication is in prompt construction.
- **Evidence:** `request-duplicate-hero.json`, `request-duplicate-native.json`, `chat-duplicate-{hero,native}.json`, `duplication-results.json`, `duplication.txt`. The native run asserts `typeof wihero === 'undefined'` after disabling Hero through ST and reloading.
- **Restriction under test:** keep Vector Storage WI matching active but disable **chat** retrieval. This retains the candidate's WI functionality, rather than disabling Vector Storage entirely. See `restricted-results.json` for the actual restriction retest outcome.
- No production fix attempted, per suite instructions. The result is scoped to the tested ST version and Chat Completion path; Text Completion vector chat retrieval was not compared here.

## ST-A-02: Bare `/branch-create` branches at greeting instead of documented last message

- **Impact:** lifecycle/UI command behavior; a branch apparently loses story progress because the native branch contains only message 0. Not a Hero tracker/snapshot loss.
- **Disposition:** native ST baseline defect, reproduced with Hero fully disabled.
- **Repro:** with a chat longer than one message, execute `/branch-create` without an ID.
- **Expected:** command help says it uses the last message.
- **Actual:** branch contains the greeting only. `baseline-branch-default.json` records actual before/after lengths and branch data; `baseline-results.json` has the failing assertion. The earlier Hero-present lifecycle run exhibited the same symptom.
- **Source corroboration:** pinned ST `public/scripts/bookmarks.js` callback computes `Number(args.mesId ?? text ?? getLastMessageId())`; an empty string reaches `Number('')`, producing 0.
- **Verified workaround:** `/branch-create <actual last message ID>`. Existing tracker edge tests and corrected `lifecycle-sources.mjs` preserve tracker values with an explicit ID; new chat resets them afterward.

No evidence-backed mutually exclusive feature requirement was found. No confirmed new Hero-specific integration defect was isolated in the executed cases. Native baseline failures remain failures against the affected acceptance criteria and are not erased by attribution.


## Native follow-up (2026-11-13)

See [follow-up/README.md](follow-up/README.md) for semantic triage, fresh native baseline reproduction and reviewable fixes on the exact pinned base. ST-A-01 is an adjacent-message removal defect in the shared vector interceptor, not specific to Chat Completion. The no-duplicate acceptance criterion is justified. ST-A-02 is confirmed empty-argument coercion. Original results and unpatched restrictions above remain historical evidence; focused patched checks do not constitute a full patched Suite A rerun.
