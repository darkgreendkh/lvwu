import * as THREE from 'three';
import { WALLS, creeper, leafShare, type Leaf, type Shoot } from '../layout/creeper';
import { houseDistance } from '../layout/grounds';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import type { Quality } from '../settings';

type Plants = SceneSpec['plants'];
type Colours = [weight: number, r: number, g: number, b: number][];
const COLOURS: Record<Exclude<Plants, 'winter'>, Colours> = {
  spring: [[1, 0.13, 0.20, 0.04], [1, 0.10, 0.17, 0.035]],
  summer: [[5, 0.050, 0.105, 0.024], [5, 0.070, 0.135, 0.030], [4, 0.036, 0.080, 0.024], [1.6, 0.115, 0.185, 0.040]],
  autumn: [[6, 0.33, 0.035, 0.018], [5, 0.42, 0.075, 0.018], [4, 0.24, 0.020, 0.020], [2, 0.50, 0.17, 0.025], [1.2, 0.17, 0.16, 0.035]],
};

/** What a leaf is like in a season; size 0 where there is none. */
export function leafLook(l: Leaf, plants: Plants): { rgb: number[]; size: number } {
  if (plants === 'winter') return { rgb: [0, 0, 0], size: 0 };
  const colours = COLOURS[plants]; let left = l.tone * colours.reduce((sum, [w]) => sum + w, 0);
  const [, ...rgb] = colours.find(([w]) => (left -= w) <= 0) ?? colours[0];
  // In spring the shoots' ends are still bare.
  return { rgb: rgb.map((v) => v * l.shade), size: plants === 'spring' ? (l.tip > 0.75 ? 0 : 0.6 * l.size) : l.size };
}

/** Where the rim of the blade stands: degrees from the tip, distance from where the stalk joins it, all four painted leaves within; and the ring between. */
const RIM: [number, number][] = [[0, 0.9], [4, 0.793], [57, 0.703], [117, 0.494], [154, 0.285], [180, 0.128]]; const RING: [number, number][] = [[0, 0.45], [50, 0.36], [100, 0.21]];
const JOIN = 0.14;

/** One leaf, a metre long: it hangs toward +y and faces +z, hollow, its lobes drooping, wavy between the veins; what is beyond its toothed edge the picture cuts away.
 *  `fine`: for near by, with a stalk of its own (attribute `stalk`: how far along it, from 1, and which side; the shader lays it). */
export function blade(fine: boolean): THREE.BufferGeometry {
  const round = (ring: [number, number][]): [number, number][] => [...ring, ...ring.slice(1).filter(([a]) => a < 180).reverse().map(([a, r]): [number, number] => [-a, r])];
  const rim = round(RIM); const ring = fine ? round(RING) : [];
  const at = [[0, JOIN, 0.05], ...[...ring, ...rim].map(([a, r]) => { const t = (a * Math.PI) / 180; const between = [4, 117].includes(Math.abs(a)) ? 0.035 : 0; return [Math.sin(t) * r, JOIN + Math.cos(t) * r, 0.05 - 0.24 * r * r + between]; })];
  const uv = at.flatMap(([x, y]) => [(x + 0.625) / 1.25, 1 - (y + 0.16) / 1.25]); const index: number[] = [];
  const n = ring.length; const m = rim.length;
  if (!fine) for (let i = 0; i < m; i++) index.push(0, 1 + ((i + 1) % m), 1 + i);
  else {
    for (let i = 0; i < n; i++) index.push(0, 1 + ((i + 1) % n), 1 + i);
    // Ring and rim are sewn together by going round both at once.
    const turn = (list: [number, number][], i: number): number => (((list[i % list.length][0] + 360) % 360) + 360 * Math.floor(i / list.length));
    for (let i = 0, k = 0; i < n || k < m;) {
      const [a, b] = [1 + (i % n), 1 + n + (k % m)];
      if (k < m && (i >= n || turn(rim, k + 1) <= turn(ring, i + 1))) { index.push(a, 1 + n + ((k + 1) % m), b); k++; } else { index.push(a, 1 + ((i + 1) % n), b); i++; }
    }
  }
  const color = at.flatMap(([, y]) => Array<number>(3).fill(0.88 + 0.22 * Math.max(0, y))); const stalk = at.flatMap(() => [0, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3)); g.setIndex(index); g.computeVertexNormals();
  const normal = [...g.getAttribute('normal').array];
  if (fine) {
    const first = at.length;
    for (const t of [1, 1.5, 2]) for (const side of [-1, 1]) { at.push([0, 0, 0]); uv.push(0.5, 0.5); color.push(1, 1, 1); stalk.push(t, side); normal.push(0.5 * side, 0, 0.87); }
    for (const k of [0, 2]) index.push(first + k, first + k + 1, first + k + 3, first + k, first + k + 3, first + k + 2);
    g.setIndex(index);
  }
  for (const [name, list, size] of [['position', at.flat(), 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3], ['stalk', stalk, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  return g;
}

/** Which of the four painted leaves it is, how hollow, and where its stalk comes from: the same for drawing it and for its shadow. */
export function grow(s: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, swell: { value: number }): void {
  s.uniforms.swell = swell;
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float swell; attribute vec2 stalk; attribute vec4 grown; varying float vStalk;`)
    .replace('#include <uv_vertex>', `#include <uv_vertex>
      vStalk = stalk.x > 0.0 ? 1.0 : 0.0;
      float kind = floor(grown.w); vec2 cell = vec2(mod(kind, 2.0), mod(floor(kind / 2.0), 2.0));
      vec2 painted = (vec2(kind > 3.5 ? 1.0 - uv.x : uv.x, uv.y) + cell) * 0.5;
      #ifdef USE_MAP
        vMapUv = painted;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = painted;
      #endif`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.z *= 0.45 + 1.7 * fract(grown.w);
      if (stalk.x > 0.0) {
        float big = max(1e-4, length(instanceMatrix[0].xyz) * swell); float t = stalk.x - 1.0;
        vec3 from = vec3(0.0, ${JOIN}, 0.0); vec3 way = grown.xyz / big - from;
        transformed = from + way * t; transformed.z += 0.3 * length(way) * t * (1.0 - t);
        transformed.xy += normalize(vec2(-way.y, way.x) + 1e-5) * stalk.y * 0.0011 * (1.0 + 0.4 * t) / big;
      }
      transformed *= swell;`);
}

/** What the picture's masks turn into: veins, rim and blotches in the colours of the season. */
const PAINT: Record<Exclude<Plants, 'winter'>, { vein: number[]; rim: number[]; stalk: number[] }> = {
  // The last of each: how much of it.
  spring: { vein: [0.22, 0.28, 0.08, 0.5], rim: [0.17, 0.085, 0.03, 0.6], stalk: [0.16, 0.08, 0.032] },
  summer: { vein: [0.15, 0.22, 0.07, 0.5], rim: [0.11, 0.14, 0.03, 0.35], stalk: [0.13, 0.055, 0.026] },
  autumn: { vein: [0.44, 0.23, 0.045, 0.45], rim: [0.15, 0.012, 0.018, 0.65], stalk: [0.15, 0.018, 0.014] },
};

/** A lamp on the wall lights what grows there by the side it comes from, as it does the boards behind: far along the wall next to nothing. */
const sideways = (f: string): string => f.replace('lampsNear(vProbeWorld);', 'lampsNear(vProbeWorld, transformNormalByInverseViewMatrix(geometryNormal, viewMatrix));');

/** The shoots as half-round ribs on the wall. */
function ribs(shoots: Shoot[]): THREE.BufferGeometry {
  const at: number[] = []; const normal: number[] = []; const index: number[] = [];
  for (const { side, points, radius, off } of shoots) {
    const { axis, out } = WALLS[side]; const n = off ? new THREE.Vector3(...off) : new THREE.Vector3(axis === 2 ? out : 0, 0, axis === 0 ? out : 0); const first = at.length / 3;
    points.forEach((p, i) => {
      const way = new THREE.Vector3(...points[Math.min(i + 1, points.length - 1)]).sub(new THREE.Vector3(...points[Math.max(i - 1, 0)])); const across = way.cross(n).normalize(); const r = radius * (1 - (0.65 * i) / (points.length - 1));
      const mid = new THREE.Vector3(...p);
      for (const k of [-1, 0, 1]) { at.push(...mid.clone().addScaledVector(across, k * r).addScaledVector(n, k ? 0 : 1.2 * r).toArray()); normal.push(...n.clone().multiplyScalar(k ? 0.5 : 1).addScaledVector(across, k).normalize().toArray()); }
      if (i) for (const k of [0, 1]) { const b = first + 3 * i + k; const a = b - 3; index.push(a, a + 1, b + 1, a, b + 1, b); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setIndex(index);
  return g;
}

/** The creeper on the outer walls: one draw for its leaves, one for its shoots. The leaves are painted (scripts/make_ivy.py). It stands still, and is lit, wetted and shadowed like the terrace's plants. */
export class Creeper {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh;
  private readonly all: Leaf[];
  /** Fewer leaves are drawn larger. */
  private readonly swell = { value: 1 };
  private readonly paint = { vein: { value: new THREE.Vector4() }, rim: { value: new THREE.Vector4() }, stalk: { value: new THREE.Vector3() } };
  /** The leaf for near by and the one for far off. */
  private readonly blades = [blade(true), blade(false)];

  constructor(surfaces: Surfaces) {
    const { leaves, shoots } = creeper(); this.all = leaves;
    const m = surfaces.make('foliage'); m.roughness = 0.8; m.envMapIntensity = 0.7; const before = m.onBeforeCompile; const key = m.customProgramCacheKey();
    m.map = surfaces.texture('ivy', 'mask', false); m.normalMap = surfaces.texture('ivy', 'normal', false); m.alphaTest = 0.4; m.alphaToCoverage = true;
    const { paint, swell } = this;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r); grow(s, swell);
      Object.assign(s.uniforms, { veins: paint.vein, rims: paint.rim, stalks: paint.stalk });
      s.vertexShader = s.vertexShader.replace('vProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vProbeWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 veins; uniform vec4 rims; uniform vec3 stalks; varying float vStalk;')
        // Red: how light; green: vein; blue: rim and blotches (scripts/make_ivy.py).
        .replace('#include <map_fragment>', 'vec4 ivy = texture2D(map, vMapUv); diffuseColor.a = vStalk > 0.5 ? 1.0 : ivy.a;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float lit = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          diffuseColor.rgb = mix(diffuseColor.rgb, rims.rgb, rims.a * ivy.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, veins.rgb * (0.55 + 5.0 * lit), veins.a * ivy.g) * ivy.r * ivy.r * 1.25;
          // From below a leaf is paler and dull.
          if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.333))) * vec3(1.0, 1.25, 0.8), 0.35) * 1.15;
          if (vStalk > 0.5) diffuseColor.rgb = stalks;`);
      s.fragmentShader = sideways(s.fragmentShader);
    };
    m.customProgramCacheKey = () => `${key}-creeper`;
    this.leaves = new THREE.InstancedMesh(this.blades[0], m, leaves.length);
    const shade = new THREE.MeshDepthMaterial({ map: m.map, alphaTest: 0.4, side: THREE.DoubleSide });
    shade.onBeforeCompile = (s) => { grow(s, swell); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vStalk;').replace('#include <map_fragment>', 'diffuseColor.a = vStalk > 0.5 ? 1.0 : texture2D(map, vMapUv).a;'); };
    this.leaves.customDepthMaterial = shade;
    const grown = new Float32Array(leaves.length * 4); const [x, y, z, way] = Array.from({ length: 4 }, () => new THREE.Vector3());
    leaves.forEach((l, i) => {
      z.fromArray(l.out); y.fromArray(l.down); x.crossVectors(y, z); way.fromArray(l.from).sub(z.clone().fromArray(l.at)); z.fromArray(l.out);
      // Young leaves, toward the end of a shoot, are hardly lobed. The rest is drawn from what makes each leaf its own already.
      const own = (l.tone * 97.3 + l.shade * 31.7) % 1; const kind = l.tip > 0.8 && own < 0.7 ? 2 : Math.floor(own * 4);
      grown.set([way.dot(x), way.dot(y), way.dot(z), kind + ((l.tone * 53.1) % 1 < 0.5 ? 4 : 0) + 0.02 + 0.96 * ((l.shade * 77.7) % 1)], i * 4);
    });
    for (const b of this.blades) b.setAttribute('grown', new THREE.InstancedBufferAttribute(grown, 4));
    const bark = surfaces.make('vine'); const plain = bark.onBeforeCompile; const barkKey = bark.customProgramCacheKey();
    bark.onBeforeCompile = (s, r) => { plain.call(bark, s, r); s.fragmentShader = sideways(s.fragmentShader); }; bark.customProgramCacheKey = () => `${barkKey}-creeper`;
    const wood = new THREE.Mesh(ribs(shoots), bark);
    for (const o of [this.leaves, wood]) { o.castShadow = o.receiveShadow = true; this.group.add(o); }
    this.group.name = 'creeper';
    this.wear('summer');
    this.leaves.computeBoundingSphere();
  }

  wear(plants: Plants): void {
    this.leaves.visible = plants !== 'winter';
    if (plants === 'winter') return;
    const look = PAINT[plants]; this.paint.vein.value.fromArray(look.vein); this.paint.rim.value.fromArray(look.rim); this.paint.stalk.value.fromArray(look.stalk);
    const m = new THREE.Matrix4(); const [x, y, z, at] = Array.from({ length: 4 }, () => new THREE.Vector3()); const c = new THREE.Color();
    this.all.forEach((l, i) => {
      const { rgb, size } = leafLook(l, plants); const { axis, plane } = WALLS[l.side];
      z.fromArray(l.out); y.fromArray(l.down); x.crossVectors(y, z);
      this.leaves.setMatrixAt(i, m.makeBasis(x, y, z).scale(at.setScalar(size)).setPosition(...l.at));
      // Leaves close to the wall lie in the shade of the others.
      const deep = 0.74 + 0.34 * Math.min(1, Math.max(0, (Math.abs(l.at[axis === 0 ? 2 : 0] - plane) - 0.04) / 0.08));
      this.leaves.setColorAt(i, c.setRGB(rgb[0] * deep, rgb[1] * deep, rgb[2] * deep));
    });
    this.leaves.instanceMatrix.needsUpdate = this.leaves.instanceColor!.needsUpdate = true;
  }

  /** As many leaves as the eye can tell from here. */
  thin(eye: { x: number; z: number }, quality: Quality): void {
    const far = houseDistance(eye.x, eye.z); const share = leafShare(far, quality);
    this.leaves.geometry = this.blades[far < 9 ? 0 : 1];
    this.leaves.count = Math.round(this.all.length * share); this.swell.value = Math.min(1.5, share ** -0.5);
  }
}
