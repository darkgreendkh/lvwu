import * as THREE from 'three';
import { GROUNDS } from '../layout/grounds';

/** The square covered by the baked ground light: same as the physics ground. */
export const FIELD = { size: 100, x0: GROUNDS.play.center[0] - 50, z0: GROUNDS.play.center[1] - 50 };

/** Values every plant and ground shader reads. */
export interface OutdoorUniforms {
  time: { value: number };
  /** Where the player stands: detail levels are chosen by distance from here. */
  eye: { value: THREE.Vector3 };
  groundLight: { value: THREE.Texture };
  groundSun: { value: THREE.Texture };
  /** Centre of the live shadow box; beyond it the baked sun mask takes over. */
  shadowCentre: { value: THREE.Vector3 };
}

/** Baked light on the ground, looked up by world position. */
export const GROUND_LIGHT_GLSL = /* glsl */`
uniform sampler2D groundLight;
uniform sampler2D groundSun;
uniform vec3 shadowCentre;
vec2 fieldUv(vec3 p) { return (p.xz - vec2(${FIELD.x0.toFixed(1)}, ${FIELD.z0.toFixed(1)})) / ${FIELD.size.toFixed(1)}; }
vec3 bakedSky(vec3 p) { return texture2D(groundLight, fieldUv(p)).rgb * PI; }
float inField(vec3 p) { vec2 d = abs(fieldUv(p) - 0.5); return 1.0 - smoothstep(0.44, 0.49, max(d.x, d.y)); }
/** Sun arriving at p: live shadows near the player, the baked mask farther off, broken woodland light beyond that. */
float farSun(vec3 p, float live) {
  float edge = smoothstep(16.0, 22.0, length(p.xz - shadowCentre.xz));
  float mask = mix(0.42, texture2D(groundSun, fieldUv(p)).r, inField(p));
  return mix(live, mask, edge);
}
`;

/** Multiplies the sun by farSun(). `at` is a varying holding the world position. */
export function withFarSun(at: string): string {
  return THREE.ShaderChunk.lights_fragment_begin.replace(
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*) : 1\.0;/,
    `directLight.color *= farSun(${at}, $1);`);
}

export function bindGround(s: THREE.WebGLProgramParametersWithUniforms, u: OutdoorUniforms): void {
  s.uniforms.groundLight = u.groundLight;
  s.uniforms.groundSun = u.groundSun;
  s.uniforms.shadowCentre = u.shadowCentre;
}

/** Tileable value noise, for ripples and patches. */
export function noiseTexture(size: number, octaves: number, seed: number): THREE.DataTexture {
  let a = seed;
  const rnd = (): number => { a = (Math.imul(a, 1664525) + 1013904223) | 0; return (a >>> 0) / 4294967296; };
  const h = new Float32Array(size * size);
  for (let o = 0; o < octaves; o++) {
    const n = 8 << o;
    const g = Float32Array.from({ length: n * n }, rnd);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = (x / size) * n; const fy = (y / size) * n;
      const ix = Math.floor(fx); const iy = Math.floor(fy);
      const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix)); const sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
      const p = (i: number, j: number): number => g[((iy + j) % n) * n + ((ix + i) % n)];
      h[y * size + x] += ((p(0, 0) * (1 - sx) + p(1, 0) * sx) * (1 - sy) + (p(0, 1) * (1 - sx) + p(1, 1) * sx) * sy) / 2 ** o;
    }
  }
  let min = Infinity; let max = -Infinity;
  for (const v of h) { min = Math.min(min, v); max = Math.max(max, v); }
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number): number => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    // rg: slope, b: height
    out[i] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x + 1, y) - at(x - 1, y)) * size * 0.03));
    out[i + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, (at(x, y + 1) - at(x, y - 1)) * size * 0.03));
    out[i + 2] = (255 * (at(x, y) - min)) / (max - min);
    out[i + 3] = 255;
  }
  const t = new THREE.DataTexture(out, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Leaves use normals that belong to the whole crown and may point away from the camera, where gloss formulas blow up:
 *  turn them toward the viewer just enough, and keep only a faint sheen. */
export function softGloss(fragment: string): string {
  return fragment.replace('#include <lights_physical_fragment>', `
    normal = normalize(normal + normalize(vViewPosition) * max(0.0, 0.2 - dot(normal, normalize(vViewPosition))));
    #include <lights_physical_fragment>
    material.specularColor = vec3(0.025); material.specularF90 = 0.05;`);
}
