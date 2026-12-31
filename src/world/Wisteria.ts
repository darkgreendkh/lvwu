import * as THREE from 'three';
import { leafShare } from '../layout/creeper';
import { GLASSHOUSE as G } from '../layout/glasshouse';
import { houseDistance } from '../layout/grounds';
import { BLOOM, FOLIAGE, shed, wisteria, type Spray, type Stem } from '../layout/wisteria';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import type { Quality } from '../settings';

type Plants = SceneSpec['plants'];
type Colours = [weight: number, r: number, g: number, b: number][];
const COLOURS: Record<Exclude<Plants, 'winter'>, Colours> = {
  spring: [[3, 0.155, 0.235, 0.055], [2, 0.125, 0.20, 0.045], [1, 0.19, 0.215, 0.075]],
  summer: [[4, 0.085, 0.165, 0.040], [3, 0.062, 0.128, 0.032], [2, 0.12, 0.205, 0.052]],
  autumn: [[5, 0.42, 0.29, 0.045], [3, 0.34, 0.26, 0.055], [2, 0.20, 0.21, 0.055], [1.4, 0.36, 0.18, 0.035]],
};
/** What lies below: petals, and in autumn leaflets. */
const FALLEN: Record<Exclude<Plants, 'winter'>, Colours> = { spring: [[1, 0.46, 0.34, 0.66], [1, 0.36, 0.24, 0.58]], summer: [[1, 0.42, 0.31, 0.60], [1, 0.32, 0.22, 0.50]], autumn: [[3, 0.42, 0.28, 0.05], [2, 0.30, 0.19, 0.05]] };
const pick = (colours: Colours, tone: number): number[] => { let left = tone * colours.reduce((sum, [w]) => sum + w, 0); return (colours.find(([w]) => (left -= w) <= 0) ?? colours[0]).slice(1); };

/** What a leaf is like in a season; size 0 where there is none. In spring many are still folded up, in autumn some are down. */
export function sprayLook(l: Spray, plants: Plants): { rgb: number[]; size: number } {
  if (plants === 'winter' || l.late >= FOLIAGE[plants].share) return { rgb: [0, 0, 0], size: 0 };
  return { rgb: pick(COLOURS[plants], l.tone).map((v) => v * l.shade), size: l.size * FOLIAGE[plants].size };
}

/** Collects coloured blades into one mesh. */
export class Blades {
  private readonly at: number[] = []; private readonly rgb: number[] = []; private readonly index: number[] = [];
  /** A pointed leaf from `p` along `out`, `side` across it, folded along its middle; coarse: two flat triangles. */
  leaf(p: THREE.Vector3, out: THREE.Vector3, side: THREE.Vector3, long: number, wide: number, c: number[], fine: boolean, fold = 0.12, widest = 0.38): void {
    const up = side.clone().cross(out); const n = this.at.length / 3; const put = (u: number, w: number, k: number, shade: number): void => { this.at.push(...p.clone().addScaledVector(out, u * long).addScaledVector(side, w * wide).addScaledVector(up, k * long).toArray()); this.rgb.push(...c.map((v) => v * shade)); };
    put(0, 0, 0, 0.84); put(widest, -0.5, fold, 0.98); if (fine) put(widest + 0.04, 0, 0, 1); put(widest, 0.5, fold, 0.98); put(1, 0, -0.1, 1.14);
    this.index.push(...(fine ? [0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4] : [0, 2, 1, 1, 2, 3]).map((i) => n + i));
  }
  /** A many-cornered blade: triangles from its first corner to all the others in turn. */
  fan(corners: THREE.Vector3[], c: number[], tone: (i: number) => number = () => 1): void {
    const n = this.at.length / 3; corners.forEach((p, i) => { this.at.push(...p.toArray()); this.rgb.push(...c.map((v) => v * tone(i))); }); for (let i = 1; i + 1 < corners.length; i++) this.index.push(n, n + i + 1, n + i);
  }
  strip(a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, wide: number, c: number[]): void {
    const n = this.at.length / 3; for (const p of [a, b]) for (const s of [-0.5, 0.5]) { this.at.push(...p.clone().addScaledVector(side, s * wide).toArray()); this.rgb.push(...c); }
    this.index.push(n, n + 1, n + 3, n, n + 3, n + 2);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.at.length / 3 * 2), 2)); g.setIndex(this.index); g.computeVertexNormals(); return g;
  }
}
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** One leaf, a metre long, toward +y, its upper side toward +z: five pairs of leaflets and one at the tip, all drooping a little. `fine`: for near by. */
export function pinnate(fine: boolean): THREE.BufferGeometry {
  const g = new Blades(); const bow = (t: number): number => -0.16 * t * t; const white = [1, 1, 1]; const swell = fine ? 1 : 1.12;
  g.strip(V(0, 0, 0), V(0, 0.72, bow(0.72)), V(1, 0, 0), 0.014, [0.9, 0.95, 0.7]);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const t = 0.20 + 0.125 * i + (s > 0 ? 0.03 : 0); const a = (62 - 5 * i) * Math.PI / 180; const out = V(s * Math.sin(a), Math.cos(a), -0.20 - 0.05 * ((i * 7 + (s > 0 ? 3 : 0)) % 4)).normalize();
    g.leaf(V(0, t, bow(t)), out, V(out.y, -out.x, 0.25 * s).normalize(), (0.36 - 0.022 * Math.abs(i - 2)) * swell, 0.135 * swell, white.map((v) => v * (0.92 + 0.05 * ((i * 5 + (s > 0 ? 2 : 0)) % 4))), fine);
  }
  g.leaf(V(0, 0.72, bow(0.72)), V(0, 1, -0.32).normalize(), V(1, 0, 0), 0.30, 0.13 * swell, white, fine);
  return g.geometry();
}

/** How long the drawn bunch of flowers is, metres. */
const BUNCH = 0.34;
/** A bunch of flowers, hanging from the origin: open ones above, pale with a yellow eye, buds at the tip, small and dark. */
export function raceme(fine: boolean): THREE.BufferGeometry {
  const g = new Blades(); const n = fine ? 72 : 30; const lerp = (a: number[], b: number[], t: number): number[] => a.map((v, i) => v + (b[i] - v) * t); let seed = 11; const next = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.strip(V(0, 0.03, 0), V(0, -BUNCH * 0.96, 0), V(1, 0, 0), 0.0035, [0.14, 0.20, 0.07]);
  for (let i = 0; i < n; i++) {
    const t = 0.05 + 0.95 * (i + 0.5) / n; const a = i * 2.39996 + 0.4 * next(); const wide = 0.064 * (1 - t) ** 0.55 * (0.35 + 0.65 * Math.min(1, t / 0.16)) + 0.005; const open = Math.min(1, Math.max(0, (0.80 - t) / 0.25));
    const out = V(Math.cos(a), -0.30 - 0.25 * next(), Math.sin(a)).normalize(); const p = V(Math.cos(a) * wide * 0.45, -BUNCH * t + 0.012, Math.sin(a) * wide * 0.45); const side = V(-Math.sin(a), 0, Math.cos(a)); const tint = 0.86 + 0.28 * next();
    const colour = lerp([0.24, 0.125, 0.47], lerp([0.50, 0.34, 0.77], [0.38, 0.225, 0.68], next()), open).map((v) => v * tint); const size = (fine ? 0.033 : 0.052) * (0.45 + 0.55 * open);
    // The petal that stands up behind, and the two folded ones before it.
    g.leaf(p, out.clone().add(V(0, 0.45 * open, 0)).normalize(), side, size, size * (0.6 + 0.45 * open), colour, fine, 0.16, 0.55);
    if (fine && open > 0.3) g.leaf(p.clone().addScaledVector(out, size * 0.35), out.clone().add(V(0, -0.5, 0)).normalize(), side, size * 0.62, size * 0.42, lerp([0.31, 0.16, 0.62], [0.62, 0.54, 0.40], next() < 0.3 ? 0.7 : 0), false, 0.1, 0.5);
  }
  return g.geometry();
}

/** A seed pod, hanging: long, flat, lumpy. As long as a bunch, so that it takes the same place. */
export function pod(): THREE.BufferGeometry {
  const g = new Blades(); g.strip(V(0, 0.03, 0), V(0, -0.10, 0), V(1, 0, 0), 0.003, [0.16, 0.12, 0.06]);
  for (const [x, turn, long] of [[0, 0, 0.15], [0.012, 1.9, 0.12]]) { const side = V(Math.cos(turn), 0, Math.sin(turn)); g.leaf(V(x, -0.095, 0), V(0.05, -1, 0.03).normalize(), side, long, 0.022, [0.21, 0.175, 0.095], true, 0.02, 0.62); g.leaf(V(x, -0.095, 0), V(0.05, -1, 0.03).normalize(), side.clone().negate(), long, 0.022, [0.18, 0.15, 0.08], true, 0.02, 0.62); }
  return g.geometry();
}

/** One petal, or one leaflet, lying flat, its length 1; hollow. */
export function fallen(): THREE.BufferGeometry { const g = new Blades(); g.leaf(V(0, 0.1, -0.5), V(0, 0, 1), V(-1, 0, 0), 1, 0.62, [1, 1, 1], true, 0.10, 0.55); return g.geometry(); }

/** The stems, round. */
function tubes(stems: Stem[]): THREE.BufferGeometry {
  const at: number[] = []; const normal: number[] = []; const colour: number[] = []; const index: number[] = [];
  for (const { points, radius: [r0, r1] } of stems) {
    const segs = r0 > 0.01 ? 7 : 4; const first = at.length / 3; const bent = points.map((q) => V(...q)); let x = V(0, 0, 0);
    // Wood bends, it has no corners.
    const p = bent.length > 30 ? bent : new THREE.CatmullRomCurve3(bent, false, 'centripetal').getPoints((bent.length - 1) * (r0 > 0.0051 && bent.length > 8 ? 2 : 3));
    p.forEach((q, i) => {
      const way = p[Math.min(i + 1, p.length - 1)].clone().sub(p[Math.max(i - 1, 0)]).normalize(); if (!i) x = (Math.abs(way.y) < 0.8 ? V(0, 1, 0) : V(1, 0, 0)).cross(way).normalize(); else x.addScaledVector(way, -x.dot(way)).normalize(); const y = way.clone().cross(x);
      // Bark: knobbly and twisted.
      for (let k = 0; k < segs; k++) { const a = 2 * Math.PI * k / segs + i * 0.22; const knob = r0 > 0.01 ? Math.sin(a * 3 + i * 1.7) : 0; const r = (r0 + (r1 - r0) * i / (p.length - 1)) * (1 + 0.16 * knob); const tone = 0.92 + 0.30 * knob + 0.10 * Math.sin(i * 2.9 + k * 4.1); colour.push(tone, tone, tone); const n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); at.push(...q.clone().addScaledVector(n, r).toArray()); normal.push(...n.toArray()); }
      if (i) for (let k = 0; k < segs; k++) { const [a, b] = [first + (i - 1) * segs + k, first + (i - 1) * segs + (k + 1) % segs]; index.push(a, b, b + segs, a, b + segs, a + segs); }
    });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(at.length / 3 * 2), 2)); g.setIndex(index); return g;
}

/** The wisteria on the arbour: a draw each for stems, leaves, flowers (or pods) and what has fallen. It stands still, and is lit, wetted and shadowed like the terrace's plants. */
export class Wisteria {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh; private readonly flowers: THREE.InstancedMesh; private readonly lying: THREE.InstancedMesh;
  private readonly sprays = [pinnate(true), pinnate(false)]; private readonly bunches = [raceme(true), raceme(false)]; private readonly pods = pod();
  private plants: Plants = 'summer'; /** How many leaves there are this season. */ private many = 0;

  /** What lies below. */
  get fallen(): THREE.Object3D { return this.lying; }

  constructor(surfaces: Surfaces) {
    const { stems, leaves, racemes } = wisteria();
    const m = surfaces.make('foliage'); m.roughness = 0.75; m.envMapIntensity = 0.7; const before = m.onBeforeCompile; const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('vProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vProbeWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'); };
    m.customProgramCacheKey = () => `${key}-wisteria`;
    this.leaves = new THREE.InstancedMesh(this.sprays[0], m, leaves.length); this.flowers = new THREE.InstancedMesh(this.bunches[0], m, racemes.length); this.lying = new THREE.InstancedMesh(fallen(), m, BLOOM.spring.lie);
    // Lighter on the ridges of the bark, darker between them.
    const bark = surfaces.make('wisteria-bark'); bark.vertexColors = true; const wood = new THREE.Mesh(tubes(stems), bark);
    for (const o of [this.leaves, this.flowers, wood]) o.castShadow = true;
    for (const o of [this.leaves, this.flowers, this.lying, wood]) { o.receiveShadow = true; this.group.add(o); }
    this.group.name = 'wisteria';
    // All of it lies round the arbour, whatever the season: worked out once by hand, since the count changes.
    for (const o of [this.leaves, this.flowers, this.lying]) o.boundingSphere = new THREE.Sphere(V((G.x0 + G.x1) / 2, 2, G.mid), 5.6);
    this.wear('summer');
  }

  wear(plants: Plants): void {
    this.plants = plants; const { leaves, racemes } = wisteria(); const bloom = BLOOM[plants]; const m = new THREE.Matrix4(); const [x, y, z, at] = Array.from({ length: 4 }, () => V(0, 0, 0)); const c = new THREE.Color(); let n = 0;
    for (const o of [this.leaves, this.flowers, this.lying]) o.visible = plants !== 'winter';
    if (plants === 'winter') return;
    for (const l of leaves) {
      const { rgb, size } = sprayLook(l, plants); if (!size) continue;
      y.fromArray(l.out); z.fromArray(l.up); x.crossVectors(y, z);
      this.leaves.setMatrixAt(n, m.makeBasis(x, y, z).scale(at.setScalar(size)).setPosition(...l.at)); this.leaves.setColorAt(n++, c.setRGB(rgb[0], rgb[1], rgb[2]));
    }
    this.many = this.leaves.count = n;
    const long = plants === 'spring' ? 1.12 : 1; const count = this.flowers.count = Math.min(racemes.length, bloom.hang);
    racemes.slice(0, count).forEach((r, i) => {
      const size = r.length / BUNCH; const down = Math.min(long * r.length, r.at[1] - 2.37) / BUNCH;
      this.flowers.setMatrixAt(i, m.makeRotationY(r.turn).scale(at.set(size ** 0.5, down, size ** 0.5)).setPosition(...r.at));
      const k = r.shade * (plants === 'summer' ? 0.92 : 1); this.flowers.setColorAt(i, plants === 'autumn' ? c.setRGB(k, k, k) : c.setRGB(k * (0.94 + 0.12 * r.tone), k * (0.97 + 0.04 * r.tone), k * (1.03 - 0.06 * r.tone)));
    });
    const petal = plants === 'autumn' ? 0.055 : 0.023; const lying = shed().slice(0, bloom.lie); this.lying.count = lying.length; const q = new THREE.Quaternion(); const e = new THREE.Euler();
    lying.forEach((p, i) => { this.lying.setMatrixAt(i, m.compose(at.set(p.x, p.y, p.z), q.setFromEuler(e.set(p.tilt, p.yaw, p.tilt * 0.6, 'YXZ')), x.setScalar(petal * p.scale))); const rgb = pick(FALLEN[plants], p.tone); this.lying.setColorAt(i, c.setRGB(rgb[0], rgb[1], rgb[2])); });
    for (const o of [this.leaves, this.flowers, this.lying]) o.instanceMatrix.needsUpdate = o.instanceColor!.needsUpdate = true;
  }

  /** As many leaves as the eye can tell from here. */
  thin(eye: { x: number; z: number }, quality: Quality): void {
    const far = Math.min(houseDistance(eye.x, eye.z), Math.hypot(eye.x - (G.x0 + G.x1) / 2, eye.z - G.z1)); const near = far < 9; const share = leafShare(far, quality);
    this.leaves.geometry = this.sprays[near ? 0 : 1]; this.leaves.count = Math.round(this.many * share);
    this.flowers.geometry = this.plants === 'autumn' ? this.pods : this.bunches[near ? 0 : 1];
    if (this.plants !== 'winter') this.lying.visible = far < 30;
  }
}
