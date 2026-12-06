# Trackers: plain text and variables

Discussion record, 2026-12-06. **Open concept; not an implementation spec.**

This document records the decisions reached in the tracker discussion and the
questions left unanswered when it paused. It does not declare the design complete
or change the implementation order. [TRACKERS.md](TRACKERS.md) describes the
shipped tracker system; this document describes its proposed development.

## Purpose and creation

A tracker is a place for the LLM to write information as the story develops.
It can be useful by itself: weather, time of day, or another piece of dynamically
updated information. Connecting it to story logic is optional.

The intended creation paths are:

- Create an entry and declare it a tracker.
- Place a tracker piece, which creates an empty tracker note.

The exact controls and presentation have not been designed.

## Three separate types

For the first implementation, plain trackers and trackers with variables are
separate. A tracker contains either free-form text, one text variable, or one
number variable. It does not combine prose with a separate variable or contain
multiple variables.

| Type | What it holds | Intended use in logic |
|---|---|---|
| Plain tracker | Free-form text written by the LLM | No variable conditions |
| Text variable tracker | One text value, such as `mine` | Exact matching |
| Number variable tracker | One numeric value, such as `100` | Numerical comparison, including equality |

These are working names, not finalized UI labels. A text value is called a
*string* in programming; users need not know that term to use a tracker.

### Plain trackers

A plain tracker is free space for the LLM to write when needed. It can hold
self-contained information without driving any gates.

Writing can be **additive** (append to the existing content) or **replacive**
(replace the existing content). The details of appending, such as separators
and repeated writes, remain open.

### Variable trackers

A variable tracker holds one variable, of either Text or Number type. Text
conditions use exact matching, such as `Route = mine`. Number conditions can
compare values, such as `Gold >= 100`.

The agreed distinction is that numbers can be compared numerically, whereas
text matches exactly. An engine that performs calculations or changes values
through operations such as `Gold = Gold - 20` has not been agreed. The exact
operator set and update rules are still to be specified.

The initial design deliberately avoids mixing a descriptive note and a typed
variable in the same tracker. More elaborate structures can be reconsidered
after seeing this version in use.

## Conditions use the existing gate model

Making tracker content usable as a condition is the foundational extension.
Tracker comparisons become another condition in the existing gate machinery.
They inherit its remembering behavior and AND/OR composition.

Once a tracker comparison has satisfied a condition, a later change to the value
does not undo that satisfaction. Rewinding before it was satisfied must restore
the corresponding earlier story state, consistent with existing gates.

For example, `Route = mine` can satisfy a gate condition. Changing Route to
`forest` later does not, by itself, put the previously unlocked content back
into waiting. Closing remains part of the existing story logic.

The discussion rejected adding special simultaneous-state requirements for
tracker conditions. If a gate combines `Gold >= 100` and `Location = market`,
trackers do not introduce a new requirement that both values be true at the same
instant. Composition and memory follow the existing gate rules. This document
does not redefine those rules.

In particular, recording or unlocking a location is different from tracking
whether that location is currently active. This extension does not introduce
logic based on an entry's active status.

## The LLM supplies the values

Tracker values are written by the LLM. They are not strict measurements of the
fictional world. Instructions can ask the model to write a value only when a
particular event fits the story.

The tracker extension should not grow a new state-coordination system to solve
that prompting problem. It reads the written value and feeds conditions into
the existing machinery. This does not settle how malformed values are handled;
input validation remains an open question.

## Questions deliberately left open

These are discussion topics, not a required feature checklist or decisions to
infer from examples above:

- **Instructions:** how authors tell the LLM what to write for each type, and
  how this fits the existing preset-driven and “WI Hero teaches it” modes.
- **Allowed text values:** whether an author can optionally list them. This
  was the last question raised and was not answered.
- **Exact matching:** case, surrounding whitespace, and other normalization.
- **Numbers:** accepted formats, decimals, negatives, empty values, and what
  happens when the LLM writes an invalid number. Keeping the last valid value
  was suggested, but not accepted as a decision.
- **Initial and cleared values:** what they mean for each type and its
  conditions, including a tracker that has never been written.
- **Update behavior:** the precise append/replace controls for plain trackers
  and whether variable trackers always replace their current value. Replacement
  for variables was suggested, but not explicitly settled.
- **Evaluation timing:** when comparisons are checked relative to writes and
  generation, within the existing story lifecycle.
- **Existing features and data:** how the three types relate to written masks,
  syntax, manual edits, Preview, and migration of current trackers.

“When this tracker is written” exists in the earlier feature plan, but its
meaning and inclusion were not settled in this discussion. Likewise, engine
arithmetic, engine-written variables, switch commitments, and rotating pools
are not specified by this record.

Semantic matching remains a possible experimental idea for later. The first
version discussed here uses exact text matches and numeric comparisons.

## Relationship to the earlier plan

[COOL_FEATURES.md §2.7](COOL_FEATURES.md#27-trackers-values-drive-logic) proposed
named-value equality only, with numerical comparisons deferred. This discussion
broadens that direction to separate Text and Number variable trackers alongside
plain trackers. The earlier equality-only restriction is not the scope agreed
here. The feature plan has not otherwise been rewritten by this record.
