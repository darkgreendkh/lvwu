import data from '../../layout/house.json';
import { onPaving, pavedDistance } from './court';
import { GROUNDS, along, groundHeight, lineDistance, rectDistance } from './grounds';
import type { DoorSpec, Solid, Vec3 } from './types';

interface Point { x: number; y: number; z: number }
type Spot = readonly [x: number, z: number];

/** What lies before the front door, on the north side: a covered porch, a gate at the edge of the woods, the flagstones between them and stepping stones round to the arbour. blender/porch.py builds it from the same numbers. */
const { rect: [x0, z0, x1, z1], floor, posts, roof, swing, table, firewood, way, gate, walls, stones } = data.porch;
const [rx0, rz0, rx1, rz1] = roof.rect;
export const PORCH = { x0, z0, x1, z1, floor, /** Boards under metal, and glass before the door, from `split` on east. */ roof: { x0: rx0, z0: rz0, x1: rx1, z1: rz1, split: roof.glassFrom } };
/** The posts along its front, from west to east, and how thick they are. */
export const PORCH_POSTS = posts;
/** The upper side of its roof: one slope, down from the house to the north. */
export const porchRoofAt = (z: number): number => roof.wall - (roof.wall - roof.eave) * (rz1 - z) / (rz1 - rz0);
/** Between its floor and its roof, which reaches out over the steps. */
export const underPorch = (p: Point, grow = 0): boolean => p.x > rx0 - grow && p.x < rx1 + grow && p.z > rz0 - grow && p.z < rz1 && p.y > floor - 0.5 && p.y < porchRoofAt(p.z) + grow;
const BOARDS = GROUNDS.platforms.filter((p) => p.id.startsWith('porch')).map((p) => [p.min[0], p.min[2], p.max[0], p.max[2]]);
/** Metres from its floor and its steps, 0 on them. */
export const porchDistance = (x: number, z: number): number => Math.min(...BOARDS.map((r) => rectDistance(r, x, z)));

const [gx, gz] = gate.at; const [c, s] = [Math.cos(gate.turn), Math.sin(gate.turn)];
/** The gate: `half` from its middle to either post, y the ground it stands on. Its own z runs toward the house. */
export const GATE = { x: gx, z: gz, y: groundHeight(gx, gz), turn: gate.turn, half: gate.half, roof: gate.roof };
/** From the gate's own axes to the ground plan, and back. */
export const gatePoint = (x: number, z: number): [number, number] => [gx + x * c + z * s, gz - x * s + z * c];
export const inGate = (x: number, z: number): [number, number] => [(x - gx) * c - (z - gz) * s, (x - gx) * s + (z - gz) * c];
/** How high its little roof is over a spot in its own axes. */
export const gateRoofAt = (z: number): number => GATE.y + gate.roof.ridge - (gate.roof.ridge - gate.roof.eave) * Math.abs(z) / (gate.roof.wide / 2);
export const underGate = (p: Point): boolean => { const [x, z] = inGate(p.x, p.z); return Math.abs(x) < gate.roof.long / 2 && Math.abs(z) < gate.roof.wide / 2 && p.y < gateRoofAt(z); };

/** The middle of the flagstones, from outside the gate to the steps of the porch. */
export const WAY: readonly Spot[] = along(way.line, 8);
/** Metres from the edge of the flagstones, less than 0 on them. */
export const wayDistance = (x: number, z: number): number => lineDistance(WAY, x, z) - way.wide / 2;

/** The dry stone walls on either side of the gate, as lines on the ground plan. */
export const WALLS: readonly (readonly Spot[])[] = [walls.west, walls.east].map((w) => w.map(([x, z]) => gatePoint(x, z)));
export const wallDistance = (x: number, z: number): number => Math.min(...WALLS.map((w) => lineDistance(w, x, z))) - walls.thick / 2;

/** Stepping stones from the porch to the arbour. */
export const NORTH_STONES = stones as unknown as readonly [x: number, z: number, r: number][];

/** On stone: the flags, the stepping stones, the steps up to the boards. */
export function onFlags({ x, y, z }: Point): boolean {
  if (NORTH_STONES.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 0.05) && y < 0.32) return true;
  if (GROUNDS.platforms.some((p) => p.id.startsWith('porch-step') && rectDistance([p.min[0], p.min[2], p.max[0], p.max[2]], x, z) < 0.1 && Math.abs(y - p.max[1]) < 0.12)) return true;
  if (onPaving(x, z) && y < groundHeight(x, z) + 0.3) return true;
  return wayDistance(x, z) < 0 && porchDistance(x, z) > 0 && y < groundHeight(x, z) + 0.3;
}

/** Metres from whatever has been laid or built here: no grass, bush or drift of snow comes closer than it should. */
export const builtDistance = (x: number, z: number): number => {
  // Far off nobody needs to know exactly.
  if (rectDistance([-10, -20.5, 11, -0.5], x, z) > 3) return 3;
  const [gateX, gateZ] = inGate(x, z);
  return Math.min(porchDistance(x, z), wayDistance(x, z), pavedDistance(x, z), wallDistance(x, z), rectDistance([-gate.half, -0.2, gate.half, 0.2], gateX, gateZ), ...NORTH_STONES.map(([a, b, r]) => Math.hypot(x - a, z - b) - r));
};

export const SWING = { x: swing.at[0], z: swing.at[1], y: floor, width: swing.width, depth: swing.depth, seat: swing.seat, /** How far from its middle one sits, between the cushions. */ sit: swing.sit, /** How high its ropes are tied. */ top: porchRoofAt(swing.at[1]) - 0.1 };

/** The gate's two leaves. They stand open at first. */
export const gateDoor = (): DoorSpec => ({
  id: 'gate', name: '院门', type: 'double', center: [gx, GATE.y, gz], along: [c, -s], swing: [s, c], width: 2 * gate.leaf.wide, height: gate.leaf.tall, thickness: 0.04, hinge: 'start',
  open: gate.leaf.open.map((a) => a * Math.PI / 180),
});

const box = (id: string, kind: Solid['kind'], center: Vec3, size: Vec3, rotY = 0): Solid => ({ id, kind, collide: true, rotY, center, size });
const between = (id: string, kind: Solid['kind'], [ax, ay, az]: Vec3, [bx, by, bz]: Vec3): Solid => box(id, kind, [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2], [bx - ax, by - ay, bz - az]);

/** What stands in one's way. The floor and the steps are platforms (layout/grounds.json); roofs are out of reach: src/person/Follow.ts minds them. */
export function porchSolids(): Solid[] {
  const h = posts.size / 2; const out: Solid[] = [];
  posts.x.forEach((x, i) => {
    out.push(between(`porch-post-${i}`, 'glasshouse', [x - h, floor, posts.z - h], [x + h, porchRoofAt(posts.z) - 0.3, posts.z + h]));
    out.push(between(`porch-post-wall-${i}`, 'glasshouse', [x - 0.055, floor, z1 - 0.14], [x + 0.055, porchRoofAt(z1) - 0.3, z1]));
  });
  const [ax, az, bx, bz] = firewood.rect; out.push(between('porch-firewood', 'glasshouse', [ax, floor, az - 0.06], [bx, floor + firewood.tall + 0.06, bz + 0.06]));
  // One steps around these, and sees through them.
  out.push(box('porch-table', 'furniture', [table.at[0], floor + table.size[1] / 2, table.at[1]], [table.size[0], table.size[1], table.size[0]]));
  out.push(box('porch-swing', 'furniture', [SWING.x, floor + 0.45, SWING.z], [SWING.width, 0.9, SWING.depth + 0.1]));
  for (const [i, e] of [-1, 1].entries()) {
    const [x, z] = gatePoint(e * gate.half, 0); const tall = gate.roof.eave;
    out.push(box(`gate-post-${i}`, 'glasshouse', [x, GATE.y + tall / 2 - 0.2, z], [gate.post, tall + 0.4, gate.post], gate.turn), box(`gate-foot-${i}`, 'glasshouse', [x, GATE.y + 0.1, z], [0.3, 0.42, 0.3], gate.turn));
  }
  WALLS.forEach((line, k) => line.slice(1).forEach(([bx2, bz2], i) => {
    const [ax2, az2] = line[i]; const long = Math.hypot(bx2 - ax2, bz2 - az2); const y = [groundHeight(ax2, az2), groundHeight(bx2, bz2)]; const [lo, hi] = [Math.min(...y) - 0.3, Math.max(...y) + walls.tall];
    out.push(box(`gate-wall-${k}-${i}`, 'glasshouse', [(ax2 + bx2) / 2, (lo + hi) / 2, (az2 + bz2) / 2], [long + 0.12, hi - lo, walls.thick], Math.atan2(-(bz2 - az2), bx2 - ax2)));
  }));
  NORTH_STONES.forEach(([x, z, r], i) => { const top = groundHeight(x, z) + 0.025; out.push(between(`stone-north-${i}`, 'glasshouse', [x - 0.85 * r, top - 0.15, z - 0.8 * r], [x + 0.85 * r, top, z + 0.8 * r])); });
  return out;
}
