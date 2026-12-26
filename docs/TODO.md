# TODO

Agreed work and investigations. Pick by topic. The order here carries no priority.

## Story logic

- [ ] Implement [Trackers V2](design/tracker-porn.md). Resolve the outstanding timing questions with concrete chat examples.
- [ ] Stress-test [pack relationships and state gates](design/logic-v2.md#questions-for-implementation) with overlapping restrictions, outside gates and circular dependencies.
- [ ] Decide how [greeting gates and packs](design/logic-v2.md#greetings-and-packs) should handle shared lore, exclusive openings and alternative greetings.
- [ ] Rework [switches and dice](design/switches-v2.md). Include the case where a roll permanently selects a path whose gate is still shut.
- [ ] Try to reproduce the reported flash on a Permanent switch root. The first-reply roll itself is expected.

## Editor

- [ ] Revisit the phone gate placement menu in the UI pass after Trackers V2.
- [ ] Review Hero tooltip consistency and Guide copy. Check menu outlines, lingering highlights after dismissing a sheet and tracker controls against the current build.

## Verification

- [ ] Check six-dot dragging and one-finger panning on a physical tablet after rotating to landscape. Chrome touch emulation passed for 0.49.1.
- [ ] Before adding animations, profile Hero opening, tapping and wheel zoom. Earlier 6× CPU runs exceeded 50 ms. Capture paint and compositor traces on a device.
- [ ] Measure startup, drawer opening, settled heap, live chat badges and background/resume inside SillyTavern.

[Ideas and rejected approaches](COOL_FEATURES.md) live separately.
