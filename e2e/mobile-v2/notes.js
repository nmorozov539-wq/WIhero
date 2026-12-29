import { btn, el } from '../../src/ui/dom.js';
import { edith, layout } from './fields.js';
import { openNote } from './note.js';

const sample = edith();
const notes = {
    Edith: { ...sample, entry: { keys: ['Edith'], text: layout(sample).text } },
    Anya: { entry: { keys: ['Anya'], text: 'Anya is wearing a blue dress. She has 120 gold.' } },
    'Blank note': { entry: { keys: [], text: '' } },
};
function list() {
    const box = document.querySelector('#notes');
    box.replaceChildren(el('h1', '', 'Old Mill Road'));
    for (const [name, note] of Object.entries(notes)) {
        const b = btn('', name, () => edit(name));
        b.append(el('small', '', note.entry.text || 'Empty'));
        box.append(b);
    }
}
function edit(name) {
    openNote(document.querySelector('main'), notes[name], {
        name, trackers: true, cancel: list, done(note) { notes[name] = note; list(); },
        reserved: Object.values(notes).filter(n => n !== notes[name]).flatMap(n => n.fields?.map(f => f.label) ?? []),
    });
}
list();
edit('Edith');
