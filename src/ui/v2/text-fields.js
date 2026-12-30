import { btn, el } from '../dom.js';
import { editText, layout } from './fields.js';

// Keep the textarea's selection and IME. Paint matching highlights underneath it.
// Only the field at the caret exposes braces. The ID never enters the editable text.
export function textFields(ta, note, links, toast) {
    const wrap = el('div', 'text-fields');
    const mirror = el('div', 'text-mirror');
    const label = el('span', 'active-field-label');
    label.setAttribute('role', 'status');
    const warning = el('div', 'text-warning');
    mirror.setAttribute('aria-hidden', 'true');
    warning.setAttribute('role', 'alert');
    warning.hidden = true;
    ta.before(wrap);
    wrap.append(mirror, ta, label, warning);
    let active, invalid = false;
    // Use the line at the caret rather than the bounding box of a wrapped field.
    function positionLabel() {
        const mark = mirror.querySelector('.current');
        label.hidden = !mark || ta.getRootNode().activeElement !== ta;
        if (label.hidden) return;
        const name = active.field.label;
        if (label.textContent !== name) label.textContent = name;
        const lines = [...mark.getClientRects()];
        let line = lines[0];
        if (lines.length > 1 && mark.firstChild) {
            const range = document.createRange();
            const offset = ta.selectionStart - active.start;
            range.setStart(mark.firstChild, Math.max(0, Math.min(mark.textContent.length, offset)));
            range.collapse(true);
            const caret = range.getBoundingClientRect();
            line = lines.find(r => Math.abs(r.top - caret.top) < 1) ?? line;
        }
        const rect = wrap.getBoundingClientRect();
        label.style.left = Math.max(0, Math.min(line.left - rect.left, rect.width - label.offsetWidth)) + 'px';
        label.style.top = line.top - rect.top + 'px';
    }
    new ResizeObserver(positionLabel).observe(ta);
    function paint() {
        mirror.replaceChildren();
        let last = 0, shift = 0;
        for (const r of layout(note).ranges) {
            const start = r.start + shift;
            const editing = active?.field === r.field;
            const end = editing ? ta.value.length - active.after.length : r.end + shift;
            const mark = el('mark', editing ? 'current' : '', ta.value.slice(start, end));
            mirror.append(ta.value.slice(last, start), mark);
            last = end;
            if (editing) shift = end - r.end;
        }
        mirror.append(ta.value.slice(last), '\u200b');
        mirror.scrollTop = ta.scrollTop;
        positionLabel();
    }
    function finish() {
        if (invalid) {
            warning.scrollIntoView({ block: 'nearest' });
            return false;
        }
        if (!active) return true;
        const { start, after } = active;
        const oldEnd = ta.value.length - after.length;
        const text = layout(note).text;
        const end = text.length - after.length;
        const map = i => i <= start ? i : i >= oldEnd ? i - oldEnd + end : Math.max(start, Math.min(end, i - 2));
        const a = map(ta.selectionStart), b = map(ta.selectionEnd);
        active = null;
        ta.value = text;
        ta.setSelectionRange(a, b);
        paint();
        return true;
    }
    function locate() {
        if (wrap.hidden || ta.getRootNode().activeElement !== ta || invalid) return;
        const pos = ta.selectionStart;
        if (active) {
            if (pos < active.start || ta.selectionEnd > ta.value.length - active.after.length) finish();
            else positionLabel();
            return;
        }
        if (pos !== ta.selectionEnd) return;
        const r = layout(note).ranges.find(r => pos >= r.start && pos <= r.end);
        if (!r) return;
        const before = ta.value.slice(0, r.start), after = ta.value.slice(r.end);
        active = { ...r, before, after };
        const value = r.field.list ? r.field.start.join('\n') : r.field.start;
        ta.value = before + '{{' + value + '}}' + after;
        const offset = Math.min(value.length, pos - r.start);
        ta.setSelectionRange(r.start + 2 + offset, r.start + 2 + offset);
        paint();
    }
    function reset() {
        invalid = false;
        warning.hidden = true;
        active = null;
        ta.value = layout(note).text;
        paint();
    }
    function input() {
        if (!active) {
            if (!editText(note, ta.value, ta.selectionStart)) {
                reset();
                toast('Tap inside a tracker to edit its value.');
            } else paint();
            return;
        }
        const { field, before, after, from, to } = active;
        const raw = ta.value.slice(before.length, ta.value.length - after.length);
        if (!ta.value.startsWith(before) || !ta.value.endsWith(after) || ta.value.length < before.length + after.length) {
            reset();
            return toast('Edit one tracker at a time.');
        }
        const wrapped = raw.startsWith('{{') && raw.endsWith('}}') && raw.length >= 4;
        const value = raw.slice(2, -2);
        invalid = !wrapped || (field.numeric && value !== '' && (!value.trim() || !Number.isFinite(Number(value))));
        warning.hidden = !invalid;
        if (invalid) {
            warning.replaceChildren(el('span', '', wrapped ? 'Enter a number.' : 'Missing tracker braces.'),
                btn('', 'Restore', reset));
            if (!wrapped && !links(field.id).length) warning.append(btn('', 'Keep as text', () => {
                note.text = note.text.slice(0, from) + raw.replace(/^\{{1,2}|\}{1,2}$/g, '') + note.text.slice(to);
                note.fields.splice(note.fields.indexOf(field), 1);
                reset();
            }));
        } else field.start = field.list ? value.split('\n').filter(Boolean) : value;
        paint();
    }
    ta.addEventListener('input', input);
    ta.addEventListener('click', locate);
    ta.addEventListener('keyup', locate);
    ta.addEventListener('selectionchange', locate);
    ta.addEventListener('blur', () => { label.hidden = true; });
    ta.addEventListener('focus', positionLabel);
    ta.addEventListener('scroll', () => { mirror.scrollTop = ta.scrollTop; positionLabel(); });
    return { finish, show(on) { wrap.hidden = !on; if (on) reset(); } };
}
