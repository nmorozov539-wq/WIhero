import { CH, CW, NORM, SIDE_OF } from '../canvas-graph.js';
import { routeBase, routeKey } from '../../engine/route-key.js';

export const sides = ['left', 'right', 'top', 'bottom'];
// The bottom of a pack title is flush against its body. A leader leaving
// that edge starts inside the obstacle, so even the route search can fail.
export const socketEdges = rule => rule.pack ? ['left', 'right', 'top'] : sides;
export const normal = side => NORM[SIDE_OF[side]];
export const inputKey = kind => kind === 'when' ? 'gin' : 'cin';
export const outputKey = ref => ref.field ? 'fields' : 'states';
const gates = ['when','until'];

// A socket needs room for its leader and a turn. Index the upper-left
// corners of the fixed-size cards once instead of scanning the book per port.
function socketClearance(cards) {
    const gap = 24;
    const column = p => Math.floor(p.x / (CW + gap));
    const row = p => Math.floor(p.y / (CH + gap));
    const grid = new Map();
    for (const p of cards) {
        const key = column(p) + ',' + row(p);
        if (!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(p);
    }
    return card => {
        const blocked = new Set();
        const x = column(card), y = row(card);
        for (let i=x-1; i<=x+1; i++) for (let j=y-1; j<=y+1; j++) {
            for (const other of grid.get(i + ',' + j) ?? []) {
                const dx = other.x-card.x, dy = other.y-card.y;
                if (Math.abs(dx) < CW && Math.abs(dy) >= CH && Math.abs(dy) <= CH+gap)
                    blocked.add(dy < 0 ? 'top' : 'bottom');
                if (Math.abs(dy) < CH && Math.abs(dx) >= CW && Math.abs(dx) <= CW+gap)
                    blocked.add(dx < 0 ? 'left' : 'right');
            }
        }
        return blocked;
    };
}

// One group per side for the state dots and diamonds. The two input sockets
// can share a side. Prefer facing the connected cards unless pinned by hand.
export function socketSides(ids, rules, pos, aliases = []) {
    const clearance = socketClearance([...ids.map(pos), ...aliases]);
    const partners = new Map(ids.map(id => [id, { states:[], fields:[], gin:[], cin:[] }]));
    for (const id of ids) for (const kind of gates) {
        for (const ref of rules[id][kind]?.flat() ?? []) {
            partners.get(id)[inputKey(kind)].push(pos(ref.id));
            partners.get(ref.id)[outputKey(ref)].push(pos(id));
        }
    }
    for (const [id, groups] of partners) {
        const card = pos(id);
        const manual = card.sides ?? {};
        const blocked = clearance(card);
        const result = {};
        const used = new Set();
        const keys = ['gin','cin','states','fields'].filter(k => groups[k].length || k === 'states' || (k === 'fields' && rules[id].fields?.length));
        keys.sort((a,b) => Number(!!manual[b]) - Number(!!manual[a]) || Number(!!groups[b].length) - Number(!!groups[a].length));
        for (const k of keys) {
            const targets = groups[k];
            const horizontal = k === 'fields' ? 'bottom' : k === 'states' ? 'right' : 'left';
            const score = side => {
                if (manual[k] === side) return 10000;
                const [x,y] = normal(side);
                let value = side === horizontal ? .15 : 0;
                if (blocked.has(side)) value -= 2 * targets.length + 1;
                for (const t of targets) {
                    const dx = (t.x-card.x)/CW, dy = (t.y-card.y)/CH;
                    value += (dx*x+dy*y) / (Math.hypot(dx,dy) || 1);
                }
                return value;
            };
            const input = k === 'gin' || k === 'cin';
            const available = socketEdges(rules[id]).filter(side => !used.has(side) || (input && (result.gin === side || result.cin === side)));
            result[k] = available.sort((a,b) => score(b)-score(a))[0];
            used.add(result[k]);
        }
        card.ports = result;
    }
}

export function endpoint(id, pin, side) {
    return { ...pin, card:'id:' + id, n:normal(side) };
}

const offset = (p, distance, across = 0) => ({
    ...p, x:p.x + p.n[0]*distance - p.n[1]*across, y:p.y + p.n[1]*distance + p.n[0]*across,
});

// The AND and OR badges own their short connecting paths too. Route those
// through the same obstacles as the selectable branches.
export function routeGates(ids, rules, pos, view, origin, badge) {
    const wires = [];
    const counts = new Map();
    const badges = [];
    const obstacles = [...view.R.values(), ...view.aliasObstacles];
    function join(id, kind, port, alt, distance, across) {
        const free = p => ![...obstacles, ...badges].some(r =>
            (!r.pack || !r.members.includes(port.card)) &&
            p.x + 18 > r.x && p.x - 18 < r.x+r.w && p.y + 10 > r.y && p.y - 10 < r.y+r.h);
        let point = offset(port, distance, across);
        for (let i=1; !free(point) && i<=16; i++) {
            point = offset(port, distance + Math.floor((i-1)/4)*18, across + (i%2 ? 1 : -1)*(i%4 < 2 ? 30 : 60));
        }
        badges.push({ x:point.x-16, y:point.y-9, w:32, h:18 });
        badge(point, kind, alt);
        wires.push({ id:'join|' + id + '|' + kind + '|' + badges.length, kind,
            from:{...point, n:port.n.map(v => -v)}, to:port, head:distance === 36 });
        return point;
    }
    for (const id of ids) for (const kind of gates) {
        const groups = rules[id][kind];
        const refs = groups?.flat();
        if (!refs?.length) continue;
        const port = view.P.get('id:'+id).get(inputKey(kind));
        const inlet = { x:port.x, y:port.y, n:port.n, card:'id:'+id };
        const target = refs.length === 1 ? inlet : join(id,kind,inlet,groups.length>1,36,0);
        let slot = 0;
        const multi = groups.filter(g => g.length > 1);
        for (const group of groups) {
            const to = groups.length > 1 && group.length > 1 ?
                join(id,kind,target,false,60,(multi.indexOf(group)-(multi.length-1)/2)*84) : target;
            for (const ref of group) {
                const from = origin(ref);
                // Keep shapes with their source socket after unrelated rows move.
                const base = routeBase(ref.id, ref, id, kind);
                const count = counts.get(base) ?? 0;
                counts.set(base,count+1);
                const key = routeKey(ref.id, ref, id, kind, count);
                wires.push({id:key, kind, from, to, slot:slot++, head:refs.length===1, shape:pos(ref.id).routes?.[key]});
            }
        }
    }
    return wires;
}

export function drawRoutes(world, view, wires, router, tones) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'lk routed');
    svg.setAttribute('width', 1);
    svg.setAttribute('height', 1);
    const lines = new Map();
    router.setObstacles([...view.R].map(([id,r]) => ({...r,id})).concat(view.aliasObstacles));
    router.layout(wires);
    view.queue = wires.map(def => ({def}));
    for (const { id, from, to, kind, slot, head } of wires) {
        const color = tones[kind];
        const group = document.createElementNS(svg.namespaceURI, 'g');
        group.dataset.of = [...new Set([from.card,to.card])].join(' ');
        const angle = Math.atan2(-to.n[1],-to.n[0])*180/Math.PI;
        group.innerHTML = '<path class="ln" stroke="'+color+'"/>' +
            (head ? '<path class="head" style="fill:'+color+'" transform="translate('+to.x+' '+to.y+') rotate('+angle+')" d="M-5 0l-8 -4v8Z"/>' : '');
        const line = group.firstChild;
        line.dataset.lid = id;
        const paths = [line];
        if (slot !== undefined) {
            const hit = document.createElementNS(svg.namespaceURI, 'path');
            hit.classList.add('lhit');
            hit.dataset.lid = id;
            hit.dataset.link = view.links.push({ kind:kind==='when'?'open':'close', from:from.card, to:to.card, id, key:id, slot }) - 1;
            group.append(hit);
            paths.push(hit);
        }
        lines.set(id, paths);
        svg.append(group);
    }
    view.relink = changed => {
        for (const id of changed) for (const path of lines.get(id) ?? []) path.setAttribute('d',router.path(id).d);
    };
    view.relink(lines.keys());
    world.prepend(svg);
}
