import { INNER, expandHouse, furnitureSolids } from '../layout/house';

export type Spot = readonly [x: number, z: number];
const CELL = 0.1;
/** How wide a berth the middle of the cat gives to things. */
export const BERTH = 0.17;
const FLOOR = 0.3;
/** Small things on the floor that the plan of the house does not know (blender/things.py): boots and umbrella by the door, the log basket and tools by the hearth. And the seat under the stairs. */
const CLUTTER: [x0: number, z0: number, x1: number, z1: number][] = [[-2.6, -4.7, 1.5, -4.05], [-6, -1.35, -5.0, 2.1], [4.2, -4.7, 7.2, -0.35], [5.9, 0.6, 7.2, 3.6]];

/** The floor of the hall as squares one may or may not walk on, and ways across it. */
export class CatWalk {
  private readonly wide = Math.floor((INNER.x1 - INNER.x0) / CELL); private readonly deep = Math.floor((INNER.z1 - INNER.z0) / CELL);
  private readonly shut = new Uint8Array(this.wide * this.deep);
  private readonly blocks: { x: number; z: number; w: number; d: number; c: number; s: number }[] = [];

  constructor() {
    const { solids, furniture } = expandHouse();
    for (const o of [...solids, ...furniture.flatMap(furnitureSolids)]) {
      if (o.kind === 'slab' || o.center[1] + o.size[1] / 2 < FLOOR + 0.03 || o.center[1] - o.size[1] / 2 > FLOOR + 0.45) continue;
      this.blocks.push({ x: o.center[0], z: o.center[2], w: o.size[0] / 2, d: o.size[2] / 2, c: Math.cos(o.rotY), s: Math.sin(o.rotY) });
    }
    for (const [x0, z0, x1, z1] of CLUTTER) this.blocks.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: (x1 - x0) / 2, d: (z1 - z0) / 2, c: 1, s: 0 });
    for (let j = 0; j < this.deep; j++) for (let i = 0; i < this.wide; i++) { const [x, z] = this.middle(i, j); this.shut[j * this.wide + i] = this.room(x, z) < BERTH ? 1 : 0; }
  }

  private middle(i: number, j: number): Spot { return [INNER.x0 + (i + 0.5) * CELL, INNER.z0 + (j + 0.5) * CELL]; }
  private cell([x, z]: Spot): number { const i = Math.min(this.wide - 1, Math.max(0, Math.floor((x - INNER.x0) / CELL))); const j = Math.min(this.deep - 1, Math.max(0, Math.floor((z - INNER.z0) / CELL))); return j * this.wide + i; }
  /** Metres from a place to the nearest thing in the way. */
  room(x: number, z: number): number {
    let least = Math.min(x - INNER.x0, INNER.x1 - x, z - INNER.z0, INNER.z1 - z);
    for (const b of this.blocks) {
      const dx = x - b.x; const dz = z - b.z; const ox = Math.abs(dx * b.c - dz * b.s) - b.w; const oz = Math.abs(dx * b.s + dz * b.c) - b.d;
      least = Math.min(least, ox > 0 && oz > 0 ? Math.hypot(ox, oz) : Math.max(ox, oz));
    }
    return least;
  }
  free(p: Spot): boolean { return p[0] > INNER.x0 && p[0] < INNER.x1 && p[1] > INNER.z0 && p[1] < INNER.z1 && !this.shut[this.cell(p)]; }
  /** Whether one can go there in a straight line. */
  clear(a: Spot, b: Spot): boolean {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
    for (let k = 1; k < n; k++) if (!this.free([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])) return false;
    return true;
  }
  /** The free square nearest to a place. */
  nearest(p: Spot): Spot {
    if (this.free(p)) return p;
    let best: Spot = p; let far = Infinity;
    for (let k = 0; k < this.shut.length; k++) if (!this.shut[k]) { const q = this.middle(k % this.wide, Math.floor(k / this.wide)); const f = Math.hypot(q[0] - p[0], q[1] - p[1]); if (f < far) { far = f; best = q; } }
    return best;
  }

  /** The way from `a` to `b`, corner by corner; null if there is none. */
  way(a: Spot, b: Spot): Spot[] | null {
    const from = this.nearest(a); const to = this.nearest(b); const start = this.cell(from); const end = this.cell(to); const { wide, deep, shut } = this;
    const cost = new Float32Array(wide * deep).fill(Infinity); const back = new Int32Array(wide * deep).fill(-1); const heap: [number, number][] = [[0, start]]; cost[start] = 0;
    const guess = (k: number): number => Math.hypot(k % wide - end % wide, Math.floor(k / wide) - Math.floor(end / wide));
    const push = (e: [number, number]): void => { heap.push(e); for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = (): [number, number] => { const top = heap[0]; const last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { let low = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[low][0]) low = c; if (low === i) break; [heap[low], heap[i]] = [heap[i], heap[low]]; i = low; } } return top; };
    while (heap.length) {
      const [, k] = pop(); if (k === end) break;
      const i = k % wide; const j = Math.floor(k / wide);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di; const y = j + dj; if (!di && !dj || x < 0 || y < 0 || x >= wide || y >= deep) continue;
        const q = y * wide + x; if (shut[q] || shut[j * wide + x] || shut[y * wide + i]) continue;
        const c = cost[k] + Math.hypot(di, dj); if (c < cost[q] - 1e-6) { cost[q] = c; back[q] = k; push([c + guess(q), q]); }
      }
    }
    if (cost[end] === Infinity) return null;
    const cells: Spot[] = [to]; for (let k = back[end]; k >= 0 && k !== start; k = back[k]) cells.push(this.middle(k % wide, Math.floor(k / wide)));
    cells.push(from); cells.reverse();
    // Straight wherever that is possible.
    const out: Spot[] = [cells[0]];
    for (let i = 0; i < cells.length - 1;) { let j = cells.length - 1; while (j > i + 1 && !this.clear(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
    return out;
  }
}
