import type * as THREE from 'three';
import type { MoveInput } from './movement';

/** Default seated eye height above the seat surface. */
export const DEFAULT_SEAT_EYE_OFFSET = 0.72;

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
  /** Eye height above `position` (metres). Defaults to DEFAULT_SEAT_EYE_OFFSET. */
  readonly eyeOffset?: number;
}
