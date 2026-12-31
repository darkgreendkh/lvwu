import * as THREE from 'three';
import { OUTER } from '../layout/house';
import uphill from '../../layout/hill-lamps.json';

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
  { at: [0.6, 4.7, SOUTH], from: { study: 0.2, bedroom: 0.14, 'desk-lamp': 0.08, 'bed-lamp': 0.04 } }, { at: [-1.1, 1.9, OUTER.z0 - 0.6], from: { porch: 1.2 } }, { at: [-3.6, 2.3, OUTER.z0 - 1.6], from: { porch: 0.8 } }, { at: [-3.05, 2.2, -18.8], from: { porch: 0.8 } },
  { at: [-2.7, 0.75, -12.6], from: { porch: 0.3 } },
  // The paper lanterns in the great maple, and the light under the bench.
  { at: [6.1, 2.9, -15.6], from: { porch: 1.1 } }, { at: [1.4, 3.2, -13.2], from: { porch: 1.0 } }, { at: [3.0, 0.5, -13.0], from: { porch: 0.5 } },
  { at: [-5.5, 2.1, SOUTH], from: { garden: 1.3 } }, { at: [7, 2.1, SOUTH], from: { garden: 1.3 } }, { at: [0.4, 8.35, -1.9], from: { roof: 1.3 } }, { at: [1.9, 0.3, 11.2], from: { garden: 0.5 } },
  { at: [-8.35, 2.5, 2.45], from: { glasshouse: 1.3, living: 0.1, fire: 0.06 } },
];
export const SPOT_COUNT = SPOTS.length;
/** The lamp in the garden gate, and how strongly it burns: the steps behind it are baked with the hill, which knows only its own lamps. */
export const GATE_LAMP = { at: SPOTS[5].at, power: { value: 0 } };
/** xyz: where, w: how strongly it burns right now; 0 by day, when none of it shows. */
export const NEAR_LAMPS = { value: SPOTS.map(({ at }) => new THREE.Vector4(...at, 0)) };

/** The lamps on the hill, too many for all to count: whoever is up there has the nearest. */
const UPHILL = (['tea', 'temple'] as const).flatMap((id) => (uphill[id] as number[][]).map(([x, y, z, watts]) => ({ x, y, z, id, share: 0.055 * watts })));
/** `level`: 0..1 for every lamp. `eye`: given while somebody is on the hill. */
export function setNearLamps(level: (id: string) => number, eye: THREE.Vector3 | null = null): void {
  GATE_LAMP.power.value = 8 * SPOTS[5].from.porch * level('porch');
  if (eye) {
    const near = UPHILL.map((l) => ({ l, d: (l.x - eye.x) ** 2 + (l.y - eye.y) ** 2 + (l.z - eye.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, SPOT_COUNT); const last = near[SPOT_COUNT - 1].d;
    // The farthest of them fade out before others take their places.
    SPOTS.forEach((_, i) => { const { l, d } = near[i]; NEAR_LAMPS.value[i].set(l.x, l.y, l.z, l.share * level(l.id) * Math.min(1, (last - d) / (0.25 * last))); }); return;
  }
  SPOTS.forEach(({ at }, i) => { NEAR_LAMPS.value[i].set(...at, 0); });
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
