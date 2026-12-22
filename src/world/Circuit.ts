import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Toggle } from '../interact/toggle';
import { LIGHTS, SWITCHES, type LightGroup } from '../layout/house';
import type { RoomId } from './rooms';

/** Seconds a filament takes to come up or go dark. */
const FADE = 0.25;
/** How strongly the baked lamp light shows in each room, and how far eyes close when a circuit is on. Rooms differ because eyes open differently wide in them (ROOMS in rooms.ts). */
export const LAMP_TUNING: Record<string, { power: number; shine: number; eyes: number }> = {
  living: { power: 3, shine: 0.5, eyes: 0.12 }, kitchen: { power: 3, shine: 0.6, eyes: 0.08 }, entry: { power: 3, shine: 0.5, eyes: 0.06 }, stairs: { power: 3.2, shine: 0.4, eyes: 0.05 },
  corridor: { power: 2.6, shine: 0.35, eyes: 0.15 }, bath: { power: 2, shine: 0.3, eyes: 0.15 }, vanity: { power: 2.6, shine: 0.3, eyes: 0.1 },
  bedroom: { power: 2.6, shine: 0.4, eyes: 0.15 }, study: { power: 2.6, shine: 0.5, eyes: 0.12 },
};

/** Lamp light burns out near the lamp: how firmly it is eased off, more where eyes open wide. Hall and landing share the stairwell's walls, so they share this too. */
export const LAMP_EASE: Record<RoomId, number> = { hall: 1.6, landing: 1.6, bed: 2, bath: 3.6, study: 1.1 };

const levels = (): { value: THREE.Vector4 } => ({ value: new THREE.Vector4() });
/** What every lamp-lit surface of a room multiplies its baked lamp light by: one number per circuit (`channel` in layout/house.json). */
export const LAMPLIGHT: Record<RoomId, { value: THREE.Vector4 }> = { hall: levels(), bed: levels(), bath: levels(), study: levels(), landing: levels() };

/** The corridor's lamps shine down the stairwell on what belongs to the ground floor. */
export const SPILL = { value: 0 };

/** Lamps that go on and off together, from any of their switches. */
export class Circuit {
  private readonly toggle: Toggle;
  private readonly glowing: { material: THREE.MeshStandardMaterial }[] = [];

  constructor(readonly spec: LightGroup) { this.toggle = new Toggle(FADE, spec.on); }

  get id(): string { return this.spec.id; }
  get on(): boolean { return this.toggle.open; }
  /** 0 dark .. 1 fully lit. */
  get level(): number { return this.toggle.t; }
  get rooms(): RoomId[] { return this.spec.rooms as RoomId[]; }
  flip(): void { this.toggle.toggle(); }

  /** Milk glass and shades that light up with this circuit. */
  wire(materials: Iterable<THREE.MeshStandardMaterial>): void {
    for (const material of materials) if (material.name.endsWith(`@${this.id}`)) this.glowing.push({ material });
    this.show();
  }

  /** True once, when it has just come fully on or gone out. */
  update(dt: number): boolean {
    if (!this.toggle.moving) return false;
    this.toggle.update(dt);
    this.show();
    return !this.toggle.moving;
  }

  show(): void {
    const { power, shine } = LAMP_TUNING[this.id];
    for (const r of this.rooms) LAMPLIGHT[r].value.setComponent(this.spec.channel, this.level * power);
    if (this.id === 'corridor') SPILL.value = this.level * power;
    for (const g of this.glowing) g.material.emissiveIntensity = this.level * shine;
  }
}

/** A switch on the wall. One need not aim at the plate itself: a hand's breadth round it will do. */
export class WallSwitch implements Interactable {
  readonly object = new THREE.Group();

  constructor(readonly id: string, private readonly circuit: Circuit, at: THREE.Vector3Like, face: [number, number]) {
    this.object.name = `at-${id}`;
    this.object.position.copy(at);
    this.object.rotation.y = Math.atan2(-face[0], -face[1]);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.084, 0.012), new THREE.MeshStandardMaterial({ color: 0xe8e2d6 }));
    plate.position.z = -0.006;
    const reach = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.05), new THREE.MeshBasicMaterial());
    reach.position.z = -0.025;
    reach.visible = false;
    this.object.add(plate, reach);
  }

  /** Puts the modelled switch in place of the plain plate. */
  setModel(node: THREE.Object3D): void {
    this.object.remove(this.object.children[0]);
    this.object.updateWorldMatrix(true, false);
    this.object.attach(node);
    node.traverse((o) => { o.castShadow = false; });
  }

  prompt(): string { return `${this.circuit.on ? '关掉' : '打开'}${this.circuit.spec.name}`; }
  interact(): void { this.circuit.flip(); }
}

/** Every fixed lamp in the house. What is on stays on when the season changes. */
export class Circuits {
  readonly all = LIGHTS.map((g) => new Circuit(g));
  readonly switches: WallSwitch[];

  constructor(floors: Record<string, number>) {
    this.switches = SWITCHES.map((s) => new WallSwitch(s.id, this.get(s.group), { x: s.at[0], y: floors[s.level] + s.y, z: s.at[1] }, s.face));
    for (const c of this.all) c.show();
  }

  get(id: string): Circuit { return this.all.find((c) => c.id === id)!; }
  wire(materials: THREE.MeshStandardMaterial[]): void { for (const c of this.all) c.wire(materials); }

  /** Rooms where a lamp has just come on or gone out. */
  update(dt: number): RoomId[] {
    const changed = new Set<RoomId>();
    for (const c of this.all) if (c.update(dt)) for (const r of c.rooms) changed.add(r);
    return [...changed];
  }

  /** 0..1: how far a room is lamp-lit rather than daylit. The stairs' lamps alone do not light up the hall. */
  lampLit(room: RoomId): number { return Math.min(1, Math.max(0, (1 / this.eyes(room) - 1.05) / 0.1)); }

  /** Eyes close a little where lamps are on: the factor on the exposure there. */
  eyes(room: RoomId): number {
    let sum = 1;
    for (const c of this.all) if (c.rooms.includes(room)) sum += LAMP_TUNING[c.id].eyes * c.level;
    return 1 / sum;
  }
}
