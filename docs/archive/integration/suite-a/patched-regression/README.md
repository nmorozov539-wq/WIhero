# Patched Suite A regression

**Completed, 2026-11-14 (Asia/Yekaterinburg). Both original patches pass their focused Hero paths; unrestricted combined acceptance FAILS on a further native background-summary duplication. See `REPORT.md` and `DEFECTS.md`.**

Disposable source/data/config: `/tmp/wihero-patched-regression/{st,data,config.yaml}`. ST localhost 18373, deterministic mock 15373. Fresh data generated from pinned ST defaults, new nonpersistent Playwright browser contexts, privately copied dependencies and pinned Hero archive. No original data/profile/evidence reused. Original suite and native follow-up evidence remain unchanged.

`revisions.json`, `source-verification.json` and `hero-verification.json` identify exact source and patches. ST source comparison covers all 1,010 files: only the two intended patch targets differ. Installed Hero comparison covers all 144 files with no differences. Scripts are copied from original Suite A with suite-local ports, paths and evidence directories. `run.sh` runs existing scenarios; `run-builtins.sh` runs built-ins. Start the simple mock for existing scenarios, then replace only that mock with `scripts/mock-extended.mjs` for built-ins. All commands run from repository root with the environment in those runners.

Harness changes: enable disposable profile auto-load/auto-connect for meaningful reload assertions; add bare branch default story-state/length assertion before existing explicit branch; run retrieval duplication assertions in Text Completion as well as Chat Completion; add retrieval-on combined stack using the existing restricted-stack scenario with actual vector indexing and exact marker counts. Corrected native acceptance assertions remain strict. No production fix changes.

Initial sandbox localhost/browser failures are infrastructure. Actual listeners and browser tests use approved local execution. No paid models, API keys, commits, merges, publishing, or Suite B changes.

Browser infrastructure correction: Chromium 1187 repeatedly failed resources on full reload with `net::ERR_INSUFFICIENT_RESOURCES`, leaving ST on its initialization screen. Failed N6/lifecycle attempts and cascading undefined-Hero checks are retained under `attempts/pre-cache-control/`. Disabling only Chromium's network cache through CDP permits the same real full-reload assertions to complete. N6 then passed all eight checks. No application source/expectation was altered to address this infrastructure failure. Screenshot diagnostics and failing screenshot capture have bounded waits.

Final services were stopped after evidence capture. The retained disposable installation can be restarted with:

```sh
cd /tmp/wihero-patched-regression/st
node server.js --configPath /tmp/wihero-patched-regression/config.yaml --dataRoot /tmp/wihero-patched-regression/data --port 18373 --browserLaunchEnabled false
# separate terminal, repository root:
node docs/integration/suite-a/patched-regression/scripts/mock-extended.mjs
# environment and scenario commands: run-retry.sh / run-focused.sh
```

Do not run scenario groups concurrently: settings and fixtures are intentionally mutable within this disposable profile. Original execution began with fresh ST default data, a pinned Hero archive, and copied `WIHero-N1.json`/`WIHero-Sample.json`. The retained profile contains completed fixtures. Earlier scripts use the simple mock (`MOCK_PORT=15373 node scripts/mock.mjs` from this directory); stop only that mock before starting the extended one. N1 was run directly, followed by `run.sh`. `run-builtins.sh` was interrupted after the browser-resource failure; `run-retry.sh` and `run-focused.sh` complete/diagnose the run. `restricted-stack.mjs` was run last.

Supplemental JSON statuses are authoritative; their helpers can exit zero after recording a genuine failed assertion. `outcome-summary.json` indexes those failures. `capture-evidence.py` independently parses/copies server data and records payload marker counts. Initial supplementary branch harness extraction/indexing errors are documented under `attempts/` and in the report.
