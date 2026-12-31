import data from '../../layout/court.json';
import land from '../../layout/court-ground.json';
import type { SeatPlace, Solid, Vec3 } from './types';

/** The court between the front door and the foot of the hill: a great maple in rings of stone laid like the years of its trunk, a bench bent round it, a long table, a bowl of water.
 *  blender/court.py builds it from the same numbers, src/world/Maples.ts draws the trees. Nothing here may lean on grounds.ts while modules load: that one asks this for its heights. */
export const COURT = data;
/** How high the level part lies. */
export const COURT_Y = data.level;
export const TREE = { x: data.tree.at[0], z: data.tree.at[1] };
const RAD = Math.PI / 180;
const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const { at: [px, pz], half: [hw, hd], round } = data.plan;
/** Metres from the level part of the court, less than 0 on it. */
export const courtDistance = (x: number, z: number): number => Math.hypot(Math.max(Math.abs(x - px) - hw, 0), Math.max(Math.abs(z - pz) - hd, 0)) - round;

/** The slope behind it, worked out once by scripts/shape_court.py: one soft hillside with the way up laid into it. Heights on a lattice, `none` where the land stays as it was. */
const { x0, z0, step, nx, nz, heights } = land;
const X1 = x0 + step * (nx - 1); const Z1 = z0 + step * (nz - 1); const RIM = 1.5;
const spline = (a: number, b: number, c: number, d: number, t: number): number => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
/** The ground with the court in it; `h`: as it was before. */
export function courtHeight(x: number, z: number, h: () => number): number {
  const inside = Math.min(x - x0, X1 - x, z - z0, Z1 - z); if (inside <= 0) return h();
  const u = (x - x0) / step; const v = (z - z0) / step; const i = Math.min(nx - 2, Math.floor(u)); const j = Math.min(nz - 2, Math.floor(v)); const at = (a: number, b: number): number => heights[Math.min(nz - 1, Math.max(0, b)) * nx + Math.min(nx - 1, Math.max(0, a))];
  const row = (b: number): number => spline(at(i - 1, b), at(i, b), at(i + 1, b), at(i + 2, b), u - i);
  const y = spline(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
  return inside >= RIM ? y : h() + (y - h()) * ease(0, RIM, inside);
}

/** How far out from the tree the rings are laid: farthest toward the table. */
export function ringReach(x: number, z: number): number {
  const { to, beyond, toward, wide } = data.rings; let b = Math.atan2(z - TREE.z, x - TREE.x) - toward * RAD; b = Math.abs(((b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  return to + beyond * ease(wide[1] * RAD, wide[0] * RAD, b);
}
/** Metres from the paving, the moss and the ring round the water, less than 0 on them. */
export const pavedDistance = (x: number, z: number): number => Math.min(Math.hypot(x - TREE.x, z - TREE.z) - ringReach(x, z), Math.hypot(x - data.basin.at[0], z - data.basin.at[1]) - data.basin.ring);
/** On stone underfoot: not on the moss, nor on the bench. */
/** How high the moss swells round the foot of the great tree, as blender/court.py `moss` lays it. */
export const mossUp = (x: number, z: number): number => { const r = Math.hypot(x - TREE.x, z - TREE.z); return r > data.bed ? 0 : 0.10 + 0.21 * Math.min(1, (data.bed - r) / 1.3); };
export const onPaving = (x: number, z: number): boolean => pavedDistance(x, z) < -0.05 && Math.hypot(x - TREE.x, z - TREE.z) > data.kerb;

/** How far the slope round the court is open grass rather than woodland floor. */
export const openSlope = (x: number, z: number): number => 1 - ease(4, 10, courtDistance(x, z));
/** No tree stands in the court, nor right above it on the hill. */
export const roomByCourt = (x: number, z: number): boolean => { const d = courtDistance(x, z); return d > 2.6 && !(z < -17 && x > -13.5 && x < 14.5 && d < 6.5); };

export interface MapleSpot { kind: 'great' | 'small' | 'slim'; x: number; z: number; turn: number; scale: number; tone: 'green' | 'red' | 'gold' | 'fire'; /** How far its foot lies above the ground. */ up: number }
export const MAPLES: readonly MapleSpot[] = [
  { kind: 'great', ...TREE, turn: data.tree.turn, scale: data.tree.scale, tone: 'green', up: 0.22 },
  ...(data.maples as unknown as [MapleSpot['kind'], number, number, number, number, MapleSpot['tone']][]).map(([kind, x, z, turn, scale, tone]) => ({ kind, x, z, turn, scale, tone, up: -0.03 })),
];

const box = (id: string, center: Vec3, size: Vec3, rotY = 0): Solid => ({ id, kind: 'glasshouse', collide: true, rotY, center, size });
/** A strip bent round the tree, as straight pieces. */
const arc = (id: string, r0: number, r1: number, from: number, to: number, y0: number, y1: number, n: number): Solid[] => Array.from({ length: n }, (_, i) => {
  const a = (from + (to - from) * (i + 0.5) / n) * RAD; const r = (r0 + r1) / 2; const wide = 2 * r1 * Math.tan((to - from) * RAD / n / 2) * 0.97;
  return box(`${id}-${i}`, [TREE.x + r * Math.cos(a), (y0 + y1) / 2, TREE.z + r * Math.sin(a)], [wide, y1 - y0, r1 - r0], Math.PI / 2 - a);
});

/** What one runs into there, or steps onto. `ground`: how high it lies. */
export function courtSolids(ground: (x: number, z: number) => number): Solid[] {
  const { bench, table, basin, tree } = data; const y = COURT_Y; const t = table.deep / 2; const out: Solid[] = [];
  out.push(...arc('court-bench', bench.r[0], bench.r[1], bench.from, bench.to, y - 0.1, y + bench.top, 16));
  out.push(...arc('court-table', table.r - table.wide / 2, table.r + table.wide / 2, table.from, table.to, y - 0.1, y + table.top, 5));
  table.seats.forEach((r, i) => out.push(...arc(`court-form-${i}`, r - t, r + t, table.from + 1.7, table.to - 1.7, y - 0.1, y + table.seat, 5)));
  // Eight-sided things from two boxes each.
  const eight = (id: string, x: number, z: number, r: number, y0: number, y1: number): void => { for (const k of [0, 1]) out.push(box(`${id}-${k}`, [x, (y0 + y1) / 2, z], [r * 1.72, y1 - y0, r * 1.72], k * Math.PI / 4)); };
  eight('court-basin', basin.at[0], basin.at[1], basin.r, y - 0.1, y + basin.tall);
  eight('court-moss', TREE.x, TREE.z, data.kerb, y - 0.2, y + 0.115);
  eight('court-tree', TREE.x, TREE.z, tree.trunk, y, y + 3);
  for (const m of MAPLES.slice(1)) { const g = ground(m.x, m.z); eight(`court-maple-${m.x}`, m.x, m.z, 0.16 * m.scale, g - 0.3, g + 2.4); }
  return out;
}

/** Places to sit: along the bench, its back to the trunk, and on both sides of the table. */
export function courtSeats(): SeatPlace[] {
  const { bench, table } = data; const y = COURT_Y; const out: SeatPlace[] = [];
  const seat = (id: string, a: number, r: number, h: number, look: 1 | -1, stand: number): void => {
    const [c, s] = [Math.cos(a * RAD), Math.sin(a * RAD)]; const at = (q: number): [number, number] => [TREE.x + q * c, TREE.z + q * s]; const [x, z] = at(r); const [sx, sz] = at(stand);
    // Yaw 0 looks north, that is toward -z.
    out.push({ id, position: [x, y + h, z], yaw: Math.atan2(-look * c, -look * s), stand: [sx, y, sz], eyeOffset: 0.72 });
  };
  const mid = (bench.r[0] + bench.r[1]) / 2;
  for (const [i, a] of [88, 132, 176, 222, 266].entries()) seat(`court-bench-${i}`, a, mid, bench.top, 1, bench.r[1] + 0.45);
  for (const [i, a] of [-49, -31].entries()) { seat(`court-form-in-${i}`, a, table.seats[0], table.seat, 1, table.seats[0] - 0.55); seat(`court-form-out-${i}`, a, table.seats[1], table.seat, -1, table.seats[1] + 0.55); }
  return out;
}
