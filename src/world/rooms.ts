import * as THREE from 'three';
import house from '../../layout/house.json';
import { inGlasshouse } from '../layout/glasshouse';
import { HUT, INNER, OUTER, type Rect } from '../layout/house';
import { GATE, PORCH } from '../layout/porch';

export type RoomId = 'hall' | 'bed' | 'bath' | 'study' | 'landing';

export interface Room {
  id: RoomId;
  /** Inside faces of its walls: reflections are fitted to this box. */
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** Eye adaptation looking away from the big south windows, and towards them. */
  exposure: [away: number, towards: number];
}

/** Middle lines of the walls between the rooms upstairs. */
const wallAt = (id: string): number[] => house.walls.find((w) => w.id === id)!.from;
const [BED_E] = wallAt('f2-bedroom-e'); const [STAIR_W] = wallAt('f2-stair-w');
const BATH_S = wallAt('f2-bath-s')[1]; const STUDY_N = wallAt('f2-study-n')[1];
/** Half a partition wall, half the hut's. */
const HALF = 0.06;

const room = (id: RoomId, min: [number, number, number], max: [number, number, number], exposure: [number, number]): Room =>
  ({ id, min: new THREE.Vector3(...min), max: new THREE.Vector3(...max), exposure });

export const ROOMS: Record<RoomId, Room> = {
  hall: room('hall', [INNER.x0, 0.3, INNER.z0], [INNER.x1, 3.02, INNER.z1], [5.6, 3.73]),
  bed: room('bed', [INNER.x0, 3.3, INNER.z0], [BED_E - HALF, 6.02, INNER.z1], [9, 3.7]),
  bath: room('bath', [BED_E + HALF, 3.3, INNER.z0], [STAIR_W - HALF, 6.02, BATH_S - HALF], [8.5, 8.5]),
  study: room('study', [BED_E + HALF, 3.3, STUDY_N + HALF], [INNER.x1, 6.02, INNER.z1], [4.8, 3.0]),
  landing: room('landing', [BED_E + HALF, 3.3, BATH_S + HALF], [INNER.x1, 6.02, STUDY_N - HALF], [4.6, 4.6]),
};

/** The room a point in the house belongs to; the stairs count as the storey they lead to. */
export function roomAt(x: number, y: number, z: number): RoomId {
  if (y < 2.6) return 'hall';
  if (y > 6.05 || x > STAIR_W && z < STUDY_N) return 'landing';
  if (x < BED_E) return 'bed';
  if (z < BATH_S) return 'bath';
  return z > STUDY_N ? 'study' : 'landing';
}

/** Metres to the nearest side of a rectangle on the plan, positive inside it. */
const depthIn = (r: Rect, x: number, z: number): number => Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
/** Whether a point stands between the outside walls, on whatever storey. */
export const between = (p: THREE.Vector3Like): boolean => depthIn(INNER, p.x, p.z) >= 0;

/** 1 deep in the house, 0 outdoors, blending over the last metre and a half before the glass. */
export function insideness(p: THREE.Vector3): number {
  if (p.y < 0.2) return 0;
  // Up on the terrace only the stair hut is indoors.
  const d = p.y > 5.9 ? depthIn(HUT, p.x, p.z) - 2 * HALF + (6.4 - Math.min(p.y, 6.4)) * 2 : depthIn(OUTER, p.x, p.z);
  return THREE.MathUtils.smoothstep(d, -0.4, 1.2);
}

/** 0 in the light of a room .. 1 in that of the open air, changing over in a doorway; and how much of the sky is seen there: little close under the walls, rather more under the arbour's glass. */
export function airAt(p: THREE.Vector3Like): { out: number; open: number } {
  const { smoothstep } = THREE.MathUtils; const deep = p.y > 5.9 ? depthIn(HUT, p.x, p.z) : depthIn(OUTER, p.x, p.z);
  return { out: 1 - smoothstep(deep, -0.45, 0.6), open: p.y > 5.9 ? 0.8 : inGlasshouse(p) ? 0.62 : 0.42 + 0.44 * smoothstep(-deep, 0, 4) };
}

/** 0..1: how much of the view the house's shaded north side fills, near the front door. `south` as in `exposureAt`; `east`: how far the eyes look east, -1..1. */
export function facingShade(p: THREE.Vector3, south: number, east = 0): number {
  const north = OUTER.z0 - p.z;
  if (p.y > 2 || north < -1) return 0;
  const { smoothstep } = THREE.MathUtils;
  // Where one's look meets that wall, or passes it by.
  const aim = p.x + THREE.MathUtils.clamp(east / Math.max(0.2, south), -2, 2) * Math.max(0, north); const by = Math.max(OUTER.x0 - aim, aim - OUTER.x1);
  return (1 - 0.6 * smoothstep(north, 2.5, 7) - 0.4 * smoothstep(north, 9, 20)) * (1 - smoothstep(Math.max(OUTER.x0 - p.x, p.x - OUTER.x1), -0.5, 5)) * (1 - 0.75 * smoothstep(by, -0.6, 1.2)) * smoothstep(south, -0.1, 0.7);
}

/** How far one stands in the shade of the porch's roof, or looks north from before it into the shade of the woods; twice that where one looks along or at the wall beneath it. `south` as in `exposureAt`. */
export function inPorchShade(p: THREE.Vector3, south: number): number {
  if (p.y > 2.4) return 0;
  const { smoothstep } = THREE.MathUtils; const beyond = (r: { x0: number; z0: number; x1: number; z1: number }): number => Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.z0 - p.z, 0, p.z - r.z1));
  return Math.max((1 - smoothstep(beyond(PORCH), 0, 1)) * (2 - smoothstep(-south, -0.2, 0.7)), 0.7 * (1 - smoothstep(beyond({ x0: GATE.x - 1, z0: GATE.z + 0.5, x1: PORCH.x1, z1: PORCH.z0 }), 0, 3)) * smoothstep(-south, 0, 0.6));
}

/** What eyes make of a lamp-lit room at night, away from the south windows and towards them: with nothing brighter outside, lamps are let look like lamps, not like day. */
const LAMPS_AT_NIGHT: Record<RoomId, [number, number]> = { hall: [0.74, 0.98], bed: [0.9, 1.05], bath: [0.6, 0.6], study: [1.1, 1.15], landing: [0.7, 0.7] };

/** `south`: how far the eyes look south, -1..1. `eyes`: what the scene makes of it (SceneSpec.exposure.rooms). `lit`: 0..1, how far lamps light the room; they burn alike on a dull day, so eyes need not open as wide. */
export function exposureAt(p: THREE.Vector3, south: number, eyes: number | Partial<Record<RoomId, [number, number]>> = 1, lit = 0, night = false): number {
  const id = roomAt(p.x, p.y, p.z); const r = ROOMS[id];
  const { lerp } = THREE.MathUtils; const toward = THREE.MathUtils.smoothstep(south, -0.7, 0.5);
  const own = typeof eyes === 'number' ? eyes : eyes[id] ? lerp(...eyes[id], toward) : 1;
  const wide = lerp(r.exposure[0], r.exposure[1], toward);
  return wide * (night ? lerp(own, lerp(...LAMPS_AT_NIGHT[id], toward), lit) : lerp(own, Math.min(1, own), 0.8 * lit));
}

/** Storeys whose furniture can be in sight. From outdoors all of them; indoors a storey hides the others. */
export function storeysInSight(p: THREE.Vector3, shut: (door: string) => boolean): { ground: boolean; first: boolean; roof: boolean } {
  if (insideness(p) < 0.95 && p.y < 5.9) return { ground: true, first: true, roof: true };
  // On the stairs both ends stay drawn.
  // The lower flight belongs to the ground floor: whoever can look down the stairwell needs that drawn.
  const room = roomAt(p.x, p.y, p.z);
  const well = room === 'landing' ? insideness(p) > 0.5 : room !== 'hall' && !shut(room === 'bed' ? 'bedroom' : room);
  return { ground: p.y < 2.9 || well, first: p.y > 1.7 && p.y < 6.2, roof: p.y > 4.8 };
}

/** 0..1: how far one has walked out of the light of the house's lamps. */
export const awayFromHouse = (p: THREE.Vector3): number => THREE.MathUtils.smoothstep(-depthIn(OUTER, p.x, p.z), 9, 26);

/** What windows can throw back. */
export type Mirrored = RoomId;
const middle = (r: { min: THREE.Vector3; max: THREE.Vector3 }): THREE.Vector3 => r.min.clone().add(r.max).multiplyScalar(0.5);
/** Each one's walls, and where its picture is taken. */
export const MIRRORED = Object.fromEntries(Object.entries(ROOMS).map(([id, r]) => [id, { min: r.min, max: r.max, from: middle(r) }])) as Record<Mirrored, { min: THREE.Vector3; max: THREE.Vector3; from: THREE.Vector3 }>;
/** Which of these the panes show to someone at `p`; null: the sky. */
export function mirrored(p: THREE.Vector3): Mirrored | null {
  return insideness(p) > 0.5 ? roomAt(p.x, p.y, p.z) : null;
}

/** From this far outside, furniture behind the windows needs no shadows of its own. All of the arbour is near. */
export function farFromHouse(p: THREE.Vector3): boolean {
  return depthIn(OUTER, p.x, p.z) < -4.5 && !inGlasshouse(p, 0.5);
}

/** An opening to the outdoors on the ground plan: x0, z0, x1, z1. */
export type Gap = [number, number, number, number];

/** Windows and outside doors by the room they light. */
const GAPS = ((): Record<RoomId, Gap[]> => {
  const gaps: Record<RoomId, Gap[]> = { hall: [], bed: [], bath: [], study: [], landing: [] };
  for (const w of house.walls) {
    if (!('exterior' in w) || !w.exterior || w.level === 'f3') continue;
    const [x, z] = w.from as [number, number]; const [x2, z2] = w.to as [number, number];
    const long = Math.hypot(x2 - x, z2 - z); const dx = (x2 - x) / long; const dz = (z2 - z) / long;
    for (const o of w.openings ?? []) {
      const a = o.at - o.width / 2; const b = o.at + o.width / 2;
      // A step into the room behind it.
      const mid = [x + dx * o.at + (dx ? 0 : x > 0 ? -0.5 : 0.5), z + dz * o.at + (dz ? 0 : z > 0 ? -0.5 : 0.5)];
      gaps[roomAt(mid[0], w.level === 'f1' ? 0.3 : 3.3, mid[1])].push([x + dx * a, z + dz * a, x + dx * b, z + dz * b]);
    }
  }
  return gaps;
})();

/** Behind an open door upstairs, or on the way up there. Which of them really show is not worth reckoning. */
const UPSTAIRS: Gap[] = [...GAPS.bed, ...GAPS.bath, ...GAPS.study, ...GAPS.landing];
const BOTH: Gap[] = [...GAPS.hall, ...UPSTAIRS];

/** The openings through which the ground outside can be seen, or null where that could be from anywhere (outdoors, up by the terrace). */
export function gapsInSight(p: THREE.Vector3, shut: (door: string) => boolean): Gap[] | null {
  if (!between(p) || p.y < 0.2) return null;
  if (p.y < 0.6) return GAPS.hall;
  if (p.y < 3.2) return BOTH;
  if (p.y > 3.6) return null;
  const id = roomAt(p.x, p.y, p.z);
  if (id !== 'landing') return shut(id === 'bed' ? 'bedroom' : id) ? GAPS[id] : UPSTAIRS;
  if (!shut('bath') || !shut('study') || !shut('bedroom')) return UPSTAIRS;
  // The stair window hides behind the bathroom wall until one comes near the stairs.
  return p.x > 1 ? GAPS.landing : [];
}

/** Whether a round thing of radius r at (x, z) shows through one of the openings from (ex, ez). */
export function gapsSee(gaps: Gap[], ex: number, ez: number, x: number, z: number, r: number): boolean {
  return gaps.some(([x0, z0, x1, z1]) => {
    const long = Math.hypot(x1 - x0, z1 - z0); const dx = (x1 - x0) / long; const dz = (z1 - z0) / long;
    const from = (ex - x0) * dz - (ez - z0) * dx; const to = (x - x0) * dz - (z - z0) * dx;
    // Close to the glass, or on the near side of it: no use reckoning.
    if (Math.abs(from) < 1.2) return true;
    if (from * to > 0) return Math.abs(to) < r;
    const t = from / (from - to);
    const along = (ex + (x - ex) * t - x0) * dx + (ez + (z - ez) * t - z0) * dz;
    // Half a metre to spare, as lists are only renewed after such a step.
    const spare = 0.5 + r * t;
    return along > -spare && along < long + spare;
  });
}

/** The way out to the porch: with its door shut nothing shows through it. */
const isFront = (g: Gap): boolean => g[1] === g[3] && g[1] < OUTER.z0 + 0.5 && g[0] < -1.1 && g[2] > -1.1;

/** Whether, for somebody standing outside on the ground, the house hides a low round thing of radius r at (x, z): the line to it meets a wall away from any window,
 *  either on its way in or, right across the house, on its way out. `shut`: the front door is. */
export function behindHouse(eye: THREE.Vector3, x: number, z: number, r: number, shut = false): boolean {
  if (eye.y > 2) return false;
  const e = [eye.x, eye.z]; const p = [x, z]; const lo = [OUTER.x0, OUTER.z0]; const hi = [OUTER.x1, OUTER.z1];
  return [0, 1].some((a) => {
    const side = e[a] > (lo[a] + hi[a]) / 2 ? 1 : -1; const wall = side > 0 ? hi[a] : lo[a]; const b = 1 - a;
    // Outside this wall, and the thing wholly behind it.
    if (side * (e[a] - wall) < 0.3 || side * (wall - p[a]) < r) return false;
    const t = (wall - e[a]) / (p[a] - e[a]);
    // As in gapsSee: half a metre to spare.
    const at = e[b] + (p[b] - e[b]) * t; const spare = 0.5 + r * t;
    if (at < lo[b] + spare || at > hi[b] - spare) return false;
    const solid = (w: number): boolean => !gapsSee(GAPS.hall.filter((g) => Math.abs(g[a] - g[a + 2]) < 0.01 && Math.abs(g[a] - w) < 0.5 && !(shut && isFront(g))), eye.x, eye.z, x, z, r);
    if (solid(wall)) return true;
    const back = side > 0 ? lo[a] : hi[a]; if (side * (back - p[a]) < 0) return false;
    const u = (back - e[a]) / (p[a] - e[a]); const out = e[b] + (p[b] - e[b]) * u; const free = 0.5 + r * u;
    return out > lo[b] + free && out < hi[b] - free && solid(back);
  });
}
