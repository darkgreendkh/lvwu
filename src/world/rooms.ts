import * as THREE from 'three';
import house from '../../layout/house.json';

export type RoomId = 'hall' | 'bed' | 'bath' | 'study' | 'landing';

export interface Room {
  id: RoomId;
  /** Inside faces of its walls: reflections are fitted to this box. */
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** Eye adaptation looking away from the big south windows, and towards them. */
  exposure: [away: number, towards: number];
}

const room = (id: RoomId, min: [number, number, number], max: [number, number, number], exposure: [number, number]): Room =>
  ({ id, min: new THREE.Vector3(...min), max: new THREE.Vector3(...max), exposure });

export const ROOMS: Record<RoomId, Room> = {
  hall: room('hall', [-5.75, 0.3, -3.75], [5.75, 3.02, 3.75], [5.6, 3.73]),
  bed: room('bed', [-5.75, 3.3, -3.75], [-0.3, 6.02, 3.75], [9, 3.7]),
  bath: room('bath', [-0.18, 3.3, -3.75], [3.43, 6.02, -0.6], [17, 17]),
  study: room('study', [-0.18, 3.3, 0.72], [5.75, 6.02, 3.75], [4.8, 3.0]),
  landing: room('landing', [-0.18, 3.3, -0.48], [5.75, 6.02, 0.6], [11, 11]),
};

/** The room a point in the house belongs to; the stairs count as the storey they lead to. */
export function roomAt(x: number, y: number, z: number): RoomId {
  if (y < 2.6) return 'hall';
  if (y > 6.05 || x > 3.49 && z < 0.66) return 'landing';
  if (x < -0.24) return 'bed';
  if (z < -0.54) return 'bath';
  return z > 0.66 ? 'study' : 'landing';
}

/** 1 deep in the house, 0 outdoors, blending over the last metre and a half before the glass. */
export function insideness(p: THREE.Vector3): number {
  if (p.y < 0.2) return 0;
  // Up on the terrace only the stair hut is indoors.
  const d = p.y > 5.9 ? Math.min(p.x - 3.55, 5.88 - p.x, p.z + 3.88, 0.5 - p.z) + (6.4 - Math.min(p.y, 6.4)) * 2 : Math.min(p.x + 6, 6 - p.x, p.z + 4, 4 - p.z);
  return THREE.MathUtils.smoothstep(d, -0.4, 1.2);
}

/** 0..1: how much of the view the house's shaded north side fills, near the front door. `south` as in `exposureAt`. */
export function facingShade(p: THREE.Vector3, south: number): number {
  if (p.y > 2 || p.z > -3) return 0;
  const { smoothstep } = THREE.MathUtils;
  return (1 - smoothstep(-p.z, 7, 11)) * (1 - smoothstep(Math.abs(p.x), 5.5, 8)) * smoothstep(south, -0.1, 0.7);
}

/** `south`: how far the eyes look south, -1..1. `eyes`: what the scene makes of it (SceneSpec.exposure.rooms). */
export function exposureAt(p: THREE.Vector3, south: number, eyes: number | Partial<Record<RoomId, [number, number]>> = 1): number {
  const id = roomAt(p.x, p.y, p.z); const r = ROOMS[id];
  const { lerp } = THREE.MathUtils; const toward = THREE.MathUtils.smoothstep(south, -0.7, 0.5);
  const own = typeof eyes === 'number' ? eyes : eyes[id] ? lerp(...eyes[id], toward) : 1;
  return lerp(r.exposure[0], r.exposure[1], toward) * own;
}

/** Storeys whose furniture can be in sight. From outdoors all of them; indoors a storey hides the others. */
export function storeysInSight(p: THREE.Vector3): { ground: boolean; first: boolean; roof: boolean } {
  if (insideness(p) < 0.95 && p.y < 5.9) return { ground: true, first: true, roof: true };
  // On the stairs both ends stay drawn.
  return { ground: p.y < 2.9, first: p.y > 1.7 && p.y < 6.2, roof: p.y > 4.8 };
}

/** From this far outside, furniture behind the windows needs no shadows of its own. */
export function farFromHouse(p: THREE.Vector3): boolean {
  return Math.max(Math.abs(p.x) - 6, Math.abs(p.z) - 4) > 4.5;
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
      const mid = [x + dx * o.at, z + dz * o.at];
      gaps[roomAt(mid[0] * 0.92, w.level === 'f1' ? 0.3 : 3.3, mid[1] * 0.88)].push([x + dx * a, z + dz * a, x + dx * b, z + dz * b]);
    }
  }
  return gaps;
})();

/** Behind an open door upstairs, or on the way up there. Which of them really show is not worth reckoning. */
const UPSTAIRS: Gap[] = [...GAPS.bed, ...GAPS.bath, ...GAPS.study, ...GAPS.landing];
const BOTH: Gap[] = [...GAPS.hall, ...UPSTAIRS];

/** The openings through which the ground outside can be seen, or null where that could be from anywhere (outdoors, up by the terrace). */
export function gapsInSight(p: THREE.Vector3, shut: (door: string) => boolean): Gap[] | null {
  if (Math.abs(p.x) > 5.75 || Math.abs(p.z) > 3.75 || p.y < 0.2) return null;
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

/** Whether, for somebody standing outside on the ground, the house hides a low round thing of radius r at (x, z): the line to it meets a wall away from any window. */
export function behindHouse(eye: THREE.Vector3, x: number, z: number, r: number): boolean {
  if (eye.y > 2) return false;
  const e = [eye.x, eye.z]; const p = [x, z]; const half = [6, 4];
  return [0, 1].some((a) => {
    const side = Math.sign(e[a]); const wall = side * half[a]; const b = 1 - a;
    // Outside this wall, and the thing wholly behind it.
    if (side * (e[a] - wall) < 0.3 || side * (wall - p[a]) < r) return false;
    const t = (wall - e[a]) / (p[a] - e[a]);
    // As in gapsSee: half a metre to spare.
    if (Math.abs(e[b] + (p[b] - e[b]) * t) > half[b] - 0.5 - r * t) return false;
    return !gapsSee(GAPS.hall.filter((g) => Math.abs(g[a] - g[a + 2]) < 0.01 && g[a] * side > 0), eye.x, eye.z, x, z, r);
  });
}
