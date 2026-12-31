# WI Hero Book Manifest v1

Design for Logic V2. [JSON Schema, draft 2020-12](v1.schema.json) · [Presentation example](presentation.json) · [Current runtime](../../mechanics/logic-v2.md)

The manifest answers three questions for a book. How are tracker writes understood? What settings should new fields start with? Which canvas arrangement did the author share? Story rules stay on their owners. A book remains playable if every piece of layout data is lost.

**Status.** The current build creates an unnumbered hidden entry and reads `syntax` and `teach`. This document specifies the next storage contract. Version dispatch, author defaults and shared layout are pending implementation. The example uses illustrative IDs and coordinates inspired by Puppet Game for the variant where the Moment belongs to Presentation.

## Record and identity

The smallest v1 payload is `{"version":1}`. The schema validates that inner object. A WI Hero entry containing it looks like this.

```json
{
  "extensions": {
    "wihero": {
      "id": "wihero-manifest",
      "logic": { "manifest": { "version": 1 } }
    }
  }
}
```

Find the record by the **presence** of the own property `logic.manifest`, even if malformed. Require a unique valid Hero ID, with a suffix if the suggested ID is taken. Do not locate it by ID, native UID, name, order or comment. It has no other logic. One book has at most one record. The enclosing World Info book defines its scope. Copying or renaming a book needs no global registry, and importing two copies never joins their chats.

Keep the record out of Hero drawers, search, counts, pickers, bulk actions, Preview lore and the canvas. Native World Info can still show it. Write an empty content string, empty primary and secondary keys, disabled, nonconstant and nonvectorized, with the comment “WI Hero book manifest. Keep this entry disabled.” Keep all data in metadata. Even if enabled, it supplies no lore and cannot be a gate source. Report damaged native safeguards in Problems. Never erase unexpected user text during automatic repair.

## Version and defaults

`version` is a positive integer specific to the book manifest. It is independent of the extension release, Logic V2 and the host's character-card format. Freeze the meaning of omitted values per version. Increment the number for any new persisted field, changed type, changed default or changed meaning. UI changes do not require a bump. No version ranges or speculative prompt keys.

| v1 property | When omitted | Effect |
| --- | --- | --- |
| `syntax` | `[{label}: {value}]`, `<{label}>`, `</{label}>` | Book-wide line and block delimiters. Validate with [syntaxProblems](../../../src/engine/written.js) against the actual fields after reading the entries. |
| `teach` | `{"on":true,"depth":1}` | Existing tracker teaching switch and insertion depth, 0 through 100 inclusive. An explicit false wins. |
| `newField` | `{"by":"char","shape":"line"}` | Copy once at field creation. Write `both` by omitting the field's `by`. Existing fields with no speaker keep accepting both. |
| `layout` | No shared arrangement | Optional initial placement for an editor with no local layout. |

Each present settings group is complete. Omission selects the entire v1 default. No nulls, coercion or unrecognized keys. Read settings once per book into immutable effective values. Share that result between the runtime, Preview, note editor and syntax builder. Keep the original payload separate so reading defaults never dirties the book.

## Loading and upgrading

Inspect all candidate entries before compiling any book fields. Classify each book independently.

| Input | Read | Write |
| --- | --- | --- |
| Plain World Info, no Hero logic | Ordinary native behavior | Leave untouched until the first intentional V2 logic or book settings save. |
| V2 entries with no record | Use v1 defaults and report missing metadata | Create one record on the next confirmed V2 edit. |
| Unnumbered object, including `{}` | Treat as internal version 0. Read existing syntax and teaching with legacy normalization. | Upgrade in the same transaction as the next intentional V2 edit. Never serialize version 0. |
| Valid v1 | Resolve defaults and validate references | Patch only the edited group. Keep the existing ID. |
| Duplicate, malformed core, unknown keys or unsupported version | Report the book and affected UIDs. Keep native lore and unrelated books working. Suspend affected V2 logic and teaching. | Block Hero writes to that book. Preserve the originals for recovery or a newer reader. Never choose the first duplicate. |
| Recognized v1 with damaged layout only | Ignore the damaged layout, report it and reconstruct required cards. Story logic continues. | Preserve the raw layout. Require explicit replacement or removal before rewriting the manifest. |

Only **absent** version means legacy. Reject explicit 0, strings and null. Upgrade recognized legacy groups without changing behavior. For example, an absent legacy teach group becomes the v1 default, while a legacy `{"teach":{"on":false}}` becomes `{"version":1,"teach":{"on":false,"depth":1}}`. Preserve the legacy reader's distinction between absent teaching and an empty teaching object. Stop on unknown legacy data or invalid types instead of silently dropping them.

The full schema is the write contract. On read, validate the core separately with only `layout` removed after identifying v1. A bad core cannot masquerade as a bad layout. Check syntax against field shapes and label collisions separately. Fail closed for affected writers if interpretation is ambiguous. Never reinterpret V2 entries as legacy rules.

Older builds already in circulation cannot enforce a version guard. Keeping `syntax` and `teach` at their current paths preserves their interpretation. Ship reader protection before depending on future formats. Avoid editing newer books in older versions.

## Portable canvas

A shared layout is an author snapshot. **Save shared layout** copies the current arrangement into the book. Normal dragging, zooming and Undo stay local. An existing local arrangement wins as a whole, including an intentionally empty canvas. **Use shared layout** replaces it in one undoable local action. Never merge coordinates from two revisions automatically.

- Each `cards` key is an entry's persisted Hero ID. Presence means placed. Use canvas world coordinates for the card's top left, including the title card of a pack. Its `frame` carries the full zone width and height in the same units. Only packs have frames. Children use absolute coordinates. Membership still comes exclusively from `parent`.
- Never publish provisional IDs derived from native UIDs. When a placed native entry has no persisted Hero ID, show which entries need promotion before sharing. Assign stable IDs in the same save only with the author's agreement. Cancel leaves everything intact.
- A greeting uses a layout-only key unique among all card and book IDs. `opening` carries the avatar filename, zero-based greeting index and fingerprint string when known. Match the gate's reference using existing greeting checks. Never substitute another character, copy greeting text or rebind a changed fingerprint silently.
- Persist only pinned sides. `states` and `fields` are output groups, `gin` and `cin` are opening and closing inputs. Omit automatic choices. Never persist SVG paths, computed obstacles, camera, selection, personal nicknames or device preferences.
- A route identifies a real gate branch by source, exactly one field ID or state, receiver, gate and zero-based occurrence among matching branches in row order. Store only manual edits. Use [link-engine coordinates](../../../src/link-engine/shape.js) with one more segment than dots. A repeated condition can change ordinal when reordered. Discard ambiguous shapes during an edit instead of changing gate semantics.
- Validate references against the loaded graph. Require finite coordinates, usable frame sizes, unique route identities and existing endpoints. Ignore orphaned cards, incompatible pins and stale shapes with a diagnostic. Restore any missing connected cards through normal placement. Missing layout never creates, deletes or reconnects story objects. Treat arbitrary ID keys as data using Maps or own-property checks.

## Persistence and verification

Keep the manifest small. No entry registry, duplicated gates, alias definitions, masks, tracker values, chat IDs, swipe history, generated prompts or cache contents. Resolve references within the current book. Personal settings and live values retain their existing stores.

Stage changes through the normal book save path. Preserve sibling extension data and mirror the native record in imported card `originalData.entries`. Validate before saving. Detect concurrent changes and retain the draft on failure. Confirm persistence before reporting success. Never write on open, Preview, scan or background load. Layout-only changes must not invalidate story history. Initially keep the existing full model signature for correctness.

Before enabling writes, test the following with both a standalone book and an embedded card.

1. Open a plain book, an unnumbered book and the Presentation fixture twice. Verify zero writes. Save a logic edit, reload independently and verify one inert record and unchanged effective settings.
2. Round-trip explicit teaching off, partial legacy syntax and existing fields that accept both speakers. Compare Preview and runtime. Repeat after a same-length syntax edit.
3. Try a duplicate, a future version, invalid syntax, a dangling route and a stale greeting fingerprint. Verify each failure stays within its intended scope and preserve the original bytes on a refused write.
4. Import under another book name with different native UIDs. Verify both Presentation closing conditions and shared layout independently. Switch layouts, undo, swipe and rewind without changing the saved story.
5. Interrupt a save and race a native edit. Verify a recoverable draft, no duplicate record and no false success.

## Deferred prompt and caching study

Revisit when real prompts are in use. Capture the final assembled request across consecutive turns, a pack transition, a tracker change, regeneration and a swipe. Identify which prefix bytes stay stable, which instructions move and which values need fresh context. Compare actual provider cache hits, input cost and instruction reliability for stable book guidance versus per-turn teaching. Separate provider prompt caching from WI Hero's local model cache.

Decide then whether authors need controls for placement, order, scope, overrides or inspection. A **Book settings** menu could expose effective values and their source while the storage entry remains hidden. Evaluate interactions with presets and multiple active books before assigning ownership. No new prompt controls, menu, templates or cache policy are part of v1.
