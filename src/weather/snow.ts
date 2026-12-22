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
