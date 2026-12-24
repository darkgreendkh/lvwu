import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Toggle } from '../interact/toggle';
import type { RoomId } from './rooms';

const SECONDS = 2.6;
const ALONG = 192;
const DOWN = 7;
/** Depth of a fold when the cloth is pushed together, metres either way of the rail. */
const DEEP = 0.062;

interface Place { room: RoomId; z: number; top: number; bottom: number; /** Outer end of each half, and where its free edge hangs when it is open; they meet in the middle. */ halves: [outer: number, open: number][]; meet: number; folds: number; /** Share of the daylight that no longer gets in. */ dims: number }

/** As the baked rails hang (blender/house.py): over the large pane left of the hall's sliding door and the ones right of it, and over the bedroom's window. */
export const CURTAINS: Place[] = [
  { room: 'hall', z: 3.56, top: 2.89, bottom: 0.312, halves: [[-5.66, -5.18], [7.16, 6.68]], meet: 0.75, folds: 24, dims: 0.62 },
  { room: 'bed', z: 3.56, top: 5.87, bottom: 3.312, halves: [[-5.6, -4.95], [-0.45, -1.05]], meet: -3.02, folds: 10, dims: 0.78 },
];

/** Depth of the folds of a cloth `long` drawn over `chord`, `n` folds in it (a run of soft waves). */
export function foldDepth(long: number, chord: number, n: number): number {
  const wave = chord / n;
  return Math.min(DEEP, (wave / Math.PI) * Math.sqrt(Math.max(0, (long / chord) ** 2 - 1)));
}

/** A pair of linen curtains on a rail. */
export class Curtain implements Interactable {
  readonly object = new THREE.Group();
  readonly room: RoomId;
  private readonly cloth: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  private readonly toggle = new Toggle(SECONDS);
  private drawn = -1;
  onMove?: () => void;

  constructor(readonly place: Place, material: THREE.Material) {
    this.room = place.room;
    this.cloth = place.halves.map(() => {
      const g = new THREE.BufferGeometry(); const n = (ALONG + 1) * (DOWN + 1); const index: number[] = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      for (let j = 0; j < DOWN; j++) for (let i = 0; i < ALONG; i++) { const a = j * (ALONG + 1) + i; index.push(a, a + ALONG + 1, a + 1, a + 1, a + ALONG + 1, a + ALONG + 2); }
      g.setIndex(index);
      const m = new THREE.Mesh(g, material);
      m.castShadow = m.receiveShadow = true;
      return m;
    });
    this.object.add(...this.cloth);
    this.pose();
  }

  get t(): number { return this.toggle.t; }
  /** What is left of the daylight in the room. */
  get lets(): number { return 1 - this.place.dims * this.toggle.t; }
  prompt(): string { return this.toggle.open ? '拉开窗帘' : '拉上窗帘'; }
  interact(): void { this.toggle.toggle(); this.onMove?.(); }

  /** Returns whether the cloth has moved. */
  update(dt: number): boolean {
    this.toggle.update(dt);
    if (this.toggle.t === this.drawn) return false;
    this.pose();
    return true;
  }

  private pose(): void {
    const { place, toggle } = this; const t = this.drawn = toggle.t; const { top, bottom, folds, z } = place;
    place.halves.forEach(([outer, open], side) => {
      const p = this.cloth[side].geometry.attributes.position as THREE.BufferAttribute; const n = this.cloth[side].geometry.attributes.normal as THREE.BufferAttribute; const uv = this.cloth[side].geometry.attributes.uv as THREE.BufferAttribute;
      const span = Math.abs(place.meet - outer); const long = span * 1.32; const chord = THREE.MathUtils.lerp(Math.abs(open - outer), span + 0.08, t); const way = Math.sign(place.meet - outer);
      const deep = foldDepth(long, chord, folds);
      // The hem trails behind the runners while the cloth is under way.
      const trail = Math.sin(Math.PI * t) * 0.07 * (toggle.open ? -1 : 1);
      for (let j = 0, k = 0; j <= DOWN; j++) {
        const down = j / DOWN;
        for (let i = 0; i <= ALONG; i++, k++) {
          const u = i / ALONG; const a = u * folds * Math.PI * 2; const own = 0.8 + 0.2 * Math.sin(Math.floor(u * folds) * 2.4 + side * 1.7);
          const wide = own * (0.72 + 0.28 * down) * deep; const wander = 0.012 * Math.sin(u * 9 + down * 2.2 + side) * down;
          p.setXYZ(k, outer + way * (chord * (u + 0.012 * Math.sin(a * 0.5 + down * 3) * down) + trail * u * down * down), top + (bottom - top) * down, z + Math.sin(a) * wide + wander);
          uv.setXY(k, u * long, down * (top - bottom));
          n.setXYZ(k, 0, 0, 1);
        }
      }
      p.needsUpdate = n.needsUpdate = uv.needsUpdate = true;
      this.cloth[side].geometry.computeVertexNormals();
      this.cloth[side].geometry.computeBoundingSphere();
      this.cloth[side].geometry.computeBoundingBox();
    });
  }
}
