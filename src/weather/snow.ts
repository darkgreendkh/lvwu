import { WEATHER } from './state';

/** Snow on things that grow or lie about outdoors. What is built carries modelled snow instead (blender/snow.py). */
export const SNOW_COLOR = 'vec3(0.80, 0.815, 0.84)';

export function bindSnow(s: { uniforms: Record<string, { value: unknown }> }): void { s.uniforms.snow = WEATHER.snow; }

/** `winterTwig(c, tint, up)`: a twig picture in its season's colours. `tint` is meant for leaves and needles, not for snow and wood;
 *  `up`: how far the side one sees faces the sky, -1..1. Snow lies on top, so from below a twig shows its dark underside. */
export const TWIG_GLSL = /* glsl */`
uniform float snow;
vec3 winterTwig(vec3 c, vec3 tint, float up) {
  if (snow < 0.5) return c * tint;
  float white = smoothstep(0.28, 0.5, c.b);
  float needles = smoothstep(1.02, 1.2, c.g / max(c.r, 1e-4)) * (1.0 - white);
  vec3 light = vec3(dot(tint, vec3(0.4)) + 0.2);
  return mix(c, vec3(0.07, 0.075, 0.055), white * 0.85 * (1.0 - smoothstep(-0.55, 0.05, up))) * mix(light, tint, needles);
}`;

/** `settle(up, lumps)`: 0..1, how much snow holds on a surface that faces up by `up`; `lumps` 0..1 breaks its edge. */
export const SETTLE_GLSL = /* glsl */`
uniform float snow;
float settle(float up, float lumps) { return snow * smoothstep(0.52, 0.74, up + (lumps - 0.5) * 0.5); }`;

/** Sparks of single crystals in the sun: `glitter(p, v)` for world position p and view direction v (surface to eye), a factor on
 *  the sunlit colour. They hang on the crystals, not on time: they twinkle as one walks and rest as one stands. */
const GLITTER_GLSL = /* glsl */`
vec3 crystal(ivec3 cell) {
  uvec3 h = uvec3(cell) * 1664525u + 1013904223u;
  h.x += h.y * h.z; h.y += h.z * h.x; h.z += h.x * h.y; h ^= h >> 16u; h.x += h.y * h.z; h.y += h.z * h.x; h.z += h.x * h.y;
  return vec3(h >> 8u) / 16777216.0;
}
float sparks(vec3 p, float size, vec3 halfway) {
  vec3 facet = normalize(crystal(ivec3(floor(p / size))) * 2.0 - 1.0);
  return pow(max(dot(facet, halfway), 0.0), 500.0);
}
float glitter(vec3 p, vec3 v) {
#if NUM_DIR_LIGHTS > 0
  float far = length(cameraPosition - p);
  if (far > 30.0) return 0.0;
  vec3 halfway = normalize(v + inverseTransformDirection(directionalLights[0].direction, viewMatrix));
  // Crystals merge with distance, so that a spark is never much smaller than a pixel.
  float step2 = max(log2(far * 0.0022 / 0.003), 0.0); float size = 0.003 * exp2(floor(step2));
  return mix(sparks(p, size, halfway), sparks(p, size * 2.0, halfway), fract(step2)) * 9.0 * (1.0 - smoothstep(12.0, 30.0, far));
#else
  return 0.0;
#endif
}`;

/** Adds the sparks to a lit material. `at`: varying with the world position; `amount`: how much of the spot is snow. */
export function sparkle(fragment: string, at: string, amount: string): string {
  return fragment.replace('void main() {', `${GLITTER_GLSL}\nvoid main() {`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (${amount} > 0.01 && reflectedLight.directDiffuse.g > 0.01) reflectedLight.directSpecular += reflectedLight.directDiffuse * ${amount} * glitter(${at}, normalize(cameraPosition - ${at}));`);
}
