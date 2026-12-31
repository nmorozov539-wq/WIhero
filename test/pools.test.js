import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from '../src/engine/model.js';
import { advance, rereadReply, settleScan, stateForScan } from '../src/engine/turn.js';
import { drawPool, poolViews } from '../src/engine/logic.js';

const entry = (id,logic={}) => ({world:'Book',uid:id,comment:id,key:[id],disable:!!(logic.pack || logic.moment),extensions:{wihero:{id,logic}}});
const pool = (opts={}) => entry('pool',{pack:true,pool:true,...opts});
const build = (...entries) => {
    const model = buildModel(entries);
    assert.deepEqual(model.issues.filter(i=>!i.warning),[]);
    return model;
};
const user = mes => ({is_user:true,mes});
const key = 'Book/pool';
const view = (model,state) => poolViews(model,state)[0];

test('a pool owns a pack, gates decide eligibility and the last draw opens the pack even as the pool exhausts', () => {
    const m = build(pool(),entry('episode',{pack:true,aliases:[{pack:'pool'}],when:[{moment:'ready'}]}),
        entry('inside',{parent:'episode'}),entry('ready',{moment:true}),entry('end',{when:[{id:'pool',state:'closed'}]}));
    const s = stateForScan([],m);
    assert.equal(drawPool(s,m,key,[],0),false);
    const chat = [user('ready')];
    const t = stateForScan(chat,m);
    assert.equal(t.logic['Book/episode'].status,'waiting');
    assert.equal(drawPool(t,m,key,chat,0),true);
    for(const id of ['episode','inside','end']) assert.equal(t.logic['Book/'+id].status,'open');
    assert.equal(view(m,t).remaining,0);
    assert.equal(drawPool(t,m,key,chat,0),false);
});

test('repeat Moment draws without replacement, same swipe result, force native entry once and rewind',()=>{
    const m=build(pool({simultaneous:true,when:[{moment:'draw'}]}),entry('draw',{moment:true,by:'user'}),
        entry('a',{parent:'pool'}),entry('b',{parent:'pool'}));
    const chat=[user('draw')];
    const s=stateForScan(chat,m);
    const force=state=>settleScan(m,state,{activated:[],chat}).force;
    const first=force(s);
    assert.equal(first.length,1);
    assert.deepEqual(force(stateForScan(chat,m)),first);
    chat.push({mes:'ok'});
    const saved=advance(s,{fired:first},m,chat,1);
    chat[1].extra={wihero:saved};
    assert.deepEqual(force(stateForScan(chat,m)),[]);
    const later=stateForScan([...chat,user('draw')],m);
    assert.equal(view(m,later).remaining,0);
    assert.equal(force(later).length,1);
    assert.notDeepEqual(force(later),first);
    assert.equal(view(m,stateForScan(chat,m)).remaining,1);
});

test('a manual request cannot draw while a previous episode is open',()=>{
    const m=build(pool(),...['a','b'].map(id=>entry(id,{parent:'pool'})));
    const chat=[user('go')];
    const s=stateForScan(chat,m);
    assert.ok(drawPool(s,m,key,chat,0));
    assert.equal(drawPool(s,m,key,chat,0),false);
    assert.match(view(m,s).reason,/open/i);
    assert.equal(view(m,s).remaining,1);
});

test('a selected alias can open a waiting original, inactive alias does not',()=>{
    const m=build(pool(),entry('x',{when:[{moment:'later'}],aliases:[{pack:'pool',permanent:true}]}),entry('later',{moment:true}));
    const s=stateForScan([],m);
    assert.equal(s.logic['Book/x'].status,'waiting');
    assert.ok(drawPool(s,m,key,[],0));
    assert.deepEqual(s.logic['Book/x'].aliases,[0]);
    assert.equal(s.logic['Book/x'].status,'open');
});

test('a tracker held at the target value draws once and rearms on a falling edge',()=>{
    const m=build(pool({simultaneous:true,when:[{id:'state',field:'stage',value:'go'}]}),
        entry('state',{fields:[{id:'stage',label:'Stage',start:'idle'}]}),
        ...['a','b','c'].map(id=>entry(id,{pack:true,aliases:[{pack:'pool'}]})));
    const chat=[user('[Stage: go]'),user('[Stage: go]')];
    assert.equal(view(m,stateForScan(chat,m)).remaining,2);
    chat.push(user('[Stage: idle]'),user('[Stage: go]'));
    assert.equal(view(m,stateForScan(chat,m)).remaining,1);
});

test('a busy request is discarded, and the next signal draws after the active episode closes',()=>{
    const m=build(pool({when:[{moment:'go'}]}),entry('go',{moment:true}),entry('stop',{moment:true}),
        entry('a',{pack:true,aliases:[{pack:'pool'}],until:[{moment:'stop'}]}),
        entry('b',{pack:true,aliases:[{pack:'pool'}],when:[{moment:'stop'}]}));
    const chat=[user('go'),user('go'),user('stop')];
    const s=stateForScan(chat,m);
    assert.equal(view(m,s).remaining,1);
    assert.match(view(m,s).last.reason,/open/);
    assert.equal(s.logic['Book/b'].status,'waiting');
    chat.push(user('go'));
    assert.equal(stateForScan(chat,m).logic['Book/b'].status,'open');
});

test('a missed delivery cannot latch the exhausted output',()=>{
    const m=build(pool(),entry('a',{parent:'pool'}),entry('end',{when:[{id:'pool',state:'closed'}]}));
    const chat=[user('go')];
    const s=stateForScan(chat,m);
    drawPool(s,m,key,chat);
    const miss=advance(s,{fired:[]},m,[...chat,{mes:'ok'}],1);
    assert.equal(miss.logic['Book/end'].status,'waiting');
    assert.equal(view(m,miss).remaining,1);
    const hit=advance(s,{fired:['Book.a']},m,[...chat,{mes:'ok'}],1);
    assert.equal(hit.logic['Book/end'].status,'open');
});

test('editing a reply preserves a subsequent manual draw without rerolling',()=>{
    const m=build(pool(),...['a','b'].map(id=>entry(id,{parent:'pool'})));
    const chat=[user('go'),{mes:'ok'}];
    const working=stateForScan(chat.slice(0,1),m);
    const s=advance(working,{fired:[]},m,chat,1);
    drawPool(s,m,key,chat);
    chat[1].mes='edited';
    const edited=rereadReply(s,working,m,chat,1);
    assert.deepEqual(edited.logic[key].picks,s.logic[key].picks);
    assert.equal(edited.logic['Book/'+s.logic[key].picks[0].id].status,'open');
});
