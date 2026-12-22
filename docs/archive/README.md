# Historical specifications

The six files in [spec](spec/) describe the original build through 0.47.1, with later greeting edits. Their numbered decisions and sections still appear in code and test comments. Their instructions and priorities applied to that build. Use the [working notes](../README.md) for current work.

- [Build decisions](spec/BUILD_SPEC.md) and [concepts](spec/CONCEPTS.md)
- [Layout](spec/LAYOUT.md), [visuals](spec/VISUAL.md) and [link routing](spec/LINK_ENGINE.md)
- [SillyTavern technical notes](spec/TECHNICAL_NOTES.md)

For a historical investigation, commit `5c004e0` contains the previous roadmap, greeting contracts, reviews, integration reports and performance plan with its baseline measurements. For example, run `git show 5c004e0:docs/archive/optimization-pass/PLAN.md`. The original integration logs were already absent from that revision.
