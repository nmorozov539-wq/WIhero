import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildModel } from '../src/engine/model.js';
import { keepAtLoad, stateForScan } from '../src/engine/turn.js';
import { readBookManifest } from '../src/book.js';
import { buildSharedLayout, localLayoutOf, promotionPlan } from '../src/ui/v2/layout.js';
import { readGraph, stageGraph } from '../src/ui/v2/book.js';
import { convertCharacterBook, convertWorldInfoToCharacterBook } from './fixtures/card-book.js';

const presentation = JSON.parse(readFileSync(new URL('../docs/design/manifest/presentation.json',import.meta.url)));
const entry = (uid, id, logic, extra = {}) => ({
    uid, key:[], keysecondary:[], content:'', comment:id, disable:!!(logic.pack || logic.moment || Object.hasOwn(logic,'manifest')),
    extensions:{wihero:{id,logic}, other:{keep:true}}, ...extra,
});
function fixture(manifest) {
    const {opening} = presentation.layout.cards.opening1;
    return {entries:{
        4:entry(4,'pack1',{pack:true,when:[opening],until:[[{moment:'moment1'}],[{id:'entry1',field:'status',value:'done'}]]}),
        8:entry(8,'entry1',{parent:'pack1',fields:[{id:'status',label:'Status',start:'Active'}]}),
        17:entry(17,'moment1',{parent:'pack1',moment:true,by:'user'},{key:['end show']}),
        23:entry(23,'configuration',{manifest}),
    }};
}
const inBook = (data, world) => Object.values(data.entries).map(e => ({...e,world}));

test('a shared layout travels by Hero ID through an embedded card with new native IDs', () => {
    const original = fixture(presentation);
    const card = convertWorldInfoToCharacterBook('Presentation', original.entries);
    for (const e of card.entries) e.id += 50;
    const imported = convertCharacterBook(card);
    const before = structuredClone(imported);
    const {opening} = presentation.layout.cards.opening1;
    const {cards,rules} = readGraph(imported,[{ref:opening,label:'Main',text:'Hi'}],undefined,readBookManifest(imported).layout);
    assert.deepEqual(imported,before);
    assert.equal(rules.entry1.uid,58);
    assert.equal(rules.configuration,undefined);
    assert.equal(rules.pack1.frame.w,360);
    assert.equal(cards['id:entry1'].x,408);
    assert.equal(cards['id:entry1'].sides.fields,'right');
    assert.deepEqual(cards['id:entry1'].routes['entry1|field:status|pack1|until|0'].dots,[{u:0.5,v:1.5}]);
    assert.deepEqual(buildSharedLayout(rules,cards),presentation.layout);
    const model = buildModel(inBook(imported,'Renamed'),{activeAvatar:opening.char,greetingFp:()=>opening.fp});
    const options = {greeting:'@'+opening.char+':0'};
    for (const [mes,want] of [['','open'],['end show','closed'],['[Status: done]','closed']]) {
        const state = stateForScan(mes ? [{mes,is_user:true}] : [],model,options);
        assert.equal(state.logic['Renamed/pack1'].status,want);
    }
    assert.deepEqual(imported,before);
});

test('legacy tracker settings upgrade only on edit and preserve the embedded record', () => {
    for (const [legacy,teach] of [[{},true],[{teach:{}},false],[{teach:{on:false},syntax:{line:'{label}={value}'}},false]]) {
        const data = fixture(legacy);
        data.originalData = convertWorldInfoToCharacterBook('Show',data.entries);
        const before = structuredClone(data);
        const {rules} = readGraph(data,[]);
        assert.deepEqual(stageGraph(data,rules,rules),before);
        const next = structuredClone(rules);
        next.entry1.delay = 2;
        const saved = stageGraph(data,rules,next);
        const row = saved.entries[23];
        assert.equal(row.extensions.wihero.logic.manifest.version,1);
        assert.deepEqual(saved.originalData.entries.find(e => e.id===23).extensions.wihero,row.extensions.wihero);
        assert.deepEqual(row.extensions.other,{keep:true});
        const writer = buildModel(inBook(saved,'Show')).writers.get('Show');
        assert.equal(writer.teach.on,teach);
        if (legacy.syntax) assert.equal(writer.syntax.line,legacy.syntax.line);
        assert.deepEqual(data,before);
    }
});

test('a malformed or future manifest cannot leak into native lore or affect another book', () => {
    for (const bad of [false,null,{version:{toString:0}},{version:0},{version:2},{version:1,unknown:true},{version:1,teach:{on:false}}]) {
        const data = fixture(bad);
        Object.assign(data.entries[23],{constant:true,disable:false,content:'Keep this setup note'});
        const entries = [...inBook(data,'Bad'), ...inBook(fixture({version:1}),'Good')];
        entries.push({uid:99,world:'Bad',constant:true,content:'plain'});
        const model = buildModel(entries);
        const state = stateForScan([],model);
        assert.equal(keepAtLoad(entries.find(e => e.world==='Bad' && e.uid===23),model,state,[]),false);
        assert.equal(keepAtLoad(entries.at(-1),model,state,[]),true);
        assert.equal(model.writers.has('Bad'),false);
        assert.equal(model.writers.has('Good'),true);
        assert.ok(model.issues.some(i=>i.book==='Bad' && !i.warning));
    }
});

test('a shared greeting keeps its layout ID and wire through a local layout save', () => {
    const data = fixture(presentation);
    const layout = structuredClone(presentation.layout);
    const {opening} = layout.cards.opening1;
    const greetings = [{ref:opening,label:'Main',text:'Hi'}];
    layout.cards.intro = layout.cards.opening1;
    delete layout.cards.opening1;
    layout.routes.unshift({from:'intro', state:'started', to:'pack1', gate:'when', occurrence:0,
        dots:[], segments:[{type:'arc'}]});
    data.entries[4].extensions.wihero.logic.when = [{fp:opening.fp, greeting:0, char:opening.char}];
    const shared = readGraph(data,greetings,null,layout);
    assert.deepEqual(buildSharedLayout(shared.rules,shared.cards),layout);
    const local = localLayoutOf(shared.rules,shared.cards);
    const reopened = readGraph(data,greetings,local);
    assert.deepEqual(buildSharedLayout(reopened.rules,reopened.cards),layout);
});

test('sharing immediately after packing a native entry keeps its saved identity and parent', () => {
    const data = fixture({version:1});
    data.entries[9] = {uid:9,comment:'Native',key:[],content:'Lore'};
    const {rules,cards} = readGraph(data,[]);
    const id = Object.keys(rules).find(k=>rules[k].uid === 9);
    const next = structuredClone(rules);
    next[id].parent = 'pack1';
    cards['id:'+id] = {x:23,y:45,placed:true};
    const edited = stageGraph(data,rules,next);
    assert.equal(edited.entries[9].extensions.wihero.id,id);
    assert.deepEqual(promotionPlan(next,cards),[]);
    assert.equal(buildSharedLayout(next,cards).cards[id].x,23);
});
