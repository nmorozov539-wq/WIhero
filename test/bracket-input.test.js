// Bracket pairing in the keyword and content editors (0.49.1): (), [] and {} only; insert a pair, wrap a
// selection, skip a paired closer, remove an empty pair with Backspace; ordinary text and other brackets untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyBracketAction, bracketBackspace, bracketKey } from '../src/ui/bracket-input.js';

test('open brackets insert an empty pair with the caret inside, all three kinds only', () => {
    assert.deepEqual(bracketKey('', 0, 0, '('), { type: 'insert', from: 0, to: 0, text: '()', start: 1, end: 1 });
    assert.deepEqual(bracketKey('ab', 2, 2, '['), { type: 'insert', from: 2, to: 2, text: '[]', start: 3, end: 3 });
    assert.deepEqual(bracketKey('a', 0, 0, '{'), { type: 'insert', from: 0, to: 0, text: '{}', start: 1, end: 1 });
    for (const key of ['<', '>', '"', "'", '`', 'x', 'Enter']) assert.equal(bracketKey('', 0, 0, key), null);
});

test('a selection is wrapped and the selected text stays inside the pair', () => {
    assert.deepEqual(bracketKey('old mill', 4, 8, '['), { type: 'wrap', from: 4, to: 8, text: '[mill]', start: 5, end: 9 });
    assert.deepEqual(bracketKey('a(b)c', 1, 4, '{'), { type: 'wrap', from: 1, to: 4, text: '{(b)}', start: 2, end: 5 });
});

test('a closer skips over the same closer only when the selection is collapsed', () => {
    assert.deepEqual(bracketKey('()', 1, 1, ')'), { type: 'skip', start: 2, end: 2 });
    assert.deepEqual(bracketKey('[]', 1, 1, ']'), { type: 'skip', start: 2, end: 2 });
    assert.deepEqual(bracketKey('{}', 1, 1, '}'), { type: 'skip', start: 2, end: 2 });
    assert.equal(bracketKey('()', 1, 1, ']'), null);
    assert.equal(bracketKey('x)', 0, 0, ')'), null);
    // With a selection, ordinary replacement wins: no skip.
    assert.equal(bracketKey('()', 0, 1, ')'), null);
});

test('Backspace removes an empty matching pair only, and leaves ordinary deletes alone', () => {
    assert.deepEqual(bracketBackspace('()', 1, 1), { type: 'delete', from: 0, to: 2, start: 0, end: 0 });
    assert.deepEqual(bracketBackspace('a[]b', 2, 2), { type: 'delete', from: 1, to: 3, start: 1, end: 1 });
    assert.deepEqual(bracketBackspace('{}', 1, 1), { type: 'delete', from: 0, to: 2, start: 0, end: 0 });
    assert.equal(bracketBackspace('(x)', 2, 2), null);
    assert.equal(bracketBackspace('([)]', 3, 3), null);
    assert.equal(bracketBackspace('a(b', 2, 2), null);
    assert.equal(bracketBackspace('()', 0, 0), null);
    assert.equal(bracketBackspace('()', 1, 2), null, 'a selection is an ordinary replacement');
});

test('regex text and other edits stay ordinary: no pairing on plain letters or paste/IME keys', () => {
    assert.equal(bracketKey('/old\\s+mill/i', 4, 4, 's'), null);
    assert.equal(bracketKey('', 0, 0, 'Process'), null);
    assert.equal(bracketBackspace('/a\\/b/', 3, 3), null);
    // Existing brackets are not treated as openers when typed as closers, except the skip case.
    assert.equal(bracketKey('foo(', 4, 4, ')'), null);
});

test('applying a bracket edit fires one input event for the save listeners, and a skip fires none', () => {
    const el = {
        value: 'ab', selectionStart: 2, selectionEnd: 2,
        events: [],
        setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
        dispatchEvent(ev) { this.events.push(ev.type); return true; },
    };
    applyBracketAction(el, bracketKey(el.value, 2, 2, '('));
    assert.equal(el.value, 'ab()');
    assert.deepEqual([el.selectionStart, el.selectionEnd], [3, 3]);
    assert.deepEqual(el.events, ['input']);

    el.value = 'ab()'; el.events = [];
    applyBracketAction(el, bracketKey(el.value, 3, 3, ')'));
    assert.equal(el.value, 'ab()');
    assert.deepEqual([el.selectionStart, el.selectionEnd], [4, 4]);
    assert.deepEqual(el.events, [], 'skipping does not save or change the text');

    const wrap = { value: 'old mill', selectionStart: 4, selectionEnd: 8, events: [], setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }, dispatchEvent(ev) { this.events.push(ev.type); return true; } };
    applyBracketAction(wrap, bracketKey(wrap.value, 4, 8, '['));
    assert.equal(wrap.value, 'old [mill]');
    assert.deepEqual([wrap.selectionStart, wrap.selectionEnd], [5, 9]);
    assert.deepEqual(wrap.events, ['input']);

    const del = { value: 'a()b', selectionStart: 2, selectionEnd: 2, events: [], setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }, dispatchEvent(ev) { this.events.push(ev.type); return true; } };
    applyBracketAction(del, bracketBackspace(del.value, 2, 2));
    assert.equal(del.value, 'ab');
    assert.deepEqual([del.selectionStart, del.selectionEnd], [1, 1]);
    assert.deepEqual(del.events, ['input']);
});
