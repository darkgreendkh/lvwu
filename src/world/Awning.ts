import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Toggle } from '../interact/toggle';
import { AWNING, SPAN, clothAt } from '../weather/awning';
import { material } from './palette';

const SECONDS = 4;
/** Lengths of cloth between the battens it hangs from. */
const PARTS = 8;
const ALONG = 10;
const ACROSS = 16;
const WHOLE = SPAN.z1 - SPAN.z0;
/** Depth of the bundle when it is pushed together. */
const BUNDLE = 0.42;
/** Each length is a little longer than its share of the frame, so it never hangs quite flat. */
const LENGTH = (WHOLE / PARTS) * 1.03;
/** Seconds until boards are dry or bare. Getting wet or white again takes as long. */
const DRYING = 24;
const THAWING = 40;

/** Depth of a parabola `length` long between two points `chord` apart. */
export function sag(chord: number, length = LENGTH): number {
  let lo = 0; let hi = length / 2;
  for (let i = 0; i < 24; i++) {
    const s = (lo + hi) / 2;
    if (arc(chord, s) < length) lo = s; else hi = s;
  }
  return (lo + hi) / 2;
}
/** Length of a parabola of depth `s` over `chord`. */
export function arc(chord: number, s: number): number {
  const k = (4 * s) / chord;
  return k < 1e-4 ? chord : (chord / 2) * (Math.sqrt(1 + k * k) + Math.asinh(k) / k);
}

/** Where the battens stand, `t` = 0 pushed together .. 1 drawn out. */
export const battens = (t: number): number[] => Array.from({ length: PARTS + 1 }, (_, i) => SPAN.z0 + ((BUNDLE + (WHOLE - BUNDLE) * t) * i) / PARTS);

/** A linen cloth that slides out over the loungers, against sun, rain and snow. */
export class Awning implements Interactable {
  readonly cloth: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly rods: THREE.InstancedMesh;
  private readonly toggle = new Toggle(SECONDS);
  private dry = 0;
  private drawn = -1;
  onMove?: () => void;

  /** `object`: the frame; the cloth hangs in it. */
  constructor(readonly object: THREE.Object3D) {
    const g = new THREE.BufferGeometry();
    const n = (PARTS * ALONG + 1) * (ACROSS + 1);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(n * 2); const index: number[] = [];
    for (let j = 0, k = 0; j <= PARTS * ALONG; j++) for (let i = 0; i <= ACROSS; i++, k++) {
      uv[k * 2] = (i / ACROSS) * (SPAN.x1 - SPAN.x0); uv[k * 2 + 1] = (j / ALONG) * LENGTH;
      if (j && i) index.push(k - ACROSS - 2, k - 1, k - ACROSS - 1, k - ACROSS - 1, k - 1, k);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    this.cloth = new THREE.Mesh(g, material('soft'));
    this.cloth.material.side = THREE.DoubleSide;
    this.rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.011, SPAN.x1 - SPAN.x0 + 0.02, 10).rotateZ(Math.PI / 2), material('dark'), PARTS + 1);
    for (const m of [this.cloth, this.rods]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    this.hang();
    this.pose();
  }

  /** Puts cloth and battens back into the frame, after its plain stand-in has been cleared away. */
  hang(cloth?: THREE.Material, rods?: THREE.Material): void {
    if (cloth) this.cloth.material = cloth;
    if (rods) this.rods.material = rods;
    this.object.add(this.cloth, this.rods);
    // Drawn in layout coordinates, whatever the frame's own place.
    this.object.updateMatrixWorld(true);
    const back = this.object.matrixWorld.clone().invert();
    for (const m of [this.cloth, this.rods]) back.decompose(m.position, m.quaternion, m.scale);
  }

  get open(): boolean { return this.toggle.open; }
  get t(): number { return this.toggle.t; }
  prompt(): string { return this.toggle.open ? '收起遮阳布' : '拉开遮阳布'; }
  interact(): void { this.toggle.toggle(); this.onMove?.(); }

  /** On arriving in a season: whatever the cloth covers has been covered for long. */
  settle(): void { this.dry = this.toggle.t; this.tell(); }

  /** Returns whether anything that throws a shadow has moved. `falling`: rain or snow comes down; without it nothing gets wet or white again. */
  update(dt: number, snow: boolean, falling: boolean): boolean {
    this.toggle.update(dt);
    const moved = this.toggle.t !== this.drawn;
    if (moved) this.pose();
    const step = dt / (snow ? THAWING : DRYING); const was = this.dry;
    if (this.toggle.t > this.dry) this.dry = Math.min(this.toggle.t, this.dry + step);
    else if (falling) this.dry = Math.max(this.toggle.t, this.dry - step);
    this.tell();
    // Snow sinks slowly: a new shadow picture every now and then will do.
    return moved || snow && Math.floor(was * 24) !== Math.floor(this.dry * 24);
  }

  private tell(): void {
    const { t } = this.toggle;
    AWNING.state.value.x = t > 0 ? battens(t)[PARTS] : SPAN.z0;
    AWNING.state.value.w = this.dry;
  }

  private pose(): void {
    this.drawn = this.toggle.t;
    const z = battens(this.drawn); const chord = z[1] - z[0]; const depth = sag(chord);
    const p = this.cloth.geometry.attributes.position as THREE.BufferAttribute;
    const m = new THREE.Matrix4();
    for (let j = 0, k = 0; j <= PARTS * ALONG; j++) {
      const part = Math.min(PARTS - 1, Math.floor(j / ALONG)); const u = j / ALONG - part;
      // Neighbouring folds never hang quite alike.
      const own = 1 + 0.05 * Math.sin(part * 2.7 + 1) * (1 - this.drawn);
      for (let i = 0; i <= ACROSS; i++, k++) {
        const v = i / ACROSS; const at = z[part] + chord * u;
        const wave = 1 + 0.10 * Math.sin(v * 7 + part * 1.9) * u * (1 - u) * 4 * (0.3 + 0.7 * (1 - this.drawn));
        p.setXYZ(k, SPAN.x0 + (SPAN.x1 - SPAN.x0) * v, clothAt(at) - 0.012 - 4 * depth * own * wave * u * (1 - u), at);
      }
    }
    p.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
    this.cloth.geometry.computeBoundingSphere();
    z.forEach((at, i) => this.rods.setMatrixAt(i, m.makeTranslation((SPAN.x0 + SPAN.x1) / 2, clothAt(at), at)));
    this.rods.instanceMatrix.needsUpdate = true;
    this.rods.computeBoundingSphere();
  }
}
