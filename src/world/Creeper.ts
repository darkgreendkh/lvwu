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

/** One leaf, a metre long: three points, hanging toward +y, facing +z, a little hollow. */
function blade(): THREE.BufferGeometry {
  const rim = [[0, 0.02, 0], [0.53, 0.50, -0.06], [0.24, 0.60, -0.02], [0, 1, -0.05], [-0.24, 0.60, -0.02], [-0.53, 0.50, -0.06]]; const at = [[0, 0.42, 0.05], ...rim];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(at.flatMap(([, y]) => Array<number>(3).fill(0.88 + 0.22 * y)), 3));
  g.setIndex(rim.flatMap((_, i) => [0, i + 1, ((i + 1) % rim.length) + 1]));
  g.computeVertexNormals();
  return g;
}

/** The shoots as half-round ribs on the wall. */
function ribs(shoots: Shoot[]): THREE.BufferGeometry {
  const at: number[] = []; const normal: number[] = []; const index: number[] = [];
  for (const { side, points, radius } of shoots) {
    const { axis, out } = WALLS[side]; const n = new THREE.Vector3(axis === 2 ? out : 0, 0, axis === 0 ? out : 0); const first = at.length / 3;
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

/** The creeper on the outer walls: one draw for its leaves, one for its shoots. It stands still, and is lit, wetted and shadowed like the terrace's plants. */
export class Creeper {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh;
  private readonly all: Leaf[];
  /** Fewer leaves are drawn larger. */
  private readonly swell = { value: 1 };

  constructor(surfaces: Surfaces) {
    const { leaves, shoots } = creeper(); this.all = leaves;
    const m = surfaces.make('foliage'); m.roughness = 0.85; m.envMapIntensity = 0.7; const before = m.onBeforeCompile; const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      s.uniforms.swell = this.swell;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float swell;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= swell;')
        .replace('vProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vProbeWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    };
    m.customProgramCacheKey = () => `${key}-creeper`;
    this.leaves = new THREE.InstancedMesh(blade(), m, leaves.length);
    const wood = new THREE.Mesh(ribs(shoots), surfaces.make('vine'));
    for (const o of [this.leaves, wood]) { o.castShadow = o.receiveShadow = true; this.group.add(o); }
    this.group.name = 'creeper';
    this.wear('summer');
    this.leaves.computeBoundingSphere();
  }

  wear(plants: Plants): void {
    this.leaves.visible = plants !== 'winter';
    if (plants === 'winter') return;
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
    const share = leafShare(houseDistance(eye.x, eye.z), quality);
    this.leaves.count = Math.round(this.all.length * share); this.swell.value = Math.min(1.5, share ** -0.5);
  }
}
