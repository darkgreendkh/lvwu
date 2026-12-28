import * as THREE from 'three';
import { GROUNDS } from '../layout/grounds';
import { HILL } from '../layout/hill';
import type { Surfaces } from '../render/surfaces';
import { THROUGH_GLSL, TREE_TONE_GLSL, bindSeason } from '../weather/season';
import { SETTLE_GLSL, SNOW_COLOR, TWIG_GLSL } from '../weather/snow';
import { WEATHER } from '../weather/state';

/** The square covered by the baked ground light: same as the physics ground. */
export const FIELD = { size: 100, x0: GROUNDS.play.center[0] - 50, z0: GROUNDS.play.center[1] - 50 };
/** The square on the hill behind the gate has a picture of its own. The two overlap by some twelve metres and change over in the middle of that. */
export const HILL_FIELD = { x0: FIELD.x0, z0: HILL.field.z0, change: (FIELD.z0 + HILL.field.z0 + FIELD.size) / 2 };
/** Whether a round patch of ground lies in either square. */
export const inFields = (x: number, z: number, r = 0): boolean => x > FIELD.x0 - r && x < FIELD.x0 + FIELD.size + r && z > HILL_FIELD.z0 - r && z < FIELD.z0 + FIELD.size + r;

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
uniform float wet;
// One picture above the other (src/render/atlas.ts): the lake's side, then the hill's.
vec2 lakeSpot(vec3 p) { vec2 q = clamp((p.xz - vec2(${FIELD.x0.toFixed(1)}, ${FIELD.z0.toFixed(1)})) / ${FIELD.size.toFixed(1)}, 0.001, 0.999); return vec2(q.x, q.y * 0.5); }
vec2 hillSpot(vec3 p) { vec2 q = clamp((p.xz - vec2(${HILL_FIELD.x0.toFixed(1)}, ${HILL_FIELD.z0.toFixed(1)})) / ${FIELD.size.toFixed(1)}, 0.001, 0.999); return vec2(q.x, 0.5 + q.y * 0.5); }
float upHill(vec3 p) { return 1.0 - smoothstep(${(HILL_FIELD.change - 1).toFixed(2)}, ${(HILL_FIELD.change + 1).toFixed(2)}, p.z); }
vec3 bakedSky(vec3 p) {
  float up = upHill(p); vec3 c = vec3(0.0);
  if (up < 1.0) c += (1.0 - up) * texture2D(groundLight, lakeSpot(p)).rgb;
  if (up > 0.0) c += up * texture2D(groundLight, hillSpot(p)).rgb;
  return c * PI;
}
float inField(vec3 p) { float x = abs(p.x - ${(FIELD.x0 + FIELD.size / 2).toFixed(1)}) / ${FIELD.size.toFixed(1)}; float z = 0.5 - min(p.z - ${HILL_FIELD.z0.toFixed(1)}, ${(FIELD.z0 + FIELD.size).toFixed(1)} - p.z) / ${FIELD.size.toFixed(1)}; return 1.0 - smoothstep(0.44, 0.49, max(x, z)); }
/** Sun arriving at p: live shadows near the player, the baked mask farther off, broken woodland light beyond that. */
float farSun(vec3 p, float live, float blur) {
  float edge = smoothstep(16.0, 22.0, length(p.xz - shadowCentre.xz));
  // Its size on the screen is reckoned here: from one half of the picture to the other it would jump.
  vec2 wide = vec2(1.0, 0.5) * exp2(blur) / ${FIELD.size.toFixed(1)}; vec2 dx = dFdx(p.xz) * wide; vec2 dy = dFdy(p.xz) * wide; float up = upHill(p); float mask = 0.0;
  if (up < 1.0) mask += (1.0 - up) * textureGrad(groundSun, lakeSpot(p), dx, dy).r;
  if (up > 0.0) mask += up * textureGrad(groundSun, hillSpot(p), dx, dy).r;
  return mix(live, mix(0.30, mask, inField(p)), edge);
}
`;

/** Multiplies the sun by farSun(). `at` is a varying holding the world position; `blur` softens the baked mask (mip levels), for things standing above the ground. */
export function withFarSun(at: string, blur = 0): string {
  return THREE.ShaderChunk.lights_fragment_begin.replace(
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*) : 1\.0;/,
    `directLight.color *= farSun(${at}, $1, ${blur.toFixed(1)});`);
}

export function bindGround(s: THREE.WebGLProgramParametersWithUniforms, u: OutdoorUniforms): void {
  s.uniforms.groundLight = u.groundLight;
  s.uniforms.groundSun = u.groundSun;
  s.uniforms.shadowCentre = u.shadowCentre;
  s.uniforms.wet = WEATHER.wet;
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

/** Interleaved gradient noise: a fine, even dither for cross-fades. */
export const DITHER = 'float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

/** What the camera can see, reduced to a slice of the ground plan. It also covers the lake's mirror picture, which looks the same way. */
export interface Wedge { x: number; z: number; dx: number; dz: number; half: number }

export function viewWedge(camera: THREE.PerspectiveCamera | null, eye: THREE.Vector3): Wedge {
  const all = { x: eye.x, z: eye.z, dx: 0, dz: -1, half: Math.PI };
  if (!camera) return all;
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements; const p = camera.projectionMatrix.elements;
  const yaw = Math.atan2(-e[8], -e[10]);
  let half = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const v = new THREE.Vector3(sx / p[0], sy / p[5], -1).transformDirection(camera.matrixWorld);
    const forward = v.x * Math.sin(yaw) + v.z * Math.cos(yaw);
    // Looking steeply up or down shows ground on every side.
    if (forward < 0.05) return all;
    half = Math.max(half, Math.atan2(Math.abs(v.x * Math.cos(yaw) - v.z * Math.sin(yaw)), forward));
  }
  return { x: camera.position.x, z: camera.position.z, dx: Math.sin(yaw), dz: Math.cos(yaw), half: Math.min(Math.PI, half + 0.14) };
}

/** Whether a round thing of radius r at (x, z) can be in view. */
export function wedgeSees(w: Wedge, x: number, z: number, r: number): boolean {
  if (w.half >= Math.PI) return true;
  const ox = x - w.x; const oz = z - w.z;
  const d = Math.hypot(ox, oz);
  if (d <= r) return true;
  return Math.acos(THREE.MathUtils.clamp((ox * w.dx + oz * w.dz) / d, -1, 1)) <= w.half + Math.asin(r / d);
}

/** How much of a plant to draw, as a dither: 0..1 keeps that share of the pixels, 10..11 keeps the other ones,
 *  so two detail levels together cover every pixel once. Expects `vShare`. */
export const SHARE = 'float dz = dither(gl_FragCoord.xy); if (vShare >= 10.0 ? dz < 11.0 - vShare : dz >= vShare) discard;';

export interface LeafySpec {
  /** Fades out over the last `fade` metres before `to`. Without it every instance carries its own `share` (see SHARE). */
  to?: number; fade?: number;
  part: 'bark' | 'leaf';
  /** Low plants stand in the baked woodland light rather than under open sky. */
  low?: boolean;
  /** Pictures already in their final colour (ferns, reeds, flowers). */
  plain?: boolean;
  /** Fallen leaves and petals: they darken when wet. */
  loose?: boolean;
  /** Every instance says whether it flowers in spring (`bloom`, 0 or 1). */
  blooms?: boolean;
}

type PlantTextures = Record<'cardsColor' | 'cardsNormal', THREE.Texture>;

/** Leaves under rain clouds: darker and less yellow, without the sun shining through. */
export const WET_LEAVES = 'mix(vec3(0.58, 0.68, 0.74), vec3(0.74, 0.68, 0.66), autumn)';

/** The first six tiles. */
const BROADLEAF = '(uv.y < 0.25 || (uv.y < 0.5 && uv.x < 0.5))';
/** Whether a broadleaf twig has gone: `part` of the season's missing share (`uniform float bare`); `color.g` is chance here. */
export const thinned = (part: number): string => `${BROADLEAF} && color.g < bare * ${part.toFixed(2)}`;
/** Where the flowering cherry's twig lies in the sheet: fourth row, third column. */
const BLOSSOM = 'vec2(0.5, 0.75)';

/** Bark or leaf cards that sway in the wind, let the sun through, and hand over between detail levels by dithering. */
export function leafy(u: OutdoorUniforms, spec: LeafySpec, tex: PlantTextures, surfaces: Surfaces): THREE.MeshStandardMaterial {
  const { to, fade = 1 } = spec;
  const leaf = spec.part === 'leaf';
  // What the season does to a leaf's colour; ferns, reeds and what lies about have it in their pictures.
  const turns = leaf && !spec.plain;
  const m = leaf
    ? new THREE.MeshStandardMaterial({ map: tex.cardsColor, normalMap: tex.cardsNormal, normalScale: new THREE.Vector2(0.55, -0.55), vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.38, alphaToCoverage: true, envMapIntensity: 0.28 })
    : new THREE.MeshStandardMaterial({ map: surfaces.texture('bark', 'color'), normalMap: surfaces.texture('bark', 'normal'), normalScale: new THREE.Vector2(1, -1), vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    s.uniforms.time = u.time;
    s.uniforms.eye = u.eye;
    bindSeason(s);
    if (spec.low) bindGround(s, u); else s.uniforms.wet = WEATHER.wet;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${to === undefined ? 'attribute float share;' : ''} uniform float time; uniform vec3 eye; varying float vShare; varying vec3 vPlant; varying vec3 vStem; varying float vUpward; uniform float snow;
        ${turns ? `uniform float bare; varying vec3 vTone; varying float vBloom; ${spec.blooms ? 'attribute float bloom;' : ''}\n${TREE_TONE_GLSL}` : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        ${turns ? `vBloom = ${spec.blooms ? 'bloom * spring' : '0.0'};
        if (vBloom > 0.5) { vec2 cherry = (mapTransform * vec3(fract(uv * 4.0) / 4.0 + ${BLOSSOM}, 1.0)).xy; vMapUv = cherry; vNormalMapUv = cherry; }` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 stem = instanceMatrix[3].xyz;
        float dist = length(stem.xz - eye.xz);
        vShare = ${to === undefined ? 'share' : `11.0 - smoothstep(${(to - fade).toFixed(1)}, ${to.toFixed(1)}, dist)`};
        float gust = 0.6 + 0.4 * sin(time * 0.37 + stem.x * 0.08);
        float phase = time * 1.1 + stem.x * 0.7 + stem.z * 0.9;
        transformed.x += gust * color.r * (0.10 * sin(phase) + 0.03 * sin(phase * 2.7 + position.y));
        transformed.z += gust * color.r * (0.08 * cos(phase * 0.8) + 0.03 * sin(phase * 3.1 + position.x * 2.0));
        ${leaf ? `transformed.y += gust * ${spec.low ? '0.004' : '0.012'} * sin(time * 4.3 + position.x * 5.0 + position.z * 7.0 + stem.x);` : ''}
        vPlant = position; vStem = (instanceMatrix * vec4(position, 1.0)).xyz;
        vUpward = normalize(mat3(instanceMatrix) * normal).y;
        ${turns ? `vTone = ${BROADLEAF} ? treeTone(stem.xz) : vec3(1.0);
        // Crowns are thinner outside summer.
        if (${thinned(spec.low ? 0.36 : 1)}) transformed = vec3(0.0, -5.0, 0.0);` : ''}`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vShare; varying vec3 vPlant; varying vec3 vStem; varying float vUpward;\n${turns ? `varying vec3 vTone; varying float vBloom;` : ''}\n${leaf ? 'uniform float autumn;' : ''}\n${DITHER}\n${leaf ? TWIG_GLSL : SETTLE_GLSL}\n${spec.low ? GROUND_LIGHT_GLSL : 'uniform float wet;'}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${SHARE}`)
      // vColor: sway, hue (leaves) or kind of bark (0 reddish pine, 0.5 plain, 1 white birch), how deep inside the crown.
      .replace('#include <color_fragment>', leaf
        ? (spec.plain ? `diffuseColor.rgb *= (0.8 + 0.35 * vColor.g) * mix(0.55, 1.0, vColor.b)${spec.loose ? ' * mix(1.0, 0.6, wet)' : ''};`
          : `vec3 card = normalize(cross(dFdx(vStem), dFdy(vStem)));
            diffuseColor.rgb = winterTwig(diffuseColor.rgb, mix(mix(vec3(0.62, 0.76, 0.50), vec3(0.86, 0.86, 0.52), vColor.g) * vTone, vec3(0.92 + 0.08 * vColor.g), vBloom), card.y)
              * mix(${spec.low ? '0.8, 1.35' : 'mix(0.42, 0.75, snow), 1.0'}, vColor.b) * mix(vec3(1.0), mix(${WET_LEAVES}, vec3(0.86), vBloom), wet);`)
        : `diffuseColor.rgb *= (0.8 + 0.3 * smoothstep(0.0, 1.2, vPlant.y))
            * (vColor.g < 0.5 ? mix(vec3(1.7, 1.05, 0.7), vec3(1.0), vColor.g * 2.0) : mix(vec3(1.0), vec3(4.5, 4.8, 5.2), (vColor.g - 0.5) * 2.0));
          diffuseColor.rgb *= 1.0 - 0.45 * wet;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(0.92, 0.84, 0.76), snow * 0.6);
          // On top of boughs, and blown against one side of the trunks.
          float lumps = fract(sin(dot(floor(vPlant * 23.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, settle(vUpward, 0.35 + 0.3 * lumps));`);
    if (leaf) {
      f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) * 0.9 + 0.1 ) * ${spec.plain ? '0.8' : '0.42'};
          // Sun through the leaves: strongest when looking toward it.
          float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.22 + saturate(-dot(geometryNormal, directLight.direction)) * 0.08;
          reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution * ${turns ? `mix(${THROUGH_GLSL}, vec3(1.0), vBloom)` : THROUGH_GLSL});`));
    }
    if (spec.low) f = groundLit(f, 'vStem');
    s.fragmentShader = leaf ? softGloss(f) : f;
  };
  if (leaf) m.userData.wears = 'cards';
  m.customProgramCacheKey = () => `leafy-${JSON.stringify(spec)}`;
  return m;
}

/** Sun and sky as they arrive at the woodland floor under `at`. */
export function groundLit(fragment: string, at: string): string {
  return fragment.replace('#include <lights_fragment_begin>', withFarSun(at, 4))
    .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
      'iblIrradiance += getIBLIrradiance( geometryNormal );',
      `iblIrradiance += mix(getIBLIrradiance( geometryNormal ) * 0.45, bakedSky(${at}) * (0.75 + 0.25 * inverseTransformDirection(geometryNormal, viewMatrix).y), inField(${at}));`)
      .replace('radiance += iblRadiance;', 'radiance += iblRadiance * 0.35;'));
}
