import type * as THREE from 'three';

/** Steps per second at walking and running pace (PLAYER.walkSpeed, runSpeed). */
const WALK = { speed: 1.5, rate: 1.85 };
const RUN = { speed: 3.5, rate: 2.75 };
/** Below this horizontal speed (m/s) the player is standing. */
const MIN_SPEED = 0.3;
/** Above this the position jumped: a teleport, not a walk. */
const MAX_SPEED = 12;
/** Airborne at least this long before touching down counts as a landing. */
const MIN_AIR = 0.3;
/** Seconds of smoothing on the measured speed, so an uneven frame never reads as stopping. */
const SMOOTHING = 0.12;

/** Decides when a footstep falls from how the feet move. */
export class Footsteps {
  private readonly last = { x: 0, z: 0, has: false };
  private phase = 0.5;
  private air = 0;
  private speed = 0;

  /** `weight`: 1 for a walking step, more when running or landing. */
  constructor(private readonly onStep: (weight: number) => void) {}

  update(dt: number, feet: THREE.Vector3Like, grounded: boolean): void {
    if (dt <= 0) return;
    const raw = this.last.has ? Math.hypot(feet.x - this.last.x, feet.z - this.last.z) / dt : 0;
    this.last.x = feet.x;
    this.last.z = feet.z;
    this.last.has = true;
    if (raw > MAX_SPEED) { this.speed = 0; this.air = 0; this.phase = 0.5; return; }
    this.speed += (raw - this.speed) * (1 - Math.exp(-dt / SMOOTHING));
    if (!grounded) { this.air += dt; return; }
    if (this.air >= MIN_AIR) { this.onStep(1.5); this.phase = 0; }
    this.air = 0;
    // Standing: the next step comes half a stride after setting off.
    if (this.speed < MIN_SPEED) { this.phase = 0.5; return; }
    const u = Math.min(1, Math.max(0, (this.speed - WALK.speed) / (RUN.speed - WALK.speed)));
    this.phase += dt * (WALK.rate + (RUN.rate - WALK.rate) * u) * Math.min(1, this.speed / WALK.speed + 0.25);
    if (this.phase >= 1) { this.phase -= 1; this.onStep(1 + 0.35 * u); }
  }
}
