import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { DOOR, PLAYER } from '../config';
import type { DoorSpec } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Toggle } from './toggle';

const PARKED_Y = -1000;

/**
 * True when `feet` stand within DOOR.closeClearance (horizontally) of a doorway's threshold centre, between 0.5 m
 * below the sill and the top of the opening. A door will not close on anyone standing there.
 */
export function inDoorClearance(feet: THREE.Vector3Like | null, threshold: THREE.Vector3Like, doorHeight: number): boolean {
  if (!feet) return false;
  const dy = feet.y - threshold.y;
  return Math.hypot(feet.x - threshold.x, feet.z - threshold.z) < DOOR.closeClearance && dy >= -0.5 && dy <= doorHeight;
}

/** Whether `feet` stand where a leaf of a double door passes: on the side it swings to, within a leaf's length of either hinge. Its leaves reach farther out than the clearance above. */
export function inSwing(feet: THREE.Vector3Like | null, spec: DoorSpec): boolean {
  if (!feet || feet.y < spec.center[1] - 0.5 || feet.y > spec.center[1] + spec.height) return false;
  const [dx, dz] = [feet.x - spec.center[0], feet.z - spec.center[2]];
  const out = dx * spec.swing[0] + dz * spec.swing[1] - spec.thickness / 2; const along = dx * spec.along[0] + dz * spec.along[1];
  return out > 0 && Math.hypot(out, spec.width / 2 - Math.abs(along)) < spec.width / 2 + PLAYER.capsuleRadius;
}

/**
 * The kinematic box that blocks a hinged door's doorway while the door is fully shut, parked at y = -1000 otherwise
 *. The box is teleported, not swept, so it must never appear on top of the player:
 * a closing door swings back open when the player steps into the close clearance (bounce), and the box will not enter
 * the doorway while the clearance is occupied (sync retries each frame until it is clear).
 */
export class DoorShut {
  private readonly body: RAPIER.RigidBody;
  private readonly closed: { x: number; y: number; z: number };
  private readonly parked: { x: number; y: number; z: number };
  private active = true;
  private disposed = false;

  /** Starts in the doorway: `center` of the box (world), turned `rotY` about Y, with `halfExtents` in door-local axes. */
  constructor(private readonly physics: PhysicsWorld, center: THREE.Vector3Like, rotY: number, halfExtents: THREE.Vector3Like) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    this.closed = { x: center.x, y: center.y, z: center.z };
    this.parked = { x: center.x, y: PARKED_Y, z: center.z };
    this.body = physics.addKinematicBody(this.closed, { x: q.x, y: q.y, z: q.z, w: q.w });
    physics.addBoxTo(this.body, { x: 0, y: 0, z: 0 }, halfExtents);
  }

  /** True while the box is in the doorway. */
  get blocking(): boolean {
    return this.active;
  }

  /**
   * Call after advancing the door's toggle: a door swinging shut (box not yet in the doorway) with the clearance
   * occupied reverses and swings back open. Returns true if it did.
   */
  bounce(toggle: Toggle, occupied: boolean): boolean {
    if (toggle.open || this.active || !occupied) return false;
    toggle.toggle();
    return true;
  }

  /** Puts the box in the doorway when `shut` and the clearance is not `occupied`, parks it when not `shut`. */
  sync(shut: boolean, occupied: boolean): void {
    const block = shut && (this.active || !occupied);
    if (block === this.active || this.disposed || this.physics.disposed) return;
    this.active = block;
    const p = block ? this.closed : this.parked;
    this.body.setTranslation(p, true);
    this.body.setNextKinematicTranslation(p);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.physics.disposed) this.physics.removeBody(this.body);
  }
}
