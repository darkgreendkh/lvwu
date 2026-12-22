import type * as THREE from 'three';
import { SHELTER_GLSL, shelterUniforms } from './shelter';
import { WEATHER } from './state';

/** `rings(at, t)`: slope of the water where drops have just struck, `at` in metres. */
export const RINGS_GLSL = /* glsl */`
vec3 hash3(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec2 ringLayer(vec2 at, float t, float cell, float every) {
  vec2 id = floor(at / cell); vec2 sum = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(i, j);
    vec3 h = hash3(c);
    float beat = t / every + h.z; float age = fract(beat);
    // A new spot every time.
    vec2 spot = (c + 0.15 + 0.7 * hash3(c + floor(beat) * 17.31).xy) * cell;
    vec2 d = at - spot; float r = length(d);
    float front = age * cell * 1.25;
    float x = (r - front) / (cell * 0.075);
    sum += d / max(r, 1e-4) * sin(x * 3.0) * exp(-x * x) * (1.0 - age) * (1.0 - age);
  }
  return sum;
}
vec2 rings(vec2 at, float t) { return ringLayer(at, t, 0.24, 0.9) + ringLayer(at + 7.7, t * 1.13, 0.37, 1.2) * 0.8; }`;

const PARS = /* glsl */`
uniform float wet; uniform float rainfall; uniform float clock; uniform sampler2D patches;
${SHELTER_GLSL}
${RINGS_GLSL}
/** How soaked a spot is and whether water stands on it; set by soakAt, read by the lines below. */
float soaked = 0.0; float puddle = 0.0;`;

export function bindWet(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.uniforms.wet = WEATHER.wet; s.uniforms.rainfall = WEATHER.rain; s.uniforms.clock = WEATHER.clock;
  s.uniforms.patches = WEATHER.patches;
  Object.assign(s.uniforms, shelterUniforms());
}

/** Rain on built surfaces under the open sky: darker, glossier, with shallow water where the noise dips. `at` holds the world position;
 *  `pools`: water can stand on it (boards, not cushions). */
export function wetSurface(fragment: string, at: string, pools = true): string {
  return fragment.replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (wet > 0.0) {
        // From the surface itself: normals smoothed over a corner would let water stand on the side of a board.
        vec3 facing = normalize(cross(dFdx(${at}), dFdy(${at}))); float upward = facing.y;
        vec3 plain = normalize(mix((viewMatrix * vec4(facing, 0.0)).xyz, nonPerturbedNormal, smoothstep(0.4, 0.7, dot((viewMatrix * vec4(facing, 0.0)).xyz, nonPerturbedNormal))));
        normal = normalize(normal + plain - nonPerturbedNormal);
        float level = smoothstep(0.75, 0.97, upward);
        // Walls take only what the wind blows at them, most of it low down.
        float under = openSky(${at} + vec3(0.0, 0.02, 0.0));
        float splashed = 1.0 - smoothstep(0.35, 1.3, ${at}.y);
        soaked = wet * mix(mix(0.35, 0.85, splashed) * smoothstep(-0.2, 0.1, upward), under, level);
        float dip = texture2D(patches, ${at}.xz / 3.1).b * 0.65 + texture2D(patches, ${at}.zx / 0.83).b * 0.35;
        puddle = ${pools ? '1.0' : '0.0'} * wet * level * under * smoothstep(0.52, 0.64, dip);
        float porous = 1.0 - metalnessFactor;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.41, 0.41), soaked * porous);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, ${pools ? '0.22' : '0.48'}), soaked * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.05, puddle);
        normal = normalize(mix(normal, plain, max(soaked * 0.45, puddle)));
        float near = 1.0 - smoothstep(5.0, 13.0, length(vViewPosition));
        if (puddle * near * rainfall > 0.01) {
          vec2 ring = rings(${at}.xz, clock) * 0.16 * puddle * near * rainfall;
          normal = normalize(normal + (viewMatrix * vec4(ring.x, 0.0, ring.y, 0.0)).xyz);
        }
      }`);
}
