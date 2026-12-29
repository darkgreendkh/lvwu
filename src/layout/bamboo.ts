import { groundHeight } from './grounds';
import { LANTERNS, inGrove, onWay, rectAway } from './hill';
import { chance } from './trees';

/** One culm of bamboo: which of the drawn ones it is, how tall against that one, how it leans (radians) and turns. */
export interface Culm { x: number; y: number; z: number; kind: number; tall: number; wide: number; yaw: number; lean: [number, number] }
/** So many different culms are drawn. */
export const CULMS = 6;
let grown: readonly Culm[] | null = null;
/** No culm comes up through a lantern, nor close enough to lean over one. */
const byLantern = (x: number, z: number): boolean => LANTERNS.some((l) => Math.hypot(l.x - x, l.z - z) < 0.3 * l.s + 0.42);
/** The grove on either side of the path, with gaps where light falls in; lower toward the east, where the temple looks over it. blender/hill.py lets the same ones shade the ground. */
export const bamboo = (): readonly Culm[] => grown ??= grow();
function grow(): Culm[] {
  const out: Culm[] = []; const at = (v: number): number => (v - 0.5) * 2;
  for (let i = 0; i < 46; i++) for (let j = 0; j < 36; j++) {
    const x = -22 + i * 0.6 + 0.27 * at(chance(i, j, 31)); const z = -45.5 + j * 0.6 + 0.27 * at(chance(i, j, 32));
    const gap = Math.sin(x * 0.83 + 1.2 * Math.sin(z * 0.41)) * Math.cos(z * 0.71 + 0.9 * Math.sin(x * 0.37 + 2));
    if (!inGrove(x, z) || onWay(x, z, 0.42 + 0.25 * chance(i, j, 33)) || rectAway(x, z, 7, -34.4, 7, 6.4) <= 0 || gap < -0.62 || byLantern(x, z) || chance(i, j, 34) < 0.08) continue;
    const low = x > -9 ? Math.min(1, 0.72 + Math.max(0, -3.6 - x) * 0.1) : 1;
    out.push({ x, y: groundHeight(x, z) - 0.05, z, kind: Math.floor(chance(i, j, 35) * CULMS), tall: (0.72 + 0.3 * chance(i, j, 36)) * low, wide: 0.9 + 0.2 * chance(i, j, 37), yaw: chance(i, j, 38) * Math.PI * 2, lean: [0.05 * at(chance(i, j, 39)), 0.05 * at(chance(i, j, 40))] });
  }
  return out;
}
