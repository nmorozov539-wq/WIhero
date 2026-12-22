// Catch Up (src/catch-up.js) writes persistent snapshots: native filter results and missing historical context
// must never fire a rejected entry, close it through Once, or commit an invented story state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from '../src/engine/model.js';
import { resolveGap } from '../src/catch-up.js';
import { filterContextForTurn } from '../src/filters.js';
import { initialState } from '../src/engine/state.js';

const entry = (uid, { wihero, ...extra } = {}) => ({
    uid, world: 'Book', comment: `Entry ${uid}`, key: [], content: `[${uid}]`,
    constant: true, ...extra,
    extensions: { wihero: { id: `entry-${uid}`, ...(wihero ?? {}) } },
});
const replyChat = (turns = 1) => {
    const chat = [{ is_user: false, mes: 'Hello.' }];
    for (let i = 1; i <= turns; i++) {
        chat.push({ is_user: true, mes: `user ${i}` }, { is_user: false, mes: `reply ${i}` });
    }
    return chat;
};
const snap = (chat, i) => chat[i].extra?.wihero;

test('resolveGap matches native evaluation: unknown required types block, excluded types do not veto, oneOf cannot be satisfied', () => {
    const entries = [
        entry(0, { comment: 'Hidden', characterFilter: [{ type: 'future', name: 'X', state: 'required' }], wihero: { id: 'hidden', once: true } }),
        entry(1, { comment: 'Not excluded', characterFilter: [{ type: 'future', name: 'X', state: 'excluded' }], wihero: { id: 'kept' } }),
        entry(2, { comment: 'Future oneOf', characterFilter: [{ type: 'future', name: 'X', state: 'oneOf' }], wihero: { id: 'future-one' } }),
        entry(3, { comment: 'Known oneOf', characterFilter: [{ type: 'future', name: 'X', state: 'oneOf' }, { type: 'character', name: 'Alice', state: 'oneOf' }], wihero: { id: 'known-one' } }),
    ];
    const model = buildModel(entries);
    const chat = replyChat();
    assert.equal(resolveGap('catchUp', { chat, entries, model, filterContext: { character: 'Alice', tags: [], persona: 'p.png' } }), 1);
    const s = snap(chat, 2);
    assert.equal(s.fired['Book/hidden'], undefined, 'unknown-type required item blocks the entry');
    assert.equal(s.closed['Book/hidden'], undefined, 'a blocked Once entry does not close itself');
    assert.deepEqual(s.round.includes('Book.0'), false);
    assert.equal(s.fired['Book/kept'], 1, 'unknown-type excluded item does not veto');
    assert.equal(s.fired['Book/future-one'], undefined, 'unknown-type oneOf item cannot satisfy the group');
    assert.equal(s.fired['Book/known-one'], 1, 'a known oneOf item beside it still satisfies the group');
});

test('resolveGap follows the host format: migrated legacy objects on 1.20, ignored modern arrays on legacy 1.19', () => {
    const legacyEntry = entry(0, { comment: 'Legacy', characterFilter: { isExclude: false, names: ['Alice'], tags: ['red-id', 'blue-id'] }, wihero: { id: 'legacy' } });
    const legacyModel = buildModel([legacyEntry]);
    let chat = replyChat();
    assert.equal(resolveGap('catchUp', { chat, entries: [legacyEntry], model: legacyModel, filterContext: { character: 'Alice', tags: ['red-id'] }, filterHost: 'modern' }), 1);
    assert.equal(snap(chat, 2).fired['Book/legacy'], undefined, '1.20 migration makes both tags required');
    chat = replyChat();
    assert.equal(resolveGap('catchUp', { chat, entries: [legacyEntry], model: legacyModel, filterContext: { character: 'Alice', tags: ['red-id'] }, filterHost: 'legacy' }), 1);
    assert.equal(snap(chat, 2).fired['Book/legacy'], 1, '1.19 accepts any one of the tags');

    const modernEntry = entry(0, { comment: 'Newer', characterFilter: [{ type: 'character', name: 'Bob', state: 'required' }], wihero: { id: 'newer' } });
    const modernModel = buildModel([modernEntry]);
    chat = replyChat();
    assert.equal(resolveGap('catchUp', { chat, entries: [modernEntry], model: modernModel, filterContext: { character: 'Alice' }, filterHost: 'modern' }), 1);
    assert.equal(snap(chat, 2).fired['Book/newer'], undefined);
    chat = replyChat();
    assert.equal(resolveGap('catchUp', { chat, entries: [modernEntry], model: modernModel, filterContext: { character: 'Alice' }, filterHost: 'legacy' }), 1);
    assert.equal(snap(chat, 2).fired['Book/newer'], 1, '1.19 ignores a modern filter array');
});

test('resolveGap writes nothing at all when a historical filter context cannot be rebuilt', () => {
    const host = {
        characters: [{ avatar: 'Alice.png', name: 'Alice' }],
        tagMap: { 'Alice.png': [] },
        powerUserSettings: { personas: { 'p1.png': 'One' } },
    };
    const entries = [
        entry(0, { comment: 'Always', wihero: { id: 'always' } }),
        entry(1, { comment: 'Persona only', characterFilter: [{ type: 'persona', name: 'p1.png', state: 'required' }], wihero: { id: 'persona' } }),
    ];
    const model = buildModel(entries);
    const chat = [
        { is_user: false, mes: 'Hello.' },
        { is_user: true, mes: 'First', force_avatar: '/thumbnail?type=persona&file=p1.png' },
        { is_user: false, mes: 'Reply one' },
        { is_user: true, mes: 'Second' }, // no recorded persona: historical context is genuinely unknown
        { is_user: false, mes: 'Reply two' },
    ];
    let unresolved = null;
    const n = resolveGap('catchUp', {
        chat, entries, model,
        filterContextFor: (seen, j) => filterContextForTurn(host, chat, j, { avatar: 'Alice.png' }),
        onUnresolved: list => { unresolved = list; },
    });
    assert.equal(n, 0, 'Catch Up refuses rather than inventing an activation or non-activation');
    assert.equal(snap(chat, 2), undefined, 'even the earlier resolvable turn is not committed');
    assert.equal(snap(chat, 4), undefined);
    assert.equal(unresolved.length, 1);
    assert.equal(unresolved[0].index, 4);
    assert.equal(unresolved[0].entries[0].title, 'Persona only');
    assert.deepEqual(unresolved[0].entries[0].missing, ['persona']);

    // Keep and Fresh start still resolve the same gap without filter evaluation.
    const kept = structuredClone(chat);
    assert.equal(resolveGap('keep', { chat: kept, entries, model }), 1);
    assert.ok(snap(kept, 4));
    assert.equal(snap(kept, 2), undefined);
    const fresh = structuredClone(chat);
    assert.equal(resolveGap('fresh', { chat: fresh, entries, model }), 1);
    assert.ok(snap(fresh, 4));
});

test('resolveGap follows persona changes and refuses unresolved group character context', () => {
    const host = {
        characters: [{ avatar: 'Alice.png', name: 'Alice' }, { avatar: 'Bob.png', name: 'Bob' }],
        tagMap: { 'Alice.png': ['a-tag'], 'Bob.png': ['b-tag'] },
        powerUserSettings: { personas: { 'p1.png': 'One', 'p2.png': 'Two' } },
    };
    const entries = [
        entry(0, { comment: 'Persona one', characterFilter: [{ type: 'persona', name: 'p1.png', state: 'required' }], wihero: { id: 'p1' } }),
        entry(1, { comment: 'Persona two', characterFilter: [{ type: 'persona', name: 'p2.png', state: 'required' }], wihero: { id: 'p2' } }),
    ];
    const model = buildModel(entries);
    const chat = [
        { is_user: false, mes: 'Hello.' },
        { is_user: true, mes: 'One', force_avatar: '/thumbnail?type=persona&file=p1.png' },
        { is_user: false, mes: 'Reply one' },
        { is_user: true, mes: 'Two', force_avatar: 'User Avatars/p2.png' },
        { is_user: false, mes: 'Reply two' },
    ];
    assert.equal(resolveGap('catchUp', {
        chat, entries, model,
        filterContextFor: (seen, j) => filterContextForTurn(host, chat, j, { avatar: 'Alice.png' }),
    }), 2);
    assert.equal(snap(chat, 2).fired['Book/p1'], 1);
    assert.equal(snap(chat, 2).fired['Book/p2'], undefined);
    assert.equal(snap(chat, 4).fired['Book/p1'], 1);
    assert.equal(snap(chat, 4).fired['Book/p2'], 1);

    const groupEntries = [
        entry(0, { comment: 'Bob only', characterFilter: [{ type: 'character', name: 'Bob', state: 'required' }], wihero: { id: 'bob' } }),
    ];
    const groupChat = [
        { is_user: false, mes: 'Hello.' },
        { is_user: true, mes: 'Hi' },
        { is_user: false, mes: 'Reply' }, // no original_avatar: the replying member is unknown
    ];
    let unresolved = null;
    assert.equal(resolveGap('catchUp', {
        chat: groupChat, entries: groupEntries, model: buildModel(groupEntries),
        filterContextFor: (seen, j) => filterContextForTurn(host, groupChat, j, { group: true }),
        onUnresolved: list => { unresolved = list; },
    }), 0);
    assert.equal(snap(groupChat, 2), undefined);
    assert.equal(unresolved[0].entries[0].missing[0], 'character');

    const recorded = structuredClone(groupChat);
    recorded[2].original_avatar = 'Bob.png';
    assert.equal(resolveGap('catchUp', {
        chat: recorded, entries: groupEntries, model: buildModel(groupEntries),
        filterContextFor: (seen, j) => filterContextForTurn(host, recorded, j, { group: true }),
    }), 1);
    assert.equal(snap(recorded, 2).fired['Book/bob'], 1, 'a recorded group reply avatar can be evaluated');
});


test('resolveGap completes when deterministic blocks make missing filter context irrelevant', () => {
    const persona = [{ type: 'persona', name: 'p.png', state: 'required' }];
    const base = initialState();
    base.at = 0;
    base.closed['Book/closed'] = { at: 0, by: 'once', wasHolding: false };
    const entries = [
        entry(0, { comment: 'Road', constant: false, key: ['never'], wihero: { id: 'road' } }),
        entry(1, { comment: 'Secondary', constant: false, key: ['hi'], selective: true, keysecondary: ['absent'], characterFilter: persona, wihero: { id: 'secondary' } }),
        entry(2, { comment: 'Closed', characterFilter: persona, wihero: { id: 'closed', once: true } }),
        entry(3, { comment: 'Gated', characterFilter: persona, wihero: { id: 'gated', gate: [['road']] } }),
        entry(4, { comment: 'Disabled', constant: false, key: ['hi'], disable: true, characterFilter: persona, wihero: { id: 'disabled' } }),
        entry(5, { comment: 'Wrong side', constant: false, key: ['replyword'], characterFilter: persona, wihero: { id: 'wrong', by: 'user' } }),
        entry(6, { comment: 'Host', constant: false, key: ['missing-host-key'], wihero: { id: 'host' } }),
        entry(7, { comment: 'Rider', constant: false, key: ['hi'], characterFilter: persona, wihero: { id: 'rider', glue: { mode: 'ride', host: 'host' } } }),
    ];
    const model = buildModel(entries);
    const chat = [
        { is_user: false, mes: 'Hello replyword', extra: { wihero: base } },
        { is_user: true, mes: 'hi' },
        { is_user: false, mes: 'Reply' },
    ];
    let unresolved = null;
    const n = resolveGap('catchUp', {
        chat, entries, model, filterContext: { character: 'Alice' },
        onUnresolved: list => { unresolved = list; },
    });
    assert.equal(n, 1, 'Catch Up completes despite missing persona context');
    assert.equal(unresolved, null);
    const s = snap(chat, 2);
    for (const key of ['secondary', 'closed', 'gated', 'disabled', 'wrong', 'rider']) {
        assert.equal(s.fired[`Book/${key}`], undefined, `${key} must not fire`);
    }
    assert.equal(s.closed['Book/gated'], undefined);
    assert.equal(s.closed['Book/rider'], undefined);
});

test('resolveGap still refuses consequential missing context for holds and riders that could fire', () => {
    const persona = [{ type: 'persona', name: 'p.png', state: 'required' }];
    const base = initialState();
    base.at = 0;
    base.holding['Book/hold'] = { since: 0 };
    const holdEntries = [
        entry(0, { comment: 'Hold', constant: false, key: [], characterFilter: persona, wihero: { id: 'hold', glue: { mode: 'hold' } } }),
    ];
    const holdChat = [
        { is_user: false, mes: 'Hello.', extra: { wihero: base } },
        { is_user: true, mes: 'hi' },
        { is_user: false, mes: 'Reply' },
    ];
    let unresolved = null;
    assert.equal(resolveGap('catchUp', {
        chat: holdChat, entries: holdEntries, model: buildModel(holdEntries), filterContext: {},
        onUnresolved: list => { unresolved = list; },
    }), 0, 'a hold still needs its missing persona filter evaluated');
    assert.equal(snap(holdChat, 2), undefined);
    assert.equal(unresolved[0].entries[0].title, 'Hold');
    assert.deepEqual(unresolved[0].entries[0].missing, ['persona']);

    const riderEntries = [
        entry(0, { comment: 'Host', constant: false, key: ['hi'], wihero: { id: 'host' } }),
        entry(1, { comment: 'Rider', constant: false, key: [], characterFilter: persona, wihero: { id: 'rider', glue: { mode: 'ride', host: 'host' } } }),
    ];
    const riderChat = replyChat();
    unresolved = null;
    const riderN = resolveGap('catchUp', {
        chat: riderChat, entries: riderEntries, model: buildModel(riderEntries), filterContext: {},
        onUnresolved: list => { unresolved = list; },
    });
    // user 1 of replyChat does not say "hi"; change it so the host activates and requests the rider.
    assert.equal(riderN, 1, 'host has no keyword match here, so the rider is deterministically irrelevant');
    const activeChat = [{ is_user: false, mes: 'Hello.' }, { is_user: true, mes: 'hi' }, { is_user: false, mes: 'Reply' }];
    unresolved = null;
    assert.equal(resolveGap('catchUp', {
        chat: activeChat, entries: riderEntries, model: buildModel(riderEntries), filterContext: {},
        onUnresolved: list => { unresolved = list; },
    }), 0, 'a rider requested by an active host is genuinely uncertain without its persona');
    assert.equal(snap(activeChat, 2), undefined);
    assert.equal(unresolved[0].entries[0].title, 'Rider');
    assert.deepEqual(unresolved[0].entries[0].missing, ['persona']);
});
