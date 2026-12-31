import { GLASSHOUSE, glassAt } from '../layout/glasshouse';
import { PORCH, porchRoofAt } from '../layout/porch';
import type * as THREE from 'three';
import { SHELTER_GLSL, shelterUniforms } from './shelter';
import { WEATHER } from './state';

/** `rings(at, t, wide)`: slope of the water where drops have just struck, `at` in metres; `wide` is what one dot of the picture covers there: rings too fine for it fade.
 *  A drop leaves a whole set of rings, one inside the other. The short waves run ahead, the longer ones follow, and the middle comes to rest first. */
export const RINGS_GLSL = /* glsl */`
vec3 hash3(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec2 ringLayer(vec2 at, float t, float cell, float every, float wide) {
  vec2 id = floor(at / cell); vec2 sum = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(i, j);
    vec3 h = hash3(c);
    float beat = t / every + h.z; float age = fract(beat);
    // A new spot every time, and a new size of drop.
    vec3 drop = hash3(c + floor(beat) * 17.31);
    vec2 d = at - (c + 0.15 + 0.7 * drop.xy) * cell; float r = length(d);
    // The outermost ring slows down a little as it goes.
    float front = cell * 1.12 * age * (1.25 - 0.25 * age); float behind = front - r;
    if (behind < -0.02) continue;
    float gap = cell * (0.075 + 0.05 * age);
    float x = max(behind, 0.0);
    // Rings stand closer together toward the front.
    float turn = 6.2832 * x / (gap * (1.0 + 0.55 * x / front));
    float size = smoothstep(-0.02, gap * 0.4, behind) * exp(-2.1 * x / front) * smoothstep(0.0, 0.03, r) * (1.0 - age) * smoothstep(0.0, 0.06, age) * (0.45 + 0.55 * drop.z);
    sum += d / max(r, 1e-4) * sin(turn) * size;
  }
  return sum * (1.0 - smoothstep(0.025, 0.08, wide / cell));
}
vec2 rings(vec2 at, float t, float wide) { return ringLayer(at, t, 0.52, 1.9, wide) + ringLayer(at.yx + 7.7, t, 0.37, 1.45, wide).yx * 0.8; }`;

/** How much darker water makes a bare surface that has soaked itself full, by colour. */
const SOAK = [0.58, 0.59, 0.59];
/** What is left of a colour in the rain. `sealed`, 0..1: how much of the water its paint keeps out. The shader below reckons the same. */
export const wetShade = (soaked: number, sealed: number): number => 1 - SOAK[0] * soaked * (1 - sealed);

const ROOF = GLASSHOUSE.roof; const P = PORCH.roof; const G = (v: number): string => v.toFixed(3);
const PARS = /* glsl */`
uniform float wet; uniform float rainfall; uniform float clock; uniform sampler2D patches;
${SHELTER_GLSL}
${RINGS_GLSL}
/** 1 under the roof of the porch, the face of the wall behind it included; 1 under that or the glass of the arbour. */
float underPorch(vec3 p) { return p.x > ${G(P.x0 + 0.01)} && p.x < ${G(P.x1 - 0.01)} && p.z > ${G(P.z0 + 0.01)} && p.z < ${G(P.z1 + 0.02)} && p.y < ${G(porchRoofAt(0))} + p.z * ${G(porchRoofAt(1) - porchRoofAt(0))} ? 1.0 : 0.0; }
/** 0..1: how deep under the porch, from the edge of its roof inwards. */
float deepInPorch(vec3 p) { return underPorch(p) * smoothstep(0.0, 1.1, min(min(p.x - ${G(P.x0)}, ${G(P.x1)} - p.x), p.z - ${G(P.z0)})); }
/** Under the porch most of what a glossy thing would mirror is not sky but its roof, or the wall of the house: how much of the sky's gleam is left in the direction r. */
float skyUnderPorch(vec3 p, vec3 r) {
  if (underPorch(p) < 0.5) return 1.0;
  float wall = r.z > 0.01 ? (${G(P.z1)} - p.z) / r.z : 99.0; float up = r.y > 0.01 ? (${G(porchRoofAt((P.z0 + P.z1) / 2))} - p.y) / r.y : 99.0;
  vec2 at = p.xz + r.xz * up; vec2 off = vec2(max(${G(P.x0)} - at.x, at.x - ${G(P.split)}), ${G(P.z0)} - at.y);
  float boards = up < 98.0 ? 1.0 - smoothstep(-0.15, 0.5, max(off.x, off.y)) : 0.0;
  return 1.0 - 0.8 * max(boards, (1.0 - smoothstep(4.0, 9.0, wall)) * step(wall, 98.0));
}
float underGlass(vec3 p) { return underPorch(p) > 0.5 || (p.x > ${G(ROOF.x0)} && p.x < ${G(ROOF.x1)} && p.z > ${G(ROOF.z0)} && p.z < ${G(ROOF.z1)} && p.y < ${G(glassAt(0))} + p.x * ${G(glassAt(1) - glassAt(0))}) ? 1.0 : 0.0; }
/** Their sides are open: how much is blown in there, less and less from the edge of the floor. */
float blownIn(vec3 p) {
  float deep = p.z < ${G(P.z1 + 0.02)} ? min(min(p.x - ${G(PORCH.x0)}, ${G(PORCH.x1)} - p.x), p.z - ${G(PORCH.z0)}) : min(p.x - ${G(GLASSHOUSE.x0)}, min(p.z - ${G(GLASSHOUSE.z0)}, ${G(GLASSHOUSE.z1)} - p.z));
  return underGlass(p) * (1.0 - smoothstep(-0.05, 0.75, deep + 0.7 * (texture2D(patches, p.xz / 1.7).b - 0.5)));
}
/** How soaked a spot is and whether water stands on it; set by soakAt, read by the lines below. */
float soaked = 0.0; float puddle = 0.0;`;

export function bindWet(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.uniforms.wet = WEATHER.wet; s.uniforms.rainfall = WEATHER.rain; s.uniforms.clock = WEATHER.clock;
  s.uniforms.patches = WEATHER.patches;
  Object.assign(s.uniforms, shelterUniforms());
}

/** Rain on built surfaces under the open sky: darker, glossier, with shallow water where the noise dips. `at` holds the world position;
 *  `pools`: water can stand on it (boards, not cushions). `sealed`: GLSL for how much its paint keeps out. `soft`: moss, which drinks the rain and never shines. */
export function wetSurface(fragment: string, at: string, pools = true, sealed = '0.0', soft = false): string {
  return fragment.replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (wet > 0.0) {
        // From the surface itself: normals smoothed over a corner would let water stand on the side of a board.
        vec3 facing = normalize(cross(dFdx(${at}), dFdy(${at}))); float upward = facing.y;
        vec3 plain = normalize(mix((viewMatrix * vec4(facing, 0.0)).xyz, nonPerturbedNormal, smoothstep(0.4, 0.7, dot((viewMatrix * vec4(facing, 0.0)).xyz, nonPerturbedNormal))));
        normal = normalize(normal + plain - nonPerturbedNormal);
        float level = smoothstep(0.75, 0.97, upward);
        // Walls take only what the wind blows at them, most of it low down, and little of that under eaves or a porch.
        float under = openSky(${at} + vec3(0.0, 0.02, 0.0));
        float splashed = 1.0 - smoothstep(0.35, 1.3, ${at}.y);
        float eaves = level < 0.5 ? mix(0.4, 1.0, openSky(${at} + vec3(facing.x, 0.0, facing.z) * 0.35)) : 1.0;
        float blown = blownIn(${at} + facing * 0.02);
        soaked = wet * mix(mix(0.35, 0.85, splashed) * smoothstep(-0.2, 0.1, upward) * eaves * max(1.0 - underGlass(${at} + facing * 0.1), blown), max(under, 0.85 * blown), level);
        float dip = texture2D(patches, ${at}.xz / 3.1).b * 0.65 + texture2D(patches, ${at}.zx / 0.83).b * 0.35;
        puddle = ${pools ? '1.0' : '0.0'} * wet * level * under * smoothstep(0.52, 0.64, dip);
        float porous = 1.0 - metalnessFactor;
        diffuseColor.rgb *= 1.0 - vec3(${SOAK.map((v) => v.toFixed(2)).join(', ')}) * soaked * porous * (1.0 - ${sealed});
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${soft ? '0.92' : pools ? '0.22' : '0.48'}), soaked * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.05, puddle);
        normal = normalize(mix(normal, plain, max(soaked * 0.45, puddle)));
        float near = 1.0 - smoothstep(5.0, 13.0, length(vViewPosition));
        float wide = max(length(dFdx(${at}.xz)), length(dFdy(${at}.xz)));
        if (puddle * near * rainfall > 0.01) {
          vec2 ring = rings(${at}.xz * 1.6, clock, 1.6 * wide) * 0.13 * puddle * near * rainfall;
          normal = normalize(normal + (viewMatrix * vec4(ring.x, 0.0, ring.y, 0.0)).xyz);
        }
      }`);
}
