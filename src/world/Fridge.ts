import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Interactable } from '../interact/Interactable';
import type { PlacedItem } from '../layout/types';
import { rotate } from '../layout/house';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { hitbox } from './hitbox';

/** How far a door opens (as in blender/fridge.py), and the spring that carries it there: a pull, a swing, a soft stop. */
export const AJAR = THREE.MathUtils.degToRad(102);
const PULL = 26; const DRAG = 8.6; const SHUT_DRAG = 7.2;
/** Item-local: the hinge (fridge_parts in blender/kitchen.py), how deep a leaf is, how far its racks reach in behind it. */
const HINGE_IN = 0.012; const HINGE_DEEP = 0.004; const LEAF = 0.13;
/** Half the width of someone standing in the way, with a little air. */
const BODY = 0.29;
/** How fast one steps back from it, m/s. */
const STEP_BACK = 1.1;
const PARKED = -1000;

export interface Leaf { id: 'fridge' | 'freezer'; name: string; from: number; to: number }
export const LEAVES: readonly Leaf[] = [{ id: 'fridge', name: '冰箱', from: 0.612, to: 1.835 }, { id: 'freezer', name: '冷冻室', from: 0.054, to: 0.596 }];

/** One door of the fridge: swings on its hinge, has whoever stands in its way step back, and is solid when it stands open. */
export class FridgeDoor implements Interactable {
  /** Turns with the door; the model hangs in here. */
  readonly object = new THREE.Group();
  readonly glows = new THREE.Group();
  /** Radians from shut. */
  angle = 0;
  private speed = 0;
  private wanted = false;
  private readonly body: RAPIER.RigidBody;
  private solid = false;
  private readonly yaw: number;
  private readonly width: number;
  onMove?: (what: 'open' | 'close') => void;
  /** Asks whoever is in the way to give way, in metres a second. */
  onPush?: (x: number, z: number) => void;

  constructor(readonly leaf: Leaf, place: PlacedItem, private readonly physics: PhysicsWorld) {
    const [w, , d] = place.size; const [hx, hz] = rotate(w / 2 - HINGE_IN, -d / 2 + HINGE_DEEP, place.rotY);
    this.yaw = place.rotY; this.width = w - HINGE_IN;
    this.object.position.set(place.base[0] + hx, place.base[1], place.base[2] + hz);
    this.object.rotation.y = this.yaw;
    const tall = leaf.to - leaf.from;
    // From the hinge the leaf reaches toward -x, its face toward -z.
    this.object.add(this.glows, hitbox([this.width, tall, LEAF], { x: -this.width / 2, y: (leaf.from + leaf.to) / 2, z: 0.03 }));
    this.body = physics.addKinematicBody({ x: this.object.position.x, y: PARKED, z: this.object.position.z });
    physics.addBoxTo(this.body, { x: -this.width / 2, y: (leaf.from + leaf.to) / 2, z: 0.05 }, { x: this.width / 2, y: tall / 2, z: LEAF / 2 });
  }

  get open(): boolean { return this.wanted; }
  /** 0 shut .. 1 wide open. */
  get openness(): number { return Math.min(1, this.angle / AJAR); }
  /** Where it is heard from. */
  get middle(): THREE.Vector3 { return this.object.position.clone().setY(this.object.position.y + (this.leaf.from + this.leaf.to) / 2); }
  get blocking(): boolean { return this.solid; }

  prompt(): string { return `${this.wanted ? '关上' : '打开'}${this.leaf.name}`; }
  interact(): void { this.wanted = !this.wanted; if (this.wanted && this.angle === 0) this.onMove?.('open'); }

  /** Where in the swing somebody at `feet` stands: the angles between which the leaf would touch them. Null when out of its reach. */
  inTheWay(feet: THREE.Vector3Like): [number, number] | null {
    const dy = feet.y - this.object.position.y;
    if (dy < -0.5 || dy > 1.7) return null;
    const x = feet.x - this.object.position.x; const z = feet.z - this.object.position.z; const far = Math.hypot(x, z);
    if (far > this.width + BODY) return null;
    // Shut, the leaf points along local -x; opening turns it toward local -z.
    const [lx, lz] = rotate(x, z, -this.yaw);
    const at = Math.atan2(-lz, -lx); const wide = Math.asin(Math.min(1, (BODY + LEAF / 2) / Math.max(far, 0.01)));
    return at + wide < 0 || at - wide > AJAR ? null : [at - wide, at + wide];
  }

  /** Returns whether it has moved. */
  update(dt: number, feet: THREE.Vector3Like | null): boolean {
    const goal = this.wanted ? AJAR : 0; const was = this.angle;
    if (was === goal && this.speed === 0) { this.stand(feet); return false; }
    const steps = Math.max(1, Math.ceil(dt / (1 / 120))); const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.speed += ((goal - this.angle) * PULL - this.speed * (this.wanted ? DRAG : SHUT_DRAG)) * h;
      this.angle += this.speed * h;
    }
    // It stops short of whoever stands in its way, has them step back, and follows as they do.
    const way = feet && this.inTheWay(feet); const there = way ? (way[0] + way[1]) / 2 : 0;
    const met = way && (this.wanted ? was <= there && this.angle > way[0] : was >= there && this.angle < way[1]);
    if (met) {
      this.angle = this.wanted ? Math.max(was, Math.min(this.angle, way[0])) : Math.min(was, Math.max(this.angle, way[1]));
      this.speed = 0;
      const x = feet.x - this.object.position.x; const z = feet.z - this.object.position.z; const far = Math.hypot(x, z) || 1;
      // Outward, and a little along with the leaf when it opens.
      const along = this.wanted ? 0.6 : 0;
      this.onPush?.(((x + z * along) / far) * STEP_BACK, ((z - x * along) / far) * STEP_BACK);
    }
    // The magnet in the seal takes the last bit.
    if (!this.wanted && this.angle < 0.012) { this.angle = 0; this.speed = 0; if (was > 0) this.onMove?.('close'); }
    if (this.angle > AJAR || this.wanted && AJAR - this.angle < 0.002 && Math.abs(this.speed) < 0.01) { this.angle = AJAR; this.speed = 0; }
    this.object.rotation.y = this.yaw - this.angle;
    this.stand(feet);
    return this.angle !== was;
  }

  /** Solid wherever it comes to rest open, but never on top of anyone. While shut the fridge itself is solid enough. */
  private stand(feet: THREE.Vector3Like | null): void {
    const way = feet && this.inTheWay(feet);
    const block = this.speed === 0 && this.angle > 0.2 && !(way && this.angle > way[0] && this.angle < way[1]);
    if (block === this.solid || this.physics.disposed) return;
    this.solid = block; const { x, y, z } = this.object.position; const at = { x, y: block ? y : PARKED, z };
    const turn = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw - this.angle);
    this.body.setTranslation(at, true); this.body.setNextKinematicTranslation(at);
    this.body.setRotation(turn, true); this.body.setNextKinematicRotation(turn);
  }
}

/** Light inside while a door stands open: `glow` in the scene's own units, before the eye. */
const BRIGHT = 1.15;
/** How strongly the light from the open fridge falls into the room (its picture is baked with the hall's lamps). */
export const FRIDGE_SPILL = 0.7;

/** The fridge: two doors, and behind them a lit room each, drawn only while one can see into them. */
export class Fridge {
  readonly group = new THREE.Group();
  readonly doors: FridgeDoor[];
  /** The doors, and for whoever looks at the food rather than at the open door, the mouths behind them. */
  readonly interactables: Interactable[];
  private readonly insides: { door: FridgeDoor; parts: THREE.Object3D[]; materials: THREE.MeshStandardMaterial[]; lamps: THREE.MeshStandardMaterial[] }[] = [];

  constructor(place: PlacedItem, physics: PhysicsWorld) {
    this.doors = LEAVES.map((l) => new FridgeDoor(l, place, physics));
    this.group.add(...this.doors.map((d) => d.object));
    const [w, , d] = place.size; const [dx, dz] = rotate(0, -d / 2 + 0.06, place.rotY); const [x, y, z] = place.base;
    this.interactables = [...this.doors, ...this.doors.map((door): Interactable => {
      const { from, to } = door.leaf; const object = hitbox([w - 0.04, to - from, 0.02], { x: x + dx, y: y + (from + to) / 2, z: z + dz }, place.rotY);
      this.group.add(object);
      return { object, glows: door.glows, prompt: () => (door.open ? door.prompt() : null), interact: () => door.interact() };
    })];
  }

  /** Hangs the modelled doors and fills the rooms behind them. */
  fill(leaf: (id: string) => THREE.Object3D | undefined, inside: Record<string, THREE.Object3D>): void {
    for (const door of this.doors) {
      const outer = leaf(`${door.leaf.id}-door`); const room = inside[`${door.leaf.id}-inside`]; const back = inside[`${door.leaf.id}-door-inside`];
      if (!outer || !room || !back) throw new Error(`冰箱的模型缺少 ${door.leaf.id}，请重新运行 npm run assets`);
      for (const o of [outer, back]) { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); }
      door.glows.add(outer); door.object.add(back); this.group.add(room);
      const materials = new Set<THREE.MeshStandardMaterial>();
      for (const o of [room, back]) o.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) materials.add(m); });
      const all = [...materials]; this.insides.push({ door, parts: [room, back], materials: all, lamps: all.filter((m) => m.name === 'fridge-lamp') });
    }
    this.light(1);
  }

  get openness(): number { return Math.max(...this.doors.map((d) => d.openness)); }
  /** How much of the fridge's light gets out, 0..1. */
  get spill(): number { return THREE.MathUtils.smoothstep(this.doors[0].openness, 0.05, 0.85); }

  /** Returns whether a door has moved. */
  update(dt: number, feet: THREE.Vector3Like | null, exposure: number): boolean {
    let moved = false;
    for (const d of this.doors) if (d.update(dt, feet)) moved = true;
    this.light(exposure);
    return moved;
  }

  /** The lamp comes on as the seal parts. To eyes that open and close with the room it always looks about as bright. */
  private light(exposure: number): void {
    for (const { door, parts, materials, lamps } of this.insides) {
      const on = Math.min(1, door.angle / 0.06);
      for (const p of parts) p.visible = on > 0;
      for (const m of materials) { m.lightMapIntensity = Math.PI * (0.12 + 0.88 * on) * BRIGHT / exposure; m.envMapIntensity = 0.5; }
      for (const m of lamps) m.emissiveIntensity = on * 1.6 / exposure;
    }
  }
}
