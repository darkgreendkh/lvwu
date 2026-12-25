import data from '../../layout/house.json';
import { groundHeight, rectDistance } from './grounds';
import type { DoorSpec, Solid, Vec3 } from './types';

interface Point { x: number; y: number; z: number }

const { floor, sill, eave, ridge, wall, bays, door } = data.glasshouse;
const [x0, z0, x1, z1] = data.glasshouse.rect;
const mid = (z0 + z1) / 2;

/** The glasshouse on the west wall, a place of its own outside OUTER: open air to the eyes, a room to the weather. blender/glasshouse.py builds it from the same numbers. */
export const GLASSHOUSE = { x0, z0, x1, z1, mid, floor, sill, eave, ridge, wall, bays };
/** Stone steps: before its west door, and up to the deck. */
export const STEPS: readonly { id: string; rect: number[]; top: number }[] = data.glasshouse.steps;
/** Stepping stones from one to the other: where they lie and how far they reach. */
export const STONES = data.glasshouse.stones as unknown as readonly [x: number, z: number, r: number][];
export const stoneTop = (x: number, z: number): number => groundHeight(x, z) + 0.025;

/** How high the glass roof is over `z`; the ridge runs from east to west. */
export const glassAt = (z: number): number => eave + (ridge - eave) * (1 - Math.abs(z - mid) / (z1 - mid));
export const inGlasshouse = (p: Point, grow = 0): boolean =>
  p.x > x0 - grow && p.x < x1 + grow && p.z > z0 - grow && p.z < z1 + grow && p.y > floor - 0.5 && p.y < glassAt(p.z) + grow;
/** Metres from its outside, 0 within. */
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

/** Floor, low walls with the glass standing on them, steps and stones. The glass is as thick as the wall here; its real panes are Blender's. */
export function glasshouseSolids(): Solid[] {
  const under = floor - 0.4; const [a, b] = [door.at - door.width / 2, door.at + door.width / 2]; const corner = data.outer.z[1];
  const out = [box('glasshouse-floor', 'glasshouse', [x0, under, z0], [x1, floor, z1])];
  const side = (id: string, [ax, az, bx, bz]: number[]): void => {
    out.push(box(`glasshouse-sill-${id}`, 'glasshouse', [ax, floor, az], [bx, sill, bz]), box(`glasshouse-pane-${id}`, 'glasshouse-glass', [ax, sill, az], [bx, eave, bz]));
  };
  side('north', [x0, z0, x1, z0 + wall]); side('south', [x0, z1 - wall, x1, z1]);
  side('west-n', [x0, z0 + wall, x0 + wall, a]); side('west-s', [x0, b, x0 + wall, z1 - wall]);
  // Its end sticks out past the corner of the house.
  side('east', [x1 - wall, corner, x1, z1 - wall]);
  out.push(box('glasshouse-pane-door', 'glasshouse-glass', [x0, floor + door.height, a], [x0 + wall, eave, b]));
  for (const { id, rect: [ax, az, bx, bz], top } of STEPS) out.push(box(id, 'glasshouse', [ax, top - 0.3, az], [bx, top, bz]));
  STONES.forEach(([x, z, r], i) => { const top = stoneTop(x, z); out.push(box(`stone-${i}`, 'glasshouse', [x - 0.85 * r, top - 0.15, z - 0.8 * r], [x + 0.85 * r, top, z + 0.8 * r])); });
  return out;
}

/** The door to the garden, in its west end; opens outward. */
export const glasshouseDoor = (): DoorSpec => ({
  id: 'glasshouse-west', name: door.name, type: 'door', center: [x0 + wall / 2, floor, door.at], along: [0, 1],
  width: door.width, height: door.height, thickness: wall, hinge: 'start', swing: [-1, 0], glazed: true,
});
