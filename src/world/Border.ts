import * as THREE from 'three';
import { REACH, border, type BedPlant } from '../layout/border';
import { OUTER } from '../layout/house';
import { PORCH } from '../layout/porch';
import { random } from '../layout/trees';
import { GROUND_LIGHT_GLSL, bindGround, groundLit, softGloss, type OutdoorUniforms } from '../outdoors/shared';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';
import type { SceneSpec } from '../scenes';
import type { Quality } from '../settings';
import { behindHouse } from './rooms';

type Plants = SceneSpec['plants'];
type Colour = readonly [number, number, number];
interface Look { leaf: Colour[]; /** How large, and how many of them. */ size: number; share: number; bloom: Colour[] | null; hosta: Colour[] | null; hostaSize: number }
const LOOK: Record<Plants, Look> = {
  spring: { leaf: [[0.105, 0.185, 0.038], [0.125, 0.205, 0.046], [0.085, 0.160, 0.034]], size: 0.78, share: 0.8, bloom: null, hosta: [[0.105, 0.195, 0.058], [0.080, 0.155, 0.050]], hostaSize: 0.72 },
  summer: { leaf: [[0.060, 0.125, 0.030], [0.075, 0.150, 0.036], [0.048, 0.105, 0.030]], size: 1, share: 1, bloom: [[0.20, 0.26, 0.55], [0.30, 0.27, 0.58], [0.34, 0.38, 0.66], [0.24, 0.33, 0.60]], hosta: [[0.055, 0.125, 0.055], [0.045, 0.100, 0.050], [0.070, 0.140, 0.055]], hostaSize: 1 },
  autumn: { leaf: [[0.17, 0.16, 0.035], [0.24, 0.13, 0.030], [0.10, 0.125, 0.034], [0.26, 0.19, 0.045]], size: 0.95, share: 0.72, bloom: [[0.27, 0.20, 0.25], [0.24, 0.23, 0.17], [0.30, 0.19, 0.20]], hosta: [[0.33, 0.27, 0.060], [0.24, 0.22, 0.055], [0.36, 0.26, 0.075]], hostaSize: 0.9 },
  winter: { leaf: [], size: 0, share: 0, bloom: [[0.21, 0.145, 0.085], [0.17, 0.115, 0.070], [0.25, 0.18, 0.11]], hosta: null, hostaSize: 0 },
};
const WOOD: Colour = [0.115, 0.080, 0.050];

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Collects leaves with a light of their own: `way` is the direction the plant as a whole faces there, so that a bush looks round and not like loose paper. */
class Leaves {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly rgb: number[] = []; private readonly index: number[] = [];
  private put(p: THREE.Vector3, n: THREE.Vector3, c: Colour, k: number): number { this.at.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.rgb.push(c[0] * k, c[1] * k, c[2] * k); return this.at.length / 3 - 1; }
  /** From `p` along `out`, bending down by `droop`, folded along its midrib; `widths`: how wide it is at even steps, its two ends without. */
  leaf(p: THREE.Vector3, out: THREE.Vector3, way: THREE.Vector3, long: number, wide: number, widths: readonly number[], c: Colour, { fold = 0.16, droop = 0.3, rib = 1.3 } = {}): void {
    const side = out.clone().cross(UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); const up = side.clone().cross(out).normalize(); if (up.y < 0) { up.negate(); }
    const face = up.clone().multiplyScalar(0.75).addScaledVector(way, 0.6).normalize(); const m = widths.length + 1;
    const mid = (t: number): THREE.Vector3 => p.clone().addScaledVector(out, t * long).addScaledVector(UP, -droop * t * t * long);
    let last = [this.put(p, face, c, 0.78 * rib)];
    widths.forEach((w, i) => {
      const t = (i + 1) / m; const q = mid(t); const h = w * wide / 2; const k = 0.88 + 0.24 * t;
      const row = [this.put(q.clone().addScaledVector(side, -h).addScaledVector(up, h * fold * 2), face.clone().addScaledVector(side, 0.35).normalize(), c, k), this.put(q, face, c, k * rib), this.put(q.clone().addScaledVector(side, h).addScaledVector(up, h * fold * 2), face.clone().addScaledVector(side, -0.35).normalize(), c, k)];
      if (last.length === 1) this.index.push(last[0], row[1], row[0], last[0], row[2], row[1]);
      else for (const e of [0, 1]) this.index.push(last[e], last[e + 1], row[e + 1], last[e], row[e + 1], row[e]);
      last = row;
    });
    const tip = this.put(mid(1), face, c, 1.1); this.index.push(last[0], last[1], tip, last[1], last[2], tip);
  }
  /** Four round petals (or one patch as large) at `p`, facing `way`. */
  floret(p: THREE.Vector3, way: THREE.Vector3, size: number, spin: number, c: Colour, fine: boolean): void {
    const a = (Math.abs(way.y) < 0.9 ? UP : V(1, 0, 0)).clone().cross(way).normalize(); const b = way.clone().cross(a);
    const dir = (t: number, r: number, h: number): THREE.Vector3 => p.clone().addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).addScaledVector(way, h);
    if (!fine) { const four = [0, 1, 2, 3].map((k) => this.put(dir(spin + k * Math.PI / 2, size, 0), way, c, 1)); this.index.push(four[0], four[1], four[2], four[0], four[2], four[3]); return; }
    const eye = this.put(p, way, [c[0] * 0.8 + 0.05, c[1] * 0.8 + 0.06, c[2] * 0.8], 1);
    for (let k = 0; k < 4; k++) {
      const t = spin + k * Math.PI / 2; const [l, m, o, r] = [[t - 0.70, 0.66, 0.12], [t - 0.30, 1, 0.03], [t + 0.30, 1, 0.03], [t + 0.70, 0.66, 0.12]].map(([w, d, h]) => this.put(dir(w, d * size, h * size), way, c, 0.80 + 0.30 * d));
      this.index.push(eye, l, m, eye, m, o, eye, o, r);
    }
  }
  stick(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, c: Colour): void {
    const way = b.clone().sub(a).normalize(); const x = way.clone().cross(Math.abs(way.y) < 0.95 ? UP : V(1, 0, 0)).normalize(); const y = way.clone().cross(x);
    const ring = ([[a, r0], [b, r1]] as const).map(([p, r]) => [0, 1, 2].map((k) => { const n = x.clone().multiplyScalar(Math.cos(k * 2.0944)).addScaledVector(y, Math.sin(k * 2.0944)); return this.put(p.clone().addScaledVector(n, r), n, c, 1); }));
    for (let k = 0; k < 3; k++) { const j = (k + 1) % 3; this.index.push(ring[0][k], ring[0][j], ring[1][j], ring[0][k], ring[1][j], ring[1][k]); }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); for (const [name, list] of [['position', this.at], ['normal', this.normal], ['color', this.rgb]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    g.setIndex(this.index); return g;
  }
}

/** Not through the wall, nor through the boards of the porch. */
const inside = (p: THREE.Vector3, room = 0.02): boolean => p.z > OUTER.z0 - 0.03 - room && p.x > OUTER.x0 || p.z > PORCH.z0 - room && p.x < PORCH.x1 + room && p.x > PORCH.x0 && p.y < PORCH.floor + room;

/** Broad leaves and round heads of flowers, at home in the shade. */
function hydrangea(g: Leaves, { x, y, z, size, turn }: BedPlant, i: number, look: Look, fine: boolean): void {
  const r = random(700 + i); const between = (a: number, b: number): number => a + (b - a) * r(); const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const way = (a: number, up: number): THREE.Vector3 => { const s = Math.sqrt(1 - up * up); return V(s * Math.cos(a), up, s * Math.sin(a)); }; const foot = V(x, y, z);
  const heads = Math.round(15 * size ** 0.6);
  for (let k = 0; k < heads; k++) {
    // Evenly over the dome, by the golden angle; never two at the same height.
    const o = way(turn + k * 2.39996 + between(-0.2, 0.2), 1 - 0.86 * (k + 0.5) / heads); const rr = between(0.060, 0.092) * size ** 0.5; const c0 = foot.clone().add(V(o.x * 0.50, 0.20 + o.y * between(0.52, 0.62), o.z * 0.50).multiplyScalar(size)); const tone = look.bloom && pick(look.bloom);
    if (inside(c0, rr * 1.3)) { for (let n = 0; n < 48; n++) r(); continue; }
    const low = foot.clone().add(V(o.x * 0.05, 0, o.z * 0.05)); const bend = foot.clone().add(V(o.x * 0.24, 0.16 + o.y * 0.22, o.z * 0.24).multiplyScalar(size)); g.stick(low, bend, 0.007, 0.005, WOOD); g.stick(bend, c0, 0.005, 0.003, WOOD);
    if (!tone) continue;
    const n = fine ? 40 : 14;
    for (let j = 0; j < n; j++) {
      const up = 1 - 1.55 * (j + 0.5) / n; const a = j * 2.39996 + k; const s = Math.sqrt(1 - up * up); const d = V(s * Math.cos(a), up * 0.86, s * Math.sin(a)); const k1 = between(0.80, 1.22) * (0.80 + 0.26 * Math.max(0, up));
      g.floret(c0.clone().addScaledVector(d, rr * between(0.90, 1.05)), d.clone().add(V(between(-0.3, 0.3), between(-0.2, 0.3), between(-0.3, 0.3))).normalize(), (fine ? 0.0235 : 0.034) * size ** 0.5 * between(0.88, 1.15), between(0, 1.57), [tone[0] * k1, tone[1] * k1, tone[2] * k1], fine);
    }
  }
  if (!look.leaf.length) return;
  const n = Math.round((fine ? 430 : 210) * size * look.share);
  for (let k = 0; k < n; k++) {
    const o = way(r() * 6.2832, between(-0.22, 1)); const deep = Math.sqrt(between(0.22, 1)); const at = foot.clone().add(V(o.x * 0.50 * deep, 0.17 + o.y * 0.56 * deep, o.z * 0.50 * deep).multiplyScalar(size));
    const out = o.clone().add(V(between(-0.6, 0.6), between(-0.55, 0.25), between(-0.6, 0.6))).normalize(); const long = between(0.10, 0.165) * size * look.size * (fine ? 1 : 1.3); if (at.y < y + 0.03 || inside(at) || inside(at.clone().addScaledVector(out, long * 0.6), long * 0.45)) continue;
    const c = pick(look.leaf); const k1 = (0.52 + 0.55 * deep) * between(0.84, 1.18); g.leaf(at, out, o, long, long * 0.66, fine ? [0.66, 1, 0.90, 0.50] : [1], [c[0] * k1, c[1] * k1, c[2] * k1]);
  }
}

/** A rosette of broad ribbed leaves on stalks. */
function hosta(g: Leaves, { x, y, z, size, turn }: BedPlant, i: number, look: Look, fine: boolean): void {
  if (!look.hosta) return;
  const r = random(900 + i); const between = (a: number, b: number): number => a + (b - a) * r(); const s = size * look.hostaSize; const n = 26;
  for (let k = 0; k < n; k++) {
    // The outer ones lie lower, the young ones in the middle stand.
    const t = k / (n - 1); const a = turn + k * 2.39996; const o = V(Math.cos(a), 0, Math.sin(a)); const rise = (0.10 + 0.24 * t) * between(0.85, 1.15) * s; const reach = (0.20 - 0.14 * t) * between(0.85, 1.15) * s; const foot = V(x + o.x * 0.02, y, z + o.z * 0.02); const at = V(x + o.x * reach, y + rise, z + o.z * reach); const c = look.hosta[Math.floor(r() * look.hosta.length)]; const k1 = (0.72 + 0.30 * t) * between(0.88, 1.14); const own: Colour = [c[0] * k1, c[1] * k1, c[2] * k1];
    const long = (0.27 - 0.07 * t) * between(0.88, 1.12) * s; const out = o.clone().add(V(0, 0.25 + 0.75 * t, 0)).normalize(); if (inside(at)) continue;
    g.stick(foot, at, 0.006 * s, 0.005 * s, [own[0] * 1.35, own[1] * 1.35, own[2] * 1.2]);
    g.leaf(at, out, V(o.x * 0.35, 1, o.z * 0.35).normalize(), long, long * 0.70, fine ? [0.70, 0.98, 0.92, 0.62] : [1, 0.7], own, { fold: 0.20, droop: 0.55 - 0.2 * t, rib: 1.35 });
  }
}

/** All of them in one piece: a single thing to draw. `fine`: for near by. */
export function plantBeds(plants: Plants, fine: boolean): THREE.BufferGeometry {
  const g = new Leaves(); const look = LOOK[plants];
  border().forEach((p, i) => (p.kind === 'hosta' ? hosta : hydrangea)(g, p, i, look, fine));
  return g.geometry();
}

/** Leaves in the light of the ground they stand on, as the ferns of the woods are; the sun shines through them. */
function leafMaterial(u: OutdoorUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    bindGround(s, u); s.uniforms.nearLamps = NEAR_LAMPS;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = softGloss(groundLit(s.fragmentShader, 'vAt'))
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt;\n${GROUND_LIGHT_GLSL}`)
      .replace('#include <envmap_common_pars_fragment>', `#include <envmap_common_pars_fragment>\n${NEAR_LAMPS_GLSL}`)
      // One light for both sides: a leaf seen from behind is lit through.
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.72, wet);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, wet);')
      .replace('#include <lights_fragment_end>', 'iblIrradiance += lampsNear(vAt);\n#include <lights_fragment_end>')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
          float dotNL = saturate(dot(geometryNormal, directLight.direction) * 0.85 + 0.15);
          float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.20 + saturate(-dot(geometryNormal, directLight.direction)) * 0.10;
          reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution);`));
  };
  m.customProgramCacheKey = () => 'border';
  return m;
}

/** Hydrangeas and hostas on the way to the front door. */
export class Border {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private both: [near: THREE.BufferGeometry, far: THREE.BufferGeometry] | null = null;

  constructor(u: OutdoorUniforms) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), leafMaterial(u)); this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.group.name = 'border'; this.group.add(this.mesh); this.wear('summer');
  }

  wear(plants: Plants): void {
    this.both?.forEach((g) => { g.dispose(); });
    this.both = [plantBeds(plants, true), plantBeds(plants, false)]; this.mesh.geometry = this.both[0];
  }

  /** Coarser from afar; gone where the house hides them, or where they are too small to see. */
  thin(eye: THREE.Vector3, quality: Quality, looking: boolean, shut = false): void {
    const all = border(); const far = Math.min(...all.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z)));
    this.mesh.geometry = this.both![far < (quality === 'high' ? 8 : 4) ? 0 : 1];
    this.group.visible = far < 44 && !(looking && all.every((p) => behindHouse(eye, p.x, p.z, REACH[p.kind].side * p.size, shut)));
  }
}
