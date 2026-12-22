// The ST drift check's pieces (tools/st-drift.mjs, review finding 12), on made-up files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, extract } from '../tools/st-drift.mjs';

test('extract: a function through its balanced braces, or one line', () => {
    const text = 'x\nexport function getStringHash(str, seed = 0) {\n    if (x) { y(); }\n    return 1;\n}\nafter';
    assert.equal(extract(text, 'export function getStringHash('), 'export function getStringHash(str, seed = 0) {\n    if (x) { y(); }\n    return 1;\n}');
    assert.equal(extract('a\nconst K = [1];\nb', 'const K =', true), 'const K = [1];');
    assert.equal(extract(text, 'function missing('), null);
});

test('check: a missing file reports every piece in it gone; pins catch a changed body, not reindenting', () => {
    const files = { 'public/scripts/utils.js': 'export function getStringHash(s) {\n  return 1;\n}' };
    const first = check(f => files[f] ?? null, null);
    assert.ok(first.problems.some(p => p.startsWith('gone: public/scripts/world-info.js')));
    assert.ok(first.problems.includes('events.js has no CHAT_CHANGED event'));
    const key = 'public/scripts/utils.js export function getStringHash(';
    const pins = { [key]: first.pins[key] };
    files['public/scripts/utils.js'] = 'export function getStringHash(s) {\n        return 1;\n\n}';
    assert.ok(!check(f => files[f] ?? null, pins).problems.some(p => p.startsWith('changed:')), 'only indentation changed');
    files['public/scripts/utils.js'] = 'export function getStringHash(s) {\n  return 2;\n}';
    assert.ok(check(f => files[f] ?? null, pins).problems.includes(`changed: ${key} (src/engine/util.js copies it; greeting fingerprints depend on it)`));
});

test('modern character-filter pieces are optional only when the host has no module, and its exports are checked', () => {
    const missing = check(() => null, null).problems;
    assert.ok(!missing.some(p => p.startsWith('gone: public/scripts/world-info-character-filter.js')), 'older hosts without the module are not treated as drifted');
    const modern = check(f => f === 'public/scripts/world-info-character-filter.js'
        ? 'export function migrateCharacterFilter(entry) { return true; }\nexport function evaluateCharacterFilter(filter) { return { pass: true }; }'
        : null, null).problems;
    assert.ok(!modern.some(p => p.startsWith('gone: public/scripts/world-info-character-filter.js')), 'present module pieces are fingerprinted');
    assert.ok(modern.some(p => p === 'world-info.js no longer exports CHARACTER_FILTER_TYPES'), 'modern capability exports are required when the module exists');
    const incomplete = check(f => f === 'public/scripts/world-info-character-filter.js'
        ? 'export function migrateCharacterFilter(entry) { return true; }'
        : null, null).problems;
    assert.ok(incomplete.some(p => p.startsWith('gone: public/scripts/world-info-character-filter.js export function evaluateCharacterFilter(')));
    assert.ok(incomplete.some(p => p === 'world-info-character-filter.js no longer exports evaluateCharacterFilter'));
});


test('extract: destructured parameters and default objects do not end the declaration early', () => {
    const text = [
        'export function evaluateCharacterFilter(filter, {',
        "    character = '', tags = [], persona = ''",
        '} = {}) {',
        '    if (excludedItems.some(matchesItem)) return { pass: false };',
        '    if (!requiredItems.every(matchesItem)) return { pass: false };',
        '    if (oneOfItems.length && !oneOfItems.some(matchesItem)) return { pass: false };',
        '    return { pass: true };',
        '}',
    ].join('\n');
    const code = extract(text, 'export function evaluateCharacterFilter(');
    assert.ok(code.includes('if (excludedItems.some(matchesItem))'), 'includes excluded evaluation');
    assert.ok(code.includes('if (!requiredItems.every(matchesItem))'), 'includes required evaluation');
    assert.ok(code.includes('if (oneOfItems.length && !oneOfItems.some(matchesItem))'), 'includes oneOf evaluation');
    assert.ok(code.endsWith('\n}'), 'includes the whole body');
});

test('modern evaluator fingerprint covers required, oneOf and excluded changes', () => {
    const modern = body => `export function migrateCharacterFilter(entry) { return true; }
export function evaluateCharacterFilter(filter, { character = '', tags = [], persona = '' } = {}) {
    const matches = item => true;
    const oneOfItems = filter.filter(item => item.state === 'oneOf');
    const requiredItems = filter.filter(item => item.state === 'required');
    const excludedItems = filter.filter(item => item.state === 'excluded');
    ${body}
    return { pass: true, reason: '' };
}
export const CHARACTER_FILTER_TYPES = {};
export const CHARACTER_FILTER_STATES = {};
`;
    const worldInfo = `import { evaluateCharacterFilter } from './world-info-character-filter.js';
export { CHARACTER_FILTER_TYPES, CHARACTER_FILTER_STATES } from './world-info-character-filter.js';
`;
    const events = 'export const event_types = { CHAT_CHANGED: 1 };';
    const files = { 'public/scripts/world-info-character-filter.js': modern(''), 'public/scripts/world-info.js': worldInfo, 'public/scripts/events.js': events };
    const reader = f => files[f] ?? null;
    const first = check(reader, null);
    const key = 'public/scripts/world-info-character-filter.js export function evaluateCharacterFilter(';
    assert.ok(first.pins[key], 'the modern evaluator is fingerprinted');
    const pins = { [key]: first.pins[key] };
    const changedWith = body => {
        files['public/scripts/world-info-character-filter.js'] = modern(body);
        return check(reader, pins).problems.some(p => p.startsWith(`changed: ${key}`));
    };
    assert.equal(changedWith(''), false, 'unchanged body does not drift');
    assert.equal(changedWith('if (!requiredItems.every(matches)) return { pass: false };'), true, 'required change drifts');
    assert.equal(changedWith('if (oneOfItems.length && !oneOfItems.some(matches)) return { pass: false };'), true, 'oneOf change drifts');
    assert.equal(changedWith('if (excludedItems.some(matches)) return { pass: false };'), true, 'excluded change drifts');
});

test('a missing modern filter module is intentional on legacy hosts but reported when the host expects it', () => {
    const legacyWorld = 'export const world_names = []; export function getSortedEntries() {}';
    const legacy = check(f => (f === 'public/scripts/world-info.js' ? legacyWorld : null), null);
    assert.ok(!legacy.problems.some(p => p.includes('world-info-character-filter.js')), '1.19 has no modern module');
    assert.ok(!legacy.problems.includes('world-info.js no longer exports CHARACTER_FILTER_TYPES'));
    const expectedWorld = `import { evaluateCharacterFilter } from './world-info-character-filter.js';
export { CHARACTER_FILTER_TYPES, CHARACTER_FILTER_STATES } from './world-info-character-filter.js';`;
    const modern = check(f => (f === 'public/scripts/world-info.js' ? expectedWorld : null), null);
    assert.ok(modern.problems.some(p => p.startsWith('gone: public/scripts/world-info-character-filter.js export function evaluateCharacterFilter(')),
        'a modern host with the module missing reports drift instead of skipping it');
    assert.ok(modern.problems.some(p => p.startsWith('gone: public/scripts/world-info-character-filter.js export function migrateCharacterFilter(')));
    assert.ok(modern.problems.includes('world-info-character-filter.js no longer exports evaluateCharacterFilter'));
});
