# Working on WI Hero

Read [the docs index](docs/README.md) for mechanics, design discussions and outstanding work. Riv chooses what to work on. The idea bank has no implementation order. The archived specs explain old decisions. Check current behavior against the code, tests and the current request.

## Development

- The extension runs as ES modules in SillyTavern. Start at `index.js` for host wiring, `src/engine/` for story rules and `src/ui/app.js` for the editor. Keep the engine independent of the host.
- Riv’s local SillyTavern checkout is usually `/home/Riv/SillyTavern`. Check the relevant functions in `public/script.js`, `public/scripts/st-context.js` and `public/scripts/world-info.js`. For example, selecting a character can return without switching. Read a fresh context after awaiting it.
- Run `node --test` from the repository root. Start a bug fix with a focused regression case. For UI work, choose checks from [e2e](e2e/README.md). With Playwright installed, a local example is `CHROMIUM=/usr/bin/google-chrome-stable node e2e/greetings.mjs`.
- Distinguish the synthetic browser harness from scripts that edit real chats, books or settings. Use a disposable ST profile and mock model for host checks. Report what actually ran, especially for touch emulation versus physical devices.
- For a release, update `manifest.json` and add a dated entry at the top of `src/changelog.js`. Check `test/changelog.test.js` and `e2e/patch-notes.mjs`. Follow Riv’s release and Git instructions for that task. The minor version tracks branch merges. For updates within a branch, increment only the patch number (for example, 0.50.2 to 0.50.3).

## Changes that need extra care

- **Cached models.** When `buildModel` starts reading another ST entry field, add it to `modelInput` in `src/st-hooks.js`. The signature already includes `extensions.wihero`. Keep active avatar and greeting fingerprints in the runtime and editor cache keys. Test a same-length edit.
- **Chat state.** Check swipes, regeneration, deletion and rewind. Verify Preview uses the same rules without saving. Keep delayed loads and catch-up answers tied to their original chat.
- **Book saves.** Preserve unconfirmed edits through failures and native debounced writes. A successful local cache update alone does not confirm a save. Test a concurrent outside edit, undo invalidation and failed rename or delete with backup retention. See `test/st-books.test.js`, `e2e/host-saves.mjs` and `e2e/lifecycle.mjs`.
- **Editor performance.** Keep per-keystroke work small. Preserve keyed rows, delegated gestures, focus, scroll, list windowing and lazy editor loading. Keep book summaries cheap, bound background loads and stop work on hidden pages. For canvas changes, separate status updates from geometry changes and measure browser paint as well as script time. Respect reduced motion. The previous performance pass rejected `content-visibility` on windowed rows. See `e2e/paint.mjs` before revisiting it.
- **Measurements.** Run `npm run perf:smoke` for synthetic engine measurements. See [performance tools](tools/perf/README.md) and `e2e/perf-harness.mjs` for larger checks. Compare equivalent fixtures and CPU settings. A throttled desktop run cannot establish phone performance.

## Host compatibility

The historical ST 1.19.0 trials found cases worth retesting when relevant. Vector Storage chat retrieval with Summarize could change prompt contents. StatefulLore’s Scene Page could lose World Info or instructions. Other editors could cover controls, and a writer could report success after an HTTP failure. Inspect actual prompts and persisted data before drawing conclusions. Those results were specific to old revisions. See [archive](docs/archive/README.md) for the original reports.

When updating a host dependency, inspect the drift checks in `tools/st-drift.mjs` and the matching tests. Investigate changed behavior before updating fingerprints.
