// Obsidian-style bracket pairing for the entry text fields: (), [] and {} only. Pure edit decisions are kept apart
// from the DOM so they can be tested without a browser. Edits go through the browser's own insertText/delete
// commands when available, so ordinary undo and the existing input/save listeners keep working unchanged.

const OPEN = { '(': ')', '[': ']', '{': '}' };
const CLOSE = new Set([')', ']', '}']);

/** The edit a typed character asks for, or null to let the browser type it normally. */
export function bracketKey(value, start, end, key) {
    if (typeof key !== 'string' || key.length !== 1) return null;
    const v = String(value ?? '');
    const s = Math.max(0, Math.min(start ?? 0, v.length));
    const e = Math.max(s, Math.min(end ?? s, v.length));
    if (Object.hasOwn(OPEN, key)) {
        const closer = OPEN[key];
        if (s !== e) {
            return { type: 'wrap', from: s, to: e, text: key + v.slice(s, e) + closer, start: s + 1, end: e + 1 };
        }
        return { type: 'insert', from: s, to: e, text: key + closer, start: s + 1, end: s + 1 };
    }
    if (CLOSE.has(key) && s === e && v[s] === key) {
        return { type: 'skip', start: s + 1, end: s + 1 };
    }
    return null;
}

/** Backspace between an empty matching pair removes both characters; otherwise null. */
export function bracketBackspace(value, start, end) {
    const v = String(value ?? '');
    if (start !== end || !Number.isInteger(start) || start <= 0 || start >= v.length) return null;
    const opener = v[start - 1];
    const closer = v[start];
    if (!Object.hasOwn(OPEN, opener) || OPEN[opener] !== closer) return null;
    return { type: 'delete', from: start - 1, to: start + 1, start: start - 1, end: start - 1 };
}

function select(el, start, end) {
    try { el.setSelectionRange(start, end); } catch { /* an element without a text selection */ }
}

function emitInput(el, action) {
    const init = { bubbles: true, composed: true, inputType: action.type === 'delete' ? 'deleteContentBackward' : 'insertText', data: action.type === 'delete' ? null : action.text };
    try { el.dispatchEvent(new InputEvent('input', init)); } catch { el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); }
}

/** Applies one decision from bracketKey/bracketBackspace to an input or textarea. */
export function applyBracketAction(el, action) {
    if (!action) return false;
    if (action.type === 'skip') {
        select(el, action.start, action.end);
        return true;
    }
    const before = el.value;
    const expected = before.slice(0, action.from) + (action.text ?? '') + before.slice(action.to);
    const native = typeof document !== 'undefined' && typeof document.execCommand === 'function';
    let done = false;
    if (native) {
        try {
            select(el, action.from, action.to);
            done = (action.type === 'delete'
                ? document.execCommand('delete', false, null)
                : document.execCommand('insertText', false, action.text)) === true;
            // Some engines report success without editing (for example a read-only field): let the fallback run.
            if (done && el.value !== expected) done = false;
        } catch { done = false; }
    }
    if (!done) el.value = expected;
    select(el, action.start, action.end);
    if (!done) emitInput(el, action);
    return true;
}

/**
 * Wires pairing on one input or textarea (the primary/secondary keyword editors and content editors only).
 * Paste, IME composition, selection replacement by ordinary typing and modifier shortcuts are left to the browser.
 */
export function attachBracketPairing(el) {
    let editing = false;
    function handle(e) {
        if (editing || e.defaultPrevented || !e.cancelable || e.isComposing || el.readOnly || el.disabled) return;
        // Mobile keyboards often send key code 229 followed by a usable beforeinput.
        let key = e.key;
        if (e.type === 'beforeinput') {
            if (e.inputType === 'deleteContentBackward') key = 'Backspace';
            else if (e.inputType === 'insertText') key = e.data;
            else return;
        } else if (e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
        if (key !== 'Backspace' && !CLOSE.has(key) && !Object.hasOwn(OPEN, key)) return;
        const { value, selectionStart: start, selectionEnd: end } = el;
        const action = key === 'Backspace' ? bracketBackspace(value, start, end) : bracketKey(value, start, end, key);
        if (!action) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        editing = true;
        try { applyBracketAction(el, action); } finally { editing = false; }
    }
    el.addEventListener('keydown', handle);
    el.addEventListener('beforeinput', handle);
}
