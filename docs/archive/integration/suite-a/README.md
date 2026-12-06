# Suite A live integration evidence

Executed on the laptop, 2026-11-13 (Asia/Yekaterinburg), against an actual isolated SillyTavern server. This directory contains test-only scripts and evidence. Production Hero/ST source and user data were not changed.

See `REPORT.md` for case outcomes and limitations. `revisions.json` pins the source revisions. `isolation.json` records paths and symlinks.

## Exact environment

- ST source: exact 1.19.0 tag `7e8663cd9c184a550b37238218bdd32c6efc68e9`, extracted from `/home/Riv/SillyTavern` using `git archive`, rather than changing its checkout (`06bde939fb1e9c4c8d8641d810f0a916b5bce127`).
- Server source `/tmp/wihero-suite-a/st`, fresh data `/tmp/wihero-suite-a/data`, separate default config `/tmp/wihero-suite-a/config.yaml`.
- Hero 0.44.0, `d281be0670f31e033884250e3f23030298cee316`, archived/copied into `/tmp/wihero-suite-a/data/default-user/extensions/st-wihero`. No mutable Hero symlink.
- Final environment has a private copy of `node_modules` as well as independent data, configuration, worlds, characters, chats, extensions, browser storage and mock logs. The initial dependency symlink was replaced after ST rejected WASM fetches outside its server directory. Package `.bin` links resolve within the private dependency tree.
- ST `127.0.0.1:8101`; mock `127.0.0.1:5101`. No existing process was stopped. All browser contexts are new, nonpersistent Playwright contexts.
- Chromium `/home/Riv/.cache/ms-playwright/chromium-1187/chrome-linux/chrome`, existing Playwright 1.55.0, Node v26.13.0.
- Reload-dependent tests enable ST `power_user.auto_load_chat=true` and `auto_connect=true` in the disposable profile. Fresh defaults are both false: returning to the welcome chat or a disconnected model after reload is normal ST configuration, not Hero state loss.
- No API keys, paid models or existing user credentials. Custom Chat Completion model `mock`; Text Completion generic endpoint, instruct off and ChatML separately. Streaming initially off, separate streaming case on.
- No third-party extensions besides the copied Hero; built-in extensions ship at the ST revision above. The native baseline disables Hero via ST's extension manager and reloads.

## Reproduction commands

`setup.sh` records extraction and first-start commands (refuses to overwrite the profile). The original server command:

```sh
cd /tmp/wihero-suite-a/st
node server.js --configPath /tmp/wihero-suite-a/config.yaml --dataRoot /tmp/wihero-suite-a/data --port 8101 --browserLaunchEnabled false
```

After first startup, copy the pinned Hero and `examples/WIHero-{N1,Sample}.json` as recorded in `setup.sh`. Browser environment:

```sh
cd /home/Riv/Projects/st-wihero
export ST_URL=http://127.0.0.1:8101 MOCK_PORT=5101
export ST_WORLDS=/tmp/wihero-suite-a/data/default-user/worlds
export CHROMIUM=/home/Riv/.cache/ms-playwright/chromium-1187/chrome-linux/chrome
MOCK_PORT=5101 node docs/integration/suite-a/scripts/mock.mjs
# another terminal, sequential scenarios:
node docs/integration/suite-a/scripts/n1.mjs
bash docs/integration/suite-a/run-existing.sh
# Stop only the suite mock above. Replace with the extended mock, keeping it alive:
node docs/integration/suite-a/scripts/mock-extended.mjs
# another terminal, sequential:
node docs/integration/suite-a/scripts/builtins.mjs
node docs/integration/suite-a/scripts/lifecycle-sources.mjs
node docs/integration/suite-a/scripts/baseline.mjs
node docs/integration/suite-a/scripts/combined-ui.mjs
node docs/integration/suite-a/scripts/followups.mjs
node docs/integration/suite-a/scripts/duplication.mjs
node docs/integration/suite-a/scripts/restricted-stack.mjs
```

The sandbox required escalation for localhost listeners and Chromium. Initial sandbox `EPERM` and a missing default browser executable were resolved using normal escalation and the existing explicit Chromium executable. Between runs, a mock tool session terminated (`143`); affected connection failures were discarded and rerun with the mock supervised alongside the tests. This is infrastructure, not an extension defect.

The suite-local helpers write to this directory's `log/`, never the shared `e2e/log/`. Numeric JSON files are actual mock-received request bodies (including embeddings). Named `request-*.json` files identify final outgoing requests for supplemental checks. `evidence-*.json` includes native chat messages, metadata, Hero state/values/health, and built-in settings. Screenshots are supplementary UI evidence. Independent filesystem book reads verify persistence; saved server data is preserved in the test profile and selected artifacts copied here.

The first supplemental attempt is retained in `builtins-initial-*`. Corrected expectations/fixtures and subsequent outcome evidence are explained in the report, rather than silently treating initial assertions as product defects.

Final services were stopped after evidence capture; the private `/tmp/wihero-suite-a` profile remains for reproduction. Final selected server data (worlds, chats, Quick Replies, vector indices and settings) is copied under `persisted/`. No secrets file was copied.


## Native follow-up (2026-11-13)

See [follow-up/README.md](follow-up/README.md) for semantic triage, fresh native baseline reproduction and reviewable fixes on the exact pinned base. ST-A-01 is an adjacent-message removal defect in the shared vector interceptor, not specific to Chat Completion. The no-duplicate acceptance criterion is justified. ST-A-02 is confirmed empty-argument coercion. Original results and unpatched restrictions above remain historical evidence; focused patched checks do not constitute a full patched Suite A rerun.
