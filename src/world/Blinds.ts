import * as THREE from 'three';
import { OUTER, expandHouse } from '../layout/house';

const INWARD = 0.17; const SPARE = 0.05; const SECONDS = 1.6; const APART = 0.12;

/** Before every window and glass door of the rooms: where each blind hangs, by its top edge, and its size. */
export function blindPlaces(): { at: THREE.Vector3; size: THREE.Vector3 }[] {
  const { solids, doors } = expandHouse(); const middle = [(OUTER.x0 + OUTER.x1) / 2, (OUTER.z0 + OUTER.z1) / 2];
  const panes = [
    // The stair hut on the roof stays empty anyway.
    ...solids.filter((s) => s.kind === 'glass' && !s.id.startsWith('f3-')).map((s) => ({ center: s.center, size: s.size })),
    ...doors.filter((d) => d.type !== 'door').map(({ center: [x, y, z], along, width, height }) => ({ center: [x, y + height / 2, z], size: along[0] ? [width, height, 0.03] : [0.03, height, width] })),
  ];
  return panes.map(({ center: [x, y, z], size: [w, h, d] }) => (w > d
    ? { at: new THREE.Vector3(x, y + h / 2 + SPARE, z - Math.sign(z - middle[1]) * INWARD), size: new THREE.Vector3(w + SPARE * 2, h + SPARE * 2, 0.012) }
    : { at: new THREE.Vector3(x - Math.sign(x - middle[0]) * INWARD, y + h / 2 + SPARE, z), size: new THREE.Vector3(0.012, h + SPARE * 2, d + SPARE * 2) }));
}

/** Linen blinds, down while the rooms behind them are still empty; they go up one after the other once everything stands in its place, and are gone. */
export class Blinds {
  readonly mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  private readonly places: ReturnType<typeof blindPlaces>;
  private time = -1;

  constructor() {
    this.places = blindPlaces();
    // Hangs from its top edge.
    const strip = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);
    this.mesh = new THREE.InstancedMesh(strip, new THREE.MeshStandardMaterial({ color: 0xd9cfba, roughness: 1, emissive: 0xff9a4a, emissiveIntensity: 0 }), this.places.length);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.hang(0);
  }

  /** Lamps on behind them, 0..1, for eyes this wide open. */
  shine(lit: number, exposure: number): void { this.mesh.material.emissiveIntensity = (0.3 * lit) / exposure; }
  raise(): void { if (this.time < 0) this.time = 0; }

  /** Whether there is nothing left to see. */
  update(dt: number): boolean {
    if (this.time < 0) return false;
    this.time += dt; this.hang(this.time);
    return this.time > SECONDS + APART * this.places.length;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }

  private hang(time: number): void {
    const m = new THREE.Matrix4(); const none = new THREE.Quaternion(); const size = new THREE.Vector3();
    this.places.forEach((p, i) => {
      const t = THREE.MathUtils.smootherstep(time - i * APART, 0, SECONDS);
      this.mesh.setMatrixAt(i, m.compose(p.at, none, size.set(p.size.x, p.size.y * Math.max(1 - t, 1e-4), p.size.z)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
