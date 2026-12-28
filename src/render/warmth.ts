import * as THREE from 'three';
import { OUTER } from '../layout/house';

/** Colour of every lamp, and of the hearth. */
export const LAMP_COLOR = [1, 0.77, 0.54] as const;
/** The lamp in the fridge is a cool one. */
export const FRIDGE_COLOR = [0.86, 0.93, 1] as const;
export const FIRE_COLOR = [1, 0.4, 0.115] as const;

/** Where lamp light comes from as seen by things without baked light: rain, flakes, the terrace's plants and cloth, the outer face of doors.
 *  `from`: which lamps feed a spot, and the irradiance each throws there at arm's length, by eye beside the baked light. */
const SOUTH = OUTER.z1 + 0.6;
const SPOTS: { at: [number, number, number]; from: Record<string, number> }[] = [
  { at: [-2.6, 1.7, SOUTH], from: { living: 0.24, 'floor-lamp': 0.08, fire: 0.08 } }, { at: [3.6, 1.7, SOUTH], from: { 'dining-pendant': 0.22, living: 0.08, kitchen: 0.08 } },
  { at: [0.6, 4.7, SOUTH], from: { study: 0.2, bedroom: 0.14, 'desk-lamp': 0.08, 'bed-lamp': 0.04 } }, { at: [-1.1, 1.9, OUTER.z0 - 0.6], from: { porch: 1.2 } }, { at: [-3.6, 2.3, OUTER.z0 - 1.6], from: { porch: 0.8 } }, { at: [-6.35, 2.55, -13.95], from: { porch: 0.8 } },
  { at: [-4.53, 0.75, -10.6], from: { porch: 0.3 } },
  { at: [-5.5, 2.1, SOUTH], from: { garden: 1.3 } }, { at: [7, 2.1, SOUTH], from: { garden: 1.3 } }, { at: [0.4, 8.35, -1.9], from: { roof: 1.3 } }, { at: [1.9, 0.3, 11.2], from: { garden: 0.5 } },
  { at: [-8.35, 2.5, 2.45], from: { glasshouse: 1.3, living: 0.1, fire: 0.06 } },
];
export const SPOT_COUNT = SPOTS.length;
/** xyz: where, w: how strongly it burns right now; 0 by day, when none of it shows. */
export const NEAR_LAMPS = { value: SPOTS.map(({ at }) => new THREE.Vector4(...at, 0)) };

/** `level`: 0..1 for every lamp. */
export function setNearLamps(level: (id: string) => number): void {
  SPOTS.forEach(({ from }, i) => { NEAR_LAMPS.value[i].w = 2 * Object.entries(from).reduce((sum, [id, share]) => sum + share * level(id), 0); });
}

/** `lampsNear(p)`: irradiance of the lamps round about, from no particular side. */
export const NEAR_LAMPS_GLSL = /* glsl */`
uniform vec4 nearLamps[${SPOT_COUNT}];
vec3 lampsNear(vec3 p) {
  float sum = 0.0;
  for (int i = 0; i < ${SPOT_COUNT}; i++) { vec3 d = p - nearLamps[i].xyz; sum += nearLamps[i].w / (1.0 + dot(d, d)); }
  return vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * sum;
}
// The same on something that faces n: more from the lamps before it, some from all round.
vec3 lampsNear(vec3 p, vec3 n) {
  float sum = 0.0;
  for (int i = 0; i < ${SPOT_COUNT}; i++) { vec3 d = nearLamps[i].xyz - p; float r2 = dot(d, d); sum += nearLamps[i].w / (1.0 + r2) * (0.22 + 0.95 * max(0.0, dot(n, d) / sqrt(r2 + 1e-6))); }
  return vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * sum;
}`;

/** So many lamps of the house light somebody at a time; closer than this to a bulb it gets no brighter, metres squared. */
export const ROUND = 6; export const NEAR = 0.15;
/** `lampsRoundAt(p, n)`: irradiance on a surface facing n, eased off close by as on the walls. */
export const LAMPS_ROUND_GLSL = /* glsl */`
uniform vec4 lampsRound[${ROUND}];
float lampsRoundAt(vec3 p, vec3 n) {
  float sum = 0.0;
  for (int i = 0; i < ${ROUND}; i++) { vec3 d = lampsRound[i].xyz - p; float r2 = dot(d, d); sum += lampsRound[i].w / (${NEAR} + r2) * max(0.0, (dot(n, d) / sqrt(r2 + 1e-6) + 0.2) / 1.2); }
  return sum / (1.0 + 1.6 * sum);
}`;
