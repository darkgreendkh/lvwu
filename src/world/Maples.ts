import * as THREE from 'three';
import { MAPLES, TREE, COURT, COURT_Y, courtDistance, onPaving, type MapleSpot } from '../layout/court';
import { groundHeight } from '../layout/grounds';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import type { Quality } from '../settings';
import { behindHouse } from './rooms';
import { Blades } from './Wisteria';

type Plants = SceneSpec['plants'];
type Kind = MapleSpot['kind'];
/** One grown tree (scripts/grow_maples.py): its bark, the stoutest boughs first, and where its sprays of leaves sit and point. */
export interface Grown { at: Float32Array; uv: Float32Array; index: Uint32Array; /** How far the index goes for the trunk and the boughs alone. */ boughs: number; sprays: Float32Array; size: [reach: number, low: number, high: number] }
export type MapleData = Record<Kind, Grown>;

/** Reads public/assets/house/maples.binz, unpacked (`openFields`). */
export function readMaples(file: ArrayBuffer): MapleData {
  const bytes = new Uint8Array(file); const end = bytes.indexOf(10) + 1;
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))) as { reach: number; bark: number; kinds: Record<Kind, { at: [number, number]; uv: [number, number]; index: [number, number]; boughs: number; sprays: [number, number]; size: [number, number, number] }> };
  const wide = (span: [number, number], scale: number): Float32Array => Float32Array.from(new Int16Array(file, end + span[0], span[1]), (v) => (v / 32767) * scale);
  return Object.fromEntries(Object.entries(head.kinds).map(([k, h]) => {
    const sprays = wide(h.sprays, 1); for (let i = 0; i < sprays.length; i += 6) for (let c = 0; c < 3; c++) sprays[i + c] *= head.reach;
    return [k, { at: wide(h.at, head.reach), uv: wide(h.uv, head.bark), index: new Uint32Array(file, end + h.index[0], h.index[1]), boughs: h.boughs, sprays, size: h.size }];
  })) as MapleData;
}

type Tones = readonly (readonly [number, number, number])[];
const GREEN: Tones = [[0.120, 0.215, 0.030], [0.095, 0.180, 0.026], [0.150, 0.245, 0.036], [0.080, 0.155, 0.026]];
const FIRE: Tones = [[0.62, 0.115, 0.012], [0.70, 0.20, 0.016], [0.50, 0.055, 0.012], [0.74, 0.32, 0.024]];
const GOLD: Tones = [[0.70, 0.40, 0.028], [0.62, 0.30, 0.022], [0.74, 0.48, 0.045], [0.66, 0.22, 0.018]];
const SPRING: Tones = [[0.20, 0.29, 0.035], [0.25, 0.31, 0.045], [0.17, 0.27, 0.035]];
const WINE: Tones = [[0.30, 0.030, 0.018], [0.24, 0.022, 0.016], [0.37, 0.045, 0.018], [0.20, 0.028, 0.020]];
const BLUSH: Tones = [[0.66, 0.19, 0.016], [0.70, 0.30, 0.022], [0.58, 0.10, 0.012], [0.52, 0.33, 0.032]];
/** The leaves of a tree in a season. The one at the gate is of the red sort, red all year. */
export function tonesOf(tone: MapleSpot['tone'], plants: Exclude<Plants, 'winter'>): Tones {
  if (tone === 'red') return plants === 'autumn' ? FIRE : WINE;
  if (plants === 'spring') return SPRING;
  return plants === 'summer' ? GREEN : tone === 'green' ? BLUSH : tone === 'gold' ? GOLD : FIRE;
}

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const HAND: [angle: number, long: number][] = [[180, 0.10], [-112, 0.46], [-80, 0.27], [-52, 0.64], [-26, 0.31], [0, 0.72], [26, 0.31], [52, 0.64], [80, 0.27], [112, 0.46]];
/** A five-pointed hand, or from afar a kite, its stalk at `foot`; `out` its way, `up` its upper side, `size` its length. */
function hand(g: Blades, foot: THREE.Vector3, out: THREE.Vector3, up: THREE.Vector3, size: number, shade: number, fine: boolean): void {
  const side = out.clone().cross(up); const mid = foot.clone().addScaledVector(out, size * 0.28); const c = (k: number): number[] => [shade * k, shade * k, shade * k];
  if (!fine) { g.fan([V(0, 0, 0), ...[[-62, 0.60], [0, 0.66], [62, 0.60]].map(([a, q]) => V(q * Math.cos(a * Math.PI / 180), -0.10, q * Math.sin(a * Math.PI / 180)))].map((p, i) => (i ? mid : foot).clone().addScaledVector(out, p.x * size).addScaledVector(up, p.y * size).addScaledVector(side, p.z * size)), c(1)); return; }
  g.fan(HAND.map(([a, q]) => mid.clone().addScaledVector(out, q * size * Math.cos(a * Math.PI / 180)).addScaledVector(side, q * size * Math.sin(a * Math.PI / 180)).addScaledVector(up, size * (q > 0.4 ? -0.20 * q * q : 0.03))), c(1), (i) => (HAND[i][1] > 0.4 ? 1.1 : 0.94));
}
/** The last twig of a maple with its leaves in pairs, lying nearly flat: along +x, y up, a quarter of a metre long. */
export function maplespray(fine: boolean): THREE.BufferGeometry {
  const g = new Blades(); let seed = 7; const next = (a: number, b: number): number => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
  const leaves = fine ? 9 : 7; const pairs = (leaves - 1) / 2; const twig = (t: number): THREE.Vector3 => V(0.25 * t, 0.015 * Math.sin(3 * t) - 0.02 * t * t, 0.012 * Math.sin(5 * t));
  if (fine) for (let i = 0; i < 3; i++) g.strip(twig(i / 3), twig((i + 1) / 3), V(0, 0, 1), 0.0034, [0.55, 0.35, 0.3]);
  for (let i = 0; i < leaves; i++) {
    const last = i === leaves - 1; const t = last ? 1 : 0.20 + 0.72 * Math.floor(i / 2) / (pairs - 1); const side = last ? 0 : i % 2 ? 1 : -1; const yaw = next(-0.25, 0.25) + side * next(0.85, 1.3) * (1.05 - 0.3 * t); const d = V(Math.cos(yaw), 0, Math.sin(yaw)); const droop = next(0.05, 0.55);
    const at = twig(t); const foot = at.clone().addScaledVector(d, next(0.03, 0.055)); foot.y += 0.008; if (fine) g.strip(at, foot, V(-d.z, 0, d.x), 0.0024, [0.8, 0.45, 0.3]);
    const out = d.clone().multiplyScalar(Math.cos(droop)); out.y = -Math.sin(droop); const up = V(next(-0.35, 0.35), 1, next(-0.35, 0.35)); up.addScaledVector(out, -up.dot(out)).normalize();
    hand(g, foot, out, up, 0.095 * next(0.8, 1.15) * (last ? 1.08 : 1) * (fine ? 1 : 1.22), next(0.82, 1.18), fine);
  }
  return g.geometry();
}
/** One leaf lying on its back or its face, its length 1. */
function lyingLeaf(): THREE.BufferGeometry { const g = new Blades(); hand(g, V(0, 0.16, -0.5), V(0, 0, 1), V(0, 1, 0), 1, 1, true); return g.geometry(); }

function bark(d: Grown): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.at, 3)); g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.computeVertexNormals();
  // The picture's seam runs along each bough: both sides of it lean the same way.
  const n = g.getAttribute('normal') as THREE.BufferAttribute; const seen = new Map<string, number>(); const [a, b] = [V(0, 0, 0), V(0, 0, 0)];
  for (let i = 0; i < n.count; i++) {
    const key = `${d.at[3 * i].toFixed(4)},${d.at[3 * i + 1].toFixed(4)},${d.at[3 * i + 2].toFixed(4)}`; const j = seen.get(key); if (j === undefined) { seen.set(key, i); continue; }
    a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, j)).normalize(); n.setXYZ(i, a.x, a.y, a.z); n.setXYZ(j, a.x, a.y, a.z);
  }
  // Lichen: paler and darker patches.
  const tone = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const [x, y, z] = [d.at[3 * i], d.at[3 * i + 1], d.at[3 * i + 2]]; const k = 1 + 0.16 * Math.sin(9 * x + 5 * y) * Math.sin(7 * z - 6 * y + 1) + 0.10 * Math.sin(23 * y + 11 * x); tone.set([k, k * (1 + 0.05 * Math.sin(4 * y + 3 * x)), k * 0.98], 3 * i); }
  g.setAttribute('color', new THREE.BufferAttribute(tone, 3)); return g;
}

/** A leaf's place on the ground in autumn, under and around the great tree. */
export function strewn(count: number): { x: number; y: number; z: number; turn: number; tip: number; size: number; tone: number }[] {
  const out: ReturnType<typeof strewn> = []; let seed = 41; const next = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  while (out.length < count) {
    const a = next() * 6.2832; const r = 0.75 + 6.2 * next() ** 0.75; const x = TREE.x + r * Math.cos(a); const z = TREE.z + r * Math.sin(a); const [turn, tip, size, tone] = [next() * 6.2832, next(), next(), next()]; if (courtDistance(x, z) > 0) continue;
    // Not on the bench or the table: they would hang half in the air there.
    if (r > COURT.bench.r[0] - 0.05 && r < COURT.bench.r[1] + 0.05 || r > 5.1) if (r < 5 || onPaving(x, z) && Math.abs(((Math.atan2(z - TREE.z, x - TREE.x) * 180 / Math.PI + 40 + 540) % 360) - 180) < 20) continue;
    const y = r < COURT.bed ? COURT_Y + 0.13 + 0.17 * (1 - r / COURT.bed) : r < COURT.kerb ? COURT_Y + 0.117 : onPaving(x, z) ? COURT_Y + COURT.lift + 0.003 : groundHeight(x, z) + 0.012;
    out.push({ x, y: y + 0.004, z, turn, tip: 0.35 * (tip - 0.5), size: 0.062 + 0.035 * size, tone });
  }
  return out;
}

interface Stand { spots: readonly MapleSpot[]; leaves: THREE.InstancedMesh; wood: THREE.Mesh; many: number; group: THREE.Group; reach: number }

/** The great maple of the court and the small ones round it. They stand still, and are lit, wetted and shadowed like the terrace's plants: one thing to draw for the leaves, one for the wood, by the great tree and by all the rest. */
export class Maples {
  readonly group = new THREE.Group();
  /** Leaves on the ground, in autumn. */
  readonly fallen: THREE.InstancedMesh;
  private readonly sprays = [maplespray(true), maplespray(false)];
  private readonly stands: Stand[];
  private plants: Plants = 'summer';

  constructor(surfaces: Surfaces, private readonly data: MapleData) {
    const m = surfaces.make('foliage'); m.roughness = 0.62; m.envMapIntensity = 0.8; const before = m.onBeforeCompile; const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('vProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vProbeWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'); };
    m.customProgramCacheKey = () => `${key}-wisteria`;
    const wood = surfaces.make('maple-bark'); const barks = Object.fromEntries((Object.keys(data) as Kind[]).map((k) => [k, bark(data[k])])) as Record<Kind, THREE.BufferGeometry>;
    this.group.name = 'maples';
    this.stands = [MAPLES.slice(0, 1), MAPLES.slice(1)].map((spots) => {
      const leaves = new THREE.InstancedMesh(this.sprays[0], m, spots.reduce((n, s) => n + data[s.kind].sprays.length / 6, 0)); const trunk = new THREE.Mesh(merged(spots.map((s) => barks[s.kind].clone().applyMatrix4(placeOf(s))), spots.map((s) => data[s.kind].boughs)), wood); const group = new THREE.Group();
      for (const o of [leaves, trunk]) { o.castShadow = o.receiveShadow = true; group.add(o); }
      // Its leaves come and go with the season, the space they take does not.
      const box = new THREE.Box3(); for (const s of spots) { const [r, , h] = data[s.kind].size; const g = groundHeight(s.x, s.z); box.expandByPoint(V(s.x - (r + 0.5) * s.scale, g, s.z - (r + 0.5) * s.scale)).expandByPoint(V(s.x + (r + 0.5) * s.scale, g + (h + 0.8) * s.scale, s.z + (r + 0.5) * s.scale)); } leaves.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      this.group.add(group); return { spots, leaves, wood: trunk, many: 0, group, reach: Math.max(...spots.map((s) => data[s.kind].size[0] * s.scale)) };
    });
    for (const b of Object.values(barks)) b.dispose();
    const lying = strewn(620); this.fallen = new THREE.InstancedMesh(lyingLeaf(), m, lying.length); this.fallen.receiveShadow = true; this.fallen.name = 'maple-fallen'; this.group.add(this.fallen);
    const c = new THREE.Color(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); const tones = [...tonesOf('green', 'autumn'), ...FIRE];
    lying.forEach((l, i) => { this.fallen.setMatrixAt(i, new THREE.Matrix4().compose(V(l.x, l.y, l.z), q.setFromEuler(e.set(l.tip, l.turn, l.tip * 0.7, 'YXZ')), V(l.size, l.size, l.size))); const [r, g, b] = tones[Math.floor(l.tone * tones.length)]; const k = 0.72 + 0.3 * ((l.tone * 37) % 1); this.fallen.setColorAt(i, c.setRGB(r * k, g * k, b * k)); });
    this.fallen.boundingSphere = new THREE.Sphere(V(TREE.x, 0.2, TREE.z), 7.2);
    this.wear('summer');
  }

  wear(plants: Plants): void {
    this.plants = plants; this.fallen.visible = plants === 'autumn';
    for (const stand of this.stands) {
      stand.leaves.visible = plants !== 'winter'; stand.many = 0; if (plants === 'winter') continue;
      const m = new THREE.Matrix4(); const [h, s, up, p] = Array.from({ length: 4 }, () => V(0, 0, 0)); const c = new THREE.Color(); let n = 0; let seed = 5; const next = (a = 0, b = 1): number => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
      // By turns from every tree, so that fewer of them still cover them all.
      const queue = stand.spots.map((spot) => ({ d: this.data[spot.kind], place: placeOf(spot), tones: tonesOf(spot.tone, plants) })); const most = Math.max(...queue.map(({ d }) => d.sprays.length / 6));
      for (let i = 0; i < most; i++) for (const { d, place, tones } of queue) {
        const count = d.sprays.length / 6; const k = Math.floor(i * count / most); if (i && Math.floor((i - 1) * count / most) === k) continue;
        const [x, y, z, ox, oy, oz] = d.sprays.subarray(6 * k, 6 * k + 6); const [r, lo, hi] = d.size;
        h.set(ox, oy * 0.35 - 0.06, oz); if (h.lengthSq() < 0.0025) h.set(1, 0, 0); h.normalize(); up.set(next(-0.3, 0.3) + 0.22 * x / r, 1, next(-0.3, 0.3) + 0.22 * z / r); s.crossVectors(h, up).normalize(); up.crossVectors(s, h);
        const size = next(0.85, 1.22) * (plants === 'spring' ? 0.82 : 1); stand.leaves.setMatrixAt(n, m.makeBasis(h, up, s).scale(p.setScalar(size)).setPosition(x, y, z).premultiply(place));
        // The sky does not reach far into the crown.
        const deep = Math.min(1, Math.hypot(x / r, z / r)); const high = (y - lo) / (hi - lo); const open = 0.50 + 0.50 * Math.max(deep ** 2, Math.max(0, high) ** 1.5) + 0.08; const w = next(0.82, 1.18) * open; const t = tones[Math.floor(next() * tones.length)];
        stand.leaves.setColorAt(n++, c.setRGB(t[0] * w * next(0.92, 1.08), t[1] * w, t[2] * w));
      }
      stand.many = stand.leaves.count = n; stand.leaves.instanceMatrix.needsUpdate = stand.leaves.instanceColor!.needsUpdate = true;
    }
  }

  /** As many leaves, and as finely cut, as the eye can tell from here; none where the house hides the tree. */
  thin(eye: THREE.Vector3, quality: Quality, looking: boolean, shut = false): void {
    for (const s of this.stands) {
      const far = Math.min(...s.spots.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z))) - s.reach; const near = far < (quality === 'high' ? 5 : 0.5);
      s.group.visible = !(looking && eye.y < 5 && s.spots.every((p) => behindHouse(eye, p.x, p.z, this.data[p.kind].size[0] * p.scale + 0.4, shut)));
      s.leaves.geometry = this.sprays[near ? 0 : 1]; s.leaves.count = Math.round(s.many * (quality === 'high' ? 1 : 0.8) * (far < 14 ? 1 : far < 40 ? 0.8 : 0.55));
      const { index, boughs } = s.wood.geometry.userData as { index: number; boughs: number }; s.wood.geometry.setDrawRange(0, far < 16 || this.plants === 'winter' && far < 40 ? index : boughs);
    }
    if (this.plants === 'autumn') this.fallen.visible = Math.hypot(eye.x - TREE.x, eye.z - TREE.z) < 26 && this.stands[0].group.visible;
  }
}

const placeOf = (s: MapleSpot): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(s.turn).scale(V(s.scale, s.scale, s.scale)).setPosition(s.x, groundHeight(s.x, s.z) + s.up, s.z);

/** Several trees' wood in one mesh, the boughs of all of them first, the twigs after. */
function merged(parts: THREE.BufferGeometry[], boughs: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); const starts: number[] = []; let n = 0; for (const p of parts) { starts.push(n); n += p.getAttribute('position').count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) { const all = new Float32Array(n * size); parts.forEach((p, i) => all.set(p.getAttribute(name).array as Float32Array, starts[i] * size)); g.setAttribute(name, new THREE.BufferAttribute(all, size)); }
  const some = (from: (i: number) => number, to: (i: number) => number): number[] => parts.flatMap((p, i) => Array.from((p.index!.array as Uint32Array).subarray(from(i), to(i)), (v) => v + starts[i])); const stout = some(() => 0, (i) => boughs[i]); const all = [...stout, ...some((i) => boughs[i], (i) => parts[i].index!.count)];
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(all), 1)); g.userData = { index: all.length, boughs: stout.length }; for (const p of parts) p.dispose(); return g;
}
