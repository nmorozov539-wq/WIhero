import test from 'node:test';
import assert from 'node:assert/strict';
import { socketSides } from '../src/ui/v2/wires.js';

test('a tracker wired back to its pack avoids the member above it and the alias on its right', () => {
    const rules = {
        pack:{pack:true,until:[[{id:'tracker',field:'state'}]]},
        event:{parent:'pack'}, tracker:{parent:'pack',fields:[{id:'state'}]},
        after:{when:[[{id:'pack',state:'closed'}]]},
    };
    const cards = {
        pack:{x:420,y:420,sides:{states:'bottom'}},
        event:{x:444,y:516}, tracker:{x:444,y:588}, after:{x:372,y:1068},
    };
    const draw = () => socketSides(Object.keys(rules),rules,id => cards[id],[{x:636,y:588}]);
    draw();
    assert.notEqual(cards.pack.ports.states,'bottom');
    assert.equal(cards.tracker.ports.fields,'left');
    cards.tracker.sides = {fields:'bottom'};
    draw();
    assert.equal(cards.tracker.ports.fields,'bottom');
});
