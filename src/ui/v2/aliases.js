import { aliasEntry } from '../../engine/aliases.js';
import { LOGIC, strategyOf, STRATEGY_NAME } from '../data.js';
import { CW, CH } from '../canvas-graph.js';
import { cardBox, fitPack } from './placement.js';

export function aliasStrategy(rule, alias) {
    return strategyOf(aliasEntry(rule.entry, alias));
}

// Slot offsets belong to the pack so moving it carries its aliases. An older
// import can contain several aliases from one source in the same pack.
export function packAliases(rules, pack) {
    const result = [];
    for (const [id, r] of Object.entries(rules)) {
        let n = 0;
        r.aliases?.forEach((alias, index) => {
            if (alias.pack === pack) result.push({ id, index, alias, slot:id + '|' + n++ });
        });
    }
    return result;
}

export function aliasBoxes(rules, pack, pos, frame) {
    const slots = pos(pack).aliasSlots;
    if (!slots) return [];
    return packAliases(rules, pack).flatMap(a => {
        const p = slots[a.slot];
        return p ? [{ ...a, ...cardBox({ x:frame.x + p.x, y:frame.y + p.y }) }] : [];
    });
}

// Allocate only on import or an alias edit. Keep existing aliases in place
// when another member leaves. A rejected edit restores the old card snapshot.
export function arrangeAliases(rules, pack, pos, blocked, drop) {
    const card = pos(pack);
    const frame = rules[pack].frame;
    const left = card.x - (frame.w - CW) / 2;
    const slots = {};
    const others = Object.keys(rules).filter(k => rules[k].parent === pack).map(k => cardBox(pos(k)));
    const list = packAliases(rules, pack);
    // Reserve old positions before a newly added alias can occupy them.
    list.sort((a,b) => Number(!!card.aliasSlots?.[b.slot]) - Number(!!card.aliasSlots?.[a.slot]));
    for (const { slot } of list) {
        const old = card.aliasSlots?.[slot];
        const point = old ? { x:left + old.x, y:card.y + old.y } : drop ?? { x:left + 24, y:card.y + 84 };
        const box = { x:left, y:card.y, w:frame.w, h:frame.h };
        const plan = fitPack(box, [cardBox(point)], others, blocked);
        if (!plan) return false;
        const x = point.x + plan.dx, y = point.y + plan.dy;
        slots[slot] = { x:x-left, y:y-card.y };
        others.push({x,y,w:CW,h:CH});
        frame.w = plan.w;
        frame.h = plan.h;
        card.x = left + (frame.w-CW)/2;
    }
    if (list.length) card.aliasSlots = slots;
    else delete card.aliasSlots;
    return true;
}

export function aliasForm(sheet, rule, original, index) {
    const find = id => sheet.querySelector('#alias-' + id);
    const input = (id, value) => { find(id).value = value; };
    const mode = find('mode');
    mode.add(new Option('Inherit · ' + STRATEGY_NAME[strategyOf(rule.entry)], 'inherit'));
    for (const key of ['keys','perm','vec']) mode.add(new Option(STRATEGY_NAME[key], key));
    mode.value = original.permanent ? 'perm' : original.vectorized ? 'vec' : original.keys ? 'keys' : 'inherit';
    input('priority', original.priority ?? 100);
    input('keys', (original.keys ?? rule.entry.keys).join('\n'));
    input('secondary', (original.secondary ?? rule.entry.keysecondary ?? []).join('\n'));
    for (const [value,name] of LOGIC) find('logic').add(new Option(name,value));
    input('logic', original.selectiveLogic ?? rule.entry.selectiveLogic ?? 0);
    input('probability', original.probability ?? '');
    find('probability').placeholder = 'Inherit · ' + (rule.entry.useProbability === false ? 'Off' : (rule.entry.probability ?? 100) + '%');
    const sync = () => {
        mode.parentElement.dataset.strategy = mode.value === 'inherit' ? strategyOf(rule.entry) : mode.value;
        find('keywords').hidden = !['keys','vec'].includes(mode.value);
        find('tie').hidden = !rule.aliases?.some((a,i) => i !== index && (a.priority ?? 100) === Number(find('priority').value));
    };
    find('priority').oninput = mode.onchange = sync;
    sync();
    const lines = id => find(id).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    return () => {
        const a = {pack:original.pack, priority:find('priority').valueAsNumber};
        if (!Number.isSafeInteger(a.priority)) throw Error('Enter a whole number for priority.');
        if (original.when) Object.assign(a,{when:original.when, ...(original.live === undefined ? {} : {live:original.live})});
        if (mode.value === 'perm') a.permanent = true;
        if (!find('keywords').hidden) {
            if (mode.value === 'vec') a.vectorized = true;
            a.keys = lines('keys');
            a.secondary = lines('secondary');
            a.selectiveLogic = Number(find('logic').value);
        }
        const probability = find('probability');
        if (!probability.validity.valid) throw Error('Use a probability from 0 to 100 or leave it empty to inherit.');
        if (probability.value !== '') a.probability = probability.valueAsNumber;
        return a;
    };
}

export const aliasControls = `
<label class="alias-mode">Activation strategy<select id="alias-mode"></select></label>
<div id="alias-keywords">
    <label>Keywords · one per line<textarea id="alias-keys" rows="2"></textarea></label>
    <label>Secondary keywords<select id="alias-logic"></select></label>
    <textarea aria-label="Secondary keywords" id="alias-secondary" rows="2"></textarea>
</div>
<div class="alias-numbers">
    <label>Priority<input type="number" step="1" id="alias-priority" required></label>
    <label>Probability (%)<input type="number" min="0" max="100" step="1" id="alias-probability"></label>
</div>
<small>Highest priority wins when packs overlap.</small>
<p id="alias-tie">Same priority as another alias. The first in the original’s list wins a tie.</p>
<div class="notice" role="alert"></div>`;
