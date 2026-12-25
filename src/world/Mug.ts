import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Steam } from './Steam';
import { hitbox } from './hitbox';

/** Seconds the tea keeps steaming; how many sips there are; how much lower it stands after each, metres. */
const COOLS = 90; const SIPS = 6; const LOWER = 0.0095;

/** The cup the kettle fills: it stands on the counter, or somebody walks about with it. */
export class Mug implements Interactable {
  readonly object = hitbox([0.13, 0.12, 0.13], { x: 0, y: 0, z: 0 });
  readonly group = new THREE.Group();
  /** In somebody's hand. */
  held = false;
  sips = 0;
  /** Whether there is a hand to take it with. */
  handy = false;
  private readonly wisp = new Steam({ count: 7, up: 0.2, size: [0.012, 0.045], seconds: 2.6, lean: [0.02, 0.02], thick: 0.3, color: new THREE.Color() });
  private tea: THREE.Mesh | null = null;
  private readonly full = new THREE.Vector3(); private readonly wide = new THREE.Vector3(1, 1, 1);
  private warm = 0;

  /** `at`: its place by the kettle. */
  constructor(readonly cup: THREE.Object3D, private readonly at: THREE.Vector3) {
    // What stands in it is the flattest part of it.
    let least = 0.004; cup.updateMatrixWorld(true); const b = new THREE.Box3(); cup.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; b.setFromObject(m); if (b.max.y - b.min.y < least) { least = b.max.y - b.min.y; this.tea = m; this.full.copy(m.position); this.wide.copy(m.scale); } });
    if (this.tea) upward(this.tea.geometry);
    this.group.add(cup, this.wisp.mesh, this.object); cup.visible = false; this.put(at, 0.9);
  }

  prompt(): string | null { return this.handy && this.cup.visible && !this.held ? (this.sips ? '端起热茶' : '拿起杯子') : null; }
  interact(): void { this.held = true; }

  /** Filled again, by the kettle. */
  fill(): void { this.cup.visible = true; this.sips = SIPS; this.warm = 1; this.back(); }
  /** One mouthful less. */
  sip(): void { this.sips = Math.max(0, this.sips - 1); }
  /** Puts it down there. */
  put(at: THREE.Vector3, yaw: number): void { this.held = false; this.cup.position.copy(at); this.cup.rotation.set(0, yaw, 0); this.object.position.copy(at).y += 0.045; this.object.updateMatrixWorld(); }
  /** To its place by the kettle. */
  back(): void { this.put(this.at, 0.9); }

  update(dt: number, light: number): void {
    const { tea, wisp } = this; wisp.tint(light, light * 1.01, light * 1.03); this.warm = this.sips ? Math.max(0, this.warm - dt / COOLS) : 0; const gone = SIPS - this.sips;
    if (tea) { tea.visible = this.sips > 0; tea.position.copy(this.full).y -= LOWER * gone; tea.scale.copy(this.wide).multiplyScalar(1 - 0.012 * gone); }
    wisp.mesh.position.copy(this.cup.position).y += 0.08; wisp.update(dt, Math.sqrt(this.warm));
  }
}

/** The model has the tea face the bottom of the cup: turned over, it is to be seen from above. */
function upward(g: THREE.BufferGeometry): void {
  const n = g.getAttribute('normal'); const { index } = g; if (!n || !index || n.getY(0) > 0) return;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); for (let t = 0; t < index.count; t += 3) { const a = index.getX(t); index.setX(t, index.getX(t + 1)); index.setX(t + 1, a); } n.needsUpdate = index.needsUpdate = true;
}
