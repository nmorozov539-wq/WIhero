// Gates belong to the receiving object. Canvas IDs for greeting cards are local
// to the view, so the caller resolves them against its character catalogue.
import { rawConfig } from '../engine/model.js';
import { writeConfig } from '../book.js';

function receiver(entry, kind) {
    const config = rawConfig(entry);
    if (!['when', 'until'].includes(kind)) throw Error('Unknown gate');
    if (!config?.logic || config.logic.manifest || Object.keys(config).some(k => k !== 'logic' && k !== 'id')) {
        throw Error('Expected a V2 gate owner');
    }
    return config;
}

export function readV2Gate(entry, kind, greetingId) {
    const { logic } = receiver(entry, kind);
    const raw = logic[kind];
    if (raw === undefined) return [];
    const rows = Array.isArray(raw[0]) ? raw : [raw];
    return rows.map((row, i) => row.map(item => {
        const live = kind === 'when' && (Array.isArray(logic.live) ? logic.live[i] : !!logic.live);
        if ('moment' in item) return { id: item.moment, state: 'happened', live };
        if ('greeting' in item) return { id: greetingId({ ...item }), state: 'started', live };
        return { ...item, live };
    }));
}

export function gateItems(rows, greetingRef) {
    return rows.map(row => {
        if (!row.length) throw Error('Empty condition group');
        return row.map(({ live, fresh, ...ref }) => {
            if (ref.state === 'happened') return { moment: ref.id };
            if (ref.state !== 'started') return ref;
            const opening = greetingRef(ref.id);
            if (!opening?.char || !Number.isInteger(opening.greeting) || opening.greeting < 0) throw Error('Missing greeting reference');
            return { ...opening };
        });
    });
}

// Edit the caller's draft only. The book editor still owns validation, undo
// and persistence. Preserve the native flat form to keep gate memory stable.
export function writeV2Gate(data, uid, kind, rows, greetingRef) {
    const config = receiver(data.entries[uid], kind);
    const logic = { ...config.logic };
    const items = gateItems(rows, greetingRef);
    if (kind === 'until' && items.some(row => row.some(ref => 'greeting' in ref))) throw Error('Greetings can only open');
    if (kind === 'when') {
        const flags = rows.map(row => !!row[0].live);
        if (rows.some((row, i) => row.some(ref => !!ref.live !== flags[i]))) throw Error('Mixed memory within an AND group');
        if (flags.includes(true)) logic.live = flags.includes(false) ? flags : true;
        else delete logic.live;
    }
    if (!items.length) delete logic[kind];
    else logic[kind] = items.length === 1 && !Array.isArray(logic[kind]?.[0]) ? items[0] : items;
    writeConfig(data, uid, { ...config, logic });
}
