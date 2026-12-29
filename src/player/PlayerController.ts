import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PLAYER } from '../config';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import {
  applyLook,
  approachVelocity,
  desiredHorizontalVelocity,
  integrateVertical,
  JUMP_SPEED,
  smoothAngle,
  type MoveInput,
} from './movement';
import { DEFAULT_SEAT_EYE_OFFSET, type SeatSpec } from './Seat';

export interface SpawnPoint { position: THREE.Vector3; yaw: number }

const SIT_TRANSITION_TIME = 0.65;
const STAND_TRANSITION_TIME = 0.5;
/** Seconds a jump may be asked for before the feet touch down, and after they have left an edge. */
const EARLY = 0.13;
const LATE = 0.1;
/** Knees give way on landing: how long, and how far at the speed of a jump on the level. */
const LAND_TIME = 0.28;
const LAND_DIP = 0.055;
const SEATED_YAW_LIMIT = (110 * Math.PI) / 180;
const SEATED_PITCH_MIN = (-45 * Math.PI) / 180;
const SEATED_PITCH_MAX = (75 * Math.PI) / 180;
export interface SitEvent {
  sitting: boolean;
  seatId: string | null;
}

function smoothstep01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Shortest signed angle delta from `a` to `b` in [-PI, PI]. */
function shortestAngleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class PlayerController {
  private yawRad = 0;
  private pitchRad = 0;
  private camYaw = 0;
  private camPitch = 0;
  private vx = 0;
  private vz = 0;
  private vy = 0;
  /** What somebody else has them do besides, for one step. */
  private readonly pushed = { x: 0, z: 0 };
  private grounded = false;
  /** Seconds a jump asked for is still waiting. */
  private wish = 0;
  /** In a jump, from leaving the ground to touching it again. */
  private leaping = false;
  /** Seconds without ground under the feet. */
  private aloft = 0;
  /** Seconds since landing from a jump, and how hard it was. */
  private landed = LAND_TIME;
  private blow = 0;
  /** Squatting; and wanting up again, which has to wait where something is overhead. */
  private squat = false;
  private rises = false;
  /** How far down the eyes are by now, 0..1. */
  private low = 0;
  /** Distance from the capsule centre to the feet. */
  private middle = PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius;
  /** How far the eyes still lag behind feet that an edge has lifted. */
  private lag = 0;
  private readonly foot = new THREE.Vector3();
  private spawn: SpawnPoint = { position: new THREE.Vector3(), yaw: 0 };

  // Sitting state
  private seat: SeatSpec | null = null;
  private sitPhase: 'standing' | 'sitting-down' | 'seated' | 'standing-up' = 'standing';
  private transitionT = 1;
  private readonly fromEye = new THREE.Vector3();
  private readonly toEye = new THREE.Vector3();
  private fromYaw = 0;
  private fromPitch = 0;
  /** Which way a seat that moves was facing a moment ago. */
  private rodeAt = 0;

  /** Hook for sound and HUD. */
  onSitChange?: (e: SitEvent) => void;
  /** The feet leave the ground in a jump. */
  onJump?: () => void;

  private physics: PhysicsWorld | null = null;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    camera.rotation.order = 'YXZ';
  }

  get position(): THREE.Vector3 { return this.foot; }
  /** True while standing on something (from the last update). */
  get onGround(): boolean { return this.grounded; }
  get yaw(): number { return this.yawRad; }
  get pitch(): number { return this.pitchRad; }
  get sitting(): boolean { return this.sitPhase === 'sitting-down' || this.sitPhase === 'seated'; }
  get currentSeatId(): string | null { return this.seat?.id ?? null; }
  /** Current horizontal speed (m/s), useful for subtle audio/visual hooks. */
  get horizontalSpeed(): number { return Math.hypot(this.vx, this.vz); }

  attach(physics: PhysicsWorld, spawn: SpawnPoint): void {
    this.clearSit(false);
    this.mountPhysics(physics);
    this.spawn = { position: spawn.position.clone(), yaw: spawn.yaw };
    this.respawn();
    this.pitchRad = 0;
    this.camPitch = 0;
    this.syncCamera();
  }

  /** Sets camera yaw & pitch cleanly without smoothing lag. */
  setAngles(yaw: number, pitch: number): void {
    this.yawRad = yaw;
    this.camYaw = yaw;
    this.pitchRad = pitch;
    this.camPitch = pitch;
    this.syncCamera();
  }

  /** Has them step aside this fast (m/s) during the next update, as far as there is room. */
  nudge(x: number, z: number): void { this.pushed.x = x; this.pushed.z = z; }

  /** Both feet off the ground, now or as soon as they are on it again. */
  jump(): void {
    if (this.sitPhase !== 'standing') return;
    // Whoever squats gets up first.
    if (this.squat) this.rises = true; else this.wish = EARLY;
  }

  get crouching(): boolean { return this.squat; }
  /** Down on one's heels, or up again as soon as there is room. */
  crouch(): void {
    if (this.sitPhase !== 'standing' || this.leaping) return;
    if (this.squat) this.rises = !this.rises;
    else { this.squat = true; this.wish = 0; this.reach(PLAYER.crouchHalfHeight); }
  }

  /** Gently lowers the player onto `seat`. Moving stands back up. */
  sit(seat: SeatSpec): void {
    if (this.sitting) return;
    this.seat = seat;
    this.sitPhase = 'sitting-down';
    this.transitionT = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.settle();
    this.straighten();

    this.fromEye.copy(this.camera.position);
    const eyeOff = seat.eyeOffset ?? DEFAULT_SEAT_EYE_OFFSET;
    this.toEye.set(seat.position.x, seat.position.y + eyeOff, seat.position.z);
    this.fromYaw = this.camYaw;
    this.fromPitch = this.camPitch;
    this.yawRad = this.camYaw + shortestAngleDelta(this.camYaw, seat.yaw);
    this.pitchRad = seat.pitch ?? 0;
    this.rodeAt = seat.yaw;

    this.onSitChange?.({ sitting: true, seatId: seat.id });
  }

  /** Gently stands back up to the seat's standPosition. */
  standUp(): void {
    if (!this.sitting || !this.seat) return;
    const stand = this.seat.standPosition;
    this.sitPhase = 'standing-up';
    this.transitionT = 0;

    this.fromEye.copy(this.camera.position);
    this.toEye.set(stand.x, stand.y + PLAYER.eyeHeight, stand.z);
    this.placeAt(stand, this.yawRad);
    this.camPitch = this.pitchRad;

    this.onSitChange?.({ sitting: false, seatId: null });
  }

  private clearSit(notify: boolean): void {
    const was = this.sitting;
    this.seat = null;
    this.sitPhase = 'standing';
    this.transitionT = 1;
    if (was && notify) this.onSitChange?.({ sitting: false, seatId: null });
  }

  private mountPhysics(physics: PhysicsWorld): void {
    this.detach();
    this.physics = physics;
    const world = physics.world;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.capsuleHalfHeight, PLAYER.capsuleRadius), this.body);
    // Ground probes (castRayDown) must never see the player's own capsule.
    physics.excludeFromRays(this.collider);
    const c = world.createCharacterController(0.01);
    c.setMaxSlopeClimbAngle((PLAYER.maxSlopeDeg * Math.PI) / 180);
    this.gait(c);
    this.controller = c;
  }

  detach(): void {
    // A disposed world has already freed its bodies and controllers.
    if (this.physics && !this.physics.disposed) {
      if (this.collider && this.physics.rayExcluded === this.collider) this.physics.excludeFromRays(null);
      if (this.controller) this.physics.world.removeCharacterController(this.controller);
      if (this.body) this.physics.world.removeRigidBody(this.body);
    }
    this.physics = null;
    this.body = null;
    this.collider = null;
    this.controller = null;
  }

  /** Does not step the physics world; the main loop does that after this call. */
  update(dt: number, input: MoveInput, look: { dx: number; dy: number }, enabled: boolean, speedScale = 1): void {
    const { body, collider, controller } = this;
    if (!body || !collider || !controller) return;

    // Handle seated and transition states
    if (this.sitPhase !== 'standing') {
      this.updateSeated(dt, input, look, enabled);
      return;
    }

    // Measured a little slimmer and higher, so that the ground and a wall one leans on do not count.
    if (this.rises && this.physics?.hasRoom({ x: this.foot.x, y: this.foot.y + 0.04, z: this.foot.z }, PLAYER.capsuleHalfHeight, PLAYER.capsuleRadius - 0.02)) {
      this.squat = this.rises = false;
      this.reach(PLAYER.capsuleHalfHeight);
    }
    this.low = smoothAngle(this.low, this.squat ? 1 : 0, dt, 0.3);

    let desiredX = 0;
    let desiredZ = 0;
    if (enabled) {
      const l = applyLook(this.yawRad, this.pitchRad, look.dx, look.dy);
      this.yawRad = l.yaw;
      this.pitchRad = l.pitch;
      this.camYaw = smoothAngle(this.camYaw, this.yawRad, dt, PLAYER.lookSmooth);
      this.camPitch = smoothAngle(this.camPitch, this.pitchRad, dt, PLAYER.lookSmooth);
      const v = desiredHorizontalVelocity(input, this.yawRad);
      const share = this.squat ? PLAYER.crouchSpeed / (input.run ? PLAYER.runSpeed : PLAYER.walkSpeed) : 1;
      desiredX = v.x * share * speedScale;
      desiredZ = v.z * share * speedScale;
    }

    if (enabled) {
      // In a jump there is nothing to push off from: one keeps going much as one was.
      const next = this.leaping ? approachVelocity({ x: this.vx, z: this.vz }, { x: desiredX, z: desiredZ }, dt, PLAYER.airTime, PLAYER.airTime)
        : approachVelocity({ x: this.vx, z: this.vz }, { x: desiredX, z: desiredZ }, dt);
      this.vx = next.x;
      this.vz = next.z;
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    if (!enabled) this.wish = 0;
    const was = this.vy;
    this.vy = integrateVertical(this.vy, this.grounded, dt);
    let wantY = this.vy * dt;
    if (this.wish > 0 && !this.leaping && (this.grounded || this.aloft < LATE)) this.leap(controller);
    this.wish = Math.max(0, this.wish - dt);
    if (this.leaping) {
      // Reckoned over the whole step, so that slow pictures jump as high as fast ones.
      const from = this.aloft === 0 ? JUMP_SPEED : was;
      this.vy = from + PLAYER.gravity * dt;
      wantY = ((from + this.vy) / 2) * dt;
    }
    controller.computeColliderMovement(collider, { x: (this.vx + this.pushed.x) * dt, y: wantY, z: (this.vz + this.pushed.z) * dt });
    this.pushed.x = this.pushed.z = 0;
    const m = controller.computedMovement();
    // Rapier also calls it ground when one brushes past something upright. Whoever falls has landed only where the fall was stopped (or the ground caught the feet).
    const caught = m.y - wantY > 0.1 * Math.abs(wantY) || m.y < wantY - 1e-4;
    this.grounded = controller.computedGrounded() && (wantY === 0 || caught);
    if (this.vy > 0 && m.y < wantY - 1e-4) this.vy = 0; // bumped a ceiling
    if (this.leaping) {
      this.lag += Math.max(0, m.y - Math.max(0, wantY));
      if (this.vy > 0) this.grounded = false;
    }
    if (this.grounded) {
      if (this.leaping) this.touchDown(controller);
      this.aloft = 0;
    } else this.aloft += dt;
    this.landed += dt;
    this.lag *= Math.exp(-dt / 0.06);

    this.foot.x += m.x;
    this.foot.y += m.y;
    this.foot.z += m.z;
    body.setNextKinematicTranslation({ x: this.foot.x, y: this.foot.y + this.middle, z: this.foot.z });

    if (this.foot.y < PLAYER.fallResetY) this.respawn();
    this.syncCamera();
  }

  private leap(controller: RAPIER.KinematicCharacterController): void {
    this.wish = 0;
    this.leaping = true;
    this.aloft = 0;
    this.grounded = false;
    // The ground would hold on to the feet, and any ledge at knee height would do for a step.
    controller.disableSnapToGround();
    controller.enableAutostep(PLAYER.airStep, 0.1, true);
    this.onJump?.();
  }

  private touchDown(controller: RAPIER.KinematicCharacterController): void {
    this.leaping = false;
    this.blow = Math.min(1.6, -this.vy / JUMP_SPEED);
    this.landed = 0;
    this.gait(controller);
  }

  /** How the feet take steps and slopes while walking. */
  private gait(controller: RAPIER.KinematicCharacterController): void {
    controller.enableAutostep(PLAYER.stepHeight, 0.2, true);
    controller.enableSnapToGround(0.3);
  }

  /** Makes the capsule as tall as this, with the feet where they are. */
  private reach(half: number): void {
    this.middle = half + PLAYER.capsuleRadius;
    this.collider?.setHalfHeight(half);
    const c = { x: this.foot.x, y: this.foot.y + this.middle, z: this.foot.z };
    this.body?.setTranslation(c, true);
    this.body?.setNextKinematicTranslation(c);
    // Otherwise it would reach into the ground until the next step of the world.
    this.physics?.world.propagateModifiedBodyPositionsToColliders();
  }

  /** Not squatting any more, at once: seats and jumps from place to place see to the room there. */
  private straighten(): void {
    if (this.squat) this.reach(PLAYER.capsuleHalfHeight);
    this.squat = this.rises = false;
    this.low = 0;
  }

  /** Whatever is left of a jump is over. */
  private settle(): void {
    if (this.leaping && this.controller) this.gait(this.controller);
    this.leaping = false;
    this.wish = this.aloft = this.lag = 0;
    this.landed = LAND_TIME;
  }

  private updateSeated(dt: number, input: MoveInput, look: { dx: number; dy: number }, enabled: boolean): void {
    const { seat } = this; const rides = this.sitting && seat?.ride;
    const movePressed = !rides && enabled && (input.forward !== 0 || input.right !== 0);
    if (rides && seat) {
      if (this.sitPhase === 'seated') seat.ride!(enabled ? input : { forward: 0, right: 0, run: false }, dt);
      // Eyes and feet go where the seat goes, and turn with it.
      this.toEye.set(seat.position.x, seat.position.y + (seat.eyeOffset ?? DEFAULT_SEAT_EYE_OFFSET), seat.position.z);
      const turned = shortestAngleDelta(this.rodeAt, seat.yaw);
      if (this.sitPhase === 'seated') { this.yawRad += turned; this.camYaw += turned; }
      this.rodeAt = seat.yaw;
      if (this.sitPhase === 'seated') this.foot.copy(seat.position);
    }

    if (this.sitPhase === 'sitting-down' && this.seat) {
      if (movePressed && this.transitionT > 0.25) {
        this.standUp();
        return;
      }
      // Some seats swing a little.
      this.toEye.set(this.seat.position.x, this.seat.position.y + (this.seat.eyeOffset ?? DEFAULT_SEAT_EYE_OFFSET), this.seat.position.z);
      this.transitionT = Math.min(1, this.transitionT + dt / SIT_TRANSITION_TIME);
      const u = smoothstep01(this.transitionT);
      this.camera.position.lerpVectors(this.fromEye, this.toEye, u);
      this.camYaw = this.fromYaw + (this.yawRad - this.fromYaw) * u;
      this.camPitch = this.fromPitch + (this.pitchRad - this.fromPitch) * u;
      this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
      if (this.transitionT >= 1) {
        this.sitPhase = 'seated';
      }
      return;
    }

    if (this.sitPhase === 'seated' && this.seat) {
      if (movePressed) {
        this.standUp();
        return;
      }
      if (enabled) {
        const l = applyLook(this.yawRad, this.pitchRad, look.dx, look.dy);
        const centerYaw = this.seat.yaw;
        const delta = shortestAngleDelta(centerYaw, l.yaw);
        const clampedDelta = Math.max(-SEATED_YAW_LIMIT, Math.min(SEATED_YAW_LIMIT, delta));
        this.yawRad = this.camYaw + shortestAngleDelta(this.camYaw, centerYaw + clampedDelta);
        this.pitchRad = Math.max(SEATED_PITCH_MIN, Math.min(SEATED_PITCH_MAX, l.pitch));
        this.camYaw = smoothAngle(this.camYaw, this.yawRad, dt, PLAYER.lookSmooth);
        this.camPitch = smoothAngle(this.camPitch, this.pitchRad, dt, PLAYER.lookSmooth);
      }
      this.camera.position.copy(this.toEye.set(this.seat.position.x, this.seat.position.y + (this.seat.eyeOffset ?? DEFAULT_SEAT_EYE_OFFSET), this.seat.position.z));
      this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
      return;
    }

    if (this.sitPhase === 'standing-up') {
      if (enabled) {
        const l = applyLook(this.yawRad, this.pitchRad, look.dx, look.dy);
        this.yawRad = l.yaw;
        this.pitchRad = l.pitch;
        this.camYaw = smoothAngle(this.camYaw, this.yawRad, dt, PLAYER.lookSmooth);
        this.camPitch = smoothAngle(this.camPitch, this.pitchRad, dt, PLAYER.lookSmooth);
      }
      this.transitionT = Math.min(1, this.transitionT + dt / STAND_TRANSITION_TIME);
      const u = smoothstep01(this.transitionT);
      this.camera.position.lerpVectors(this.fromEye, this.toEye, u);
      this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
      if (this.transitionT >= 1) {
        this.seat = null;
        this.sitPhase = 'standing';
        this.syncCamera();
      }
    }
  }

  /** Moves the feet to `position` facing `yaw` (default: unchanged), keeping the respawn point. Needs attach(). */
  teleport(position: THREE.Vector3, yaw = this.yawRad): void {
    if (!this.body) return;
    this.clearSit(true);
    this.placeAt(position, yaw);
    this.syncCamera();
  }

  private respawn(): void {
    this.clearSit(true);
    this.placeAt(this.spawn.position, this.spawn.yaw);
  }

  private placeAt(p: THREE.Vector3, yaw: number): void {
    this.foot.copy(p);
    this.yawRad = yaw;
    this.camYaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.grounded = false;
    this.settle();
    this.straighten();
    const c = { x: p.x, y: p.y + this.middle, z: p.z };
    this.body?.setTranslation(c, true);
    this.body?.setNextKinematicTranslation(c);
  }

  private syncCamera(): void {
    const dip = this.landed < LAND_TIME ? LAND_DIP * this.blow * Math.sin(Math.PI * Math.sqrt(this.landed / LAND_TIME)) : 0;
    this.camera.position.set(this.foot.x, this.foot.y + PLAYER.eyeHeight + (PLAYER.crouchEye - PLAYER.eyeHeight) * this.low - dip - this.lag, this.foot.z);
    this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
  }
}
