import * as THREE from 'three';
import type { MoveInput } from './movement';
import { onChair, type Place } from './Posture';

export interface SeatSpec {
  readonly id: string;
  /** World-space point on top of the seat where the player sits. */
  readonly position: THREE.Vector3;
  /** Facing yaw when seated (yaw 0 faces -Z; increasing yaw turns left). */
  readonly yaw: number;
  readonly pitch?: number;
  /** Walkable feet position where the player stands up. */
  readonly standPosition: THREE.Vector3;
  /** A seat that moves: takes the walking keys instead of letting one stand up. */
  readonly ride?: (input: MoveInput, dt: number) => void;
  /** How one gets onto it for somebody who comes from `from`, both told from the seat. Without it, as onto a chair. */
  readonly place?: (from: THREE.Vector3) => Place;
  /** Half its width and depth, for walking round it. */
  readonly half?: readonly [number, number];
}

export function placeOf(seat: SeatSpec, from: THREE.Vector3): Place { return seat.place?.(from) ?? { stand: new THREE.Vector3(0, -0.45, -0.42), rests: [onChair(0.45)] }; }
