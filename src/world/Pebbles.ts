import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { pebbly } from '../layout/grounds';
import { Stone, type Bed, type Touch } from '../outdoors/Stones';
import { hitbox } from './hitbox';

/** So many are left where they came to lie; then the oldest is picked up again, so to speak. */
const MOST = 5;

/** The flat stones of the beach: one of them can be picked up, carried and thrown out over the lake. */
export class Pebbles implements Interactable {
  /** Where the look meets pebbles. */
  readonly object = hitbox([0.3, 0.06, 0.3], { x: 0, y: -99, z: 0 });
  readonly group = new THREE.Group();
  /** The one in the hand. */
  readonly stone: THREE.Mesh;
  held = false;
  onTouch?: (t: Touch) => void;
  private free = false; private next = 0;
  private readonly out: { flight: Stone; mesh: THREE.Mesh }[];

  constructor(private readonly bed: Bed, private readonly random: () => number = Math.random, material: THREE.Material = new THREE.MeshStandardMaterial({ color: 0x6f6c66, roughness: 0.75 })) {
    const g = flat(); const make = (): THREE.Mesh => { const m = new THREE.Mesh(g, material); m.visible = false; this.group.add(m); return m; };
    this.stone = make(); this.out = Array.from({ length: MOST }, () => ({ flight: new Stone(), mesh: make() })); this.group.add(this.object);
  }

  prompt(): string | null { return this.free && !this.held ? '捡块石子' : null; }
  interact(): void { this.held = true; }

  /** Looks for pebbles under the look, near enough to go down to. `null`: nobody is there to pick any up. */
  look(eyes: THREE.Vector3, way: THREE.Vector3 | null, feet: number): void {
    const { object, bed } = this; this.free = false; object.position.set(0, -99, 0);
    if (way && way.y < -0.35 && !this.held) for (let t = 0.6; t < 2.4; t += 0.05) {
      const x = eyes.x + way.x * t; const z = eyes.z + way.z * t; const y = bed.ground(x, z); if (eyes.y + way.y * t > y) continue;
      if (pebbly(x, z) > 0.35 && Math.abs(y - feet) < 0.45) { object.position.set(x, y + 0.01, z); this.free = true; } break;
    }
    object.updateMatrixWorld();
  }

  /** Out of the hand, that way; without a way it just falls. */
  throw(way: THREE.Vector3 | null): void {
    if (!this.held) return; this.held = false; const one = this.out[this.next++ % MOST]; one.flight.throw(this.stone.position, way ?? DOWN, this.random()); if (!way) one.flight.velocity.set(0, 0, 0); one.mesh.scale.copy(this.stone.scale);
    // Every one has a shape of its own.
    this.stone.scale.set(0.9 + 0.3 * this.random(), 0.85 + 0.3 * this.random(), 0.9 + 0.3 * this.random());
  }

  ground(p: THREE.Vector3): number { return this.bed.ground(p.x, p.z); }
  thrown(): THREE.Vector3[] { return this.out.filter((o) => o.mesh.visible).map((o) => o.flight.at); }
  reset(): void { this.held = this.free = false; this.stone.visible = false; for (const o of this.out) { o.mesh.visible = false; o.flight.state = 'lies'; } }

  update(dt: number): void {
    this.stone.visible = this.held;
    for (const { flight, mesh } of this.out) { if (flight.state === 'lies') continue; mesh.visible = true; flight.step(dt, this.bed, (t) => this.onTouch?.(t)); mesh.position.copy(flight.at); mesh.rotation.set(flight.tilt, flight.spin, flight.tilt * 0.4, 'YXZ'); }
  }
}
const DOWN = new THREE.Vector3(0, -1, 0);

/** What a stone looks like from close by: grey, with grains and a pale vein or two. */
export function grain(): THREE.DataTexture {
  const n = 128; const data = new Uint8Array(n * n * 4); let seed = 5; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2; const b = j / n * Math.PI; const cloud = Math.sin(a * 2 + 1.3 * Math.sin(b * 3)) * Math.sin(b * 2 + 0.7); const vein = Math.exp(-(((b - 1.35 - 0.16 * Math.sin(a + 0.8)) / 0.035) ** 2)) * 0.35;
    const v = 0.70 + 0.07 * cloud + 0.16 * (r() - 0.5) + (r() < 0.03 ? -0.18 : 0) + vein; for (const [k, tint] of [1.0, 0.985, 0.95].entries()) data[(j * n + i) * 4 + k] = Math.round(255 * THREE.MathUtils.clamp(v * tint, 0, 1)); data[(j * n + i) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Worn round by the lake, about as large as three fingers. */
function flat(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 20, 12); const p = g.getAttribute('position') as THREE.BufferAttribute; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x); const r = Math.hypot(v.x, v.z); const w = r * (1 + 0.07 * Math.sin(a * 2 + 0.6) + 0.045 * Math.sin(a * 3 + 2)); p.setXYZ(i, w * 0.029 * Math.cos(a), Math.sign(v.y) * Math.abs(v.y) ** 0.8 * 0.0085 * (1 + 0.1 * Math.sin(a + 1)), w * 0.023 * Math.sin(a)); }
  g.computeVertexNormals(); return g;
}
