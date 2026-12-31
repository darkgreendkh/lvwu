import * as THREE from 'three';
import { mossUp } from '../layout/court';
import { GROUNDS, groundHeight } from '../layout/grounds';
import { undergrowth, type PlantSpot } from '../layout/undergrowth';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import { bindSeason } from '../weather/season';
import { SETTLE_GLSL, SNOW_COLOR } from '../weather/snow';
import { behindHouse } from '../world/rooms';
import { GROUND_LIGHT_GLSL, bindGround, groundLit, leafy, wedgeSees, type OutdoorUniforms, type Wedge } from './shared';

/** How far each kind is drawn, metres; small things vanish into the grass first. */
const REACH: Record<string, number> = { shrub: 75, fern: 34, reed: 90, rock: 90, log: 80, flower: 34 };
const FADE = 5;
/** Shadows are drawn this far: the edge of the live shadow box. */
const CASTS = 28;

/** What is not there to see: under the snow in winter, over by autumn but for the last scabious. */
export const GONE: Partial<Record<SceneSpec['plants'], readonly string[]>> = { winter: ['fern', 'flower-0', 'flower-1', 'flower-2'], autumn: ['flower-0', 'flower-1'] };

interface Batch { kind: string; spots: PlantSpot[]; places: Float32Array; near: { t: PlantSpot; i: number; d: number }[]; reach: number; meshes: THREE.InstancedMesh[]; casters: THREE.InstancedMesh[] }

/** Shrubs, ferns, reeds, wild flowers, stones and fallen trunks. */
export class Undergrowth {
  readonly group = new THREE.Group();
  private readonly batches: Batch[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private season: SceneSpec['plants'] = 'summer';
  set plants(now: SceneSpec['plants']) { this.season = now; this.last.set(1e9, 0, 0); }

  constructor(plants: THREE.Group, tex: Record<'cardsColor' | 'cardsNormal', THREE.Texture>, noise: THREE.Texture, surfaces: Surfaces, u: OutdoorUniforms) {
    const all = undergrowth();
    const stone = rockMaterial(u, noise); const fallen = logMaterial(u, noise, surfaces);
    for (const kind of new Set(all.map((p) => p.kind))) {
      const family = kind.split('-')[0];
      const reach = REACH[family];
      const spots = all.filter((p) => p.kind === kind);
      const casters: THREE.InstancedMesh[] = [];
      const meshes = (['bark', 'leaf'] as const).flatMap((part) => {
        const source = plants.getObjectByName(`${kind}-${part}`) as THREE.Mesh | undefined;
        if (!source) return [];
        const material = family === 'rock' ? stone : family === 'log' ? fallen : leafy(u, { to: reach, fade: FADE, part, low: true, plain: !kind.startsWith('shrub') }, tex, surfaces);
        const mesh = new THREE.InstancedMesh(source.geometry, material, spots.length);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        if (family !== 'flower') {
          // Another set only for the sun, as with the trees: what throws shadows does not depend on where one looks.
          const caster = new THREE.InstancedMesh(source.geometry, material, spots.length);
          caster.frustumCulled = false;
          caster.castShadow = caster.receiveShadow = true;
          caster.visible = false;
          caster.onBeforeShadow = () => { caster.count = caster.userData.shadows as number; };
          caster.onAfterShadow = () => { caster.count = 0; };
          this.group.add(caster);
          casters.push(caster);
        }
        this.group.add(mesh);
        return [mesh];
      });
      this.batches.push({ kind, spots, places: family === 'log' ? layDown(spots) : placesOf(spots, (x, z) => groundHeight(x, z) + mossUp(x, z) - 0.02), near: [], reach, meshes, casters });
    }
  }

  /** As `Forest.shading`. */
  set shading(on: boolean) { for (const { casters } of this.batches) for (const m of casters) m.visible = on && (m.userData.shadows as number) > 0; }

  /** True when other plants throw shadows than before. */
  update(eye: THREE.Vector3, wedge: Wedge, turned: boolean): boolean {
    const moved = this.last.distanceToSquared(eye) >= 1;
    if (!turned && !moved) return false;
    if (moved) this.last.copy(eye);
    for (const b of this.batches) {
      const { kind, spots, places, reach, meshes, casters } = b;
      if (GONE[this.season]?.includes(kind)) { for (const m of [...meshes, ...casters]) { m.count = m.userData.shadows = 0; m.visible = false; } continue; }
      if (moved) {
        b.near = spots.map((t, i) => ({ t, i, d: Math.hypot(t.x - eye.x, t.z - eye.z) })).filter(({ t, d }) => d <= reach + 1.5 && (!t.spring || this.season === 'spring')).sort((p, q) => p.d - q.d);
        let n = 0;
        for (const { i, d } of b.near) { if (d >= CASTS) break; for (const m of casters) (m.instanceMatrix.array as Float32Array).set(places.subarray(i * 16, i * 16 + 16), n * 16); n++; }
        for (const m of casters) { m.count = 0; m.userData.shadows = n; send(m, n); }
      }
      let n = 0;
      for (const { t, i, d } of b.near) {
        if (d > 3 && (!wedgeSees(wedge, t.x, t.z, 1.5 * t.scale) || (wedge.half < Math.PI && behindHouse(eye, t.x, t.z, 1.5 * t.scale)))) continue;
        for (const m of meshes) (m.instanceMatrix.array as Float32Array).set(places.subarray(i * 16, i * 16 + 16), n * 16);
        n++;
      }
      for (const m of meshes) { m.count = n; m.visible = n > 0; send(m, n); }
    }
    return moved;
  }
}

/** Uploads the places of the first `n` only. */
export function send(m: THREE.InstancedMesh, n: number): void {
  const { instanceMatrix: a } = m;
  a.clearUpdateRanges();
  if (!n) return;
  a.addUpdateRange(0, n * 16);
  a.needsUpdate = true;
}

/** Where things stand, once for all, as the matrices the graphics card wants. */
export function placesOf(spots: { x: number; z: number; yaw: number; scale: number }[], y: (x: number, z: number, i: number) => number): Float32Array {
  const out = new Float32Array(spots.length * 16);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const s = new THREE.Vector3();
  spots.forEach((t, i) => m.compose(p.set(t.x, y(t.x, t.z, i), t.z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.yaw), s.setScalar(t.scale)).toArray(out, i * 16));
  return out;
}

/** Fallen trunks lie along the slope, both ends on the ground. */
function layDown(spots: PlantSpot[]): Float32Array {
  const half = 1.25; const end = (t: PlantSpot, side: number): number => groundHeight(t.x + Math.cos(t.yaw) * half * t.scale * side, t.z - Math.sin(t.yaw) * half * t.scale * side);
  const out = placesOf(spots, (x, z, i) => Math.min(groundHeight(x, z), (end(spots[i], -1) + end(spots[i], 1)) / 2)); const m = new THREE.Matrix4(); const tip = new THREE.Matrix4();
  spots.forEach((t, i) => m.fromArray(out, i * 16).multiply(tip.makeRotationZ(Math.atan2(end(t, 1) - end(t, -1), 2 * half * t.scale))).toArray(out, i * 16));
  return out;
}

/** A trunk that has lain for years. blender/plants.py `log` says in the corners' colours what is what: red the brackets of a fungus, green bare wood, blue how deep in a crack. */
function logMaterial(u: OutdoorUniforms, noise: THREE.Texture, surfaces: Surfaces): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: surfaces.texture('bark', 'color'), normalMap: surfaces.texture('bark', 'normal'), normalScale: new THREE.Vector2(1, -1), vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    bindGround(s, u); bindSeason(s); s.uniforms.patches = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOwn; varying float vUpward;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (instanceMatrix * vec4(position, 1.0)).xyz; vOwn = position;\nvUpward = normalize(mat3(instanceMatrix) * normal).y;');
    s.fragmentShader = groundLit(s.fragmentShader, 'vAt')
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vOwn; varying float vUpward; uniform sampler2D patches;\n${GROUND_LIGHT_GLSL}\n${SETTLE_GLSL}`)
      .replace('#include <color_fragment>', `
        float wide = texture2D(patches, vAt.xz / 1.7 + vAt.y * 0.4).b; float close_ = texture2D(patches, vec2(vAt.x + vAt.z, vAt.y + vAt.x * 0.4) / 0.33).b; float along = texture2D(patches, vec2(vOwn.x / 1.9, (vOwn.y + vOwn.z) / 0.11)).b;
        // Weathered grey on the outside, brown and fibrous where the bark is gone.
        float grey = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(1.02, 0.95, 0.86), 0.55) * 0.86;
        float bare = smoothstep(0.35, 0.65, vColor.g + 0.5 * (close_ - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.085, 0.052, 0.030), vec3(0.27, 0.19, 0.115), smoothstep(0.25, 0.8, along)), bare);
        diffuseColor.rgb *= vColor.b;
        // Moss on its back and down one flank, dead leaves' brown and earth where it meets the ground.
        float tuft = texture2D(patches, vec2(vAt.x - vAt.z, vAt.y + vAt.z * 0.6) / 0.12).b;
        float moss = smoothstep(0.56, 0.80, vUpward * 0.36 + wide * 0.70 + 0.50 * (close_ - 0.5) + 0.25 * (tuft - 0.5) + 0.10 * vOwn.z / 0.17) * (1.0 - 0.75 * bare);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.030, 0.046, 0.010), vec3(0.105, 0.125, 0.030), tuft * 0.6 + close_ * 0.4) * (0.7 + 0.5 * wide), moss * 0.92);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.046, 0.030), 0.75 * (1.0 - smoothstep(0.0, 0.085, vOwn.y + 0.05 * (wide - 0.5))));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.46, 0.36, 0.22), vec3(0.24, 0.13, 0.065), smoothstep(0.3, 0.7, close_)) * vColor.b, vColor.r);
        diffuseColor.rgb *= 1.0 - 0.42 * wet;
        float capped = settle(vUpward, wide * 0.5 + close_ * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR} * (0.94 + 0.12 * close_), capped);`)
      .replace('#include <normal_fragment_maps>', `vec3 smooth_ = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, smooth_, max(max(0.55 * moss, capped), max(0.6 * bare, vColor.r))) + (viewMatrix * vec4((close_ - 0.5) * 0.5 * moss, 0.0, (tuft - 0.5) * 0.8 * moss, 0.0)).xyz);`);
  };
  m.customProgramCacheKey = () => 'log';
  return m;
}

/** Grey field stone: mottled, mossy on top in the woods, dark and wet at the waterline. */
function rockMaterial(u: OutdoorUniforms, noise: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    bindGround(s, u);
    bindSeason(s);
    s.uniforms.patches = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vUpward;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (instanceMatrix * vec4(position, 1.0)).xyz;\nvUpward = normalize(mat3(instanceMatrix) * normal);');
    s.fragmentShader = groundLit(s.fragmentShader, 'vAt')
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vUpward; uniform sampler2D patches;\n${GROUND_LIGHT_GLSL}\n${SETTLE_GLSL}
        // The same grain from three sides.
        vec3 grain(float size) {
          vec3 w = pow(abs(vUpward), vec3(4.0)); w /= w.x + w.y + w.z;
          return texture2D(patches, vAt.zy / size).rgb * w.x + texture2D(patches, vAt.xz / size).rgb * w.y + texture2D(patches, vAt.xy / size).rgb * w.z;
        }`)
      .replace('#include <map_fragment>', `
        vec3 coarse = grain(2.3); vec3 medium = grain(0.61); vec3 fine = grain(0.17);
        diffuseColor.rgb = mix(vec3(0.075, 0.070, 0.060), vec3(0.21, 0.195, 0.165), smoothstep(0.25, 0.8, coarse.b * 0.45 + medium.b * 0.35 + fine.b * 0.3));
        // Pale lichen in spots, moss where rain settles.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.275, 0.20), smoothstep(0.62, 0.72, medium.b) * 0.5);
        float dry = smoothstep(${(GROUNDS.lake.waterY + 0.05).toFixed(2)}, ${(GROUNDS.lake.waterY + 0.16).toFixed(2)}, vAt.y);
        float moss = smoothstep(0.45, 0.75, vUpward.y * 0.6 + coarse.b * 0.55) * smoothstep(-0.7, 0.2, vAt.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.12, 0.03) * (0.6 + 0.9 * fine.b), moss * 0.85);
        dry *= 1.0 - 0.75 * wet;
        diffuseColor.rgb *= mix(0.38, 1.0, dry);
        float capped = settle(vUpward.y, coarse.b * 0.5 + medium.b * 0.5) * smoothstep(-0.02, 0.05, vAt.y - (${GROUNDS.lake.waterY.toFixed(2)}));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR} * (0.94 + 0.12 * fine.b) * mix(0.66, 1.0, smoothstep(0.5, 0.96, vUpward.y)), capped);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(mix(0.35, roughness, dry), 0.9 * capped);')
      .replace('#include <normal_fragment_maps>', `
        vec2 bump = (medium.rg - 0.5) * 0.7 + (fine.rg - 0.5) * 0.6; bump *= 1.0 - 0.75 * capped;
        normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, bump.y, 0.0)).xyz);`);
  };
  m.customProgramCacheKey = () => 'rock';
  return m;
}
