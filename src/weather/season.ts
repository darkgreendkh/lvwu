import { HILL } from '../layout/hill';
import type { SceneSpec } from '../scenes';
import { WEATHER } from './state';

/** The share of broadleaf twigs missing from the crowns in each season: `SHED` in blender/plants.py. */
export const SHED: Record<SceneSpec['plants'], number> = { spring: 0.22, summer: 0, autumn: 0.16, winter: 0.55 };

/** The year as shaders see it: 1 in its own season, else 0. Summer is none of them. */
export const SEASON = { spring: { value: 0 }, autumn: { value: 0 }, /** SHED of the season shown. */ bare: { value: 0 } };

export function setSeason(plants: SceneSpec['plants']): void {
  SEASON.spring.value = plants === 'spring' ? 1 : 0;
  SEASON.autumn.value = plants === 'autumn' ? 1 : 0;
  SEASON.bare.value = SHED[plants];
}

/** For everything that grows or lies about outdoors. */
export function bindSeason(s: { uniforms: Record<string, { value: unknown }> }): void {
  s.uniforms.snow = WEATHER.snow;
  s.uniforms.spring = SEASON.spring; s.uniforms.autumn = SEASON.autumn; s.uniforms.bare = SEASON.bare;
}

/** `treeTone(xz)`: no two broadleaf trees turn at the same pace. One value per tree, near and far. */
export const TREE_TONE_GLSL = /* glsl */`
uniform float spring, autumn;
vec3 treeTone(vec2 stem) {
  // The old ginkgo in the temple's court turns all to gold.
  if (distance(stem, vec2(${HILL.temple.ginkgo[0].toFixed(1)}, ${HILL.temple.ginkgo[1].toFixed(1)})) < 0.5) return mix(vec3(1.05, 1.12, 0.8), vec3(2.1, 1.75, 0.42), autumn);
  float t = 0.5 + 0.5 * sin(stem.x * 5.1 + stem.y * 3.3);
  return mix(vec3(1.0), mix(vec3(0.72, 1.10, 1.0), vec3(1.12, 0.84, 0.9), t), autumn) * mix(vec3(1.0), mix(vec3(1.02, 1.26, 0.85), vec3(1.34, 1.42, 0.95), t), spring);
}`;

/** `lawnTone()`: a factor on the summer lawn, for blades and the ground between them. */
export const LAWN_TONE_GLSL = /* glsl */`
uniform float spring, autumn;
vec3 lawnTone() { return mix(vec3(1.0), vec3(1.32, 1.06, 0.72), autumn) * mix(vec3(1.0), vec3(0.88, 1.16, 0.70), spring); }`;

/** Sunlight that has passed through a leaf. */
export const THROUGH_GLSL = 'mix(mix(vec3(1.25, 1.35, 0.5), vec3(1.35, 1.08, 0.55), autumn), vec3(1.0), snow)';
