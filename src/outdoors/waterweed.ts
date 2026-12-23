import * as THREE from 'three';
import { groundHeight } from '../layout/grounds';
import { waterweed } from '../layout/undergrowth';
import { GROUND_LIGHT_GLSL, bindGround, groundLit, type OutdoorUniforms } from './shared';

const BLADES = 22;
const STEPS = 4;

/** One tuft: narrow ribbons that rise, spread and bend over at the tip. One metre tall. */
function tuft(): THREE.BufferGeometry {
  const pos: number[] = []; const up: number[] = []; const index: number[] = [];
  const rnd = (i: number, k: number): number => Math.abs(Math.sin(i * 91.7 + k * 47.3) * 43758.5453) % 1;
  for (let b = 0; b < BLADES; b++) {
    const a = rnd(b, 1) * Math.PI * 2; const out = 0.05 + 0.16 * rnd(b, 2); const tall = 0.5 + 0.5 * rnd(b, 3); const lean = 0.12 + 0.3 * rnd(b, 4);
    const turn = rnd(b, 5) * Math.PI; const wide = 0.011 + 0.010 * rnd(b, 6);
    const first = pos.length / 3;
    for (let k = 0; k <= STEPS; k++) {
      const t = k / STEPS; const r = out + lean * t * t;
      const w = wide * (1 - 0.8 * t * t);
      for (const side of [-1, 1]) {
        pos.push(Math.cos(a) * r + Math.cos(turn) * w * side, tall * (t - 0.12 * t * t), Math.sin(a) * r + Math.sin(turn) * w * side);
        up.push(t);
      }
      if (k < STEPS) { const q = first + k * 2; index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('up', new THREE.Float32BufferAttribute(up, 1));
  // Light comes from above down there, whichever way a ribbon turns.
  g.setAttribute('normal', new THREE.Float32BufferAttribute(up.flatMap(() => [0, 1, 0]), 3));
  g.setIndex(index);
  return g;
}

/** The weed on the bottom of the lake, all in one draw call. */
export function buildWaterweed(u: OutdoorUniforms): THREE.InstancedMesh {
  const spots = waterweed();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  m.onBeforeCompile = (s) => {
    bindGround(s, u);
    s.uniforms.time = u.time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float up; uniform float time; varying vec3 vAt; varying float vUp; varying float vOwn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        // The lake is still: the weed hardly stirs.
        transformed.xz += 0.035 * up * up * vec2(sin(time * 0.45 + root.x), cos(time * 0.38 + root.y));
        vAt = (instanceMatrix * vec4(transformed, 1.0)).xyz; vUp = up; vOwn = fract(sin(dot(root, vec2(12.99, 78.23))) * 43758.5);`);
    s.fragmentShader = groundLit(s.fragmentShader, 'vAt')
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying float vUp; varying float vOwn;\n${GROUND_LIGHT_GLSL}`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = mix(vec3(0.030, 0.045, 0.014), mix(vec3(0.085, 0.130, 0.030), vec3(0.130, 0.125, 0.040), vOwn), vUp);')
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  m.customProgramCacheKey = () => 'waterweed';
  const mesh = new THREE.InstancedMesh(tuft(), m, spots.length);
  const at = new THREE.Matrix4(); const q = new THREE.Quaternion();
  spots.forEach((t, i) => mesh.setMatrixAt(i, at.compose(new THREE.Vector3(t.x, groundHeight(t.x, t.z) - 0.02, t.z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.yaw), new THREE.Vector3(0.8, t.tall, 0.8))));
  mesh.computeBoundingSphere();
  mesh.receiveShadow = true;
  return mesh;
}
