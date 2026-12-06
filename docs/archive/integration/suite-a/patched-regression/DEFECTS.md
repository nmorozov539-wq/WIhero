# ST-A-03: quiet Summarize requests retain vector retrieval insertion

Impact: prompt/content integrity. Disposition: native failure reproduced on patched ST with Hero enabled and fully absent. No observed stored message duplication, book corruption or Hero state advancement.

Versions and patch hashes: `revisions.json`; exact patch application: `patch-verification.json`.

Reproduction against the retained isolated ST and suite mock:

1. Configure custom Chat Completion/mock (or generic Text Completion/instruct off), Vector Storage vLLM alternate local endpoint, Retain 1, Insert 2, threshold 0, chat retrieval on, vector summaries off. Set Summarize source main, prompt builder 0, automatic summaries frozen for the focused manual repro.
2. New Seraphina chat. Send `A_UNIQUE_ARCHIVE orchid is in the old archive.`; send `We leave the archive.`. Use actual Vectorize All and wait for completion.
3. Send `Where is the orchid?`. The final normal request contains `Past events:` and exactly one archive sentence with the adjacent-removal patch.
4. Execute `/summarize quiet=true`. Actual model-backed summary request contains the archive sentence twice: in retained `Past events:` and the original user message.
5. Disable Hero through ST, reload, assert it is absent, and repeat. The same failure occurs. Repeat in Text Completion: same outcome.

Commands, with the isolated server and `scripts/mock-extended.mjs` running:

```sh
export ST_URL=http://127.0.0.1:18373 MOCK_PORT=15373
export ST_WORLDS=/tmp/wihero-patched-regression/data/default-user/worlds
export CHROMIUM=/home/Riv/.cache/ms-playwright/chromium-1187/chrome-linux/chrome
node docs/integration/suite-a/patched-regression/scripts/background-retrieval.mjs
TEXT=1 node docs/integration/suite-a/patched-regression/scripts/background-retrieval.mjs
node docs/integration/suite-a/patched-regression/scripts/retrieval-stack-audit.mjs
```

Expected: a summary should receive each retrieved source message once; background work must not change Hero progress. Actual: two copies in summary requests; Hero state remains equal. The combined automatic-summary setup also duplicates after send/swipe/reload, while ordinary generation requests have one copy and saved history remains intact.

Evidence: `request-background-ordinary-{hero,native}.json`, `request-background-ordinary-text-{hero,native}.json` versus `request-background-retrieval-{hero,native}.json` and `request-background-retrieval-text-{hero,native}.json`; `state-background-retrieval-*.json`; both `background-retrieval*-results.json`; combined `retrieval-stack-summary-audit.json` and actual numbered request files it names. `request-marker-audit.json` indexes named payload counts.

Cause evidence: `public/scripts/extensions/vectors/index.js` `rearrangeChat` returns for `type === 'quiet'` before clearing its extension prompt. A prior normal generation's retrieval insertion therefore remains, although the quiet generation's original history is not rearranged. This return is unchanged in the pinned base and patched source. `quiet-interceptor-repro.json` reproduces retained prompts using both actual extracted functions. Live attribution was tested on the patched setup; full unpatched live reproduction was not repeated in this job.

This is distinct from ST-A-01's forward-splice skipping of adjacent originals during an ordinary generation. The descending-index patch fixes that removal defect. No production change is proposed or applied here. Chat retrieval off, WI vectors on, remains a verified combined restriction (`restricted-results.json`, two passes).
