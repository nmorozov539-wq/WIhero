// Character filters: both SillyTavern formats, display, editing helpers and native evaluation rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    bulkFilterProblem, evaluateFilter, filterContextForTurn, filterContextFromHost, filterForWrite, filterItemState, filterItemsOf, filterText,
    isEmptyFilter, legacyToModern, migrateModernFilter, missingContextText, nextFilterState, personaFromMessage, setFilterItemState,
} from '../src/filters.js';

const choices = {
    chars: [{ key: 'Alice', name: 'Alice' }, { key: 'Bob', name: 'Bobby' }],
    tags: [{ key: 'red-id', name: 'red' }, { key: 'blue-id', name: 'blue' }],
    personas: [{ key: 'player.png', name: 'Player' }],
};

test('empty filters of either shape read as Any; unsupported modern items are not silently treated as Any', () => {
    assert.equal(isEmptyFilter(null), true);
    assert.equal(isEmptyFilter({ isExclude: false, names: [], tags: [] }), true);
    assert.equal(isEmptyFilter([]), true);
    assert.equal(filterText(null, choices), 'Any');
    assert.equal(filterText([], choices), 'Any');
    assert.equal(filterText({ isExclude: true, names: [], tags: [] }, choices), 'Any');
    assert.equal(filterText([{ type: 'future', name: 'x', state: 'oneOf' }], choices), 'Unsupported: future x (oneOf)');
    assert.equal(isEmptyFilter([{ type: 'future', name: 'x', state: 'oneOf' }]), false);
});

test('legacy display keeps the old words and shows missing references', () => {
    assert.equal(filterText({ isExclude: false, names: ['Bob', 'Alice'], tags: ['red-id'] }, choices), 'Only Bobby, Alice, #red');
    assert.equal(filterText({ isExclude: true, names: ['Alice'], tags: ['blue-id'] }, choices), 'All but Alice, #blue');
    assert.equal(filterText({ names: ['Gone'], tags: ['missing-tag'] }, choices), 'Only Gone (missing), #missing-tag (missing)');
});

test('modern display combines oneOf, required and excluded items, personas and missing references', () => {
    const filter = [
        { type: 'character', name: 'Alice', state: 'oneOf' },
        { type: 'character', name: 'Bob', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'required' },
        { type: 'tag', name: 'gone-tag', state: 'excluded' },
        { type: 'persona', name: 'player.png', state: 'required' },
        { type: 'persona', name: 'old.png', state: 'excluded' },
    ];
    assert.equal(filterText(filter, choices),
        'Only Alice, Bobby; Requires #red, persona Player; All but #gone-tag (missing), persona old.png (missing)');
});

test('modern evaluation follows ST: excluded vetoes, required all match, oneOf needs one', () => {
    const filter = [
        { type: 'character', name: 'Alice', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'oneOf' },
        { type: 'persona', name: 'player.png', state: 'required' },
        { type: 'tag', name: 'blue-id', state: 'excluded' },
    ];
    const ctx = { character: 'Alice', tags: ['red-id'], persona: 'player.png' };
    assert.equal(evaluateFilter(filter, ctx).verdict, 'pass');
    assert.equal(evaluateFilter(filter, { character: 'Bob', tags: ['red-id'], persona: 'player.png' }).verdict, 'pass', 'tag oneOf matches');
    assert.equal(evaluateFilter(filter, { character: 'Bob', tags: [], persona: 'player.png' }).verdict, 'fail');
    assert.equal(evaluateFilter(filter, { character: 'Alice', tags: ['red-id', 'blue-id'], persona: 'player.png' }).verdict, 'fail', 'excluded tag vetoes');
    assert.equal(evaluateFilter(filter, { character: 'Alice', tags: ['red-id'], persona: 'other.png' }).verdict, 'fail', 'required persona missing');
    const required = [{ type: 'tag', name: 'red-id', state: 'required' }, { type: 'tag', name: 'blue-id', state: 'required' }];
    assert.equal(evaluateFilter(required, { tags: ['red-id'] }).verdict, 'fail');
    assert.equal(evaluateFilter(required, { tags: ['red-id', 'blue-id'] }).verdict, 'pass');
    assert.equal(evaluateFilter([{ type: 'character', name: 'Alice', state: 'oneOf' }, { type: 'character', name: 'Bob', state: 'oneOf' }], { character: 'Bob' }).verdict, 'pass');
    assert.equal(evaluateFilter([], {}).verdict, 'pass');
});

test('modern evaluation matches native for unknown types, invalid states and boolean-exclude arrays', () => {
    const futureOf = state => [{ type: 'future', name: 'x', state }];
    assert.equal(evaluateFilter(futureOf('required'), {}).verdict, 'fail', 'unknown type cannot satisfy required');
    assert.equal(evaluateFilter(futureOf('oneOf'), {}).verdict, 'fail', 'unknown type cannot satisfy oneOf');
    assert.equal(evaluateFilter(futureOf('excluded'), {}).verdict, 'pass', 'unknown type excluded does not veto');

    const mixed = [
        { type: 'future', name: 'x', state: 'required' },
        { type: 'character', name: 'Alice', state: 'oneOf' },
    ];
    assert.equal(evaluateFilter(mixed, { character: 'Alice' }).verdict, 'fail', 'unknown required still fails beside known rules');
    const oneOfMixed = [
        { type: 'future', name: 'x', state: 'oneOf' },
        { type: 'character', name: 'Alice', state: 'oneOf' },
    ];
    assert.equal(evaluateFilter(oneOfMixed, { character: 'Alice' }).verdict, 'pass', 'known oneOf item can satisfy the group');
    assert.equal(evaluateFilter(oneOfMixed, { character: 'Bob' }).verdict, 'fail', 'unknown oneOf item does not satisfy the group');
    const excludedMixed = [
        { type: 'character', name: 'Alice', state: 'required' },
        { type: 'future', name: 'x', state: 'excluded' },
    ];
    assert.equal(evaluateFilter(excludedMixed, { character: 'Alice' }).verdict, 'pass');

    // Old intermediate arrays used a boolean exclude field; ST's migration turns it into a state before evaluation.
    assert.deepEqual(migrateModernFilter([
        { type: 'character', name: 'Alice', exclude: true },
        { type: 'tag', name: 'red-id', exclude: false },
        { type: 'persona', name: 'p.png', state: 'bogus', exclude: true },
        { type: 'tag', name: 'blue-id', state: 'required' },
    ]), [
        { type: 'character', name: 'Alice', state: 'excluded' },
        { type: 'tag', name: 'red-id', state: 'oneOf' },
        { type: 'persona', name: 'p.png', state: 'excluded' },
        { type: 'tag', name: 'blue-id', state: 'required' },
    ]);
    assert.equal(evaluateFilter([{ type: 'character', name: 'Alice', exclude: true }], { character: 'Alice' }).verdict, 'fail');
    assert.equal(evaluateFilter([{ type: 'character', name: 'Alice', exclude: true }], { character: 'Bob' }).verdict, 'pass');
    assert.equal(evaluateFilter([{ type: 'tag', name: 'red-id', exclude: false }], { tags: ['red-id'] }).verdict, 'pass');
    // Legacy objects are migrated on 1.20 before native evaluation: names plus tags requires every tag.
    const migratedLegacy = { isExclude: false, names: ['Alice'], tags: ['red-id', 'blue-id'] };
    assert.equal(evaluateFilter(migratedLegacy, { character: 'Alice', tags: ['red-id'] }).verdict, 'fail');
    assert.equal(evaluateFilter(migratedLegacy, { character: 'Alice', tags: ['red-id', 'blue-id'] }).verdict, 'pass');
});

test('missing context yields unknown instead of guessing, but decisive checks still fail', () => {
    const oneOfTag = [{ type: 'tag', name: 'red-id', state: 'oneOf' }, { type: 'character', name: 'Alice', state: 'oneOf' }];
    const unknown = evaluateFilter(oneOfTag, { character: 'Bob' });
    assert.equal(unknown.verdict, 'unknown');
    assert.deepEqual(unknown.missing, ['tag']);
    assert.equal(missingContextText(unknown.missing), 'character tags');
});

test('modern oneOf unknown does not matter when another oneOf item matched; excluded unknown still blocks a pass', () => {
    const oneOf = [{ type: 'tag', name: 'red-id', state: 'oneOf' }, { type: 'character', name: 'Alice', state: 'oneOf' }];
    assert.equal(evaluateFilter(oneOf, { character: 'Alice' }).verdict, 'pass');
    const excluded = [{ type: 'character', name: 'Alice', state: 'required' }, { type: 'tag', name: 'red-id', state: 'excluded' }];
    assert.equal(evaluateFilter(excluded, { character: 'Alice' }).verdict, 'unknown');
    assert.equal(evaluateFilter(excluded, { character: 'Bob', tags: [] }).verdict, 'fail', 'required failure is decisive');
});

test('legacy host keeps 1.19 rules, and ignores modern arrays as the native 1.19 scan does', () => {
    const legacy = { host: 'legacy' };
    const inclusive = { isExclude: false, names: ['Alice'], tags: ['red-id'] };
    assert.equal(evaluateFilter(inclusive, { character: 'Alice', tags: ['red-id'] }, legacy).verdict, 'pass');
    assert.equal(evaluateFilter(inclusive, { character: 'Alice', tags: ['blue-id'] }, legacy).verdict, 'fail');
    assert.equal(evaluateFilter(inclusive, { character: 'Bob', tags: ['red-id'] }, legacy).verdict, 'fail');
    assert.equal(evaluateFilter(inclusive, { character: 'Alice' }, legacy).verdict, 'unknown', 'tags unknown');
    assert.equal(evaluateFilter(inclusive, { character: 'Bob', tags: [] }, legacy).verdict, 'fail', 'name failure is decisive');
    const exclude = { isExclude: true, names: ['Alice'], tags: ['red-id'] };
    assert.equal(evaluateFilter(exclude, { character: 'Alice', tags: [] }, legacy).verdict, 'fail');
    assert.equal(evaluateFilter(exclude, { character: 'Bob', tags: ['red-id'] }, legacy).verdict, 'fail');
    assert.equal(evaluateFilter(exclude, { character: 'Bob', tags: ['blue-id'] }, legacy).verdict, 'pass');
    const tagsOnly = { isExclude: false, names: [], tags: ['red-id'] };
    assert.equal(evaluateFilter(tagsOnly, { character: 'Bob' }, legacy).verdict, 'unknown');
    assert.equal(evaluateFilter(tagsOnly, { tags: ['red-id'] }, legacy).verdict, 'pass');
    const modern = [{ type: 'character', name: 'Bob', state: 'required' }];
    assert.equal(evaluateFilter(modern, { character: 'Alice' }, legacy).verdict, 'pass', '1.19 reads no .names/.tags on an array');
    assert.equal(evaluateFilter(modern, {}, legacy).verdict, 'pass');
    // Inclusive names+tags had 1.19 OR within tags, while 1.20 migration makes every tag required.
    assert.equal(evaluateFilter({ isExclude: false, names: ['Alice'], tags: ['red-id', 'blue-id'] }, { character: 'Alice', tags: ['red-id'] }, legacy).verdict, 'pass');
});

test('legacy migration matches ST 1.20, including inclusive names plus tags becoming required tags', () => {
    assert.deepEqual(legacyToModern({ isExclude: false, names: ['Alice'], tags: ['red-id', 'blue-id'] }), [
        { type: 'character', name: 'Alice', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'required' },
        { type: 'tag', name: 'blue-id', state: 'required' },
    ]);
    assert.deepEqual(legacyToModern({ isExclude: true, names: ['Alice'], tags: ['red-id'] }), [
        { type: 'character', name: 'Alice', state: 'excluded' },
        { type: 'tag', name: 'red-id', state: 'excluded' },
    ]);
    assert.deepEqual(legacyToModern({ isExclude: false, names: [], tags: ['red-id'] }), [
        { type: 'tag', name: 'red-id', state: 'oneOf' },
    ]);
    assert.deepEqual(filterItemsOf({ names: ['Alice'], tags: [] }), [{ type: 'character', name: 'Alice', state: 'oneOf' }]);
});

test('editing item states preserves order, extra fields and unsupported items', () => {
    const items = [
        { type: 'character', name: 'Alice', state: 'oneOf', note: 'keep me' },
        { type: 'future', name: 'x', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'excluded' },
    ];
    assert.deepEqual(setFilterItemState(items, 'character', 'Alice', 'required'), [
        { type: 'character', name: 'Alice', state: 'required', note: 'keep me' },
        { type: 'future', name: 'x', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'excluded' },
    ]);
    assert.deepEqual(setFilterItemState(items, 'persona', 'player.png', 'oneOf'), [
        ...items,
        { type: 'persona', name: 'player.png', state: 'oneOf' },
    ]);
    assert.deepEqual(setFilterItemState(items, 'character', 'Alice', null), [
        { type: 'future', name: 'x', state: 'oneOf' },
        { type: 'tag', name: 'red-id', state: 'excluded' },
    ]);
    assert.equal(filterItemState(items, 'future', 'x'), null);
    assert.equal(filterItemState(items, 'tag', 'red-id'), 'excluded');
    assert.equal(nextFilterState(null), 'oneOf');
    assert.equal(nextFilterState('oneOf'), 'required');
    assert.equal(nextFilterState('required'), 'excluded');
    assert.equal(nextFilterState('excluded'), null);
});

test('writing protects destination data: modern filters are never flattened on legacy hosts', () => {
    const modern = [
        { type: 'persona', name: 'player.png', state: 'required', keep: true },
        { type: 'future', name: 'x', state: 'excluded' },
    ];
    assert.deepEqual(filterForWrite(modern, true), modern);
    assert.deepEqual(filterForWrite(null, true), []);
    assert.deepEqual(filterForWrite({ isExclude: false, names: ['Alice'], tags: ['red-id'] }, true), legacyToModern({ isExclude: false, names: ['Alice'], tags: ['red-id'] }));
    assert.deepEqual(filterForWrite({ isExclude: true, names: ['Alice'], tags: [], extra: 1 }, false), { isExclude: true, names: ['Alice'], tags: [], extra: 1 });
    assert.deepEqual(filterForWrite(null, false), { isExclude: false, names: [], tags: [] });
    assert.equal(filterForWrite(modern, false), null, 'nonempty modern data cannot be converted to legacy');
    assert.deepEqual(filterForWrite([], false), { isExclude: false, names: [], tags: [] }, 'an empty modern filter has no rules to lose');
    const legacyValue = { isExclude: false, names: ['Alice'], tags: [] };
    assert.equal(filterForWrite(legacyValue, false, modern), null, 'legacy incoming cannot overwrite a modern destination');
    assert.equal(filterForWrite(null, false, modern), null, 'clearing cannot flatten a modern destination on a legacy host');
    assert.deepEqual(filterForWrite(legacyValue, false, []), legacyValue, 'an empty modern destination has nothing to protect');
    assert.deepEqual(filterForWrite({ isExclude: false, names: [], tags: [] }, false, { isExclude: true, names: ['A'], tags: [], extra: 1 }),
        { isExclude: false, names: [], tags: [], extra: 1 }, 'legacy clear keeps unknown legacy fields');
});

test('writing keeps unsupported modern items and unknown fields, while ordinary clearing still works', () => {
    const existing = [
        { type: 'future', name: 'kept', state: 'oneOf', extra: { keep: true } },
        { type: 'character', name: 'Alice', state: 'oneOf', note: 'mine' },
        { type: 'tag', name: 'red-id', state: 'required', flag: 1 },
    ];
    const edit = [{ type: 'character', name: 'Alice', state: 'required' }];
    assert.deepEqual(filterForWrite(edit, true, existing), [
        { type: 'future', name: 'kept', state: 'oneOf', extra: { keep: true } },
        { type: 'character', name: 'Alice', state: 'required', note: 'mine' },
        { type: 'tag', name: 'red-id', state: 'required', flag: 1 },
    ], 'unsupported items and supported rules with unknown fields stay; the edited rule keeps its fields');
    assert.deepEqual(filterForWrite(null, true, existing), [
        { type: 'future', name: 'kept', state: 'oneOf', extra: { keep: true } },
        { type: 'character', name: 'Alice', state: 'oneOf', note: 'mine' },
        { type: 'tag', name: 'red-id', state: 'required', flag: 1 },
    ], 'clearing removes ordinary supported rules but keeps protected items and fields');
    assert.deepEqual(filterForWrite(null, true, [{ type: 'character', name: 'Alice', state: 'oneOf', note: 'preserve me' }]), [
        { type: 'character', name: 'Alice', state: 'oneOf', note: 'preserve me' },
    ], 'a clear cannot silently erase a stale entry whose rule gained an unknown field');
    assert.deepEqual(filterForWrite(null, true, [{ type: 'character', name: 'Alice', state: 'oneOf' }]), [], 'ordinary supported filters clear');
    const clean = [{ type: 'character', name: 'Alice', state: 'required' }];
    assert.deepEqual(filterForWrite([{ type: 'character', name: 'Alice', state: 'required' }, { type: 'tag', name: 'red-id', state: 'excluded' }], true, clean),
        [{ type: 'character', name: 'Alice', state: 'required' }, { type: 'tag', name: 'red-id', state: 'excluded' }], 'new supported rules still replace');
});

test('bulk filter edits are refused for mixed or protected selections, not partially applied', () => {
    const ordinary = { characterFilter: [{ type: 'character', name: 'Alice', state: 'oneOf' }] };
    const legacy = { characterFilter: { isExclude: false, names: ['Alice'], tags: [] } };
    const unsupported = { characterFilter: [{ type: 'future', name: 'x', state: 'oneOf' }] };
    const extra = { characterFilter: [{ type: 'character', name: 'Alice', state: 'oneOf', keep: 1 }] };
    const newer = [{ type: 'persona', name: 'p.png', state: 'required' }];
    assert.equal(bulkFilterProblem([ordinary, legacy], true), null, 'fully supported filters can be replaced');
    assert.equal(bulkFilterProblem([ordinary, extra], true), 'A selected entry has extra filter fields that would be lost.');
    assert.match(bulkFilterProblem([ordinary, unsupported], true), /filter rules this editor cannot change/);
    assert.match(bulkFilterProblem([{ characterFilter: newer }], false), /newer SillyTavern filter/);
    assert.match(bulkFilterProblem([{ characterFilter: { names: ['A'], tags: [], extra: 1 } }], true), /extra filter fields/);
    assert.equal(bulkFilterProblem([{ characterFilter: [] }], false), null, 'an empty modern filter is not protected');
});

test('filter context from the host carries active character, tags and persona only when available', () => {
    const host = {
        characters: [{ avatar: 'Alice.png', name: 'Alice' }],
        tagMap: { 'Alice.png': ['red-id'] },
        tags: [],
    };
    assert.deepEqual(filterContextFromHost(host, { avatar: 'Alice.png', persona: 'player.png' }), {
        character: 'Alice', tags: ['red-id'], persona: 'player.png',
    });
    assert.deepEqual(filterContextFromHost(host, { avatar: 'Bob.png', persona: 'player.png' }), {
        character: 'Bob', persona: 'player.png',
    }, 'unknown character means tag availability is unknown');
    assert.deepEqual(filterContextFromHost({ characters: [{ avatar: 'Alice.png' }], tagMap: {} }, { avatar: 'Alice.png' }), {
        character: 'Alice', tags: [],
    });
    assert.deepEqual(filterContextFromHost({}, { avatar: null }), {});
});


test('filter context for a historical turn uses message personas and group reply avatars, omitting what is unknown', () => {
    const host = {
        characters: [{ avatar: 'Alice.png', name: 'Alice' }, { avatar: 'Bob.png', name: 'Bob' }],
        tagMap: { 'Alice.png': ['red-id'], 'Bob.png': ['blue-id'] },
        powerUserSettings: { personas: { 'p1.png': 'One', 'p2.png': 'Two' } },
    };
    const chat = [
        { is_user: false, mes: 'Hello.' },
        { is_user: true, mes: 'First', force_avatar: '/thumbnail?type=persona&file=p1.png' },
        { is_user: false, mes: 'Reply one', original_avatar: 'Alice.png' },
        { is_user: true, mes: 'Second', force_avatar: 'User Avatars/p2.png' },
        { is_user: false, mes: 'Reply two', original_avatar: 'Bob.png' },
        { is_user: true, mes: 'Third' },
        { is_user: false, mes: 'Reply three', original_avatar: 'Bob.png' },
    ];
    assert.equal(personaFromMessage(chat[1]), 'p1.png');
    assert.equal(personaFromMessage(chat[3]), 'p2.png');
    assert.equal(personaFromMessage(chat[5]), null);
    assert.equal(personaFromMessage(chat[2]), null);
    assert.deepEqual(filterContextForTurn(host, chat, 2, { avatar: 'Alice.png' }), {
        character: 'Alice', tags: ['red-id'], persona: 'p1.png',
    });
    assert.deepEqual(filterContextForTurn(host, chat, 4, { avatar: 'Alice.png' }), {
        character: 'Alice', tags: ['red-id'], persona: 'p2.png',
    }, 'a persona change between messages is followed');
    assert.deepEqual(filterContextForTurn(host, chat, 6, { avatar: 'Alice.png' }), {
        character: 'Alice', tags: ['red-id'],
    }, 'a missing persona record stays unknown instead of borrowing the current persona');
    assert.deepEqual(filterContextForTurn(host, chat, 4, { group: true }), {
        character: 'Bob', tags: ['blue-id'], persona: 'p2.png',
    }, 'group replies carry the replying character');
    const noAvatar = { ...chat[6], original_avatar: undefined };
    const groupChat = [...chat.slice(0, 6), noAvatar];
    assert.deepEqual(filterContextForTurn(host, groupChat, 6, { group: true }), {},
        'without stored group metadata neither reply character nor unrecorded persona is guessed');
});
