import * as THREE from 'three';
import { glasshouseDistance, stoneDistance } from '../layout/glasshouse';
import { GROUNDS, groundHeight, houseDistance, rectDistance, shoreDistance, smoothstep } from '../layout/grounds';
import { OUTER } from '../layout/house';
import { HILL_FROM, hillBuilt } from '../layout/hill';
import { builtDistance } from '../layout/porch';
import type { Surfaces } from '../render/surfaces';
import { LAWN_TONE_GLSL, bindSeason } from '../weather/season';
import { WEATHER } from '../weather/state';
import { FIELD, GROUND_LIGHT_GLSL, HILL_FIELD, bindGround, inFields, softGloss, wedgeSees, withFarSun, type OutdoorUniforms, type Wedge } from './shared';
import { behindHouse, gapsSee, type Gap } from '../world/rooms';
import { groundCover } from './terrain';

/** Tufts per level: patch size in metres, blades in it, bend steps, reach from the player, blade width factor. */
const LEVELS = [
  { size: 2, blades: 3900, steps: 3, from: 0, to: 6, width: 1 },
  { size: 4, blades: 5200, steps: 2, from: 6, to: 14.5, width: 1.95 },
  { size: 8, blades: 5400, steps: 1, from: 14.5, to: 44, width: 3.5 },
];
const MAP = 512;
/** No grass under the house, the deck and the porch. */
const HOUSE = [OUTER.x0, OUTER.z0, OUTER.x1, OUTER.z1];
const PLATFORMS = GROUNDS.platforms.filter((p) => p.id !== GROUNDS.jetty).map((p) => [p.min[0], p.min[2], p.max[0], p.max[2]]);
/** Seen from upstairs even the nearest blades are far off. Turns the height of the feet into that extra distance. */
const RISE = 1.5;

/** r: how thick the grass stands, g: how tall, ba: ground height. */
function fieldMaps(): { cover: THREE.DataTexture; height: THREE.DataTexture; grows: (x: number, z: number, size: number) => boolean } {
  // The lake's square, and after it the hill's.
  const cover = new Uint8Array(MAP * MAP * 8);
  const height = new Float32Array(MAP * MAP * 2);
  for (let j = 0; j < 2 * MAP; j++) for (let i = 0; i < MAP; i++) {
    const x = FIELD.x0 + ((i + 0.5) / MAP) * FIELD.size; const z = (j < MAP ? FIELD.z0 : HILL_FIELD.z0) + (((j % MAP) + 0.5) / MAP) * FIELD.size;
    const [woods, path, shore] = groundCover(x, z);
    const inHouse = rectDistance(HOUSE, x, z) < 0.1 || PLATFORMS.some((p) => rectDistance(p, x, z) < 0.1) || glasshouseDistance(x, z) < 0.1 || stoneDistance(x, z) < 0.1 || builtDistance(x, z) < 0.05 || (z < HILL_FROM && hillBuilt(x, z) < 0.06);
    const onJetty = x > 2 && x < 4 && z > 13.3;
    let thick = (1 - smoothstep(0.1, 0.6, path)) * (1 - smoothstep(0.15, 0.7, shore)) * (1 - 0.8 * woods);
    if (inHouse || onJetty || shoreDistance(x, z) < -0.2) thick = 0;
    // Mown round the house, taller toward the woods and along the shore, where it hangs over the water.
    const tall = 0.32 + 0.35 * smoothstep(4, 14, houseDistance(x, z)) + 0.3 * smoothstep(3.2, 1.0, shoreDistance(x, z)) * (1 - path);
    cover.set([thick * 255, Math.min(1, tall) * 255, 0, 255], (j * MAP + i) * 4);
    height[j * MAP + i] = groundHeight(x, z);
  }
  const wrap = <T extends THREE.DataTexture>(t: T): T => { t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const known = new Map<string, boolean>();
  /** Whether any grass stands in the square with its corner at (x, z). */
  const grows = (x: number, z: number, size: number): boolean => {
    const key = `${x},${z},${size}`;
    let any = known.get(key);
    if (any === undefined) {
      const at = (v: number, from: number): number => ((v - from) / FIELD.size) * MAP;
      any = false;
      for (const [z0, first] of [[FIELD.z0, 0], [HILL_FIELD.z0, MAP]]) if (first ? z < HILL_FIELD.change : z + size > HILL_FIELD.change) for (let j = Math.max(0, Math.floor(at(z, z0)) - 1); !any && j <= Math.min(MAP - 1, Math.ceil(at(z + size, z0)) + 1); j++) {
        for (let i = Math.max(0, Math.floor(at(x, FIELD.x0)) - 1); !any && i <= Math.min(MAP - 1, Math.ceil(at(x + size, FIELD.x0)) + 1); i++) any = cover[((first + j) * MAP + i) * 4] > 12;
      }
      known.set(key, any);
    }
    return any;
  };
  return { grows, cover: wrap(new THREE.DataTexture(cover, MAP, MAP * 2)), height: wrap(new THREE.DataTexture(height, MAP, MAP * 2, THREE.RedFormat, THREE.FloatType)) };
}

function patch(level: (typeof LEVELS)[number], seed: number): THREE.InstancedBufferGeometry {
  let a = seed;
  const rnd = (): number => { a = (Math.imul(a, 1664525) + 1013904223) | 0; return (a >>> 0) / 4294967296; };
  const { size, blades, steps } = level;
  const root = new Float32Array(blades * (steps * 2 + 1) * 4);
  const pos = new Float32Array(blades * (steps * 2 + 1) * 3);
  const index: number[] = [];
  let v = 0;
  let tx = 0; let tz = 0;
  for (let b = 0; b < blades; b++) {
    // Blades grow in tufts.
    if (b % 7 === 0) { tx = rnd() * size; tz = rnd() * size; }
    const spread = 0.05 + 0.06 * rnd();
    const x = (tx + (rnd() - 0.5) * spread * 2 + size) % size; const z = (tz + (rnd() - 0.5) * spread * 2 + size) % size;
    const seedValue = rnd(); const turn = rnd();
    const first = v;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      for (const side of k === steps ? [0] : [-1, 1]) {
        pos.set([side * (1 - t * 0.55), t, 0], v * 3);
        root.set([x, z, seedValue, turn], v * 4);
        v++;
      }
      if (k < steps) {
        const q = first + k * 2;
        if (k === steps - 1) index.push(q, q + 1, q + 2);
        else index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('root', new THREE.BufferAttribute(root, 4));
  g.setIndex(index);
  return g;
}

export class Grass {
  readonly group = new THREE.Group();
  private readonly levels: { spec: (typeof LEVELS)[number]; mesh: THREE.Mesh; cells: THREE.InstancedBufferAttribute }[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly grows: (x: number, z: number, size: number) => boolean;
  /** How far up the eyes count as farther off: over the lawn by the house, or over the hill where one stands. */
  private readonly raised = { value: 0 };
  /** 1 = full; the medium quality setting thins it. */
  density = 1;
  /** Makes the lists anew at the next update, after `density` changed. */
  refresh(): void { this.last.set(1e9, 0, 0); }

  constructor(private readonly u: OutdoorUniforms, noise: THREE.Texture, surfaces: Surfaces) {
    const maps = fieldMaps();
    this.grows = maps.grows;
    LEVELS.forEach((spec, i) => {
      const g = patch(spec, 77 + i);
      const span = Math.ceil((spec.to * 2) / spec.size) + 2;
      const cells = new THREE.InstancedBufferAttribute(new Float32Array(span * span * 2), 2);
      g.setAttribute('cell', cells);
      const m = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.6 });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { time: u.time, eye: u.eye, raised: this.raised, coverMap: { value: maps.cover }, heightMap: { value: maps.height }, patches: { value: noise }, lawnMap: { value: surfaces.texture('grass', 'color', false) }, meadowMap: { value: surfaces.texture('meadow', 'color', false) } });
        bindGround(s, u);
        bindSeason(s);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 root; attribute vec2 cell;
          uniform float time; uniform float snow; uniform vec3 eye; uniform float raised; uniform sampler2D coverMap, heightMap, patches;
          varying vec3 vRoot; varying float vUp; varying float vSeed; varying float vDry;`)
          .replace('#include <beginnormal_vertex>', `
            vec2 at = cell + root.xy;
            vec2 field = vec2(at.x - ${FIELD.x0.toFixed(1)}, at.y < ${HILL_FIELD.change.toFixed(2)} ? (at.y - ${HILL_FIELD.z0.toFixed(1)}) * 0.5 + ${(FIELD.size / 2).toFixed(1)} : (at.y - ${FIELD.z0.toFixed(1)}) * 0.5) / ${FIELD.size.toFixed(1)};
            float rim = min(min(at.x - ${FIELD.x0.toFixed(1)}, ${(FIELD.x0 + FIELD.size).toFixed(1)} - at.x), min(at.y - ${HILL_FIELD.z0.toFixed(1)}, ${(FIELD.z0 + FIELD.size).toFixed(1)} - at.y));
            vec4 cover = texture2D(coverMap, field);
            vec3 wide = texture2D(patches, at / 23.0).rgb;
            float seed = root.z; float seed2 = fract(seed * 57.31);
            float away = length(vec3(at - eye.xz, raised));
            float reach = ${i === 0 ? '1.0' : `smoothstep(${(spec.from - 1.5).toFixed(1)}, ${(spec.from + 1).toFixed(1)}, away + seed2 * 1.2)`} * (1.0 - smoothstep(${(spec.to - (i === 2 ? 14 : 1.5)).toFixed(1)}, ${(spec.to + 1).toFixed(1)}, away + seed2 * ${i === 2 ? '6.0' : '1.2'}));
            float grown = step(seed2, cover.r * (0.55 + 0.6 * wide.b)) * step(0.5, rim) * reach;
            float tall = (0.05 + 0.30 * cover.g * cover.g + 0.05 * wide.b) * (0.55 + 0.75 * seed) * (seed > 0.975 ? 1.7 : 1.0) * grown;
            // Snow bows the grass down and swallows all but the longest.
            tall *= 1.0 - 0.25 * snow;
            float ang = root.w * 6.2831853;
            vec2 face = vec2(cos(ang), sin(ang));
            vec2 lean = vec2(-face.y, face.x) * (0.25 + 0.55 * seed2);
            float gust = texture2D(patches, at / 17.0 - time * vec2(0.03, 0.021)).b;
            lean += vec2(0.55, 0.35) * (gust - 0.35) * 0.7 + 0.05 * sin(time * 3.0 + seed * 40.0);
            float up = position.y;
            vec3 objectNormal = normalize(vec3(lean.x * -up * 0.7, 1.0, lean.y * -up * 0.7) + vec3(-face.y, 0.0, face.x) * 0.45);`)
          .replace('#include <begin_vertex>', `
            float w = 0.0021 * ${spec.width.toFixed(1)} * (0.7 + 0.6 * seed) * (1.0 + away * 0.02);
            vec3 transformed = vec3(at.x, texture2D(heightMap, field).r - 0.01, at.y);
            transformed.xz += face * position.x * w * step(0.001, grown) + lean * tall * up * up * 0.75;
            transformed.y += tall * up * (1.0 - 0.18 * up * dot(lean, lean));
            vRoot = vec3(at.x, transformed.y, at.y); vUp = up; vSeed = seed; vDry = wide.g;`);
        s.fragmentShader = softGloss(s.fragmentShader).replace('#include <common>', `#include <common>
          varying vec3 vRoot; varying float vUp; varying float vSeed; varying float vDry; uniform sampler2D lawnMap, meadowMap, patches; uniform float snow;\n${LAWN_TONE_GLSL}\n${GROUND_LIGHT_GLSL}`)
          .replace('#include <map_fragment>', `
            // The same colour the ground has here, so blades grow out of it without a seam.
            vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * vRoot.xz;
            vec3 lawn = mix(textureLod(lawnMap, vRoot.xz / 2.0, 5.0).rgb, textureLod(meadowMap, turned / 5.3, 5.0).rgb, smoothstep(0.35, 0.7, texture2D(patches, vRoot.xz / 37.0).b)) * lawnTone();
            vec3 tip = mix(lawn * vec3(1.2, 1.45, 0.85), vec3(0.27, 0.25, 0.09), smoothstep(0.45, 0.95, vDry * 0.5 + fract(vSeed * 13.7) * 0.6 + 0.12 * autumn - 0.25 * spring) * (0.45 + 0.2 * autumn));
            if (fract(vSeed * 91.7) > 0.96 - 0.05 * autumn + 0.025 * spring) tip = vec3(0.38, 0.32, 0.16);
            diffuseColor.rgb = mix(lawn * 0.78, tip * 1.15, vUp) * (0.85 + 0.4 * fract(vSeed * 7.9)) * (1.0 - 0.30 * wet);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.24, 0.18, 0.095), vec3(0.42, 0.34, 0.20), fract(vSeed * 13.7)) * (0.7 + 0.5 * vUp), snow);`)
          .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
          .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
            float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
            float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 2.0) * 0.8;
            reflectedLight.directDiffuse += through * vUp * directLight.color * BRDF_Lambert(material.diffuseContribution * mix(vec3(1.15, 1.3, 0.45), vec3(1.15, 1.0, 0.75), snow));`))
          .replace('#include <lights_fragment_begin>', withFarSun('vRoot'))
          .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps
            .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', 'iblIrradiance += bakedSky(vRoot);').replace('radiance += iblRadiance;', 'radiance += iblRadiance * (0.25 + 0.5 * wet) * vUp;'));
      };
      m.customProgramCacheKey = () => `grass-${i}`;
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.levels.push({ spec, mesh, cells });
    });
  }

  /** Keeps the patches in rings round the player, only where grass can grow and be seen. */
  update(eye: THREE.Vector3, wedge: Wedge, turned: boolean, gaps: Gap[] | null): void {
    if (!turned && this.last.distanceToSquared(eye) < 0.25) return;
    this.last.copy(eye);
    const up = this.raised.value = Math.max(0, eye.y - (eye.z < HILL_FROM ? groundHeight(eye.x, eye.z) : 0)) * RISE;
    for (const { spec, mesh, cells } of this.levels) {
      let n = 0;
      const half = Math.ceil(spec.to / spec.size) + 1;
      const ox = Math.floor(eye.x / spec.size); const oz = Math.floor(eye.z / spec.size);
      for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
        const x = (ox + i) * spec.size; const z = (oz + j) * spec.size;
        const mx = x + spec.size / 2; const mz = z + spec.size / 2;
        const d = Math.hypot(mx - eye.x, mz - eye.z); const r = spec.size * 0.71;
        if (Math.hypot(Math.max(0, d - r), up) > spec.to + 1 || Math.hypot(d + r, up) < spec.from - 2.7) continue;
        if (!inFields(mx, mz, r) || !wedgeSees(wedge, mx, mz, r + 0.7) || !this.grows(x, z, spec.size)) continue;
        if (gaps ? !gapsSee(gaps, eye.x, eye.z, mx, mz, r + 0.7) : wedge.half < Math.PI && behindHouse(eye, mx, mz, r + 0.7)) continue;
        if (n >= cells.count) break;
        cells.setXY(n++, x, z);
      }
      cells.needsUpdate = true;
      const { geometry } = mesh;
      // Tufts lie in random order, so the first part of them is an even thinning.
      geometry.setDrawRange(0, Math.floor((spec.blades * this.density * (WEATHER.snow.value ? 0.16 : 1)) / 7) * 7 * (spec.steps * 2 - 1) * 3);
      (geometry as THREE.InstancedBufferGeometry).instanceCount = n;
      mesh.visible = n > 0;
    }
    void this.u;
  }
}
