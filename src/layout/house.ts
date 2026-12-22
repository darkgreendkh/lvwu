import data from '../../layout/house.json';
import type { DoorSpec, House, LevelId, PlacedItem, Ramp, SeatPlace, Solid, Vec3 } from './types';

interface Opening {
  id: string; type: string; at: number; width: number; sill: number; height: number;
  panes?: number; hinge?: string; swing?: number[]; name?: string;
}
interface Wall {
  id: string; level: string; from: number[]; to: number[];
  exterior?: boolean; thickness?: number; height?: number; openings?: Opening[];
}
interface Item {
  id: string; type: string; level: string; pos: number[]; size: number[]; rot?: number; y?: number;
  solid?: boolean | string; lamp?: string; seat?: { h: number; stand: number[]; eye?: number };
}

const levels = data.levels as Record<LevelId, number>;
const GLASS = 0.03;
const FRAME = 0.06;
const EPS = 1e-6;

/** Turns an item-local offset (front = -Z) by `rotY`. */
export function rotate(x: number, z: number, rotY: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [x * c + z * s, -x * s + z * c];
}

function box(id: string, kind: Solid['kind'], min: Vec3, max: Vec3, collide = true): Solid {
  return {
    id, kind, collide, rotY: 0,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

/** Rectangle [x0, z0, x1, z1] minus a hole, as up to four rectangles. */
function subtract(r: number[], h?: number[]): number[][] {
  if (!h) return [r];
  return [
    [r[0], r[1], h[0], r[3]],
    [h[2], r[1], r[2], r[3]],
    [h[0], r[1], h[2], h[1]],
    [h[0], h[3], h[2], r[3]],
  ].filter((q) => q[2] - q[0] > EPS && q[3] - q[1] > EPS);
}

/** Splits an axis-aligned wall around its openings; emits glass, frames and door specs. */
function expandWall(w: Wall, solids: Solid[], doors: DoorSpec[]): void {
  const alongX = Math.abs(w.to[0] - w.from[0]) > EPS;
  const length = alongX ? w.to[0] - w.from[0] : w.to[1] - w.from[1];
  if (length <= 0) throw new Error(`wall ${w.id} must run toward +X or +Z`);
  const y0 = levels[w.level as LevelId];
  const top = y0 + (w.height ?? data.wallHeight);
  const t = w.thickness ?? data.exteriorThickness;
  const kind = w.exterior ? 'wall-exterior' : 'wall';
  const part = (id: string, k: Solid['kind'], a: number, b: number, lo: number, hi: number, depth: number): void => {
    if (b - a < EPS || hi - lo < EPS) return;
    const c = (alongX ? w.from[1] : w.from[0]);
    solids.push(alongX
      ? box(id, k, [w.from[0] + a, lo, c - depth / 2], [w.from[0] + b, hi, c + depth / 2])
      : box(id, k, [c - depth / 2, lo, w.from[1] + a], [c + depth / 2, hi, w.from[1] + b]));
  };

  let cursor = 0;
  for (const o of [...(w.openings ?? [])].sort((p, q) => p.at - q.at)) {
    const a = o.at - o.width / 2;
    const b = o.at + o.width / 2;
    const lo = y0 + o.sill;
    const hi = lo + o.height;
    if (a < cursor - EPS || b > length + EPS || hi > top + EPS) throw new Error(`opening ${o.id} does not fit wall ${w.id}`);
    part(`${w.id}@${cursor.toFixed(2)}`, kind, cursor, a, y0, top, t);
    part(`${o.id}-below`, kind, a, b, y0, lo, t);
    part(`${o.id}-above`, kind, a, b, hi, top, t);
    cursor = b;
    if (o.type === 'window') {
      part(`${o.id}-glass`, 'glass', a, b, lo, hi, GLASS);
      const panes = o.panes ?? 1;
      for (let i = 0; i <= panes; i++) {
        const m = Math.min(b - FRAME, Math.max(a, a + (o.width * i) / panes - FRAME / 2));
        part(`${o.id}-post${i}`, 'frame', m, m + FRAME, lo, hi, 0.09);
      }
      part(`${o.id}-rail0`, 'frame', a, b, lo, lo + 0.05, 0.09);
      part(`${o.id}-rail1`, 'frame', a, b, hi - 0.05, hi, 0.09);
    } else {
      const c = alongX ? [w.from[0] + o.at, w.from[1]] : [w.from[0], w.from[1] + o.at];
      doors.push({
        id: o.id, name: o.name ?? '门', type: o.type as DoorSpec['type'], center: [c[0], y0, c[1]],
        along: alongX ? [1, 0] : [0, 1], width: o.width, height: o.height, thickness: t,
        hinge: (o.hinge ?? 'start') as DoorSpec['hinge'], swing: (o.swing ?? [0, 0]) as [number, number],
      });
    }
  }
  part(`${w.id}@${cursor.toFixed(2)}`, kind, cursor, length, y0, top, t);
}

function expandStairs(solids: Solid[], ramps: Ramp[]): void {
  const s = data.stairs;
  for (const [lower, upper] of s.flights as [LevelId, LevelId][]) {
    const y0 = levels[lower];
    const rise = (levels[upper] - y0) / s.risers;
    const n = s.firstFlightRisers;
    const landingY = y0 + n * rise;
    const zLanding = s.zStart - (n - 1) * s.tread;
    const id = `stairs-${lower}`;
    for (let i = 1; i < n; i++) {
      const z = s.zStart - (i - 1) * s.tread;
      const y = y0 + i * rise;
      solids.push(box(`${id}-a${i}`, 'tread', [s.up[0], Math.max(y0, y - rise - 0.1), z - s.tread], [s.up[1], y, z], false));
    }
    solids.push(box(`${id}-landing`, 'landing', [s.back[0], landingY - s.thickness, s.zEnd], [s.up[1], landingY, zLanding]));
    const back = s.risers - n;
    for (let i = 1; i <= back; i++) {
      const z = zLanding + (i - 1) * s.tread;
      const y = landingY + i * rise;
      // The last one is level with the floor and closes the gap to it.
      solids.push(box(`${id}-b${i}`, i === back ? 'landing' : 'tread',
        [s.back[0], y - rise - 0.1, z], [s.back[1], y, i === back ? s.zStart : z + s.tread], i === back));
    }
    ramps.push({ id: `${id}-ramp-a`, x: [s.up[0], s.up[1]], zLow: s.zStart + s.tread, yLow: y0, zHigh: zLanding, yHigh: landingY });
    ramps.push({
      id: `${id}-ramp-b`, x: [s.back[0], s.back[1]], zLow: zLanding - s.tread, yLow: landingY,
      zHigh: zLanding + (back - 1) * s.tread, yHigh: levels[upper],
    });
    solids.push(box(`${id}-slats`, 'slats', [s.divider[0], y0, zLanding], [s.divider[1], levels[upper] + (upper === 'f3' ? 1 : 0), s.zStart]));
  }
}

export function expandHouse(): House {
  const solids: Solid[] = [];
  const ramps: Ramp[] = [];
  const doors: DoorSpec[] = [];
  const furniture: PlacedItem[] = [];
  const seats: SeatPlace[] = [];

  for (const s of data.slabs) {
    const y = levels[s.level as LevelId];
    subtract(s.rect, (s as { hole?: number[] }).hole).forEach((r, i) =>
      solids.push(box(`${s.id}-${i}`, 'slab', [r[0], y - data.slabThickness, r[1]], [r[2], y, r[3]])));
  }
  for (const w of data.walls as Wall[]) expandWall(w, solids, doors);
  expandStairs(solids, ramps);
  for (const b of data.blocks) solids.push(box(b.id, b.kind as Solid['kind'], b.min as Vec3, b.max as Vec3));
  for (const r of data.rails) {
    const y = levels[r.level as LevelId];
    const h = 0.025;
    solids.push(box(r.id, 'rail', [Math.min(r.from[0], r.to[0]) - h, y, Math.min(r.from[1], r.to[1]) - h],
      [Math.max(r.from[0], r.to[0]) + h, y + data.railHeight, Math.max(r.from[1], r.to[1]) + h]));
  }
  for (const f of data.furniture as Item[]) {
    const level = f.level as LevelId;
    const rotY = ((f.rot ?? 0) * Math.PI) / 180;
    const base: Vec3 = [f.pos[0], levels[level] + (f.y ?? 0), f.pos[1]];
    furniture.push({ id: f.id, type: f.type, level, base, size: f.size as Vec3, rotY, solid: (f.solid ?? true) as PlacedItem['solid'], lamp: f.lamp });
    if (f.seat) {
      const [sx, sz] = rotate(f.seat.stand[0], f.seat.stand[1], rotY);
      seats.push({
        id: f.id, position: [base[0], base[1] + f.seat.h, base[2]], yaw: rotY,
        stand: [base[0] + sx, base[1], base[2] + sz], eyeOffset: f.seat.eye,
      });
    }
  }
  return { solids, ramps, doors, furniture, seats, levels };
}

/** The boxes an item blocks the player with. */
export function furnitureSolids(f: PlacedItem): Solid[] {
  if (!f.solid) return [];
  const [w, h, d] = f.size;
  if (f.solid === 'posts') {
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => {
      const [x, z] = rotate(sx * (w / 2 - 0.05), sz * (d / 2 - 0.05), f.rotY);
      return { id: `${f.id}-post${i}`, kind: 'furniture', collide: true, rotY: f.rotY, center: [f.base[0] + x, f.base[1] + h / 2, f.base[2] + z], size: [0.1, h, 0.1] };
    });
  }
  return [{ id: f.id, kind: 'furniture', collide: true, rotY: f.rotY, center: [f.base[0], f.base[1] + h / 2, f.base[2]], size: f.size }];
}
