import { CW, CH, G, snap } from '../canvas-graph.js';

export const cardBox = p => ({ x: p.x, y: p.y, w: CW, h: CH });
export const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const shift = (p, dx, dy) => ({ ...p, x: p.x + dx, y: p.y + dy });
// Keep small batches in reading order. Wrap larger drawer selections into columns.
export function batchOffset(i, count) {
    const rows = Math.max(3, Math.ceil(Math.sqrt(count * 2)));
    return { x: Math.floor(i / rows) * (CW + 24), y: (i % rows) * (CH + 24) };
}

export function envelope(boxes) {
    const x = Math.min(...boxes.map(p => p.x)), y = Math.min(...boxes.map(p => p.y));
    return { x, y, w: Math.max(...boxes.map(p => p.x + p.w)) - x, h: Math.max(...boxes.map(p => p.y + p.h)) - y };
}

export function wrap(boxes) {
    const r = envelope(boxes);
    return { x: r.x - 24, y: r.y - 84, w: r.w + 48, h: r.h + 108 };
}

// Search on the same lattice as the drag. Test the requested position first,
// including an exact edge contact with a card from an older layout.
export function nearby(start, free, radius = 80) {
    if (free(start)) return start;
    for (let i = 1; i <= radius; i++) {
        for (let j = 0; j <= i; j++) {
            for (const sign of j ? [1,-1] : [1]) {
                const k = j * sign;
                for (const [x,y] of [[k,i],[k,-i],[i,k],[-i,k]]) {
                    const p = shift(start, x * G, y * G);
                    if (free(p)) return p;
                }
            }
        }
    }
}

// A batch moves as a rigid unit. Grow around a group, but prefer a free hole
// before extending an established pack for a single new member.
export function fitPack(frame, batch, others, blocked) {
    const group = envelope(batch);
    const start = { x: Math.max(group.x, frame.x + 24), y: Math.max(group.y, frame.y + 84) };
    const plan = p => {
        if (p.x < frame.x + 24 || p.y < frame.y + 84) return;
        const dx = p.x - group.x, dy = p.y - group.y;
        for (const b of batch) {
            const moved = shift(b, dx, dy);
            if (others.some(o => overlaps(moved, o))) return;
        }
        const w = Math.max(frame.w, p.x - frame.x + group.w + 24);
        const h = Math.max(frame.h, p.y - frame.y + group.h + 24);
        if (blocked({ ...frame, w, h })) return;
        return { dx, dy, w, h };
    };
    if (batch.length === 1 && others.length >= 3) {
        const free = nearby(start, p => p.x + CW + 24 <= frame.x + frame.w &&
            p.y + CH + 24 <= frame.y + frame.h && plan(p), Math.min(32, Math.ceil(Math.max(frame.w, frame.h) / G)));
        if (free) return plan(free);
        // In a large, sparse pack, check other rows without walking every grid intersection.
        for (let y = frame.y + 84; y + CH + 24 <= frame.y + frame.h; y += CH) {
            for (let x = frame.x + 24; x + CW + 24 <= frame.x + frame.w; x += CW) {
                const result = plan({ x, y });
                if (result) return result;
            }
        }
        // Full packs expand across the shorter dimension when possible.
        const right = { x: snap(frame.x + frame.w), y: frame.y + 84 };
        const down = { x: frame.x + 24, y: snap(frame.y + frame.h) };
        const options = frame.w < frame.h ? [right, down] : [down, right];
        for (const option of options) {
            const result = plan(option);
            if (result) return result;
        }
    }
    const p = nearby(start, plan);
    return p && plan(p);
}
