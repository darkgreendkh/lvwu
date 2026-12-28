import * as THREE from 'three';
import type { Interactable } from '../interact/Interactable';
import { SWING } from '../layout/porch';
import { onSofa, type Place } from '../player/Posture';
import type { SeatSpec } from '../player/Seat';
import { hitbox } from './hitbox';

/** Seconds from one end to the other and back, for ropes as long as these. */
const BEAT = 2.8;
/** How long it goes on after somebody has sat down, and how fast that dies away. */
const LASTS = 9; const FADES = 4;
/** Ropes speak when they turn round, and only while it still goes. */
const CREAKS = [0.7, 2.1, 3.5];

/** How far the bench is off its place, metres, `t` seconds after somebody sat down: a few small swings, less each time. */
export function sway(t: number): number {
  if (t <= 0 || t >= LASTS) return 0;
  const { smoothstep } = THREE.MathUtils;
  return 0.034 * Math.sin(2 * Math.PI * t / BEAT) * Math.exp(-t / FADES) * smoothstep(t, 0, 0.9) * (1 - smoothstep(t, LASTS - 3, LASTS));
}

/** The bench that hangs in the porch, facing the garden and the gate. It is lit with the house (blender/porch.py) and takes that light along the few centimetres it moves. */
export class Swing implements Interactable {
  readonly object = hitbox([SWING.width, 0.9, SWING.depth + 0.15], { x: SWING.x, y: SWING.y + 0.5, z: SWING.z });
  readonly hands = 0;
  /** Goes along with the bench. */
  readonly seat: SeatSpec;
  private node: THREE.Object3D | null = null;
  private readonly long = SWING.top - SWING.y - SWING.seat;
  private time = LASTS;
  onSit?: (seat: SeatSpec) => void;
  /** `gain`: 0..1. */
  onCreak?: (gain: number) => void;

  constructor(private readonly free: () => boolean = () => true) {
    const h = SWING.seat; const front = -(SWING.depth / 2 + 0.3);
    const place: Place = { stand: new THREE.Vector3(0, -h, front), rests: [onSofa(h)] };
    this.seat = { id: 'porch-swing', position: new THREE.Vector3(SWING.x + SWING.sit, SWING.y + h, SWING.z), yaw: 0, standPosition: new THREE.Vector3(SWING.x + SWING.sit, SWING.y, SWING.z + front - 0.1), place: () => place, half: [SWING.width / 2, SWING.depth / 2] };
  }

  /** Where its ropes are tied. */
  readonly ropes = new THREE.Vector3(SWING.x, SWING.top, SWING.z);

  /** The finished bench; its origin is where the ropes are tied. */
  attach(node: THREE.Object3D | undefined): void { if (node) this.node = node; }
  get at(): THREE.Object3D | null { return this.node; }
  get swinging(): boolean { return this.time < LASTS; }

  prompt(): string | null { return this.free() ? '坐到秋千椅上' : null; }
  interact(): void { this.onSit?.(this.seat); }
  /** Somebody has let themselves down on it. */
  push(): void { this.time = 0; }

  /** Returns whether it has moved. */
  update(dt: number): boolean {
    if (!this.swinging) return false;
    const was = this.time; this.time = Math.min(LASTS, was + dt); const off = sway(this.time);
    CREAKS.forEach((at, i) => { if (was < at && this.time >= at) this.onCreak?.(1 - 0.28 * i); });
    const angle = off / this.long;
    if (this.node) this.node.rotation.x = angle;
    // Forward is north.
    this.seat.position.z = SWING.z - Math.sin(angle) * this.long; this.seat.position.y = SWING.top - Math.cos(angle) * this.long;
    return true;
  }
}
