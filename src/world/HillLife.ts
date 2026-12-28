import * as THREE from 'three';
import type { Cue, Sound } from '../audio/Sound';
import type { Interactable } from '../interact/Interactable';
import { HILL, SPRING, TEA, TEA_PLAN, TEMPLE } from '../layout/hill';
import type { SceneSpec } from '../scenes';
import type { Monk } from './Monk';
import { Steam } from './Steam';
import { hitbox } from './hitbox';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const F0 = TEA.y + TEA.floor;
/** A place in the tea house, `up` metres over its floor. */
const inTea = (u: number, up: number, v: number): THREE.Vector3 => { const [x, z] = TEA_PLAN.out(u, v); return V(x, F0 + up, z); };
const ease = (t: number): number => { const c = THREE.MathUtils.clamp(t, 0, 1); return c * c * (3 - 2 * c); };

/** Seconds till the water boils, a pouring, a sip; how long tea stays hot. */
const BOILS = 9; const POURS = 2.6; const SIPS = 2.8; const HOT = 100;

/** Water on the charcoal, tea in the pot, a cup at the table. */
export class TeaTable {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[];
  state: 'cold' | 'heating' | 'boiling' | 'pouring' | 'cup' | 'sipping' = 'cold';
  /** Sips left in the cup. */
  left = 0;
  private clock = 0; private warm = 0; private heat = 0;
  private readonly kettleAt = inTea(1.55, 0.235, -0.95); private readonly potAt = inTea(0.16, 0.385, -0.12); private readonly cupAt = inTea(-0.08, 0.385, 0.16);
  private readonly steam = new Steam({ count: 12, up: 0.6, size: [0.015, 0.14], seconds: 2, lean: [0.05, 0.05], thick: 0.45, color: new THREE.Color() });
  private readonly wisp = new Steam({ count: 8, up: 0.24, size: [0.010, 0.05], seconds: 2.8, lean: [0.02, 0.02], thick: 0.32, color: new THREE.Color() });
  private readonly tea = new THREE.Mesh(new THREE.CircleGeometry(0.0285, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.22, 0.17, 0.035), roughness: 0.12 }));
  private readonly stream = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.002, 1, 6).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.35, 0.28, 0.08), roughness: 0.1, transparent: true, opacity: 0.8 }));
  play: (cue: Cue, at: THREE.Vector3, gain: number, pitch?: number) => void = () => {};

  constructor(things: Record<string, THREE.Object3D>) {
    const { 'hill-kettle': kettle, 'hill-pot': pot, 'hill-cup': cup } = things; this.pot = pot; this.cup = cup;
    kettle.position.copy(this.kettleAt); kettle.rotation.y = TEA.turn + 0.7; pot.position.copy(this.potAt); pot.rotation.y = TEA.turn + 3.5; cup.position.copy(this.cupAt); cup.add(this.tea);
    this.tea.visible = this.stream.visible = false; this.steam.mesh.position.copy(this.kettleAt).add(V(0.12, 0.17, 0)); this.wisp.mesh.position.copy(this.cupAt).y += 0.045;
    this.group.name = 'tea-things'; const near = hitbox([0.42, 0.4, 0.42], V(this.kettleAt.x, this.kettleAt.y + 0.12, this.kettleAt.z), TEA.turn); const table = hitbox([0.62, 0.2, 0.55], inTea(0.02, 0.45, 0.02), TEA.turn);
    this.group.add(kettle, pot, cup, this.steam.mesh, this.wisp.mesh, this.stream, near, table);
    this.interactables = [
      { object: near, glows: kettle, reach: 3, prompt: () => ({ cold: '生炭煮水', heating: null, boiling: '提壶沏茶', pouring: null, cup: null, sipping: null })[this.state], interact: () => { if (this.state === 'cold') { this.go('heating'); this.play('match', this.kettleAt, 0.7); } else this.pour(); } },
      { object: table, glows: cup, reach: 3, prompt: () => (this.state === 'boiling' ? '沏一杯茶' : this.state === 'cup' ? (this.left > 0 ? '喝一口茶' : '收好茶杯') : null), interact: () => { if (this.state === 'boiling') this.pour(); else if (this.left > 0) this.go('sipping'); else this.go('cold'); } },
    ];
  }
  private readonly pot: THREE.Object3D; private readonly cup: THREE.Object3D;
  private go(state: TeaTable['state']): void { this.state = state; this.clock = 0; }
  private pour(): void { this.go('pouring'); this.left = 0; this.play('pour', this.cupAt, 0.8, 1.15); }

  /** How loudly the water sings. */
  get hum(): number { return this.state === 'heating' || this.state === 'boiling' ? 0.12 + 0.4 * this.warm ** 2 : 0; }

  update(dt: number, light: number, eyes: THREE.Camera | null): void {
    this.clock += dt; for (const s of [this.steam, this.wisp]) s.tint(light, light * 1.01, light * 1.03);
    const heats = this.state === 'heating' || this.state === 'boiling'; this.warm = THREE.MathUtils.clamp(this.warm + dt / (heats ? BOILS : -40), 0, 1); if (this.state === 'heating' && this.warm === 1) this.go('boiling');
    this.steam.update(dt, Math.max(0, this.warm - 0.45) * (heats ? 1.5 : 0.8)); this.heat = Math.max(0, this.heat - dt / HOT);
    // The pot goes over to the cup, tips, and comes back.
    const over = this.state === 'pouring' ? ease(this.clock / 0.7) * (1 - ease((this.clock - POURS + 0.7) / 0.7)) : 0; const tip = this.state === 'pouring' ? ease((this.clock - 0.55) / 0.35) * (1 - ease((this.clock - POURS + 0.85) / 0.3)) : 0;
    const spout = V(0.135, 0.092, 0).applyAxisAngle(V(0, 0, 1), -0.62 * tip).applyAxisAngle(V(0, 1, 0), this.pot.rotation.y); const above = this.cupAt.clone().add(V(0, 0.15, 0)).sub(spout);
    this.pot.position.lerpVectors(this.potAt, above, over); this.pot.position.y += 0.05 * Math.sin(Math.PI * over); this.pot.rotation.z = -0.62 * tip; this.pot.rotation.order = 'YXZ';
    this.stream.visible = tip > 0.6; if (this.stream.visible) { this.stream.position.copy(this.pot.position).add(spout); this.stream.scale.y = Math.max(0.01, this.stream.position.y - this.cupAt.y - 0.012); }
    if (this.state === 'pouring') { this.left = 4 * ease((this.clock - 0.9) / 1.1); if (this.clock > POURS) { this.left = 4; this.heat = 1; this.warm = 0.6; this.go('cup'); } }
    // A sip: up to the lips, a little tilt, down again.
    let lift = 0; if (this.state === 'sipping') { lift = ease(this.clock / 0.9) * (1 - ease((this.clock - SIPS + 0.8) / 0.8)); if (this.clock > SIPS) { this.left--; this.go('cup'); } }
    this.cup.position.copy(this.cupAt); this.cup.rotation.set(0, 0, 0); if (lift > 0 && eyes) { const lips = eyes.localToWorld(V(0.0, -0.105, -0.24)); this.cup.position.lerp(lips, lift); const { y: yaw } = new THREE.Euler().setFromQuaternion(eyes.quaternion, 'YXZ'); this.cup.rotation.set(0.5 * ease((lift - 0.75) / 0.25), yaw, 0, 'YXZ'); }
    this.tea.visible = this.left > 0.05; this.tea.position.y = 0.010 + 0.0065 * this.left; this.tea.scale.setScalar(0.62 + 0.085 * this.left);
    this.wisp.mesh.position.copy(this.cup.position).y += 0.04; this.wisp.update(dt, this.left > 0.2 ? Math.sqrt(this.heat) : 0);
  }
}

/** The log goes back this far (radians about its beam), and meets the bell here. */
const DRAWN = 0.42; const MEETS = -0.17;
/** The bell in the court and the log that sounds it. */
export class Bell {
  readonly at = V(HILL.temple.bell[0], TEMPLE.y + 2, HILL.temple.bell[1]);
  readonly interactable: Interactable;
  private node: THREE.Object3D | null = null; private clock = -1; private struck = false;
  onStrike?: () => void;
  constructor() { this.interactable = { object: hitbox([1.9, 1.3, 1.0], V(this.at.x + 0.75, TEMPLE.y + 1.7, this.at.z)), reach: 2.8, prompt: () => (this.busy ? null : '撞钟'), interact: () => this.swing() }; }
  private readonly rest = new THREE.Matrix4();
  attach(node: THREE.Object3D | undefined): void { this.node = node ?? null; if (node) { node.updateMatrix(); this.rest.copy(node.matrix); } }
  get busy(): boolean { return this.clock >= 0 && this.clock < 4; }
  swing(): void { if (this.busy) return; this.clock = 0; this.struck = false; }
  /** Returns whether the log has moved. */
  update(dt: number): boolean {
    if (this.clock < 0 || !this.node) return false; this.clock += dt; const t = this.clock; let a: number;
    if (t < 1.1) a = DRAWN * ease(t / 1.1); else if (t < 1.6) { const k = (t - 1.1) / 0.5; a = DRAWN + (MEETS - DRAWN) * k * k; }
    // It bounces off and swings itself out, short of the bronze.
    else { if (!this.struck) { this.struck = true; this.onStrike?.(); } const s = t - 1.6; a = Math.max(MEETS, MEETS * Math.cos(s * 2.9) * Math.exp(-s / 1.5)); }
    if (t > 9) { this.clock = -1; a = 0; } 
    // The log hangs by two ropes of one length: they lean, it stays level.
    this.node.matrixAutoUpdate = false; const s = Math.sin(a); const c = Math.cos(a); this.node.matrix.set(1, -s, 0, 0, 0, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).premultiply(this.rest); this.node.matrixWorldNeedsUpdate = true; return true;
  }
}

/** Sticks of incense in the bronze burner, three at a time. */
export class Incense {
  readonly group = new THREE.Group(); readonly interactable: Interactable;
  readonly at = V(TEMPLE.x, TEMPLE.y + 0.90, HILL.temple.burnerZ);
  private readonly sticks: { mesh: THREE.Mesh; tip: THREE.Mesh; left: number }[] = []; private next = 0;
  private readonly smoke = new Steam({ count: 26, up: 1.5, size: [0.008, 0.15], seconds: 6, lean: [0.28, -0.16], thick: 0.22, color: new THREE.Color() });
  constructor() {
    const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.23, 0.075, 0.035), roughness: 0.9 }); const ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.42, 0.10) });
    for (let i = 0; i < 9; i++) { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.30, 5).translate(0, 0.15, 0), wood); const a = i * 2.4; mesh.position.copy(this.at).add(V(0.045 * Math.sqrt(i) * Math.cos(a), -0.02, 0.045 * Math.sqrt(i) * Math.sin(a))); mesh.rotation.set(0.07 * Math.sin(a * 3), 0, 0.07 * Math.cos(a * 2)); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0034, 6, 5), ember); tip.position.y = 0.30; mesh.add(tip); mesh.visible = i < 2; this.sticks.push({ mesh, tip, left: i < 2 ? 0.55 - 0.25 * i : 0 }); this.group.add(mesh); }
    this.smoke.mesh.position.copy(this.at).y += 0.26; this.group.name = 'incense'; this.group.add(this.smoke.mesh);
    this.interactable = { object: hitbox([1.1, 0.9, 1.1], V(this.at.x, this.at.y - 0.05, this.at.z)), glows: this.group, reach: 2.8, prompt: () => '上三炷香', interact: () => this.offer() };
  }
  offer(): void { for (let i = 0; i < 3; i++) { const s = this.sticks[this.next]; this.next = (this.next + 1) % this.sticks.length; s.left = 1 - 0.03 * i; s.mesh.visible = true; } this.onOffer?.(); }
  onOffer?: () => void;
  update(dt: number, light: number): void {
    let n = 0; for (const s of this.sticks) { if (s.left <= 0) continue; s.left -= dt / 420; s.mesh.visible = s.left > 0.03; if (s.left > 0.03) { n++; s.mesh.scale.y = 0.18 + 0.82 * s.left; s.tip.scale.y = 1 / s.mesh.scale.y; } }
    this.smoke.tint(light * 0.9, light * 0.93, light); this.smoke.update(dt, Math.min(1, n / 4));
  }
}

/** What one can do behind the gate, and what stirs there by itself. */
export class HillLife {
  readonly group = new THREE.Group(); readonly interactables: Interactable[];
  monk: Monk | null = null;
  readonly tea: TeaTable; readonly bell = new Bell(); readonly incense = new Incense();
  /** Over the hot spring; most of it in the cold. */
  private readonly vapour = [[-1.7, -0.6], [0.2, 0.9], [1.6, -0.3], [-0.4, -1.4], [-2.8, 0.7], [2.6, 0.8]].map(([x, z], i) => { const s = new Steam({ count: 9, up: 1.9 + 0.25 * (i % 3), size: [0.28, 1.05], seconds: 7.5 + i, lean: [0.5 - 0.2 * (i % 3), 0.25], thick: 0.44, color: new THREE.Color() }); s.mesh.position.set(SPRING.at[0] + x, SPRING.y + 0.02, SPRING.at[1] + z); return s; });
  private cold = 0.6;
  private heard: Pick<Sound, 'play' | 'hold'> | null = null;
  get sound(): Pick<Sound, 'play' | 'hold'> | null { return this.heard; }
  set sound(s: Pick<Sound, 'play' | 'hold'> | null) { this.heard = s; if (this.monk) this.monk.sound = s; }

  constructor(things: Record<string, THREE.Object3D>) {
    this.tea = new TeaTable(things); this.tea.play = (cue, at, gain, pitch) => this.sound?.play(cue, { at, gain, pitch }); this.group.name = 'hill-life';
    this.bell.onStrike = () => this.sound?.play('bell', { at: this.bell.at, outdoors: true }); this.incense.onOffer = () => this.sound?.play('match', { at: this.incense.at, gain: 0.5, outdoors: true });
    this.group.add(this.tea.group, this.incense.group, this.bell.interactable.object, ...this.vapour.map((s) => s.mesh)); this.interactables = [...this.tea.interactables, this.bell.interactable, this.incense.interactable];
  }

  enter(spec: SceneSpec): void { this.monk?.enter(spec); this.cold = spec.plants === 'winter' ? 1 : spec.plants === 'summer' ? (spec.night || spec.fall ? 0.65 : 0.45) : 0.75; }

  /** `light`: how bright vapour looks out there. Returns whether shadows have changed. */
  update(dt: number, eye: THREE.Vector3, light: number, eyes: THREE.Camera | null): boolean {
    const [near, hot, high] = [Math.hypot(eye.x - TEA.at[0], eye.z - TEA.at[1]) < 18, Math.hypot(eye.x - SPRING.at[0], eye.z - SPRING.at[1]) < 45, Math.abs(eye.x - TEMPLE.x) < 25 && eye.z < -58];
    this.tea.group.visible = near; if (near) this.tea.update(dt, light * 0.8, eyes); this.incense.group.visible = high; if (high) this.incense.update(dt, light);
    for (const s of this.vapour) { s.tint(light, light * 1.01, light * 1.02); s.update(dt, hot ? this.cold : 0); }
    if (near && this.sound) this.sound.hold('kettle', this.tea.hum, this.kettleAt);
    const walked = this.monk?.update(dt, eye, light) ?? false; return this.bell.update(dt) || walked;
  }
  private readonly kettleAt = inTea(1.55, 0.3, -0.95);
}
