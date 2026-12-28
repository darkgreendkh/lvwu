import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOOR, PLAYER } from '../config';
import { tint } from '../render/surfaces';
import type { Interactable } from '../interact/Interactable';
import { DoorShut, inDoorClearance, inSwing } from '../interact/doorShut';
import { Toggle } from '../interact/toggle';
import type { DoorSpec } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/** How far each sliding panel travels: a hand-width stays in the opening, to reach from either side. */
const SLIDE = 0.85;

interface Leaf { node: THREE.Object3D; from: THREE.Vector3; travel: THREE.Vector3; angle: number; /** Hangs back to front. */ turned: boolean }

/** A hinged door, two leaves that meet in the middle, or a pair of sliding panels, with the collider that blocks the doorway while shut. */
export class Door implements Interactable {
  readonly object = new THREE.Group();
  private readonly toggle: Toggle;
  private readonly barrier: DoorShut;
  private readonly leaves: Leaf[] = [];
  /** Leaves that stand open into the way, not folded back against a wall, are in one's way there too. */
  private readonly ajar: { barrier: DoorShut; near: (feet: THREE.Vector3) => boolean }[] = [];
  readonly threshold: THREE.Vector3;
  /** Whether somebody else stands in the doorway. */
  heed?: () => boolean;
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

    const add = (from: THREE.Vector3, yaw: number, width: number, offset: number, travel: THREE.Vector3, angle: number, turned: boolean): void => {
      const pivot = new THREE.Group();
      pivot.position.copy(from);
      pivot.rotation.y = yaw;
      const leaf = makeLeaf(width - 0.01, spec.height - 0.01, spec.type !== 'door');
      leaf.position.x = offset;
      pivot.add(leaf);
      this.object.add(pivot);
      this.leaves.push({ node: pivot, from: from.clone(), travel, angle, turned });
    };
    if (spec.type === 'slider') {
      const half = spec.width / 2;
      for (const s of [-1, 1]) {
        // On an inner track, so the panels pass in front of the fixed glass.
        const p = new THREE.Vector3(x + (ux * s * half) / 2 - uz * 0.07, y, z + (uz * s * half) / 2 - ux * 0.07);
        add(p, wallYaw, half, 0, new THREE.Vector3(ux * s * half * SLIDE, 0, uz * s * half * SLIDE), 0, ux * s < 0);
      }
    } else {
      const double = spec.type === 'double'; const wide = double ? spec.width / 2 : spec.width;
      // Two leaves hang on the face of the wall they open to, so that they fold back clear of the opening.
      const face = double ? spec.thickness / 2 : 0;
      for (const [i, k] of (double ? [1, -1] : [spec.hinge === 'start' ? 1 : -1]).entries()) {
        const p = new THREE.Vector3(x - (ux * k * spec.width) / 2 + spec.swing[0] * face, y, z - (uz * k * spec.width) / 2 + spec.swing[1] * face);
        // A quarter turn left takes (x, z) to (z, -x); swing whichever way meets spec.swing.
        const left = uz * k * spec.swing[0] - ux * k * spec.swing[1] > 0;
        const angle = (left ? 1 : -1) * (spec.open?.[i] ?? DOOR.openAngle);
        add(p, wallYaw, wide, (k * wide) / 2, new THREE.Vector3(), angle, double && k < 0);
        if (spec.open) this.ajar.push(this.standing(physics, p, wallYaw + angle, k * wide));
      }
    }
    this.pose();
    if (open) this.barrier.sync(false, false); else for (const a of this.ajar) a.barrier.sync(false, false);
  }

  /** The box of a leaf that stands open, `reach` metres from its hinge at `p`. */
  private standing(physics: PhysicsWorld, p: THREE.Vector3, yaw: number, reach: number): (typeof this.ajar)[number] {
    const [dx, dz] = [Math.cos(yaw) * reach, -Math.sin(yaw) * reach]; const { height } = this.spec;
    const near = (feet: THREE.Vector3): boolean => { const t = THREE.MathUtils.clamp(((feet.x - p.x) * dx + (feet.z - p.z) * dz) / (reach * reach), 0, 1); return Math.abs(feet.y - p.y) < 2 && Math.hypot(feet.x - p.x - dx * t, feet.z - p.z - dz * t) < PLAYER.capsuleRadius + 0.08; };
    return { barrier: new DoorShut(physics, { x: p.x + dx / 2, y: p.y + height / 2, z: p.z + dz / 2 }, yaw, { x: Math.abs(reach) / 2, y: height / 2, z: DOOR.leafThickness / 2 }), near };
  }

  /** Hangs one finished leaf after the other in place of the plain boards: each has its hinge at its origin, and lies along +x or -x from there. */
  hang(models: (THREE.Object3D | undefined)[]): void {
    this.leaves.forEach((l, i) => { const leaf = models[i]; if (!leaf) return; leaf.position.set(0, 0, 0); leaf.rotation.set(0, 0, 0); l.node.clear(); l.node.add(leaf); });
  }

  /** Hangs finished leaves in place of the plain boards. */
  setLeaves(model: THREE.Object3D | undefined): void {
    if (!model) return;
    for (const l of this.leaves) {
      const old = l.node.children[0];
      const leaf = model.clone();
      leaf.position.copy(old.position);
      leaf.rotation.set(0, l.turned ? Math.PI : 0, 0);
      l.node.clear();
      l.node.add(leaf);
    }
  }

  /** Boards the doorway in the leaf's own wood. The light baked on the wall there came through the open door, and would still show with it shut. */
  line(): void {
    const { width: w, height: h, thickness: t, center, along } = this.spec; const T = 0.004;
    const board = (size: [number, number, number], x: number, y: number, long: 0 | 1): THREE.BufferGeometry => {
      const g = new THREE.BoxGeometry(...size).translate(x, y, 0); const { position: p, normal: n, uv } = g.attributes;
      // In metres, the grain along the board, as on the leaf.
      for (let i = 0; i < p.count; i++) { const flat = Math.abs(n.getZ(i)) > 0.5; uv.setXY(i, flat ? p.getComponent(i, 1 - long) : p.getZ(i), p.getComponent(i, long)); }
      return g;
    };
    let wood: THREE.Material | undefined;
    this.leaves[0].node.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.name.startsWith('family:oak')) wood = m; });
    if (!wood) return;
    const side = w / 2 - T / 2;
    const boards = new THREE.Mesh(mergeGeometries([board([T, h, t], -side, h / 2, 1), board([T, h, t], side, h / 2, 1), board([w - 2 * T, T, t], 0, h - T / 2, 0)])!, wood);
    tint(boards.geometry, 'oak');
    boards.position.fromArray(center); boards.rotation.y = Math.atan2(-along[1], along[0]); boards.receiveShadow = true;
    this.object.add(boards);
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
    const occupied = inDoorClearance(feet, this.threshold, this.spec.height) || (this.spec.type === 'double' && inSwing(feet, this.spec)) || (this.heed?.() ?? false);
    const was = this.toggle.t;
    this.toggle.update(dt);
    this.barrier.bounce(this.toggle, occupied);
    this.barrier.sync(!this.toggle.open && !this.toggle.moving, occupied);
    for (const a of this.ajar) a.barrier.sync(this.toggle.open && !this.toggle.moving, a.near(feet));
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
