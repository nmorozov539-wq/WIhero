// Keyword draft flushing (0.49.1): Android Back and page teardown commit an unfinished keyword edit before the page
// goes away, once, and without turning an explicit cancel into a save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDraftRegistry } from '../src/ui/keyword-drafts.js';

test('flushing commits once and a later blur cannot save the same draft again', () => {
    const registry = createDraftRegistry();
    let saves = 0;
    let off = null;
    off = registry.add(() => { off(); saves++; return true; });
    assert.equal(registry.size, 1);
    assert.equal(registry.flush(), true);
    assert.equal(saves, 1, 'the pending draft was saved');
    assert.equal(registry.size, 0, 'the draft unregistered itself');
    assert.equal(registry.flush(), false, 'a second flush is a no-op');
    off();
    assert.equal(saves, 1, 'the stale unsubscribe is harmless');
});

test('an unchanged or cancelled draft does not save, and one failing draft does not stop another', t => {
    t.mock.method(console, 'error', () => {});
    const registry = createDraftRegistry();
    let saved = 0;
    registry.add(() => false);
    registry.add(() => { throw new Error('busy'); });
    registry.add(() => { saved++; return true; });
    assert.equal(registry.flush(), true);
    assert.equal(saved, 1);
    // Re-entrant flush is ignored.
    let nested = null;
    registry.add(() => { nested = registry.flush(); return false; });
    registry.flush();
    assert.equal(nested, false);
});

test('a cancelled draft is simply unregistered and never committed', () => {
    const registry = createDraftRegistry();
    let saves = 0;
    const off = registry.add(() => { saves++; return true; });
    off();
    assert.equal(registry.flush(), false);
    assert.equal(saves, 0);
});
