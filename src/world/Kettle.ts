import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Steam } from './Steam';
import { hitbox } from './hitbox';

/** Seconds from cold to boiling, and how long it whistles before it is taken off the heat. */
const HEATS = 14; const WHISTLES = 5;
/** Seconds the cup keeps steaming. */
const COOLS = 90;

/** The kettle on the hob: on it goes, it hums, whistles, and there is tea. */
export class Kettle implements Interactable {
  readonly object: THREE.Mesh;
  readonly glows: THREE.Object3D;
  readonly group = new THREE.Group();
  private readonly steam = new Steam({ count: 14, up: 0.55, size: [0.012, 0.13], seconds: 1.7, lean: [0.06, 0.05], thick: 0.5, color: new THREE.Color() });
  private readonly wisp = new Steam({ count: 7, up: 0.2, size: [0.012, 0.045], seconds: 2.6, lean: [0.02, 0.02], thick: 0.3, color: new THREE.Color() });
  private state: 'cold' | 'heating' | 'whistling' | 'ready' = 'cold';
  private clock = 0;
  private warm = 0;
  private tea = 0;
  readonly spout = new THREE.Vector3();
  onPour?: () => void;

  /** `at`: where the kettle stands, `cupAt`: where the cup will. */
  constructor(body: THREE.Object3D, private readonly cup: THREE.Object3D, at: THREE.Vector3, turn: number, cupAt: THREE.Vector3) {
    this.glows = body;
    body.position.copy(at); body.rotation.y = turn;
    cup.position.copy(cupAt); cup.rotation.y = 0.9; cup.visible = false;
    this.spout.set(-0.135, 0.135, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(at);
    this.steam.mesh.position.copy(this.spout);
    this.wisp.mesh.position.copy(cupAt).y += 0.08;
    this.object = hitbox([0.3, 0.24, 0.24], { x: at.x, y: at.y + 0.1, z: at.z }, turn);
    this.group.add(body, cup, this.steam.mesh, this.wisp.mesh, this.object);
  }

  prompt(): string { return { cold: '烧一壶水', heating: '关火', whistling: '倒一杯热茶', ready: '倒一杯热茶' }[this.state]; }
  interact(): void {
    if (this.state === 'cold') { this.state = 'heating'; this.clock = this.warm * HEATS; } else if (this.state === 'heating') this.state = 'cold';
    else { this.state = 'cold'; this.warm = 0.55; this.cup.visible = true; this.tea = 1; this.onPour?.(); }
  }

  /** How loudly it hums and whistles. */
  get hum(): number { return this.state === 'heating' || this.state === 'whistling' ? Math.min(1, 0.15 + this.warm ** 2) : 0; }
  get whistle(): number { return this.state === 'whistling' ? Math.min(1, this.clock / 0.8) : 0; }

  /** `light`: how bright steam looks here. */
  update(dt: number, light: number): void {
    for (const s of [this.steam, this.wisp]) s.tint(light, light * 1.01, light * 1.03);
    this.clock += dt;
    if (this.state === 'heating') { this.warm = Math.min(1, this.clock / HEATS); if (this.warm === 1) { this.state = 'whistling'; this.clock = 0; } }
    else if (this.state === 'whistling') { if (this.clock > WHISTLES) this.state = 'ready'; }
    else this.warm = Math.max(0, this.warm - dt / 60);
    this.steam.update(dt, this.state === 'whistling' ? 1 : Math.max(0, this.warm - 0.6) * (this.state === 'heating' ? 1.6 : 0.6));
    this.tea = Math.max(0, this.tea - dt / COOLS);
    this.wisp.update(dt, Math.sqrt(this.tea));
  }
}
