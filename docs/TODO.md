# TODO

Agreed work and investigations. Pick by topic. The order here carries no priority.

## Story logic

The immediate goal is a usable [Logic V2 base](design/logic-v2.md). Use Puppet Game to check the presentation, Edith's configuration updates and Anouk's and Jiho's scenes. Defer [event pools](design/switches-v2.md#the-rotating-pool-concept) until the base works.

- [ ] Implement [Trackers V2](design/tracker-porn.md). Resolve the outstanding timing questions with concrete chat examples.
- [ ] Implement the [Book Manifest v1](design/manifest/README.md) reader and upgrade safeguards before enabling versioned writes.
- [ ] When real prompts are in use, revisit [prompt controls, a possible book settings menu and caching](design/manifest/README.md#deferred-prompt-and-caching-study). Compare [tracker instruction delivery costs](design/tracker-porn.md#prompt-caching-and-cost).
- [ ] Stress-test [pack relationships and state gates](design/logic-v2.md#questions-for-implementation) with a single parent, a member’s own requirements, cross-pack gates and circular dependencies.
- [ ] Verify [V2 greeting gates](design/logic-v2.md#greetings-and-packs) with two characters sharing an Alt number, group chats, broken references, alternative rows and unrestricted lore. Review migration of existing greeting links.
- [ ] Try to reproduce the reported flash on a Permanent switch root. The first-reply roll itself is expected.

## Editor

- [ ] After aliases, prototype drawing a gate through a state or tracker to a destination. Test magnetic paths and backtracking with the tap workflow still available. Keep the ink styling idea for later.
- [ ] Resume mask design when Riv revisits it. Preview work is on hold.

- [ ] Revisit the phone gate placement menu in the UI pass after Trackers V2.
- [ ] Review Hero tooltip consistency and Guide copy. Check menu outlines, lingering highlights after dismissing a sheet and tracker controls against the current build.

## Verification

- [ ] Check six-dot dragging and one-finger panning on a physical tablet after rotating to landscape. Chrome touch emulation passed for 0.49.1.
- [ ] Before adding animations, profile Hero opening, tapping and wheel zoom. Earlier 6× CPU runs exceeded 50 ms. Capture paint and compositor traces on a device.
- [ ] Measure startup, drawer opening, settled heap, live chat badges and background/resume inside SillyTavern.

[Ideas and rejected approaches](COOL_FEATURES.md) live separately.
