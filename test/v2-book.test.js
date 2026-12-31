import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readGraph, stageGraph, catalogue } from '../src/ui/v2/book.js';
import { convertWorldInfoToCharacterBook } from './fixtures/card-book.js';

const search = () => JSON.parse(readFileSync(new URL('../examples/WIHero-Search-V2.json', import.meta.url)));
test('source edits update only the receiving gate, mirror card metadata and preserve unmatched openings', () => {
    const data = search();
    const missing = { char:'Absent.png', greeting:2, fp:'old' };
    data.entries[2].extensions.wihero.logic.when.push(missing);
    data.originalData = convertWorldInfoToCharacterBook('Search', data.entries);
    data.originalData.entries[2].extensions.other = { keep:true };
    const { rules } = readGraph(data, []);
    const next = structuredClone(rules);
    assert.ok(next.opening1.opening.missing);
    assert.deepEqual(stageGraph(data,rules,next), data);
    next.search.when[0][0] = { id:'begin', state:'closed' };
    const edited = stageGraph(data,rules,next);
    const expected = structuredClone(data);
    for (const entries of [expected.entries,expected.originalData.entries]) {
        entries[2].extensions.wihero.logic.when[0] = {id:'begin',state:'closed'};
        entries[0].extensions.wihero.logic.manifest.version = 1;
    }
    assert.deepEqual(edited,expected);
    const after = structuredClone(next);
    after.opening1.opening = catalogue([{name:'Riv',avatar:'R.png',first_mes:'Hi'}])[0];
    const repaired = stageGraph(edited,next,after);
    assert.deepEqual(repaired.entries[2].extensions.wihero.logic.when[1], after.opening1.opening.ref);
});

test('only connected native entries opt in, including on an imported card', () => {
    const data = { entries: [0,1,2,3].map(uid => ({uid,content:'plain',comment:'note '+uid, key:[]})) };
    data.entries[3].extensions = {wihero:{id:'legacy',once:true}};
    data.originalData = convertWorldInfoToCharacterBook('Book',data.entries);
    const {rules} = readGraph(data,[]);
    const next = structuredClone(rules);
    next['native1-1'].when = [[{id:'native0-1',state:'open'}]];
    next['native1-1'].entry.text = 'updated';
    const result = stageGraph(data,rules,next);
    assert.deepEqual(result.entries[0].extensions.wihero, { id:'native0-1',logic:{} });
    assert.equal(result.originalData.entries[1].content,'updated');
    assert.deepEqual(result.originalData.entries[1].extensions.wihero,result.entries[1].extensions.wihero);
    assert.deepEqual(result.entries[2],data.entries[2]);
    assert.deepEqual(result.entries[3],data.entries[3]);
    assert.equal(result.entries[4].disable,true);
    assert.deepEqual(data.entries[1].content,'plain');
});

test('a same-length greeting edit leaves the stored condition intact until the author repairs it', () => {
    const data = search();
    const library = text => catalogue([{ name: 'Riv', avatar: 'R.png', first_mes: text }]);
    const [opening] = library('Hello');
    data.entries[2].extensions.wihero.logic.when = [[opening.ref], [{moment:'begin'}]];
    const {rules} = readGraph(data, library('Hallo'));
    assert.equal(rules.opening1.opening.missing, true);
    const next = structuredClone(rules);
    next.search.delay = 2;
    const saved = stageGraph(data, rules, next);
    assert.deepEqual(saved.entries[2].extensions.wihero.logic.when, [[opening.ref], [{moment:'begin'}]]);
    assert.equal(readGraph(saved, library('Hello')).rules.opening1.opening.missing, false);
});

test('native controls, functional switches and tracker edits survive reopening and card export', () => {
    const data = search();
    data.originalData = convertWorldInfoToCharacterBook('Search', data.entries);
    const {rules} = readGraph(data, []);
    const next = structuredClone(rules);
    next.report.entry.delay = 8;
    next.report.delay = 2;
    next.report.entry.scanDepth = 5;
    next.report.fields[0].label = 'Status';
    next.begin.off = true;
    next.begin.by = 'char';
    next.begin.entry.keys = ['begin the search'];
    const saved = stageGraph(data, rules, next);
    const original = saved.originalData.entries;
    assert.equal(original[3].extensions.scan_depth, 5);
    assert.equal(original[3].extensions.delay, 8);
    assert.equal(original[3].extensions.wihero.logic.delay, 2);
    assert.deepEqual(original[3].extensions.wihero.logic.fields[0].teachWhen, rules.report.fields[0].teachWhen);
    assert.deepEqual(saved.entries[4], data.entries[4]);
    assert.deepEqual(saved.entries[6], data.entries[6]);
    assert.equal(original[1].enabled, false);
    assert.equal(original[1].extensions.wihero.logic.enabled, false);
    assert.deepEqual(original[1].keys, ['begin the search']);
    const reopened = readGraph(saved, []).rules;
    assert.equal(reopened.begin.off, true);
    assert.equal(reopened.report.fields[0].id, reopened.success.when[0][0].field);
});

test('fresh lore stays in the drawer, saved positions and connected cards survive', () => {
    const data = { entries: [0,1,2,3].map(uid => ({uid,content:'plain',comment:'note '+uid, key:[]})) };
    assert.deepEqual(readGraph(data, []).cards, {});
    data.entries[0].extensions = {wihero:{id:'a', logic:{}}};
    data.entries[1].extensions = {wihero:{id:'b', logic:{when:[{id:'a',state:'open'}]}}};
    const layout = {cards:{'id:native2-1':{x:312,y:120,placed:true}}};
    const {cards} = readGraph(data, [], layout);
    assert.deepEqual(Object.keys(cards).sort(), ['id:a','id:b','id:native2-1']);
    assert.deepEqual(cards['id:native2-1'], layout.cards['id:native2-1']);
    assert.deepEqual(readGraph(data, [], {cards}).cards, cards);
});

test('removing the first greeting leaves the second at its saved spot after reopening', () => {
    const catalogueItems = catalogue([{name:'Riv',avatar:'R.png',first_mes:'Hello',data:{alternate_greetings:['Hi']}}]);
    const ref = catalogueItems[1].ref;
    const layout = {manual:true,openings:[ref],openingIds:['opening2'],cards:{'id:opening2':{x:240,y:120,placed:true}}};
    const {rules,cards} = readGraph({entries:{}}, catalogueItems, layout);
    assert.deepEqual(rules.opening2.opening.ref,ref);
    assert.deepEqual(cards,layout.cards);
});

test('alias settings round trip on the original and its embedded card, with no copied lore', () => {
    const data = search();
    data.originalData = convertWorldInfoToCharacterBook('Search',data.entries);
    const {rules} = readGraph(data,[]);
    const next = structuredClone(rules);
    next.anouk.aliases = [{pack:'search',priority:230,keys:['invite'],secondary:['ticket'],probability:70}];
    const draft = stageGraph(data,rules,next);
    for (const entries of [draft.entries,draft.originalData.entries]) {
        assert.deepEqual(entries[4].extensions.wihero.logic.aliases,next.anouk.aliases);
        assert.equal(entries[4].content,data.entries[4].content);
    }
    const saved = readGraph(draft,[]).rules;
    const removed = structuredClone(saved);
    delete removed.anouk.aliases;
    assert.equal(stageGraph(draft,saved,removed).entries[4].extensions.wihero.logic.aliases,undefined);
});
