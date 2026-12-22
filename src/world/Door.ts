import * as THREE from 'three';
import { DOOR } from '../config';
import type { Interactable } from '../interact/Interactable';
import { DoorShut, inDoorClearance } from '../interact/doorShut';
import { Toggle } from '../interact/toggle';
import type { DoorSpec } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/** How far each sliding panel travels: a hand-width stays in the opening, to reach from either side. */
const SLIDE = 0.85;

interface Leaf { node: THREE.Object3D; from: THREE.Vector3; travel: THREE.Vector3; angle: number }

/** A hinged door or a pair of sliding panels, with the collider that blocks the doorway while shut. */
export class Door implements Interactable {
  readonly object = new THREE.Group();
  private readonly toggle: Toggle;
  private readonly barrier: DoorShut;
  private readonly leaves: Leaf[] = [];
  readonly threshold: THREE.Vector3;
  /** Hook for sound: setting off open or shut, and falling shut. */
  onMove?: (what: 'open' | 'close' | 'latch', door: Door) => void;

  /** `makeLeaf` builds a panel of the given width and height, centred on x, standing on y = 0. */
  constructor(readonly spec: DoorSpec, physics: PhysicsWorld, makeLeaf: (width: number, height: number, glazed: boolean) => THREE.Object3D, open = false) {
    const [x, y, z] = spec.center;
    const [ux, uz] = spec.along;
    const wallYaw = Math.atan2(-uz, ux);
    this.threshold = new THREE.Vector3(x, y, z);
    this.object.name = `door-${spec.id}`;
    this.toggle = new Toggle(spec.type === 'slider' ? DOOR.slideSeconds : DOOR.swingSeconds, open);
    this.barrier = new DoorShut(physics, { x, y: y + spec.height / 2, z }, wallYaw,
      { x: spec.width / 2, y: spec.height / 2, z: DOOR.leafThickness });

    const add = (from: THREE.Vector3, yaw: number, width: number, offset: number, travel: THREE.Vector3, angle: number): void => {
      const pivot = new THREE.Group();
      pivot.position.copy(from);
      pivot.rotation.y = yaw;
      const leaf = makeLeaf(width - 0.01, spec.height - 0.01, spec.type === 'slider');
      leaf.position.x = offset;
      pivot.add(leaf);
      this.object.add(pivot);
      this.leaves.push({ node: pivot, from: from.clone(), travel, angle });
    };
    if (spec.type === 'slider') {
      const half = spec.width / 2;
      for (const s of [-1, 1]) {
        // On an inner track, so the panels pass in front of the fixed glass.
        const p = new THREE.Vector3(x + (ux * s * half) / 2 - uz * 0.07, y, z + (uz * s * half) / 2 - ux * 0.07);
        add(p, wallYaw, half, 0, new THREE.Vector3(ux * s * half * SLIDE, 0, uz * s * half * SLIDE), 0);
      }
    } else {
      const k = spec.hinge === 'start' ? 1 : -1;
      const p = new THREE.Vector3(x - (ux * k * spec.width) / 2, y, z - (uz * k * spec.width) / 2);
      // A quarter turn left takes (x, z) to (z, -x); swing whichever way meets spec.swing.
      const left = uz * k * spec.swing[0] - ux * k * spec.swing[1] > 0;
      add(p, wallYaw, spec.width, (k * spec.width) / 2, new THREE.Vector3(), left ? DOOR.openAngle : -DOOR.openAngle);
    }
    this.pose();
    if (open) this.barrier.sync(false, false);
  }

  /** Hangs finished leaves in place of the plain boards. */
  setLeaves(model: THREE.Object3D): void {
    for (const l of this.leaves) {
      const old = l.node.children[0];
      const leaf = model.clone();
      leaf.position.copy(old.position);
      leaf.rotation.set(0, this.spec.type === 'slider' && l.travel.x < 0 ? Math.PI : 0, 0);
      l.node.clear();
      l.node.add(leaf);
    }
  }

  get isOpen(): boolean { return this.toggle.open; }
  /** Fully closed: nothing can be seen through the doorway. */
  get shut(): boolean { return !this.toggle.open && !this.toggle.moving; }
  /** 0 shut .. 1 open. */
  get openness(): number { return this.toggle.t; }
  get moving(): boolean { return this.toggle.moving; }
  get id(): string { return this.spec.id; }
  get blocking(): boolean { return this.barrier.blocking; }

  prompt(): string { return `${this.toggle.open ? '关上' : '打开'}${this.spec.name}`; }
  interact(): void {
    this.toggle.toggle();
    this.onMove?.(this.toggle.open ? 'open' : 'close', this);
  }

  update(dt: number, feet: THREE.Vector3): void {
    const occupied = inDoorClearance(feet, this.threshold, this.spec.height);
    const was = this.toggle.t;
    this.toggle.update(dt);
    this.barrier.bounce(this.toggle, occupied);
    this.barrier.sync(!this.toggle.open && !this.toggle.moving, occupied);
    if (this.toggle.t !== was) this.pose();
    if (was > 0 && this.toggle.t === 0) this.onMove?.('latch', this);
  }

  private pose(): void {
    const t = this.toggle.t;
    const yaw = Math.atan2(-this.spec.along[1], this.spec.along[0]);
    for (const l of this.leaves) {
      l.node.position.copy(l.from).addScaledVector(l.travel, t);
      l.node.rotation.y = yaw + l.angle * t;
    }
  }
}
