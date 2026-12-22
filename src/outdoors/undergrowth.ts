import * as THREE from 'three';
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
const GONE: Partial<Record<SceneSpec['plants'], readonly string[]>> = { winter: ['fern', 'flower-0', 'flower-1', 'flower-2'], autumn: ['flower-0', 'flower-1'] };

interface Batch { kind: string; spots: PlantSpot[]; reach: number; meshes: THREE.InstancedMesh[] }

/** Shrubs, ferns, reeds, wild flowers, stones and fallen trunks. */
export class Undergrowth {
  readonly group = new THREE.Group();
  private readonly batches: Batch[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private season: SceneSpec['plants'] = 'summer';
  set plants(now: SceneSpec['plants']) { this.season = now; this.last.set(1e9, 0, 0); }

  constructor(plants: THREE.Group, tex: Record<'cardsColor' | 'cardsNormal', THREE.Texture>, noise: THREE.Texture, surfaces: Surfaces, u: OutdoorUniforms) {
    const all = undergrowth();
    const stone = rockMaterial(u, noise);
    for (const kind of new Set(all.map((p) => p.kind))) {
      const family = kind.split('-')[0];
      const reach = REACH[family];
      const spots = all.filter((p) => p.kind === kind);
      const meshes = (['bark', 'leaf'] as const).flatMap((part) => {
        const source = plants.getObjectByName(`${kind}-${part}`) as THREE.Mesh | undefined;
        if (!source) return [];
        const material = family === 'rock' ? stone : leafy(u, { to: reach, fade: FADE, part, low: true, plain: !kind.startsWith('shrub') }, tex, surfaces);
        const mesh = new THREE.InstancedMesh(source.geometry, material, spots.length);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        mesh.castShadow = family !== 'flower';
        // The nearest come first in the list, so the sun can stop early.
        let all = 0;
        mesh.onBeforeShadow = () => { all = mesh.count; mesh.count = mesh.userData.shadows as number; };
        mesh.onAfterShadow = () => { mesh.count = all; };
        this.group.add(mesh);
        return [mesh];
      });
      this.batches.push({ kind, spots, reach, meshes });
    }
  }

  /** True when the lists were made anew. */
  update(eye: THREE.Vector3, wedge: Wedge, turned: boolean): boolean {
    if (!turned && this.last.distanceToSquared(eye) < 1) return false;
    this.last.copy(eye);
    const matrix = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const s = new THREE.Vector3();
    for (const { kind, spots, reach, meshes } of this.batches) {
      if (GONE[this.season]?.includes(kind)) { for (const m of meshes) { m.count = m.userData.shadows = 0; m.visible = false; } continue; }
      let n = 0; let shadows = 0;
      const near = spots.map((t) => ({ t, d: Math.hypot(t.x - eye.x, t.z - eye.z) })).filter(({ d }) => d <= reach + 1.5).sort((a, b) => a.d - b.d);
      for (const { t, d } of near) {
        if (t.spring && this.season !== 'spring') continue;
        // Those close by stay even when out of view: their shadows may be in it.
        if (d > 6 && (!wedgeSees(wedge, t.x, t.z, 1.5 * t.scale) || (wedge.half < Math.PI && behindHouse(eye, t.x, t.z, 1.5 * t.scale)))) continue;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.yaw);
        matrix.compose(p.set(t.x, groundHeight(t.x, t.z) - 0.02, t.z), q, s.setScalar(t.scale));
        for (const m of meshes) m.setMatrixAt(n, matrix);
        n++;
        if (d < CASTS) shadows = n;
      }
      for (const m of meshes) { m.userData.shadows = shadows; m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    }
    return true;
  }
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
