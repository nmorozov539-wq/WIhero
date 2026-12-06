# Suite A native follow-up — 2026-11-13

Base: SillyTavern 1.19.0 `7e8663cd9c184a550b37238218bdd32c6efc68e9`. Hero is fully disabled for every live check (asserted absent after reload). Both findings are genuine native defects. No Hero workaround or production installation change is needed.

## ST-A-01: adjacent retrieved messages survive removal

[Official chat vectorization documentation](https://docs.sillytavern.app/extensions/chat-vectorization/) describes temporarily shuffling relevant messages, including bringing out-of-context history back into context. The pinned `rearrangeChat` explicitly removes retrieved originals before setting its insertion prompt. Therefore the acceptance criterion was valid for this fixture; attribution alone was insufficient, but source semantics confirm it.

`Retain#` protects the last N messages from moving (UI minimum 1); protected messages are skipped before retrieval insertion. `Insert#` limits queried results, not a guarantee that every result is inserted: protected results and repeated hashes are filtered. Injection position/depth and template control where/how the selected messages are rendered; none opts into duplication of originals. Only one copy of the marked source sentence exists in saved chat. The fixture retrieves the adjacent greeting and first user message. Splicing during forward iteration removes the greeting, shifts the user message left, then skips it; both remain in `queriedMessages` and are injected. This explains the exact request evidence. The shared interceptor runs before both Text and Chat Completion prompt construction; this is not a Chat Completion-specific defect.

`vectors-remove-adjacent.patch` removes selected items by descending index. It preserves message identity, ordering of survivors, protected messages and retrieval ranking. The original chat stored on disk is unaffected: generation uses a derived core chat array.

## ST-A-02: missing argument becomes zero

Pinned command help promises last-message default. The slash parser passes empty text, so nullish coalescing preserves `''`; `Number('')` is zero. `branch-default-last.patch` falls back on empty/whitespace text before conversion and preserves explicit `0`. Existing validation continues rejecting nonnumeric, fractional, negative and out-of-range IDs. It changes only branch-create; similar checkpoint expressions are outside scope.

## Evidence and validation

`live.mjs` runs actual ST commands, branches and mock-backed generation in fresh Playwright storage. `live-results.json` and `branch-*.json` record patched behavior. `text/` records the patched Text Completion request and results; `baseline/text/` records its unpatched counterpart. Both completion modes reproduced two copies on base and sent one with the patch. `baseline/` records fresh unpatched reproduction: absent argument yields one greeting, retrieval marker occurs twice. Baseline assertions deliberately expect these known failures so successful reproduction is distinguishable from corrected behavior. Original Suite A evidence is untouched. `request-fixed-native.json` contains the actual final mock-received request (the same filename under baseline records the unfixed request).

`regression.mjs` executes the actual extracted interceptor function with controlled retrieval dependencies, covering adjacent and nonadjacent selection, protected selection, and no matches. This isolates array mutation from embeddings. Run against the base to see the adjacent assertion fail, and against the patch to pass.

Disposable source/data/config: `/tmp/wihero-follow-up/{st,data,config.yaml}`, copied privately from the previous disposable environment. No links to production source/data were introduced. Existing 8102/5102 listeners were found occupied and left untouched; this run uses 18273/15273. No paid model, credentials, external inference or persistent browser storage. The private copied data retains original suite fixtures, but Hero is disabled. No publishing, commits or user checkout changes.

## Reproduce

From `/home/Riv/Projects/st-wihero`, with the disposable ST base extracted and dependencies/data copied as above:

```sh
# Apply the two patches from the disposable ST root with patch -p1.
node server.js --configPath /tmp/wihero-follow-up/config.yaml --dataRoot /tmp/wihero-follow-up/data --port 18273 --browserLaunchEnabled false
# Separate terminal, repo root:
node docs/integration/suite-a/follow-up/mock.mjs
node docs/integration/suite-a/follow-up/live.mjs
TEXT=1 node docs/integration/suite-a/follow-up/live.mjs
node docs/integration/suite-a/follow-up/regression.mjs /tmp/wihero-follow-up/st
# BASELINE=1 runs live checks expecting known base defects; restore base source first.
```

## Upstream read-only check

Official release at `06bde939fb1e9c4c8d8641d810f0a916b5bce127` and staging at `ad29cbda62e92f145e44d7a10398a38af22ca986` still contain both faulty expressions, checked 2026-11-13. These are source comparisons, not live tests of those newer revisions. See [release bookmarks](https://github.com/SillyTavern/SillyTavern/blob/06bde939fb1e9c4c8d8641d810f0a916b5bce127/public/scripts/bookmarks.js) and [staging vectors](https://github.com/SillyTavern/SillyTavern/blob/ad29cbda62e92f145e44d7a10398a38af22ca986/public/scripts/extensions/vectors/index.js). Read-only issue searches found [closed #1741](https://github.com/SillyTavern/SillyTavern/issues/1741), which concerns duplicate file chunks, not adjacent chat original removal. No matching confirmed fix was found; search is not an exhaustive guarantee.

## Disposition and restrictions

A6's original failure remains valid on unpatched ST. A7 can use explicit IDs on unpatched ST. The original restricted A9 configuration remains the verified workaround for the unpatched installation. Local patches resolve the focused native cases; they do not retroactively turn the entire original suite into a patched full-stack pass. Full combined Hero suite has not been rerun with these patches. No Suite B adaptation or shared plan change.

Validation completed: 8 live checks each for patched Chat Completion, patched Text Completion, and their two unpatched baseline reproductions (32 total checks, including branch checks repeated per run); 4 isolated patched interceptor cases. The isolated base regression fails specifically on adjacent removal as expected (`regression-baseline.txt`). Both patches pass `patch --dry-run -p1` against the untouched original disposable source. Test services were stopped afterward.
