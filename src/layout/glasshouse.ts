import data from '../../layout/house.json';
import { groundHeight, rectDistance } from './grounds';
import type { Solid, Vec3 } from './types';

interface Point { x: number; y: number; z: number }

const { floor, posts, roof } = data.glasshouse;
const [x0, z0, x1, z1] = data.glasshouse.rect; const [rx0, rz0, rx1, rz1] = roof.rect;

/** The wisteria arbour on the west wall (a glasshouse once, and still called so here): a paved floor open to three sides under a glass roof on timber posts. blender/glasshouse.py builds it from the same numbers. */
export const GLASSHOUSE = { x0, z0, x1, z1, mid: (z0 + z1) / 2, floor, /** The glass reaches out past the floor. */ roof: { x0: rx0, z0: rz0, x1: rx1, z1: rz1 } };
/** Where its posts stand, and how thick they are. */
export const POSTS = posts.z.flatMap((z) => posts.x.map((x) => ({ x, z }))); export const POST = posts.size;
/** Stone steps on two sides, the slab that joins it to the deck, and the step up to the deck. */
export const STEPS: readonly { id: string; rect: number[]; top: number }[] = data.glasshouse.steps;
/** Stepping stones from the west side round to the deck: where they lie and how far they reach. */
export const STONES = data.glasshouse.stones as unknown as readonly [x: number, z: number, r: number][];
export const stoneTop = (x: number, z: number): number => groundHeight(x, z) + 0.025;

/** How high the glass is over `x`: one slope, down from the house to the west. */
export const glassAt = (x: number): number => roof.west + (roof.east - roof.west) * (x - rx0) / (rx1 - rx0);
/** Where the beams run that carry it. */
export const beamAt = (x: number): number => glassAt(x) - 0.22;
/** Standing on its floor, under its roof. */
export const inGlasshouse = (p: Point, grow = 0): boolean =>
  p.x > x0 - grow && p.x < x1 + grow && p.z > z0 - grow && p.z < z1 + grow && p.y > floor - 0.5 && p.y < glassAt(p.x) + grow;
/** Under its glass, which reaches out over the steps. */
export const underGlass = (p: Point): boolean => p.x > rx0 && p.x < rx1 && p.z > rz0 && p.z < rz1 && p.y < glassAt(p.x);
/** Metres from the edge of its floor, 0 within. */
export const glasshouseDistance = (x: number, z: number): number => rectDistance(data.glasshouse.rect, x, z);
/** Metres from the edge of the nearest stone or step, less than 0 on top of one. */
export const stoneDistance = (x: number, z: number): number => Math.min(
  ...STONES.map(([sx, sz, r]) => Math.hypot(x - sx, z - sz) - r),
  ...STEPS.map(({ rect: [a, b, c, d] }) => rectDistance([a, b, c, d], x, z) || -Math.min(x - a, c - x, z - b, d - z)),
);

const box = (id: string, kind: Solid['kind'], min: Vec3, max: Vec3): Solid => ({
  id, kind, collide: true, rotY: 0,
  center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
});

/** Floor, posts, steps and stones. Beams and glass are out of reach: src/person/Follow.ts minds them. */
export function glasshouseSolids(): Solid[] {
  const out = [box('glasshouse-floor', 'glasshouse', [x0, floor - 0.4, z0], [x1, floor, z1])]; const half = POST / 2;
  POSTS.forEach(({ x, z }, i) => out.push(box(`glasshouse-post-${i}`, 'glasshouse', [x - half, floor, z - half], [x + half, beamAt(x) - 0.03, z + half])));
  for (const { id, rect: [ax, az, bx, bz], top } of STEPS) out.push(box(id, 'glasshouse', [ax, top - 0.3, az], [bx, top, bz]));
  STONES.forEach(([x, z, r], i) => { const top = stoneTop(x, z); out.push(box(`stone-${i}`, 'glasshouse', [x - 0.85 * r, top - 0.15, z - 0.8 * r], [x + 0.85 * r, top, z + 0.8 * r])); });
  return out;
}
