import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { Toggle } from '../interact/toggle';
import { LIGHTS, OUTDOOR_LIGHTS, SWITCHES } from '../layout/house';
import type { RoomId } from './rooms';

/** Seconds a filament takes to come up or go dark. */
const FADE = 0.25;
/** How strongly the baked lamp light shows in each room, and how far eyes close when a circuit is on. Rooms differ because eyes open differently wide in them (ROOMS in rooms.ts). */
export const LAMP_TUNING: Record<string, { power: number; shine: number; eyes: number }> = {
  living: { power: 3, shine: 0.5, eyes: 0.12 }, kitchen: { power: 3, shine: 0.6, eyes: 0.08 }, entry: { power: 3, shine: 0.5, eyes: 0.06 }, stairs: { power: 3.2, shine: 0.4, eyes: 0.05 },
  corridor: { power: 2.6, shine: 0.35, eyes: 0.15 }, bath: { power: 2, shine: 0.3, eyes: 0.15 }, vanity: { power: 2.6, shine: 0.3, eyes: 0.1 },
  bedroom: { power: 2.6, shine: 0.4, eyes: 0.15 }, study: { power: 2.6, shine: 0.5, eyes: 0.12 },
  'floor-lamp': { power: 3, shine: 1, eyes: 0.03 }, 'dining-pendant': { power: 3, shine: 1, eyes: 0.03 }, 'bed-lamp': { power: 2.6, shine: 0.4, eyes: 0.04 }, 'desk-lamp': { power: 2.6, shine: 0.6, eyes: 0.03 },
  porch: { power: 3, shine: 0.8, eyes: 0 }, garden: { power: 3, shine: 0.8, eyes: 0 }, roof: { power: 3, shine: 1, eyes: 0 },
  glasshouse: { power: 3, shine: 0.8, eyes: 0 }, tea: { power: 3, shine: 0.8, eyes: 0 }, temple: { power: 3, shine: 0.8, eyes: 0 },
};

/** Lamp light burns out near the lamp: how firmly it is eased off, more where eyes open wide. Hall and landing share the stairwell's walls, so they share this too. */
export const LAMP_EASE: Record<RoomId, number> = { hall: 1.6, landing: 1.6, bed: 2, bath: 3.6, study: 1.1 };

const levels = (): { value: THREE.Vector4 } => ({ value: new THREE.Vector4() });
/** What every lamp-lit surface of a room multiplies its baked lamp light by: one number per circuit (`channel` in layout/house.json). */
export const LAMPLIGHT: Record<RoomId, { value: THREE.Vector4 }> = { hall: levels(), bed: levels(), bath: levels(), study: levels(), landing: levels() };

/** How much of each of its lamps falls on a room's door, by channel, measured on the baked casing next to it: doors have no baked light of their own. */
export const ON_DOORS: Partial<Record<RoomId, { value: THREE.Vector4 }>> = {
  bed: { value: new THREE.Vector4(0.022, 0.001, 0, 0) }, bath: { value: new THREE.Vector4(0.117, 0.021, 0, 0) }, study: { value: new THREE.Vector4(0.05, 0, 0, 0) },
  // The lamps on the stairs show from the middle of the landing, but hardly shine on its doors.
  landing: { value: new THREE.Vector4(0.031, 0, -0.02, 0) },
};

/** More circuits than one picture holds light the hall. The second picture has, in this order: the open fridge (src/world/Fridge.ts), the corridor's lamps shining down the stairwell, the floor lamp, the lamp over the table. */
export const SPILL = levels();
/** Both pictures are full, so what the lamp in the glasshouse sends into the hall sits beside the hearth's glow. */
export const GLASS_LAMP = { value: 0 };

/** Lamps that stand or hang as furniture, by the item's id. Where their light sits: in the second picture of the hall, or in a channel their room has free. */
const STANDING: { id: string; name: string; room: RoomId; channel: number; spills?: boolean }[] = [
  { id: 'floor-lamp', name: '落地灯', room: 'hall', channel: 2, spills: true }, { id: 'dining-pendant', name: '餐桌吊灯', room: 'hall', channel: 3, spills: true },
  { id: 'bed-lamp', name: '床头灯', room: 'bed', channel: 1 }, { id: 'desk-lamp', name: '台灯', room: 'study', channel: 1 },
];

/** What burns when one arrives at night for the first time. */
export const NIGHT_ON: readonly string[] = ['living', 'stairs', 'corridor', 'bath', 'vanity', 'floor-lamp', 'dining-pendant', 'bed-lamp', 'desk-lamp', 'porch', 'garden', 'roof', 'glasshouse', 'tea', 'temple'];

/** The lanterns up the hill and the lamps of tea house and spring; those of the temple. Whoever looks after them lights them at dusk. */
const ON_THE_HILL: CircuitSpec[] = [{ id: 'tea', name: '石灯', rooms: [], on: false }, { id: 'temple', name: '寺里的灯', rooms: [], on: false }];

/** `spills`: its light sits in SPILL rather than in LAMPLIGHT. Without a channel it lights no room. */
export interface CircuitSpec { id: string; name: string; rooms: string[]; on: boolean; channel?: number; spills?: boolean }

/** Lamps that go on and off together, from any of their switches. */
export class Circuit {
  private toggle: Toggle;
  private readonly glowing: { material: THREE.MeshStandardMaterial }[] = [];

  constructor(readonly spec: CircuitSpec) { this.toggle = new Toggle(FADE, spec.on); }

  get id(): string { return this.spec.id; }
  get on(): boolean { return this.toggle.open; }
  /** 0 dark .. 1 fully lit. */
  get level(): number { return this.toggle.t; }
  get rooms(): RoomId[] { return this.spec.rooms as RoomId[]; }
  flip(): void { this.toggle.toggle(); }
  /** At once, without fading. */
  set(on: boolean): void { this.toggle = new Toggle(FADE, on); this.show(); }

  /** Milk glass and shades that light up with this circuit. */
  wire(materials: Iterable<THREE.MeshStandardMaterial>): void {
    for (const material of materials) if (material.name.endsWith(`@${this.id}`)) this.glowing.push({ material });
    this.show();
  }
  /** A shade that belongs to this one lamp. */
  shade(material: THREE.MeshStandardMaterial): void { this.glowing.push({ material }); this.show(); }

  get moving(): boolean { return this.toggle.moving; }
  /** True once, when it has just come fully on or gone out. */
  update(dt: number): boolean {
    if (!this.toggle.moving) return false;
    this.toggle.update(dt);
    this.show();
    return !this.toggle.moving;
  }

  show(): void {
    const { power, shine } = LAMP_TUNING[this.id]; const { channel, spills } = this.spec;
    if (channel !== undefined) for (const r of this.rooms) (spills ? SPILL : LAMPLIGHT[r]).value.setComponent(channel, this.level * power);
    if (this.id === 'corridor') SPILL.value.y = this.level * power;
    if (this.id === 'glasshouse') GLASS_LAMP.value = this.level * power;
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

/** Every lamp there is. What is on stays on when the season changes; day and night each keep their own. */
export class Circuits {
  readonly all = [...LIGHTS, ...STANDING.map((l) => ({ ...l, rooms: [l.room], on: false })), ...OUTDOOR_LIGHTS, ...ON_THE_HILL].map((g) => new Circuit(g));
  readonly switches: WallSwitch[];
  private night = false;
  private other = new Set(NIGHT_ON);
  /** Some lamp has changed since whoever paints the light outside last looked. They clear it. */
  stale = true;

  constructor(floors: Record<string, number>) {
    this.switches = SWITCHES.map((s) => new WallSwitch(s.id, this.get(s.group), { x: s.at[0], y: floors[s.level] + s.y, z: s.at[1] }, s.face));
    for (const c of this.all) c.show();
  }

  get(id: string): Circuit { return this.all.find((c) => c.id === id)!; }
  wire(materials: THREE.MeshStandardMaterial[]): void { for (const c of this.all) c.wire(materials); }

  /** Day or night: the lamps go back to how they were left at that time. */
  turn(night: boolean): void {
    if (night === this.night) return;
    const lit = this.other;
    this.other = new Set(this.all.filter((c) => c.on).map((c) => c.id));
    this.night = night;
    for (const c of this.all) c.set(lit.has(c.id));
    this.stale = true;
  }

  /** Rooms where a lamp has just come on or gone out. */
  update(dt: number): RoomId[] {
    const changed = new Set<RoomId>();
    for (const c of this.all) { this.stale ||= c.moving; if (c.update(dt)) for (const r of c.rooms) changed.add(r); }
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
