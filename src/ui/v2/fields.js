// The note owns a template. Native lore always contains the readable fallback.
import { displayValue } from '../../engine/fields.js';

export const token = id => '{{field:' + id + '}}';
export function layout(note, placeholders = false) {
    const ranges = [];
    let text = '', tail = 0;
    for (const match of note.text.matchAll(/\{\{field:([\w.:-]+)\}\}/g)) {
        const field = note.fields.find(f => f.id === match[1]);
        if (!field) continue;
        text += note.text.slice(tail, match.index);
        const start = text.length;
        text += displayValue(field.start) || (placeholders ? '‹' + field.label + '›' : '');
        tail = match.index + match[0].length;
        ranges.push({ field, start, end: text.length, from: match.index, to: tail });
    }
    return { text: text + note.text.slice(tail), ranges };
}

// Map a selection in the readable note back to the template, protecting field IDs.
export function span(view, start, end) {
    let offset = 0;
    for (const r of view.ranges) {
        if (start >= r.end) offset = r.to - r.end;
        else if (end > r.start) return null;
    }
    return [start + offset, end + offset];
}

export function editText(note, next, caret) {
    const view = layout(note);
    const old = view.text;
    if (old === next) return true;
    let a = 0, b = old.length, c = next.length;
    while (a < caret && a < b && old[a] === next[a]) a++;
    while (b > a && c > a && old[b - 1] === next[c - 1]) { b--; c--; }
    const cut = span(view, a, b);
    if (!cut) return false;
    note.text = note.text.slice(0, cut[0]) + next.slice(a, c) + note.text.slice(cut[1]);
    return true;
}
