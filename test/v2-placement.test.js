import test from 'node:test';
import assert from 'node:assert/strict';
import { batchOffset, cardBox, fitPack, nearby, overlaps, wrap } from '../src/ui/v2/placement.js';

const box = (x,y) => cardBox({x,y});
const clear = () => false;

test('cards touch vertically and horizontally, including inside a pack', () => {
    const a = box(24,84);
    assert.ok(!overlaps(a,box(24,144)));
    assert.ok(!overlaps(a,box(192,84)));
    assert.ok(overlaps(a,box(24,143)));
    assert.equal(nearby(box(24,132), p => !overlaps(p,a)).y,144);
    assert.deepEqual(fitPack(wrap([a]),[box(24,144)],[a],clear), { dx:0, dy:0, w:216, h:228 });
});

test('one group wraps without changing its arrangement, and a blocked frame refuses the entire drop', () => {
    const frame = {x:0,y:0,w:216,h:144};
    const cards = [box(-168,0), box(24,84)];
    const group = fitPack(frame,cards,[],clear);
    assert.deepEqual(group,{dx:192,dy:84,w:408,h:252});
    assert.equal(fitPack(frame,cards,[],r => r.w > 216),undefined);
});

test('larger packs fill unused slots and expand across the shorter side', () => {
    const column = [box(24,84),box(24,144),box(24,204)];
    const frame = wrap(column);
    const added = fitPack(frame,[box(24,84)],column,clear);
    assert.ok(added.w > frame.w);
    assert.equal(added.h,frame.h);
    const next = fitPack({...frame,w:added.w},[box(24,84)],[...column, box(24+added.dx,84+added.dy)],clear);
    assert.equal(next.w,added.w);
    assert.equal(next.h,added.h);
    const batch = Array.from({length:20},(_,i) => cardBox(batchOffset(i,20)));
    assert.ok(batch[19].x > 0);
    assert.ok(batch.every((a,i) => batch.slice(i+1).every(b => !overlaps(a,b))));
});
