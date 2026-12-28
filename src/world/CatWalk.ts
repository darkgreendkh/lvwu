import { GLASSHOUSE as GLASS, STEPS } from '../layout/glasshouse';
import { GROUNDS, JETTY, groundHeight, shoreDistance } from '../layout/grounds';
import { INNER, OUTER, OUTDOOR_LIGHTS, expandHouse, furnitureSolids } from '../layout/house';
import { ROCK_RADIUS, undergrowth } from '../layout/undergrowth';

export type Spot = readonly [x: number, z: number];
const CELL = 0.1;
/** How wide a berth the middle of the cat gives to things. */
export const BERTH = 0.17;
const FLOOR = 0.302;
/** All it knows: the hall, the arbour, the deck, the grass down to the shore and the first part of the jetty. */
const LAND = { x0: -13, x1: 10, z0: INNER.z0, z1: 18.6 };
const [DECK, STEP] = ['deck', 'deck-step'].map((id) => { const { min, max } = GROUNDS.platforms.find((p) => p.id === id)!; return { x0: min[0], x1: max[0], z0: min[2], z1: max[2], y: max[1] }; });
/** What lies above the ground on the west side, the lower before the higher: steps, reaching a little way under what they lead up to, the floor of the arbour, the deck. */
const LAID = (() => {
  const under: Record<string, [number, number, number, number]> = { 'glasshouse-step-west': [0, 0, 0.1, 0], 'glasshouse-step-lake': [0, -0.1, 0.1, 0], 'glasshouse-corner': [-0.1, -0.1, 0.1, 0], 'deck-step-west': [0, 0, 0.1, 0] };
  // It keeps away from the shady side of the house, and from the step there.
  const steps = STEPS.filter((s) => s.id in under).map(({ id, rect, top }) => ({ x0: rect[0] + under[id][0], z0: rect[1] + under[id][1], x1: rect[2] + under[id][2], z1: rect[3] + under[id][3], y: top }));
  return [...steps, { x0: GLASS.x0, z0: GLASS.z0, x1: GLASS.x1 + 0.1, z1: GLASS.z1, y: GLASS.floor }, DECK].sort((a, b) => a.y - b.y);
})();
type Slab = (typeof LAID)[number];
const inside = (b: Slab, x: number, z: number): number => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
/** Where these are what counts: west of the deck's first planks, up to its corner. */
const westward = (x: number, z: number): boolean => x < DECK.x0 + 0.3 && z < DECK.z1 - 0.5 && (x < OUTER.x0 || z > OUTER.z1);
const levelAt = (x: number, z: number): number => x > OUTER.x0 && z < OUTER.z1 ? FLOOR : LAID.reduce((y, b) => (inside(b, x, z) > 0 ? b.y : y), groundHeight(x, z));
/** The two doors it goes through: the middle of the wall each is in, and how far to either side one can pass when it is open. */
export const DOORS = { slider: { x: 0, z: 3.875, half: 1.1 }, glasshouse: { x: (INNER.x0 + OUTER.x0) / 2, z: GLASS.mid, half: 0.8 } };
export type DoorId = keyof typeof DOORS;
export const DOOR_IDS = Object.keys(DOORS) as DoorId[];
export type Zone = 'hall' | 'glasshouse' | 'garden';
export function zoneOf(x: number, z: number): Zone {
  if (x < DOORS.glasshouse.x && x > GLASS.x0 && z > GLASS.z0 && z < GLASS.z1) return 'glasshouse';
  return z > DOORS.slider.z || x < DOORS.glasshouse.x ? 'garden' : 'hall';
}
/** Whether a place lies under the open sky. */
export const isOut = (x: number, z: number): boolean => zoneOf(x, z) === 'garden';
/** Which door a way leads through, corner by corner; the first, if there are several. */
export function doorOn(way: readonly Spot[]): DoorId | null {
  for (let i = 1; i < way.length; i++) for (const id of DOOR_IDS) {
    const d = DOORS[id]; const k = id === 'slider' ? 1 : 0; const [p, q] = [way[i - 1], way[i]]; const [a, b] = [p[k] - (k ? d.z : d.x), q[k] - (k ? d.z : d.x)];
    if (a * b < 0 && Math.abs(p[1 - k] + (q[1 - k] - p[1 - k]) * a / (a - b) - (k ? d.x : d.z)) < d.half + 0.1) return id;
  }
  return null;
}
/** How far a place lies from the wall a door is in, and how far to the side of its middle. */
export const offDoor = (door: DoorId, x: number, z: number): [across: number, aside: number] => { const d = DOORS[door]; return door === 'slider' ? [Math.abs(z - d.z), Math.abs(x - d.x)] : [Math.abs(x - d.x), Math.abs(z - d.z)]; };
/** How near the shore it goes. */
const DRY = 1.1;
/** Small things that the plan of the house does not know (blender/things.py): boots and umbrella by the door, the log basket and tools by the hearth; the seat under the stairs; lantern and slippers on the deck. */
const CLUTTER: [x0: number, z0: number, x1: number, z1: number][] = [[-2.6, -4.7, 1.5, -4.05], [-6, -1.35, -5.0, 1.45], [4.2, -4.7, 7.2, -0.35], [5.9, 0.6, 7.2, 3.6], [1.6, 4.1, 1.85, 4.38], [-1.8, 4.18, -1.44, 4.52]];
const between = (v: number, a: number, b: number): boolean => v > a && v < b;
const soft = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How high the ground lies under a paw: floor, boards, their step, or grass. */
export function footing(x: number, z: number): number {
  if (x < OUTER.x0 + 0.13 && x > OUTER.x0 && z < OUTER.z1) return GLASS.floor + (FLOOR - GLASS.floor) * soft(OUTER.x0, DOORS.glasshouse.x, x);
  if (westward(x, z)) return LAID.reduce((y, b) => y + (b.y - y) * soft(-0.03, 0.03, inside(b, x, z)), groundHeight(x, z));
  if (z < DECK.z0) return FLOOR + (DECK.y - FLOOR) * soft(DOORS.slider.z, DECK.z0, z);
  if (between(x, JETTY.x0, JETTY.x1) && z > JETTY.z0 - 0.03) return z > JETTY.z0 + 0.03 ? JETTY.y : groundHeight(x, z) + (JETTY.y - groundHeight(x, z)) * soft(JETTY.z0 - 0.03, JETTY.z0 + 0.03, z);
  if (between(x, DECK.x0, DECK.x1) && z < DECK.z1 - 0.03) return DECK.y;
  if (between(x, STEP.x0, STEP.x1) && z < STEP.z1 + 0.03) {
    if (z < STEP.z1 - 0.03) return DECK.y + (STEP.y - DECK.y) * soft(DECK.z1 - 0.03, DECK.z1 + 0.03, z);
    return STEP.y + (groundHeight(x, z) - STEP.y) * soft(STEP.z1 - 0.03, STEP.z1 + 0.03, z);
  }
  return groundHeight(x, z);
}

/** Whether that is boards or a step, not grass. */
export const onBoards = (x: number, z: number): boolean => [DECK, STEP, JETTY, ...LAID].some((b) => between(x, b.x0, b.x1) && z >= b.z0 && z <= b.z1);

/** Where the cat may walk, as squares, and ways across them. */
export class CatWalk {
  private readonly wide = Math.round((LAND.x1 - LAND.x0) / CELL); private readonly deep = Math.round((LAND.z1 - LAND.z0) / CELL);
  /** 0 free, 1 not, 2 only while the sliding door is open, 3 only while the double door is. */
  private readonly shut = new Uint8Array(this.wide * this.deep);
  private readonly blocks: { x: number; z: number; w: number; d: number; c: number; s: number }[] = [];
  /** Where the sky is open overhead. */
  private readonly garden = new Uint8Array(this.wide * this.deep);
  /** Which doors stand open. */
  readonly open: Record<DoorId, boolean> = { slider: true, glasshouse: true };

  constructor() {
    const { solids, furniture } = expandHouse(); const { wide, deep, shut, blocks } = this;
    for (const o of [...solids, ...furniture.flatMap(furnitureSolids)]) {
      if (o.kind === 'slab' || o.center[1] + o.size[1] / 2 < FLOOR + 0.03 || o.center[1] - o.size[1] / 2 > FLOOR + 0.45) continue;
      blocks.push({ x: o.center[0], z: o.center[2], w: o.size[0] / 2, d: o.size[2] / 2, c: Math.cos(o.rotY), s: Math.sin(o.rotY) });
    }
    const box = (x: number, z: number, w: number, d = w): void => { blocks.push({ x, z, w, d, c: 1, s: 0 }); };
    for (const [x0, z0, x1, z1] of CLUTTER) box((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2);
    const { slider, glasshouse } = DOORS; for (const s of [-1, 1]) { box(s * (slider.half + 0.12), slider.z, 0.12, 0.13); /* A leaf folded back. */ box(OUTER.x0 - glasshouse.half / 2, glasshouse.z + s * glasshouse.half, glasshouse.half / 2, 0.03); }
    for (const f of OUTDOOR_LIGHTS.flatMap((g) => g.fixtures) as unknown as { type: string; at: Spot }[]) if (f.type === 'post') box(f.at[0], f.at[1], 0.06);
    for (const p of undergrowth()) if (p.kind.startsWith('rock') && between(p.x, LAND.x0, LAND.x1) && p.z < LAND.z1 && (p.z > DECK.z1 || p.x < GLASS.x0)) box(p.x, p.z, p.scale * ROCK_RADIUS);

    // How far down the grass goes: the shore runs across, so one look for each row will do.
    const shore = Array.from({ length: wide }, (_, i) => { let [a, b] = [10, LAND.z1]; const [x] = this.middle(i, 0); for (let k = 0; k < 7; k++) { const z = (a + b) / 2; if (shoreDistance(x, z) > DRY) a = z; else b = z; } return a; });
    for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) { const [x, z] = this.middle(i, j); shut[j * wide + i] = this.lies(x, z, shore[i]); this.garden[j * wide + i] = isOut(x, z) ? 1 : 0; }
    for (const b of blocks) {
      const r = Math.hypot(b.w, b.d) + BERTH + CELL; const [i0, i1] = [b.x - r, b.x + r].map((x) => Math.floor((x - LAND.x0) / CELL)); const [j0, j1] = [b.z - r, b.z + r].map((z) => Math.floor((z - LAND.z0) / CELL));
      for (let j = Math.max(0, j0); j <= Math.min(deep - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(wide - 1, i1); i++) if (away(b, ...this.middle(i, j)) < BERTH) shut[j * wide + i] = 1;
    }
  }

  /** Whether there is ground to walk on, things on it left aside. Off the deck only by its steps, onto the jetty only from the path. */
  private lies(x: number, z: number, shore: number): 0 | 1 | 2 | 3 {
    const well = BERTH + 0.03;
    if (between(x, OUTER.x0, INNER.x0 + 0.01) && z < OUTER.z1) return Math.abs(z - DOORS.glasshouse.z) < DOORS.glasshouse.half ? 3 : 1;
    // Up and down by the steps, wherever these are; not over an edge higher than that.
    if (westward(x, z)) {
      const y = levelAt(x, z); if (z < GLASS.z0 + (x < GLASS.x0 ? 0.5 : well)) return 1;
      for (let k = 0; k < 8; k++) if (Math.abs(levelAt(x + well * Math.cos(k * Math.PI / 4), z + well * Math.sin(k * Math.PI / 4)) - y) > 0.2) return 1;
      return 0;
    }
    if (z < DECK.z0) return between(x, INNER.x0 + (Math.abs(z - DOORS.glasshouse.z) < DOORS.glasshouse.half ? 0 : BERTH), INNER.x1 - BERTH) && between(z, INNER.z0 + BERTH, INNER.z1) ? 0 : z > INNER.z1 && Math.abs(x) < DOORS.slider.half ? 2 : 1;
    if (between(x, DECK.x0 - well, DECK.x1 + well) && z < DECK.z1) return between(x, DECK.x0 + well, DECK.x1 - well) && (z < DECK.z1 - well || between(x, STEP.x0 + well, STEP.x1 - well)) ? 0 : 1;
    if (between(x, STEP.x0 - well, STEP.x1 + well) && z < STEP.z1) return between(x, STEP.x0 + well, STEP.x1 - well) ? 0 : 1;
    if (z < DECK.z1 + well && between(x, DECK.x0 - well, DECK.x1 + well)) return 1;
    if (between(x, JETTY.x0 - well, JETTY.x1 + well) && z > JETTY.z0) return between(x, JETTY.x0 + well, JETTY.x1 - well) ? 0 : 1;
    return z > DECK.z0 + 0.3 && z < shore ? 0 : 1;
  }

  private middle(i: number, j: number): Spot { return [LAND.x0 + (i + 0.5) * CELL, LAND.z0 + (j + 0.5) * CELL]; }
  private cell([x, z]: Spot): number { const i = Math.min(this.wide - 1, Math.max(0, Math.floor((x - LAND.x0) / CELL))); const j = Math.min(this.deep - 1, Math.max(0, Math.floor((z - LAND.z0) / CELL))); return j * this.wide + i; }
  /** Metres from a place to the nearest thing in the way. */
  room(x: number, z: number): number { return this.blocks.reduce((m, b) => Math.min(m, away(b, x, z)), 9); }
  private passes(k: number): boolean { return this.shut[k] === 0 || this.shut[k] === 2 && this.open.slider || this.shut[k] === 3 && this.open.glasshouse; }
  free(p: Spot): boolean { return between(p[0], LAND.x0, LAND.x1) && between(p[1], LAND.z0, LAND.z1) && this.passes(this.cell(p)); }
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
    for (let k = 0; k < this.shut.length; k++) if (this.passes(k)) { const q = this.middle(k % this.wide, Math.floor(k / this.wide)); const f = Math.hypot(q[0] - p[0], q[1] - p[1]); if (f < far) { far = f; best = q; } }
    return best;
  }

  /** The way from `a` to `b`, corner by corner; null if there is none. `dry`: it must not leave the shelter of a roof. */
  way(a: Spot, b: Spot, dry = false): Spot[] | null {
    if ((zoneOf(...a) === 'hall') !== (zoneOf(...b) === 'hall') && !this.open.glasshouse && (dry || !this.open.slider)) return null;
    const from = this.nearest(a); const to = this.nearest(b); const start = this.cell(from); const end = this.cell(to); const { wide, deep } = this;
    const cost = new Float64Array(wide * deep).fill(Infinity); const back = new Int32Array(wide * deep).fill(-1); const heap: [number, number][] = [[0, start]]; cost[start] = 0;
    const guess = (k: number): number => Math.hypot(k % wide - end % wide, Math.floor(k / wide) - Math.floor(end / wide));
    const push = (e: [number, number]): void => { heap.push(e); for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
    const pop = (): [number, number] => { const top = heap[0]; const last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { let low = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[low][0]) low = c; if (low === i) break; [heap[low], heap[i]] = [heap[i], heap[low]]; i = low; } } return top; };
    while (heap.length) {
      const [, k] = pop(); if (k === end) break;
      const i = k % wide; const j = Math.floor(k / wide);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di; const y = j + dj; if (!di && !dj || x < 0 || y < 0 || x >= wide || y >= deep) continue;
        const q = y * wide + x; if (dry && this.garden[q] || !this.passes(q) || !this.passes(j * wide + x) || !this.passes(y * wide + i)) continue;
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

/** Metres from a place to the side of a box; less than nothing inside it. */
function away(b: { x: number; z: number; w: number; d: number; c: number; s: number }, x: number, z: number): number {
  const dx = x - b.x; const dz = z - b.z; const ox = Math.abs(dx * b.c - dz * b.s) - b.w; const oz = Math.abs(dx * b.s + dz * b.c) - b.d;
  return ox > 0 && oz > 0 ? Math.hypot(ox, oz) : Math.max(ox, oz);
}
