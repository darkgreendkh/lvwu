import * as THREE from 'three';
import { GROUNDS, groundHeight, houseDistance, pathMask, shoreDistance, smoothstep } from '../layout/grounds';
import type { Surfaces } from '../render/surfaces';
import { GROUND_LIGHT_GLSL, bindGround, withFarSun, type OutdoorUniforms } from './shared';

const [PX, PZ] = GROUNDS.play.center;

/** x: woodland floor, y: gravel path, z: pebbly shore. The rest is grass. */
export function groundCover(x: number, z: number): [number, number, number] {
  const d = shoreDistance(x, z);
  const woods = smoothstep(7, 20, d) * smoothstep(5, 13, houseDistance(x, z));
  return [woods, pathMask(x, z), 1 - smoothstep(0.25, 1.5, d)];
}

function drape(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const cover = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const z = p.getZ(i);
    p.setY(i, groundHeight(x, z) + p.getY(i));
    cover.set(groundCover(x, z), i * 3);
  }
  g.setAttribute('cover', new THREE.BufferAttribute(cover, 3));
  g.computeVertexNormals();
  return g;
}

export function buildTerrain(surfaces: Surfaces, u: OutdoorUniforms, noise: THREE.Texture): THREE.Group {
  const tex = (n: string, k: 'color' | 'normal'): { value: THREE.Texture } => ({ value: surfaces.texture(n, k, false) });
  const maps = {
    grassC: tex('grass', 'color'), meadowC: tex('meadow', 'color'), woodsC: tex('forest-floor', 'color'), stonesC: tex('pebbles', 'color'),
    grassN: tex('grass', 'normal'), woodsN: tex('forest-floor', 'normal'), stonesN: tex('pebbles', 'normal'), patches: { value: noise },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, maps);
    bindGround(s, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cover;\nvarying vec3 vCover;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover;\nvAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCover; varying vec3 vAt;
        uniform sampler2D grassC, meadowC, woodsC, stonesC, grassN, woodsN, stonesN, patches;
        ${GROUND_LIGHT_GLSL}
        vec4 blend4; // grass, woods, gravel, shore`)
      .replace('#include <map_fragment>', `
        vec2 at = vAt.xz;
        vec3 big = texture2D(patches, at / 37.0).rgb;
        float fine = texture2D(patches, at / 3.1).b;
        float gravel = smoothstep(0.35, 0.65, vCover.y + (fine - 0.5) * 0.55);
        float shore = smoothstep(0.3, 0.7, vCover.z + (fine - 0.5) * 0.5) * (1.0 - gravel);
        float woods = smoothstep(0.25, 0.75, vCover.x + (big.b - 0.5) * 0.9 + (fine - 0.5) * 0.4) * (1.0 - gravel) * (1.0 - shore);
        blend4 = vec4(1.0 - gravel - shore - woods, woods, gravel, shore);
        // Two scales of the same photo, turned, hide the repeat.
        vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * at;
        vec3 lawn = mix(texture2D(grassC, at / 2.0).rgb, texture2D(meadowC, turned / 5.3).rgb, smoothstep(0.35, 0.7, big.b));
        lawn *= 0.68 + 0.36 * texture2D(patches, turned / 11.0).b;
        vec3 leaf = mix(texture2D(woodsC, at / 3.0).rgb, texture2D(woodsC, turned / 4.7).rgb, 0.5) * (1.1 + 0.6 * big.b);
        // Moss and low plants among the leaves.
        leaf = mix(leaf * 0.8, lawn * 0.8, 0.35 + 0.5 * smoothstep(0.3, 0.7, texture2D(patches, turned / 7.3).b));
        vec3 path = texture2D(stonesC, at / 0.9).rgb * vec3(1.25, 1.18, 1.05);
        vec3 beach = texture2D(stonesC, turned / 1.7).rgb;
        float damp = 1.0 - smoothstep(${(GROUNDS.lake.waterY + 0.02).toFixed(2)}, ${(GROUNDS.lake.waterY + 0.2).toFixed(2)}, vAt.y);
        beach *= mix(vec3(1.1, 1.03, 0.92), vec3(0.42, 0.44, 0.38), damp);
        // Rain: everything darker, and shallow water standing on the path.
        float weathered = wet;
        float pool = weathered * blend4.z * 0.85 * smoothstep(0.54, 0.68, texture2D(patches, at / 2.7).b * 0.6 + fine * 0.4) * inField(vAt);
        diffuseColor.rgb = lawn * blend4.x + leaf * blend4.y + path * blend4.z + beach * blend4.w;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.63, 0.60) * (1.0 - 0.22 * blend4.z), weathered);
        // The far slopes are roofed over by trees.
        diffuseColor.rgb *= mix(vec3(0.17, 0.25, 0.12), vec3(1.0), inField(vAt));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.4, damp * blend4.w);\nroughnessFactor = mix(mix(roughnessFactor, 0.55, weathered * (blend4.z + blend4.w)), 0.06, pool);')
      .replace('#include <normal_fragment_maps>', `
        vec3 nt = (texture2D(grassN, at / 2.0).rgb * blend4.x + texture2D(woodsN, at / 3.0).rgb * blend4.y
          + texture2D(stonesN, at / 0.9).rgb * blend4.z + texture2D(stonesN, turned / 1.7).rgb * blend4.w) * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(nt.x, 0.0, -nt.y, 0.0)).xyz * 0.9 * (1.0 - pool));`)
      .replace('#include <lights_fragment_begin>', withFarSun('vAt'))
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
        'iblIrradiance += getIBLIrradiance( geometryNormal );',
        'iblIrradiance += mix(getIBLIrradiance( geometryNormal ) * 0.2, bakedSky(vAt), inField(vAt));').replace('radiance += iblRadiance;', 'radiance += iblRadiance * mix(0.35, 0.7, pool);'));
  };
  const group = new THREE.Group();
  const near = new THREE.Mesh(drape(new THREE.PlaneGeometry(100, 100, 300, 300).rotateX(-Math.PI / 2).translate(PX, 0, PZ)), m);
  const ring = new THREE.RingGeometry(47, 330, 160, 70).rotateX(-Math.PI / 2).translate(PX, 0, PZ);
  const p = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (Math.max(Math.abs(p.getX(i) - PX), Math.abs(p.getZ(i) - PZ)) < 49.5) p.setY(i, -0.6);
  const far = new THREE.Mesh(drape(ring), m);
  near.receiveShadow = true;
  // Both share one program; the flag keeps the shadow code in it.
  far.receiveShadow = true;
  group.add(near, far);
  return group;
}

/** Three wooded ridges one behind the other, each higher and bluer than the last: distance, crest height, its variation. */
const RIDGES = [[430, 96, 30], [720, 186, 62], [1060, 300, 112]] as const;

export function buildRidges(noise: THREE.Texture): THREE.Mesh {
  const rings = 64; const seg = 560;
  const pos: number[] = []; const index: number[] = [];
  const wave = (x: number, z: number, f: number, o: number): number => Math.sin(x * f + o * 1.7) * Math.cos(z * f * 1.13 + o * 2.3) + 0.5 * Math.sin((x - z) * f * 0.63 + o);
  const height = (x: number, z: number, r: number): number => {
    let best = 8 + 0.02 * r;
    RIDGES.forEach(([at, crest, vary], k) => {
      // Crest line: long swells, then shoulders; spurs and gullies run down its side.
      const top = crest + vary * (0.62 * wave(x, z, 2.6 / at, k + 1) + 0.33 * wave(x, z, 6.8 / at, k + 4) + 0.12 * wave(x, z, 17 / at, k + 7));
      const spur = 1 + 0.28 * wave(x, z, 14 / at, k + 11);
      const d = Math.abs(r - at) / (at * 0.24 * spur);
      best = Math.max(best, top * Math.max(0, 1 - d ** 1.25) + 8);
    });
    return best + 2.2 * wave(x, z, 0.11, 3);
  };
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
    const r = 292 * Math.pow(1170 / 292, j / rings);
    const a = (i / seg) * Math.PI * 2;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    pos.push(x, height(x, z, r), z);
    if (i < seg && j < rings) { const k = j * (seg + 1) + i; index.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.patches = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D patches;')
      .replace('#include <map_fragment>', `
        // Stands of broadleaf and conifer, and the speckle of single crowns.
        float stands = texture2D(patches, vAt.xz / 310.0).b;
        vec3 crowns = texture2D(patches, (vAt.xz + vAt.y * vec2(0.31, 0.23)) / 52.0).rgb;
        diffuseColor.rgb = mix(vec3(0.022, 0.042, 0.020), vec3(0.042, 0.070, 0.026), smoothstep(0.35, 0.65, stands)) * (0.35 + 1.3 * crowns.b);`)
      // Woods have no sheen; without this every crest gets a white rim against the sun.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.0); material.specularF90 = 0.0;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(crowns.r - 0.5, 0.0, crowns.g - 0.5, 0.0)).xyz * 0.7);');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(PX, 0, PZ);
  return mesh;
}
