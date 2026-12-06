# Suite B local integration evidence

This directory contains real SillyTavern/browser/mock tests, not unit tests. The final verdict and coverage are in `REPORT.md`. `verification.json` derives request markers and saved-data checks from the raw case JSON files; an execution completing does not by itself mean a case passed.

## Isolation and revisions

- ST: `/home/Riv/SillyTavern-link`, package/API version 1.19.0, no Git metadata. `revisions.json` pins a SHA-256 digest of its actual source tree; `st-hashes.txt` pins package/lock/server files. This is not asserted to be an unmodified upstream release commit.
- Data/config: `/tmp/wihero-suite-b/data`, `/tmp/wihero-suite-b/config.yaml`. The existing allocated installation's config/data and its old Hero symlink were not used.
- Hero: independent source copy at the revision in `revisions.json`, not a symlink. Candidate extension code: independent copies of the exact pinned clones, in canonical repository-named directories. No production source edits or commits.
- ST and mock: loopback 8102 and 5102. Browser: installed Chromium 1187, fresh process/context for each case. No persistent user browser storage, credentials or paid models.
- `isolation.json`, `data-symlinks.txt`, `dependencies.json` record additional setup facts. The dependency inventory contains preexisting missing dev dependencies; the server ran without installing or changing them.

## Exact launch commands

From `/home/Riv/Projects/st-wihero`:

```sh
node /home/Riv/SillyTavern-link/server.js --configPath /tmp/wihero-suite-b/config.yaml --dataRoot /tmp/wihero-suite-b/data --port 8102 --listen false --browserLaunchEnabled false > /tmp/wihero-suite-b/server.log 2>&1
MOCK_KEEP_LOG=1 MOCK_PORT=5102 node docs/integration/suite-b/mock.mjs
```

Run each in its own retained terminal. Loopback listeners and Chromium required sandbox escalation in this session. Do not stop an existing listener unless independently identified as this suite's process.

```sh
CHROMIUM=/home/Riv/.cache/ms-playwright/chromium-1187/chrome-linux/chrome ST_URL=http://127.0.0.1:8102 MOCK_PORT=5102 ST_WORLDS=/tmp/wihero-suite-b/data/default-user/worlds node docs/integration/suite-b/baseline.mjs
node docs/integration/suite-b/drawer-pair.mjs
node docs/integration/suite-b/activation.mjs
sh docs/integration/suite-b/run-final.sh
node docs/integration/suite-b/memory-extra.mjs
node docs/integration/suite-b/info-links.mjs
node docs/integration/suite-b/fail-write.mjs
node docs/integration/suite-b/writer-samefield.mjs
node docs/integration/suite-b/undo-external.mjs
node docs/integration/suite-b/ordering-preconfigured.mjs
node docs/integration/suite-b/stateful-tracker.mjs
node docs/integration/suite-b/analyze.mjs
```

Run cases sequentially: they deliberately change only the fresh suite-local settings, create fresh chats and choose enabled extensions. `session.mjs` resets the mock reply queue per case. `/next` queues an ordinary reply tail or `{ "raw": "..." }` for structured output. The mock logs final received bodies in `log/NNN.json`; streaming emits OpenAI SSE. No shared `e2e/log` is used.

`names.json` maps short case labels to installed repository directory names. To reconstruct candidates, clone each `origin` from `revisions.json`, check out its exact `revision`, then copy it under `/tmp/wihero-suite-b/data/default-user/extensions/<mapped-name>`. Preserve the primary installation's existing data/config. Copy Hero, excluding `.git`, `node_modules` and reports, into the fresh extension directory. The diagnostic fixture schema and all modifications are visible in the case JSON; raw final books/chats are retained under `persisted/`.

## Evidence conventions

- `*-alone.json`: candidate enabled, Hero disabled in ST (editor takeover absent).
- `*-combined.json`: only that candidate and Hero enabled, except explicitly named stack tests. Other third-party extensions are installed but disabled.
- `*.console.log`: actual browser console; missing optional locale/default files are distinguished from extension failures.
- `*.png`: observed browser UI, with 390px and touch evidence for Drawer.
- `requests` in each case JSON are actual browser requests to ST; `log/*.json` are independently received model requests. `before`, `after`, `copied`, `moved`, `reload` are independent filesystem reads, not UI text.
- Cases that inject HTTP 500 label that error explicitly. A blocked control is reported separately from successful runtime/persistence checks driven through the extension's real handler.

Early harness failures included an absent default headless executable, obsolete Hero settings navigation, modal slash commands waiting for dismissal, asynchronous candidate startup, optional Memory Books Chat Top Bar notices, stale mock queue items, a mock SSE header error, and reopening the wrong/default chat after reload. Corrected runs supersede those where documented; they are not compatibility defects.

`python docs/integration/suite-b/setup.py` reconstructs a fresh isolated root from the pinned revisions and fixtures; it refuses to overwrite an existing root. Run it only when reconstructing, before launching the services.
