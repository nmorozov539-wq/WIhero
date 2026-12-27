import { normLabel } from './written.js';

export function fieldValue(state, field) {
    return state.logic[field.entryKey].values[field.key] ?? field.start;
}

export const displayValue = value => Array.isArray(value) ? value.join(', ') : value;

const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function numberFrom(raw) {
    const digits = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s+\p{L}+)?$/u.exec(raw);
    if (digits && Number.isFinite(Number(digits[1]))) return String(Number(digits[1]));
    // Conservative repairs for whole English numbers up to 999. Never pick one number out of several.
    const words = raw.toLowerCase().split(/[\s-]+/);
    let total = 0;
    if (words[1] === 'hundred' && small.indexOf(words[0]) > 0 && small.indexOf(words[0]) < 10) {
        total = 100 * small.indexOf(words.shift());
        words.shift();
        if (!words.length) return String(total);
        if (words[0] === 'and') words.shift();
    }
    if (words.length === 1 && small.includes(words[0])) return String(total + small.indexOf(words[0]));
    if (!tens.includes(words[0])) return null;
    total += 10 * (tens.indexOf(words.shift()) + 2);
    if (!words.length) return String(total);
    const ones = small.indexOf(words[0]);
    return words.length === 1 && ones > 0 && ones < 10 ? String(total + ones) : null;
}

function update(field, before, raw) {
    if (field.list) {
        if (!raw) return [];
        const match = /^([+-])\s+(.+)$/s.exec(raw);
        if (!match) return null;
        if (match[1] === '+') return [...before, match[2]];
        const index = before.indexOf(match[2]);
        return index < 0 ? null : before.filter((_, i) => i !== index);
    }
    if (!raw) return '';
    if (field.numeric) return numberFrom(raw);
    return field.append ? before + raw : raw;
}

// Resolve labels only among eligible owners. A silent teaching gate never prevents a write.
export function listeners(t, state, side) {
    const listening = new Map();
    for (const f of t.slots) {
        if (!['waiting', 'open'].includes(state.logic[f.entryKey].status) || (f.by && f.by !== side)) continue;
        const label = normLabel(f.label);
        listening.set(label, listening.has(label) ? null : f);
    }
    return listening;
}

export function readFields(state, model, message) {
    const side = message.is_user ? 'user' : 'char';
    const writes = new Map();
    for (const t of model.writers.values()) {
        if (!t.reader) continue;
        const listening = listeners(t, state, side);
        for (const [label, raw] of t.reader.matches(message.mes)) {
            const field = listening.get(label);
            if (!field) continue;
            if (field.append || field.list) {
                if (!writes.has(field)) writes.set(field, []);
                writes.get(field).push(raw);
            } else writes.set(field, [raw]);
        }
    }
    for (const [f, operations] of writes) {
        for (const raw of operations) {
            const previous = fieldValue(state, f);
            const value = update(f, previous, raw);
            if (value !== null) state.logic[f.entryKey].values[f.key] = value;
            state.fieldEvents.push({ key: f.key, raw, value: value ?? previous, rejected: value === null });
        }
    }
}
