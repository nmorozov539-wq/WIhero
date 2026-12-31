import { renderEntryPage } from '../entry-page.js';
import { btn, el, createLayer } from '../dom.js';
import { textFields } from './text-fields.js';
import { ic } from '../icons.js';
import { tokenGuess } from '../data.js';
import { sample, DEFAULT_SYNTAX } from '../../engine/written.js';
import { DEFAULT_NEW_FIELD, newFieldSettings } from '../../engine/manifest.js';
import { displayValue } from '../../engine/fields.js';
import { layout, span, token } from './fields.js';

const presets = {
    Custom: {},
    Gold: { numeric: true, prompt: 'Record the current balance after gold changes hands. Write the new total.' },
    Location: { prompt: 'Record the current location when it changes.' },
    Inventory: { list: true, prompt: 'Report each item gained or lost, one item at a time.' },
};
const typeOf = f => f.list ? 'List' : f.numeric ? 'Number' : f.append ? 'Append' : 'Text';
const normal = label => label.trim().toLowerCase();

export function openNote(root, original, { book, name, writer, newField = DEFAULT_NEW_FIELD, trackers = false, focus, reserved = [], links = () => [], done, cancel }) {
    const note = structuredClone(original);
    note.fields ??= [];
    note.text ??= note.entry.text;
    const entry = { ...note.entry, comment: name, key: note.entry.keys, disable: !!note.off };
    const panel = el('div', 'note-tab');
    const page = el('div', 'note-page'), overlay = el('div', 'layer'), toast = el('div', 'toast');
    panel.append(page, overlay, toast);
    const behind = [...root.children];
    for (const child of behind) child.inert = true;
    root.append(panel);
    const layer = createLayer(overlay, toast);
    const ui = {};
    let selected = focus, cursor = [0, 0], ta, textEditor, paint, addTracker, view;
    const field = id => note.fields.find(f => f.id === id);
    const taken = (label, except) => reserved.some(n => normal(n) === normal(label)) ||
        note.fields.some(f => f !== except && normal(f.label) === normal(label));
    const close = fn => {
        layer.dispose();
        panel.remove();
        document.removeEventListener('selectionchange', readSelection);
        for (const child of behind) child.inert = false;
        fn();
    };
    function escape(e) {
        if (e.key === 'Escape') layer.isOpen() ? layer.close() : close(cancel);
    }
    panel.back = () => escape({ key: 'Escape' });
    panel.dispose = () => close(() => {});
    document.addEventListener('selectionchange', readSelection);
    function save() {
        if (!commit()) return;
        const { key, comment, content, disable, ...settings } = entry;
        note.entry = { ...settings, keys: key, text: layout(note).text };
        note.off = disable;
        note.label = comment || key[0] || 'Untitled';
        const result = { ...note };
        if (!note.fields.length) { delete result.fields; delete result.text; }
        if (done(result)) close(() => {});
        else layer.toast('Book changed. Copy your edits before reopening the graph.');
    }
    function revealSelection() {
        if (!trackers || !addTracker.isConnected) return;
        const v = page.firstChild;
        const top = v.querySelector('.en-top').getBoundingClientRect().bottom;
        const bottom = (addTracker.hidden ? v.getBoundingClientRect().bottom : addTracker.getBoundingClientRect().top) - 12;
        const item = paint.querySelector('.chosen, .picked, .pin') ?? paint;
        const bounds = item.getBoundingClientRect();
        if (bounds.top < top) v.scrollTop -= top - bounds.top + 10;
        else if (bounds.bottom > bottom) v.scrollTop += bounds.bottom - bottom;
    }
    function draw() {
        const top = page.firstChild?.scrollTop ?? 0;
        page.replaceChildren();
        entry.content = layout(note).text;
        const v = renderEntryPage(page, {
            entry, ui, layer, bookName: book, hero: true, lines: [], problems: [], tokens: tokenGuess,
            change(fn, quiet) { if (!quiet && !commit()) return; fn(entry); if (!quiet) draw(); },
            redraw: draw, retitle() {}, up: () => close(cancel),
        });

        v.querySelector('.pill').replaceWith(btn('finish-note', 'Done', save));
        const heading = v.querySelector('.sp');
        v.querySelector('.disc').remove();
        v.querySelector('.bookline').disabled = true;
        ta = v.querySelector('textarea');
        textEditor = textFields(ta, note, links, layer.toast);
        const toggle = el('div', 'note-modes');
        toggle.setAttribute('role', 'group');
        toggle.setAttribute('aria-label', 'Note mode');
        const textMode = btn('', ic('edit'), () => switchMode(false), 'Text');
        const trackerMode = btn('', ic('ptrack'), () => switchMode(true), 'Trackers');
        textMode.title = 'Text';
        trackerMode.title = 'Trackers';
        toggle.append(textMode, trackerMode);
        heading.after(toggle);
        const area = el('div', 'field-area');
        paint = el('div', 'field-paint');
        addTracker = btn('add-tracker', ic('ptrack'), place, 'Add tracker');
        draggable(addTracker);
        area.append(paint);
        ta.parentElement.after(area, addTracker);
        paint.onclick = e => {
            if (e.target.closest('[data-id]') || !(root.getRootNode().getSelection?.() ?? document.getSelection()).isCollapsed) return;
            const at = hit(e.clientX, e.clientY);
            if (at === null || !commit()) return;
            const updated = selected ? layout(note, true) : view;
            const delta = view.ranges.reduce((n, r, i) => r.end <= at ? updated.ranges[i].end - r.end : n, 0);
            cursor = [at + delta, at + delta];
            if (selected) {
                selected = null;
                refresh(false);
            } else {
                hint();
                showCaret(at);
            }
        };
        function displayMode() {
            heading.textContent = trackers ? 'Trackers' : 'Text';
            trackerMode.setAttribute('aria-pressed', String(trackers));
            textMode.setAttribute('aria-pressed', String(!trackers));
            textEditor.show(!trackers);
            area.hidden = addTracker.hidden = !trackers;
            if (trackers) refresh(false);
        }
        function switchMode(next) {
            if (trackers === next) return;
            if (!commit()) return;
            const scroll = v.scrollTop;
            if (next) {
                const [a, b] = [ta.selectionStart, ta.selectionEnd];
                const current = layout(note);
                selected = current.ranges.find(r => a < r.end && b > r.start)?.field.id;
                cursor = [a, b].map(pos => pos + current.ranges.filter(r => r.start === r.end && r.end <= pos)
                    .reduce((n, r) => n + r.field.label.length + 2, 0));
            }
            // Keep the viewport and both editors mounted. When the button disappears
            // allow enough space below the note to avoid clamping the last page.
            v.querySelector('.en').style.minHeight = Math.ceil(scroll + v.clientHeight - v.querySelector('.en-top').offsetHeight) + 'px';
            trackers = next;
            displayMode();
            v.scrollTop = scroll;
        }
        displayMode();
        v.scrollTop = top;
        if (trackers && selected) revealSelection();
        if (trackers && !selected) {
            const overlap = paint.getBoundingClientRect().bottom + 14 - addTracker.getBoundingClientRect().top;
            if (overlap > 0) v.scrollTop += Math.min(overlap, Math.max(0,
                v.querySelector('.content-h').getBoundingClientRect().top - v.querySelector('.en-top').getBoundingClientRect().bottom));
            revealSelection();
        }
    }

    // Prose offsets are kept in the readable note. Controls never count as text.
    function refresh(reveal = true) {
        view = layout(note, true);
        const r = view.ranges.find(r => r.field.id === selected);
        if (r) cursor = [r.start, r.end];
        cursor = (cursor ?? [0, 0]).map(n => Math.min(n, view.text.length));
        ta.value = entry.content = layout(note).text;
        page.querySelector('.content-h small').textContent = tokenGuess(entry.content) + ' tokens';
        paint.replaceChildren();
        let last = 0;
        function plain(end) {
            const part = el('span', 'plain', view.text.slice(last, end));
            part.dataset.start = last;
            paint.append(part);
        }
        for (const range of view.ranges) {
            plain(range.start);
            const f = range.field;

            let section;
            if (f.id === selected) section = editor(f);
            else {
                section = el('span', 'field-token');
                const handle = btn('field-grip', ic('ptrack'), () => selectField(f), 'Move ' + f.label);
                handle.title = 'Drag to move ' + f.label;
                draggable(handle, range);
                const value = btn('field-value', view.text.slice(range.start, range.end), () => selectField(f));
                value.classList.toggle('missing', !f.prompt?.trim());
                section.append(handle, value);
            }
            section.dataset.id = f.id;
            paint.append(section);
            last = range.end;
        }
        plain(view.text.length);
        addTracker.hidden = !!selected;
        if (!selected) {
            hint();
            const [a, b] = cursor;
            showCaret(a === b ? a : null);
            // Carry a Text-mode selection across to the selectable prose.
            if (a !== b) {
                const part = [...paint.querySelectorAll('.plain')].find(p =>
                    Number(p.dataset.start) <= a && Number(p.dataset.start) + p.textContent.length >= b);
                if (part) {
                    const start = Number(part.dataset.start);
                    (root.getRootNode().getSelection?.() ?? document.getSelection()).setBaseAndExtent(part.firstChild, a - start, part.firstChild, b - start);
                }
            }
        }
        if (reveal) revealSelection();
    }
    function selectField(f) {
        if (selected === f.id || !commit()) return;
        selected = f.id;
        refresh();
    }
    function hint() {
        const marked = cursor && cursor[0] !== cursor[1];
        addTracker.classList.toggle('has-selection', !!marked);
        addTracker.title = marked ? 'Make the selection a tracker' : 'Tap to add a tracker or drag it into the note';
    }
    function readSelection() {
        if (!trackers || selected || !paint.isConnected) return;
        const selection = (root.getRootNode().getSelection?.() ?? document.getSelection());
        if (!selection.rangeCount || selection.isCollapsed) return;
        const range = selection.getRangeAt(0);
        const part = range.startContainer.parentElement;
        if (!paint.contains(part) || !part.matches('.plain')) return;
        if (range.startContainer !== range.endContainer) {
            cursor = null;
            hint();
        } else {
            const start = Number(part.dataset.start);
            cursor = [start + range.startOffset, start + range.endOffset];
            hint();
        }
        showCaret(null);
    }
    function hit(x, y) {
        const rect = paint.getBoundingClientRect();
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
        if (!view.text) return 0;
        const point = document.caretPositionFromPoint?.(x, y, { shadowRoots: [root.getRootNode()] });
        const range = !point && document.caretRangeFromPoint?.(x, y);
        const node = point?.offsetNode ?? range?.startContainer;
        const part = node?.parentElement;
        if (part?.matches('.plain') && paint.contains(part)) {
            return Number(part.dataset.start) + (point?.offset ?? range.startOffset);
        }
        // A drop on another field snaps to its nearer edge.
        const token = root.getRootNode().elementFromPoint(x, y)?.closest('[data-id]');
        if (token && paint.contains(token)) {
            const r = view.ranges.find(r => r.field.id === token.dataset.id);
            const box = token.getBoundingClientRect();
            if (r) return x < box.left + box.width / 2 ? r.start : r.end;
        }
        if (y > paint.querySelector('.plain:last-of-type').getBoundingClientRect().bottom) return view.text.length;
        return null;
    }
    function showCaret(at) {
        paint.querySelector('.pin')?.remove();
        if (at === null) return;
        const part = [...paint.querySelectorAll('.plain')].find(p =>
            at >= Number(p.dataset.start) && at <= Number(p.dataset.start) + p.textContent.length);
        if (!part) return;
        const range = document.createRange();
        range.setStart(part.firstChild ?? part, at - Number(part.dataset.start));
        range.collapse(true);
        const pos = range.getBoundingClientRect();
        const rect = paint.getBoundingClientRect();
        const pin = el('i', 'pin');
        const point = pos.height ? pos : part.getBoundingClientRect();
        pin.style.left = point.left - rect.left + 'px';
        pin.style.top = point.top - rect.top + 'px';
        paint.append(pin);
    }
    function draggable(button, source) {
        let start, dragged, ghost, frame, x, y;
        function follow() {
            if (!button.isConnected) { ghost?.remove(); return; }
            const v = page.firstChild;
            const top = v.querySelector('.en-top').getBoundingClientRect().bottom;
            const bottom = addTracker.hidden ? v.getBoundingClientRect().bottom : addTracker.getBoundingClientRect().top;
            const direction = y < top + 32 ? -1 : y > bottom - 32 ? 1 : 0;
            const before = v.scrollTop;
            if (direction) v.scrollTop += direction * 5;
            const at = hit(x, y);
            button.classList.toggle('dragging', at !== null);
            showCaret(at);
            ghost.style.left = Math.max(60, Math.min(innerWidth - 60, x)) + 'px';
            ghost.style.top = Math.max(5, y - 52) + 'px';
            if (v.scrollTop !== before) frame = requestAnimationFrame(follow);
        }
        button.onpointerdown = e => {
            if (e.button || !e.isPrimary || !commit()) return;
            start = { x: e.clientX, y: e.clientY };
            dragged = false;
            button.setPointerCapture(e.pointerId);
        };
        button.onpointermove = e => {
            if (!start || (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 7)) return;
            if (!dragged) {
                dragged = true;
                ghost = el('span', 'field-ghost', source ? source.field.label : 'Tracker');
                panel.append(ghost);
            }
            x = e.clientX;
            y = e.clientY;
            cancelAnimationFrame(frame);
            follow();
        };
        button.onpointerup = button.onpointercancel = button.onlostpointercapture = e => {
            if (!start) return;
            start = null;
            if (!dragged) return;
            cancelAnimationFrame(frame);
            ghost.remove();
            button.classList.remove('dragging');
            showCaret(null);
            const at = e.type === 'pointerup' ? hit(e.clientX, e.clientY) : null;
            if (at === null) return;
            if (!source) {
                cursor = [at, at];
                return place();
            }
            const destination = span(view, at, at)?.[0];
            if (destination == null || destination >= source.from && destination <= source.to) return;
            const id = token(source.field.id);
            const offset = destination > source.to ? destination - id.length : destination;
            const rest = note.text.slice(0, source.from) + note.text.slice(source.to);
            note.text = rest.slice(0, offset) + id + rest.slice(offset);
            selected = source.field.id;
            refresh();
        };
        button.addEventListener('click', e => {
            if (dragged && e.detail) e.stopImmediatePropagation();
        }, true);
    }
    function place() {
        if (!cursor) return layer.toast('Select plain text only.');
        const [a, b] = cursor;
        const range = span(view, a, b);
        if (!range) return layer.toast('Select plain text only.');
        const value = view.text.slice(a, b);
        let label = 'Field', n = 2;
        while (taken(label)) label = 'Field ' + n++;
        const id = 'f-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
        const field = { id, label, start: value, ...newFieldSettings(newField ?? DEFAULT_NEW_FIELD) };
        note.fields.push(field);
        note.text = note.text.slice(0, range[0]) + token(id) + note.text.slice(range[1]);
        selected = id;
        refresh();
    }
    function actions(sh, apply) {
        const row = el('div', 'edit-actions');
        row.append(btn('', 'Cancel', layer.close), btn('hot', 'Save', apply));
        sh.append(row);
    }
    function promptFor(f) {
        layer.sheet(f.label + ' · Prompt', sh => {
            const prompt = el('textarea');
            prompt.value = f.prompt ?? '';
            prompt.placeholder = 'For example, record a change of outfit.';
            prompt.setAttribute('aria-label', 'Writer prompt');
            sh.append(prompt);
            actions(sh, () => { f.prompt = prompt.value; layer.close(); refresh(); });
        }, { cls: 'field-sheet', help: 'What should the writer record, and when?' });
    }
    function editor(f) {
        const box = el('span', 'chosen');
        const header = el('span', 'field-head');
        const finish = btn('collapse', ic('check'), () => {
            if (!commit()) return;
            const r = layout(note, true).ranges.find(r => r.field.id === f.id);
            selected = null;
            cursor = [r.end, r.end];
            refresh(false);
        }, 'Close field');
        const picker = el('select', 'preset-picker');
        picker.setAttribute('aria-label', 'Tracker preset');
        for (const key of Object.keys(presets)) {
            picker.append(new Option(key === 'Custom' ? '{{field: value}}' : key, key));
        }
        picker.value = entry.presets?.[f.id] ?? 'Custom';
        header.append(picker, finish);
        const syntax = el('span', 'syntax');
        const label = el('input', 'field-label');
        label.setAttribute('aria-label', 'Field label');
        label.value = f.label;
        const value = el('textarea', 'field-start');
        value.setAttribute('aria-label', 'Starting value');
        value.rows = 1;
        value.placeholder = 'Starting value';
        value.value = f.list ? f.start.join('\n') : f.start;
        syntax.append(label, ':', value);
        const error = el('span', 'field-error');
        error.setAttribute('role', 'alert');
        const row = el('span', 'field-controls');
        const type = el('select');
        type.setAttribute('aria-label', 'Value type');
        for (const name of ['Text', 'Number', 'Append', 'List']) type.append(new Option(name, name));
        type.value = typeOf(f);
        const uses = links(f.id);
        const hint = el('small');
        const update = () => {
            hint.textContent = type.value === 'List' ? 'One item per line. Commas stay inside an item.' : '';
            error.textContent = '';
        };
        picker.onchange = () => {
            const previous = entry.presets?.[f.id] ?? 'Custom';
            const next = picker.value;
            const template = presets[next];
            if (uses.length && (template.list || f.numeric && !template.numeric && next !== 'Custom')) {
                picker.value = previous;
                error.textContent = 'This preset conflicts with the links to ' + uses.join(', ') + '.';
                return;
            }
            if (next !== 'Custom' && /^(Field|Location|Gold|Inventory)( \d+)?$/.test(label.value)) {
                let name = next, i = 2;
                while (taken(name, f)) name = next + ' ' + i++;
                label.value = name;
            }
            if (next !== 'Custom') type.value = typeOf(template);
            if (!f.prompt || f.prompt === presets[previous].prompt) f.prompt = template.prompt ?? '';
            (entry.presets ??= {})[f.id] = next;
            refreshWriter();
            row.querySelector('button').textContent = f.prompt ? 'Prompt' : 'Add prompt';
            update();
        };
        type.onchange = () => {
            picker.value = 'Custom';
            (entry.presets ??= {})[f.id] = 'Custom';
            update();
        };
        label.oninput = value.oninput = update;
        update();
        row.append(type, btn('', f.prompt?.trim() ? 'Prompt' : 'Add prompt', () => {
            if (commit()) promptFor(f);
        }), btn('', uses.length ? 'Links' : 'Plain text', () => {
            if (!commit()) return;
            layer.sheet(f.label, sh => {
                if (uses.length) sh.append(el('p', 'help', 'Used by ' + uses.join(', ') + '. Remove those links before removing the field.'));
                else sh.append(btn('remove-field', 'Convert to plain text', () => {
                    note.text = note.text.replaceAll(token(f.id), () => displayValue(f.start));
                    note.fields.splice(note.fields.indexOf(f), 1);
                    selected = null;
                    cursor = [cursor[0], cursor[0]];
                    layer.close();
                    refresh();
                }));
                sh.append(btn('', 'Cancel', layer.close));
            }, { cls: 'field-sheet' });
        }));
        const options = el('details', 'writer-options');
        const summary = el('summary', '', 'Advanced');
        const example = el('pre');
        const teaching = el('small', 'teaching');
        const by = el('select');
        by.setAttribute('aria-label', 'Who can update');
        for (const [v, title] of [['', 'Both speakers'], ['user', 'User only'], ['char', 'Character only']]) by.append(new Option(title, v));
        by.value = f.by ?? '';
        by.onchange = () => { if (by.value) f.by = by.value; else delete f.by; };
        const shape = el('select');
        shape.setAttribute('aria-label', 'Write format');
        shape.append(new Option('Line', 'line'), new Option('Block', 'block'));
        shape.value = f.shape ?? 'line';
        shape.onchange = () => { f.shape = shape.value; };
        const refreshWriter = () => {
            example.textContent = sample(writer?.syntax ?? DEFAULT_SYNTAX,
                { label: label.value.trim() || 'Field', shape: shape.value }, shape.value === 'line' ? 'value' : 'first line\nsecond line');
            teaching.textContent = by.value === 'user' ? 'Only your messages update this field.' :
                writer?.teach?.on === false ? 'Teaching is off for this book. Use your preset to instruct the model.' :
                'WI Hero sends instructions while this entry is open.';
        };
        for (const control of [label, by, shape]) control.addEventListener('input', refreshWriter);
        refreshWriter();
        const who = el('label', '', 'Who can update');
        const format = el('label', '', 'Write format');
        who.append(by);
        format.append(shape);
        options.append(summary, who, format, example);
        box.append(header, syntax, hint, error, row, teaching, options);
        return box;
    }
    function commit() {
        const box = paint?.querySelector('.chosen');
        if (!trackers) return textEditor.finish();
        if (!box) return true;
        const f = field(selected);
        const name = box.querySelector('input').value.trim(), value = box.querySelector('textarea').value;
        const type = box.querySelector('.field-controls select').value;
        const numeric = type === 'Number', list = type === 'List';
        const fail = message => {
            box.querySelector('.field-error').textContent = message;
            revealSelection();
            return false;
        };
        if (!name || taken(name, f)) return fail('Choose a unique label.');
        if (numeric && value && (!value.trim() || !Number.isFinite(Number(value)))) return fail('Enter a number or leave the balance empty.');
        if (links(f.id).length && (list || f.numeric && !numeric)) return fail('Remove incompatible links before changing the type.');
        Object.assign(f, { label: name, numeric, list, append: type === 'Append',
            start: list ? value.split('\n').filter(Boolean) : value });
        ta.value = entry.content = layout(note).text;
        return true;
    }
    draw();
}
