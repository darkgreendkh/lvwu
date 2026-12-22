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
        lawn *= 0.8 + 0.4 * texture2D(patches, turned / 11.0).b;
        vec3 leaf = mix(texture2D(woodsC, at / 3.0).rgb, texture2D(woodsC, turned / 4.7).rgb, 0.5) * (1.1 + 0.6 * big.b);
        // Moss and low plants among the leaves.
        leaf = mix(leaf, lawn * 0.8, 0.25 + 0.5 * smoothstep(0.3, 0.7, texture2D(patches, turned / 7.3).b));
        vec3 path = texture2D(stonesC, at / 0.9).rgb * vec3(1.25, 1.18, 1.05);
        vec3 beach = texture2D(stonesC, turned / 1.7).rgb;
        float wet = 1.0 - smoothstep(${(GROUNDS.lake.waterY + 0.02).toFixed(2)}, ${(GROUNDS.lake.waterY + 0.2).toFixed(2)}, vAt.y);
        beach *= mix(vec3(1.1, 1.03, 0.92), vec3(0.42, 0.44, 0.38), wet);
        diffuseColor.rgb = lawn * blend4.x + leaf * blend4.y + path * blend4.z + beach * blend4.w;
        // The far slopes are roofed over by trees.
        diffuseColor.rgb *= mix(vec3(0.30, 0.40, 0.24), vec3(1.0), inField(vAt));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.4, wet * blend4.w);')
      .replace('#include <normal_fragment_maps>', `
        vec3 nt = (texture2D(grassN, at / 2.0).rgb * blend4.x + texture2D(woodsN, at / 3.0).rgb * blend4.y
          + texture2D(stonesN, at / 0.9).rgb * blend4.z + texture2D(stonesN, turned / 1.7).rgb * blend4.w) * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(nt.x, 0.0, -nt.y, 0.0)).xyz * 0.9);`)
      .replace('#include <lights_fragment_begin>', withFarSun('vAt'))
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
        'iblIrradiance += getIBLIrradiance( geometryNormal );',
        'iblIrradiance += mix(getIBLIrradiance( geometryNormal ) * 0.45, bakedSky(vAt), inField(vAt));').replace('radiance += iblRadiance;', 'radiance += iblRadiance * 0.35;'));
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

/** Wooded ridges behind the hills, blued by distance. */
export function buildRidges(): THREE.Mesh {
  const rings = 26; const seg = 300;
  const pos: number[] = []; const color: number[] = []; const index: number[] = [];
  const ridge = (x: number, z: number): number => {
    let h = 0; let a = 1; let f = 1 / 260;
    for (let o = 0; o < 6; o++) { h += a * (1 - Math.abs(Math.sin(x * f + o * 1.7) * Math.cos(z * f * 1.13 + o * 2.3) + 0.35 * Math.sin((x + z) * f * 0.7 + o))); a *= 0.48; f *= 2.05; }
    return h;
  };
  const c = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const t = j / rings; const r = 300 + 900 * t;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      const h = 12 + smoothstep(0, 0.75, t) * (ridge(x, z) * 135 - 60) * (0.75 + 0.25 * Math.sin(a * 2 + 0.6));
      pos.push(x, h, z);
      c.setRGB(0.035, 0.062, 0.028).multiplyScalar(0.75 + 0.5 * Math.abs(Math.sin(x * 0.21) * Math.cos(z * 0.17)));
      color.push(c.r, c.g, c.b);
      if (i < seg && j < rings) { const k = j * (seg + 1) + i; index.push(k, k + 1, k + seg + 1, k + 1, k + seg + 2, k + seg + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.7 }));
  mesh.position.set(PX, 0, PZ);
  return mesh;
}
