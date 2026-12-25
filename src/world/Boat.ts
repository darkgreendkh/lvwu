import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { JETTY, WATER_Y, groundHeight, rectDistance, shoreDistance } from '../layout/grounds';
import type { MoveInput } from '../player/movement';
import type { SeatSpec } from '../player/Seat';
import { inBoat, into, type Place } from '../player/Posture';
import { hitbox } from './hitbox';

/** Half its length, and how deep it lies in the water. */
const HALF = 1.75; const DRAUGHT = 0.15;
/** Beside the jetty, bow toward the middle of the lake. */
export const MOORED = { x: 4.72, z: 19.9, yaw: Math.PI };
/** From here on it can be tied up again. */
const HOME = 4.2;
const LOCK = new THREE.Vector3(0.608, 0.5, 0.35);
/** Where along an oar one holds it, from its rowlock. */
const HOLD = -0.55;
/** The spot on the jetty next to it. */
const ASHORE = new THREE.Vector3(3.68, JETTY.y, 19.4);
const SIT = new THREE.Vector3(0, 0.27, 1.1);

/** Whether the boat can lie here: deep enough from end to end, and clear of the jetty. */
export function floats(x: number, z: number, yaw: number): boolean {
  for (const [along, across] of [[HALF, 0], [0.7, 0.55], [0.7, -0.55], [-0.6, 0.6], [-0.6, -0.6], [-HALF + 0.1, 0.45], [-HALF + 0.1, -0.45]]) {
    const px = x - Math.sin(yaw) * along + Math.cos(yaw) * across; const pz = z - Math.cos(yaw) * along - Math.sin(yaw) * across;
    if (shoreDistance(px, pz) > -0.5 || groundHeight(px, pz) > WATER_Y - 0.28) return false;
    if (rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], px, pz) < 0.12) return false;
  }
  return true;
}

/** Where strokes of the two oars take it. `right`, `left`: -1..1, how each oar pulls. */
export class Rowing {
  speed = 0; spin = 0; phase = 0;
  constructor(public x: number, public z: number, public yaw: number) {}

  /** True at the moment the blades go in. */
  row(right: number, left: number, dt: number): boolean {
    const pulls = right !== 0 || left !== 0; const before = Math.sin(this.phase);
    if (pulls) this.phase = (this.phase + dt * 2.7) % (Math.PI * 2);
    else if (before > 0 || Math.abs(this.phase - 1.5 * Math.PI) > 0.1) this.phase = (this.phase + dt * 1.6) % (Math.PI * 2);
    const drive = pulls ? Math.max(0, Math.sin(this.phase)) : 0;
    this.speed = (this.speed + (right + left) * drive * 0.62 * dt) * Math.exp(-0.36 * dt);
    this.spin = (this.spin + (right - left) * drive * 0.8 * dt) * Math.exp(-1.1 * dt);
    const yaw = this.yaw + this.spin * dt; const x = this.x - Math.sin(yaw) * this.speed * dt; const z = this.z - Math.cos(yaw) * this.speed * dt;
    if (floats(x, z, yaw)) { this.x = x; this.z = z; this.yaw = yaw; }
    // It bumps, and slides off sideways if it can.
    else if (floats(this.x, this.z, yaw)) { this.yaw = yaw; this.speed *= -0.25; }
    else if (floats(x, z, this.yaw)) { this.x = x; this.z = z; this.spin *= -0.25; }
    else { this.speed *= -0.3; this.spin *= -0.3; }
    return pulls && before <= 0 && Math.sin(this.phase) > 0;
  }
}

/** The rowing boat at the jetty. */
export class Boat implements Interactable {
  readonly object = hitbox([1.3, 0.8, 3.6], { x: 0, y: 0.35, z: 0 });
  readonly group = new THREE.Group(); readonly hands = 2;
  /** Moves with the boat; the player sits in it. */
  readonly seat: { id: string; position: THREE.Vector3; yaw: number; standPosition: THREE.Vector3; ride: (input: MoveInput, dt: number) => void } & SeatSpec;
  private readonly oars: THREE.Object3D[];
  private readonly rope: THREE.Mesh;
  private readonly at = new Rowing(MOORED.x, MOORED.z, MOORED.yaw);
  private time = 0;
  private tying = 1;
  private readonly from = { x: 0, z: 0, yaw: 0 };
  aboard = false;
  onStroke?: () => void;

  constructor(hull: THREE.Object3D, oar: THREE.Object3D, cap: THREE.Object3D, rope: THREE.Material) {
    this.oars = [oar, oar.clone()];
    this.oars.forEach((o, i) => { o.position.set(i ? -LOCK.x : LOCK.x, LOCK.y, LOCK.z); o.rotation.order = 'YZX'; });
    // Closes the hull in the depth picture only, before the lake is drawn: no water inside.
    cap.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.material = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide }); m.renderOrder = 1.5; m.castShadow = m.receiveShadow = false;
    });
    cap.position.set(0, 0, 0); hull.position.set(0, 0, 0);
    this.group.add(hull, ...this.oars, cap, this.object);
    // Where one steps off the jetty, wherever the boat lies.
    const stand = new THREE.Vector3(); const aboard: Place = { get stand() { return into(seat(), ASHORE, stand); }, rests: [inBoat()] }; const seat = (): SeatSpec => this.seat;
    this.seat = { id: 'boat', position: new THREE.Vector3(), yaw: MOORED.yaw, standPosition: new THREE.Vector3(3.3, JETTY.y, 19.4), place: () => aboard, ride: (input, dt) => this.steer(input, dt) };
    // From the bow's ring to a post of the jetty.
    const a = new THREE.Vector3(MOORED.x, WATER_Y + 0.3, MOORED.z + HALF - 0.05); const b = new THREE.Vector3(JETTY.x1 - 0.02, JETTY.y + 0.02, MOORED.z + 2.5); const mid = a.clone().lerp(b, 0.5); mid.y -= 0.2;
    this.rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 14, 0.008, 6), rope);
    this.pose();
  }

  get tied(): THREE.Mesh { return this.rope; }
  /** Near enough to the jetty to get out. */
  get home(): boolean { return Math.hypot(this.at.x - MOORED.x, this.at.z - MOORED.z) < HOME; }
  /** Where it is and how it moves, for its wake. */
  get course(): { x: number; z: number; yaw: number; speed: number } { return this.at; }
  get speed(): number { return Math.abs(this.at.speed); }
  /** Whether it lies still and throws a shadow that lasts. */
  get lies(): boolean { return !this.aboard && this.tying >= 1; }

  /** Where a hand holds its oar: `k` 0 left, 1 right; and which way the oar goes from there. */
  grip(k: 0 | 1, at: THREE.Vector3, along: THREE.Vector3): void { const o = this.oars[k ? 0 : 1]; o.updateWorldMatrix(true, false); at.set(HOLD, 0, 0).applyMatrix4(o.matrixWorld); along.set(1, 0, 0).transformDirection(o.matrixWorld); }

  /** 0..1: how far ahead the grips are. */
  get forward(): number { return 0.5 - 0.5 * Math.cos(this.at.phase); }

  prompt(): string | null { return this.lies && this.group.visible ? '坐进小船' : null; }
  interact(): void { this.aboard = true; this.rope.visible = false; this.onBoard?.(this.seat); }
  onBoard?: (seat: SeatSpec) => void;

  /** Ties it up again, from wherever it is. */
  leave(): void {
    if (!this.aboard) return;
    this.aboard = false;
    const { at } = this;
    Object.assign(this.from, { x: at.x, z: at.z, yaw: MOORED.yaw + Math.atan2(Math.sin(at.yaw - MOORED.yaw), Math.cos(at.yaw - MOORED.yaw)) });
    // Left far out on the lake (by a number key): it is simply back.
    this.tying = this.home ? 0 : 1;
    at.speed = at.spin = 0;
    if (this.tying === 1) this.tie();
  }

  private tie(): void { Object.assign(this.at, MOORED); this.rope.visible = this.group.visible; this.pose(); }

  private steer(input: MoveInput, dt: number): void {
    const f = Math.sign(input.forward); const r = Math.sign(input.right);
    const pull = (side: number): number => THREE.MathUtils.clamp(f + side * r * (f < 0 ? 1 : -1), -1, 1);
    if (this.at.row(f || r ? pull(1) : 0, f || r ? pull(-1) : 0, dt)) this.onStroke?.();
  }

  /** Returns whether its shadow has changed. */
  update(dt: number): boolean {
    this.time += dt;
    if (this.tying < 1) {
      this.tying = Math.min(1, this.tying + dt / 2.2);
      const k = this.tying * this.tying * (3 - 2 * this.tying); const { from, at } = this;
      at.x = THREE.MathUtils.lerp(from.x, MOORED.x, k); at.z = THREE.MathUtils.lerp(from.z, MOORED.z, k); at.yaw = THREE.MathUtils.lerp(from.yaw, MOORED.yaw, k);
      if (this.tying === 1) this.tie();
    }
    this.pose();
    const casts = this.lies; const was = this.casting;
    if (casts !== was) { this.casting = casts; this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== this.object) o.castShadow = casts && (o as THREE.Mesh).renderOrder === 0; }); }
    return casts !== was;
  }
  private casting = true;

  private pose(): void {
    const { at, group, time, aboard } = this;
    const rock = aboard ? 1 : 0.35;
    group.position.set(at.x, WATER_Y - DRAUGHT + 0.006 * Math.sin(time * 1.1) * rock, at.z);
    group.rotation.set(0.006 * Math.sin(time * 0.9 + 1) * rock + at.speed * 0.012 * Math.sin(at.phase), at.yaw, 0.009 * Math.sin(time * 1.25) * rock, 'YXZ');
    // In the water while they pull, just over it on the way back.
    const s = Math.sin(at.phase); const c = Math.cos(at.phase);
    this.oars.forEach((o, i) => {
      const side = i ? -1 : 1;
      // Shipped: laid across the thwarts, blades toward the bow.
      if (!aboard) { o.position.set(side * 0.2, 0.3, 0.35 + side * 0.06); o.rotation.set(0, Math.PI / 2 + side * 0.05, 0.012); return; }
      o.position.set(side * LOCK.x, LOCK.y, LOCK.z);
      const dip = THREE.MathUtils.lerp(-0.07, -0.30, THREE.MathUtils.smoothstep(s, -0.15, 0.35));
      o.rotation.set(0, side * (0.22 + 0.38 * c) + (i ? Math.PI : 0), dip);
    });
    this.seat.position.copy(SIT).applyEuler(group.rotation).add(group.position);
    this.seat.yaw = at.yaw;
  }
}
