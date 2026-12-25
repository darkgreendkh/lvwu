import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PLAYER } from '../config';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import {
  applyLook,
  approachVelocity,
  desiredHorizontalVelocity,
  integrateVertical,
  smoothAngle,
  type MoveInput,
} from './movement';
import { down, into, outOf, over, type Place, type Posture } from './Posture';
import { placeOf, type SeatSpec } from './Seat';

export interface SpawnPoint { position: THREE.Vector3; yaw: number }

/** Leaving the ground, m/s, and how long one is off it. */
const LEAP = Math.sqrt(-2 * PLAYER.gravity * PLAYER.jumpHeight);
/** Seconds for sitting down, for getting from one way of resting to the next, and how much faster one gets up. */
const DOWN_TIME = 1.15; const NEXT_TIME = 1.6; const UP_FASTER = 1.2;
/** Walking those few steps, m/s. */
const STEPS_SPEED = 2.0;
const SEATED_YAW_LIMIT = (110 * Math.PI) / 180;
const SEATED_PITCH_MIN = (-45 * Math.PI) / 180;
const SEATED_PITCH_MAX = (75 * Math.PI) / 180;
export interface SitEvent {
  sitting: boolean;
  seatId: string | null;
}

const UP = { x: 0, y: 1, z: 0 };

const eye0 = new THREE.Vector3(); const eye1 = new THREE.Vector3();
const long = (way: readonly THREE.Vector3[]): number => way.reduce((sum, p, i) => (i ? sum + p.distanceTo(way[i - 1]) : 0), 0);
const approach = (v: number, dt: number): number => (v < 1e-3 ? 0 : v * Math.exp(-dt / 0.15));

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
  /** Distance from the capsule centre to the feet. */
  private middle = PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius;
  /** Squatting as asked for, and how far down one is by now, 0..1. */
  private squat = false; private low = 0; private rises = false;
  /** Seconds since the knees bent for a jump; null: none. How fast one leaves the ground. */
  private leap: number | null = null; private speed = 0; private landed = 9;
  private drop = 0; private climbs = false;
  /** Whether the feet are on a flight of stairs. */
  stairs: () => boolean = () => false;
  private readonly foot = new THREE.Vector3();
  private spawn: SpawnPoint = { position: new THREE.Vector3(), yaw: 0 };

  // Sitting state
  private seat: SeatSpec | null = null;
  private sitPhase: 'standing' | 'coming' | 'lowering' | 'seated' | 'rising' | 'leaving' = 'standing';
  private place: Place | null = null;
  /** How far one has got: 0 on one's feet before the seat, 1 resting the first way, 2 the second. */
  private stage = 0;
  /** The way to walk there or away, and how much of it is behind one, metres. */
  private readonly way: THREE.Vector3[] = []; private gone = 0; private far = 0;
  private fromYaw = 0; private fromPitch = 0; private turned = 0;
  /** Which way a seat that moves was facing a moment ago. */
  private rodeAt = 0;
  /** Keys that were down when one sat do not get one up again. */
  private keysHeld = false;
  /** Seen from behind: sitting leaves the look alone. */
  outside = false;

  /** Hook for sound and HUD. */
  onSitChange?: (e: SitEvent) => void;
  /** The moment one's weight comes down on a seat. */
  onDown?: (seatId: string) => void;

  private physics: PhysicsWorld | null = null;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    camera.rotation.order = 'YXZ';
  }

  get position(): THREE.Vector3 { return this.foot; }
  /** True while standing on something (from the last update). */
  get onGround(): boolean { return this.grounded && this.hop === 0; }
  /** How high above that place the soles are, in a jump. */
  get hop(): number { if (this.leap === null) return 0; const t = this.leap - PLAYER.jumpDip; return t <= 0 ? 0 : Math.max(0, this.speed * t + PLAYER.gravity * t * t / 2); }
  get crouching(): boolean { return this.squat; }
  /** 0 upright .. 1 squatting; a little when knees bend for a jump. */
  get bend(): number { return Math.max(this.low, this.dip); }
  /** Getting ready to jump (up to 1), or taking the weight of coming down (as far as -1). */
  get brace(): number { return this.leap !== null && this.leap < PLAYER.jumpDip ? this.leap / PLAYER.jumpDip : this.landed < 0.3 ? -Math.sin(Math.PI * this.landed / 0.3) : 0; }
  private get dip(): number { return this.leap !== null && this.leap < PLAYER.jumpDip ? 0.2 * Math.sin(Math.PI / 2 * this.leap / PLAYER.jumpDip) : this.landed < 0.3 ? 0.14 * Math.sin(Math.PI * this.landed / 0.3) : 0; }
  /** Eyes above the ground; a jump comes on top. */
  get eyeHeight(): number { return THREE.MathUtils.lerp(PLAYER.eyeHeight, PLAYER.crouchEye, this.low) - this.drop - this.dip * 0.35; }

  /** Down on one's heels, or up again; tells which it is to be. Under something low one stays down until there is room. */
  crouch(): boolean {
    if (this.sitPhase !== 'standing' || this.leap !== null) return this.squat;
    if (this.squat && !this.rises) { this.rises = true; this.rise(); return false; }
    this.rises = false; if (!this.squat) { this.squat = true; this.reach(PLAYER.crouchHalfHeight); } return true;
  }
  /** Whether there is room to stand up here. */
  get headroom(): boolean { const { x, y, z } = this.foot; return !this.physics || this.physics.castBall({ x, y: y + 0.55, z }, UP, 0.2, 0.96) > 0.95; }
  private rise(): void { if (this.headroom) { this.squat = this.rises = false; this.reach(PLAYER.capsuleHalfHeight); } }
  private reach(half: number): void { this.middle = half + PLAYER.capsuleRadius; this.collider?.setHalfHeight(half); const { x, y, z } = this.foot; this.body?.setTranslation({ x, y: y + this.middle, z }, true); this.body?.setNextKinematicTranslation({ x, y: y + this.middle, z }); }

  /** Both feet off the ground; whoever squats only stands up. The capsule stays below, so a jump gets nobody onto a table or over a rail. False where it cannot be. */
  jump(): boolean {
    if (this.sitPhase !== 'standing' || this.leap !== null || !this.grounded || !this.physics) return false;
    if (this.squat) { if (!this.headroom) return false; this.rises = true; this.rise(); return true; }
    const { x, y, z } = this.foot; const free = this.physics.castBall({ x, y: y + 1.42, z }, UP, 0.2, PLAYER.jumpHeight + 0.06) - 0.06; if (free < 0.05) return false;
    this.speed = LEAP * Math.sqrt(Math.min(1, free / PLAYER.jumpHeight)); this.leap = 0; return true;
  }

  get yaw(): number { return this.yawRad; }
  get pitch(): number { return this.pitchRad; }
  get sitting(): boolean { return this.sitPhase === 'coming' || this.sitPhase === 'lowering' || this.sitPhase === 'seated'; }
  /** Settled there, with nothing left to do but look. */
  get settled(): boolean { return this.sitPhase === 'seated'; }
  /** On one's feet and free to go. */
  get afoot(): boolean { return this.sitPhase === 'standing'; }
  get currentSeat(): SeatSpec | null { return this.sitting ? this.seat : null; }
  get currentSeatId(): string | null { return this.seat && this.sitting ? this.seat.id : null; }
  /** How one rests right now: `u` of the way from one posture (null: standing) to the next. */
  get rest(): { seat: SeatSpec; from: Posture | null; to: Posture; u: number } | null {
    const { seat, place, stage } = this; if (!seat || !place || stage <= 0) return null; const i = Math.min(place.rests.length, Math.ceil(stage)) - 1; return { seat, from: i ? place.rests[i - 1] : null, to: place.rests[i], u: stage - i };
  }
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

  /** Walks up to `seat` and settles on it. The walking keys get one up again. */
  sit(seat: SeatSpec): void {
    if (!this.afoot) return;
    if (this.squat) { this.squat = this.rises = false; this.reach(PLAYER.capsuleHalfHeight); } this.leap = null; this.landed = 9; this.vx = this.vz = this.vy = 0;
    this.seat = seat; this.stage = 0; this.gone = 0; const from = into(seat, this.foot, new THREE.Vector3()); this.place = placeOf(seat, from); const { stand } = this.place;
    this.way.length = 0; this.way.push(this.foot.clone());
    // Round the thing, not through it.
    const [w, d] = seat.half ?? [0, 0]; if (w && Math.abs(from.x) < w + 0.25 && from.z > d - 0.1 && stand.z < 0) { const x = (from.x < 0 ? -1 : 1) * (w + 0.3); this.way.push(outOf(seat, new THREE.Vector3(x, from.y, from.z), new THREE.Vector3()), outOf(seat, new THREE.Vector3(x, stand.y, stand.z), new THREE.Vector3())); }
    this.way.push(outOf(seat, stand, new THREE.Vector3())); this.far = long(this.way); this.sitPhase = 'coming'; this.turned = 0;
    this.fromYaw = this.camYaw; this.fromPitch = this.camPitch; this.rodeAt = seat.yaw; this.keysHeld = true;
    this.onSitChange?.({ sitting: true, seatId: seat.id });
  }

  /** Gets up, and steps to where the seat lets one go. */
  standUp(): void {
    if (!this.sitting || !this.seat) return;
    this.sitPhase = 'rising';
    this.onSitChange?.({ sitting: false, seatId: null });
  }

  private clearSit(notify: boolean): void {
    const was = this.sitting;
    this.seat = null; this.place = null; this.stage = 0;
    this.sitPhase = 'standing';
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
    c.enableAutostep(PLAYER.stepHeight, 0.2, true);
    c.setMaxSlopeClimbAngle((PLAYER.maxSlopeDeg * Math.PI) / 180);
    c.enableSnapToGround(0.3);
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

    const onStairs = this.grounded && this.stairs(); this.drop += ((onStairs ? PLAYER.stairDrop : 0) - this.drop) * (1 - Math.exp(-dt / 0.35));
    if (this.rises) this.rise(); this.low += ((this.squat ? 1 : 0) - this.low) * (1 - Math.exp(-dt / 0.11)); if (Math.abs(this.low - (this.squat ? 1 : 0)) < 1e-3) this.low = this.squat ? 1 : 0;
    this.landed += dt; if (this.leap !== null) { this.leap += dt; if (this.leap > PLAYER.jumpDip && this.hop === 0) { this.leap = null; this.landed = 0; } }

    let desiredX = 0;
    let desiredZ = 0;
    if (enabled) {
      const l = applyLook(this.yawRad, this.pitchRad, look.dx, look.dy);
      this.yawRad = l.yaw;
      this.pitchRad = l.pitch;
      this.camYaw = smoothAngle(this.camYaw, this.yawRad, dt, PLAYER.lookSmooth);
      this.camPitch = smoothAngle(this.camPitch, this.pitchRad, dt, PLAYER.lookSmooth);
      const v = desiredHorizontalVelocity(input, this.yawRad);
      const most = this.squat ? PLAYER.crouchSpeed : // Going up, the slope under the treads takes a quarter of it.
        onStairs ? PLAYER.stairSpeed * (this.climbs ? 1.35 : 1) : Infinity; const fast = Math.hypot(v.x, v.z); const share = speedScale * (fast > most ? most / fast : 1);
      desiredX = v.x * share;
      desiredZ = v.z * share;
    }

    if (enabled) {
      const next = approachVelocity({ x: this.vx, z: this.vz }, { x: desiredX, z: desiredZ }, dt);
      this.vx = next.x;
      this.vz = next.z;
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    this.vy = integrateVertical(this.vy, this.grounded, dt);

    const wantY = this.vy * dt;
    controller.computeColliderMovement(collider, { x: (this.vx + this.pushed.x) * dt, y: wantY, z: (this.vz + this.pushed.z) * dt });
    this.pushed.x = this.pushed.z = 0;
    const m = controller.computedMovement();
    this.grounded = controller.computedGrounded();
    if (this.vy > 0 && m.y < wantY - 1e-4) this.vy = 0; // bumped a ceiling

    this.climbs = m.y > 1e-4; this.foot.x += m.x;
    this.foot.y += m.y;
    this.foot.z += m.z;
    body.setNextKinematicTranslation({ x: this.foot.x, y: this.foot.y + this.middle, z: this.foot.z });

    if (this.foot.y < PLAYER.fallResetY) this.respawn();
    this.syncCamera();
  }

  /** On the way to a seat, on it, and off it again. */
  private updateSeated(dt: number, input: MoveInput, look: { dx: number; dy: number }, enabled: boolean): void {
    const seat = this.seat!; const { rests, stand } = this.place!; const last = rests.length; const moves = enabled && (input.forward !== 0 || input.right !== 0); if (!moves) this.keysHeld = false;
    this.low = approach(this.low, dt); this.drop = approach(this.drop, dt); this.landed += dt;
    if (seat.ride && this.sitting) { if (this.sitPhase === 'seated') seat.ride(enabled ? input : { forward: 0, right: 0, run: false }, dt); }
    else if (moves && !this.keysHeld && (this.sitPhase === 'lowering' || this.sitPhase === 'seated')) this.standUp();
    // The look: with the seat while one settles, then free within what a neck can do. From behind it is always free.
    const settling = this.sitPhase === 'coming' || this.sitPhase === 'lowering';
    if (this.outside || !settling) {
      if (enabled) {
        const l = applyLook(this.yawRad, this.pitchRad, look.dx, look.dy); this.yawRad = l.yaw; this.pitchRad = l.pitch;
        if (!this.outside && this.sitPhase === 'seated') { const off = shortestAngleDelta(seat.yaw, l.yaw); this.yawRad = this.camYaw + shortestAngleDelta(this.camYaw, seat.yaw + THREE.MathUtils.clamp(off, -SEATED_YAW_LIMIT, SEATED_YAW_LIMIT)); this.pitchRad = THREE.MathUtils.clamp(l.pitch, Math.min(SEATED_PITCH_MIN, (seat.pitch ?? 0) - 0.15), SEATED_PITCH_MAX); }
        this.camYaw = smoothAngle(this.camYaw, this.yawRad, dt, PLAYER.lookSmooth); this.camPitch = smoothAngle(this.camPitch, this.pitchRad, dt, PLAYER.lookSmooth);
      }
    } else {
      this.turned = Math.min(1, this.turned + dt / (this.far / STEPS_SPEED + DOWN_TIME * 0.8)); const u = smoothstep01(this.turned); this.camYaw = this.yawRad = this.fromYaw + shortestAngleDelta(this.fromYaw, seat.yaw) * u; this.camPitch = this.pitchRad = this.fromPitch + ((seat.pitch ?? 0) - this.fromPitch) * u;
    }
    const turned = shortestAngleDelta(this.rodeAt, seat.yaw); if (this.sitPhase === 'seated' && turned) { this.yawRad += turned; this.camYaw += turned; } this.rodeAt = seat.yaw;

    if (this.sitPhase === 'coming') { this.gone += this.pace(dt); if (this.gone >= this.far) this.sitPhase = 'lowering'; this.along(); } else if (this.sitPhase === 'leaving') { this.gone += this.pace(dt); this.along(); }
    if (this.sitPhase === 'lowering') { const was = this.stage; this.stage = Math.min(last, this.stage + dt / (this.stage < 1 ? DOWN_TIME : NEXT_TIME)); if (was < 0.8 && this.stage >= 0.8) this.onDown?.(seat.id); if (this.stage >= last) this.sitPhase = 'seated'; }
    if (this.sitPhase === 'rising') {
      this.stage = Math.max(0, this.stage - dt * UP_FASTER / (this.stage <= 1 ? DOWN_TIME : NEXT_TIME));
      if (this.stage === 0) { this.way.length = 0; this.way.push(this.gone < this.far ? this.foot.clone() : outOf(seat, stand, new THREE.Vector3()), seat.standPosition.clone()); this.far = long(this.way); this.gone = 0; this.sitPhase = 'leaving'; }
    } else if (seat.ride && this.sitPhase === 'seated') this.foot.copy(seat.position);

    this.camera.position.set(this.foot.x, this.foot.y + this.eyeHeight, this.foot.z); const r = this.rest;
    if (r) { outOf(r.seat, r.to.eye, eye1); if (r.from) outOf(r.seat, r.from.eye, eye0); else eye0.copy(this.camera.position); const o = over(r.u); this.camera.position.set(eye0.x + (eye1.x - eye0.x) * o, eye0.y + (eye1.y - eye0.y) * down(r.u), eye0.z + (eye1.z - eye0.z) * o); }
    this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
    if (this.sitPhase === 'leaving' && this.gone >= this.far) { const pitch = this.pitchRad; this.clearSit(false); this.placeAt(this.foot.copy(seat.standPosition), this.yawRad); this.pitchRad = this.camPitch = pitch; this.syncCamera(); }
  }

  /** How far the few steps to a seat take one now: easing in and out. */
  private pace(dt: number): number { return dt * STEPS_SPEED * Math.min(1, 0.35 + this.gone * 4, 0.3 + (this.far - this.gone) * 4); }
  /** Puts the feet that far along the way. */
  private along(): void {
    let left = Math.min(this.gone, this.far); const { way } = this; for (let i = 1; i < way.length; i++) { const d = way[i].distanceTo(way[i - 1]); if (left <= d || i === way.length - 1) { this.foot.lerpVectors(way[i - 1], way[i], d > 1e-6 ? Math.min(1, left / d) : 1); return; } left -= d; }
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

  /** On one's feet at once. */
  private upright(): void { this.squat = this.rises = false; this.low = this.drop = 0; this.leap = null; this.landed = 9; if (this.middle !== PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius) this.reach(PLAYER.capsuleHalfHeight); }

  private placeAt(p: THREE.Vector3, yaw: number): void {
    this.upright();
    this.foot.copy(p);
    this.yawRad = yaw;
    this.camYaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.grounded = false;
    const c = { x: p.x, y: p.y + this.middle, z: p.z };
    this.body?.setTranslation(c, true);
    this.body?.setNextKinematicTranslation(c);
  }

  private syncCamera(): void {
    this.camera.position.set(this.foot.x, this.foot.y + this.eyeHeight + this.hop, this.foot.z);
    this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
  }
}
