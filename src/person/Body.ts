import * as THREE from 'three';
import type { Clips } from './Clips';
import { Face } from './Face';
import { Gait, plant, wrap, type Ground, type Stride } from './Gait';
import { reach } from './ik';
import { ARMS, CHEST, Figure, HAND, HANDS, HEAD, HIPS, LEG, Pose, SIDES, TOLD_JOINT, TOLD_ON, framed, joint, type Build } from './rig';
import { down, outOf, over, type Posture, type Rests } from '../player/Posture';
import { Life } from './Life';
import { BRACING, COIL, FALL, HANGING, LANDING, LEAP, RESTING, SQUAT, WAVE, limb, stroll } from './stances';

type V3 = THREE.Vector3; type Q = THREE.Quaternion;
const { clamp, lerp, smoothstep } = THREE.MathUtils; const RAD = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0); const Z = new THREE.Vector3(0, 0, 1);

/** What the walker is doing. */
export interface Doing {
  /** The ground under its middle, and how fast it goes over it (m/s). */
  at: V3; velocity: V3;
  /** Where it looks: radians left of -z, and up. */
  look: number; pitch: number;
  /** Whether it stands on something, and how fast it rises. */
  grounded: boolean; rise: number;
  /** 0 upright .. 1 squatting; how high the eyes are to be above the ground. */
  crouch: number; eyes: number;
  /** Bending the knees for a jump, up to 1; or taking the weight of coming down, as far as -1. */
  brace?: number;
  /** 0..1: seen through these eyes. Then the body stays under them; else it is where it walks. */
  own: number;
  /** Seen from behind it turns to where it goes, and stands as it stopped. */
  free?: boolean;
  /** On a flight of stairs. */
  stairs?: boolean;
  /** Sitting, lying, leaning: `u` of the way from one posture (null: standing) to the next, on a seat there. */
  rest?: Resting | null;
  /** Leaning forward with what the hands do, radians. */
  swing?: number;
}

export interface Resting { seat: { position: V3; yaw: number }; from: Posture | null; to: Posture; u: number }

/** Where a hand is to be. */
export interface Grasp { share: number; readonly at: V3; readonly turn: Q; readonly fingers: Float64Array; /** How far the elbow stands off the side: 0 it hangs, 1 it is lifted. */ out: number }
/** What the trunk does for the hands: turned to the left, tipped forward, the head bowed (radians). */
export interface Bow { turn: number; tip: number; nod: number; /** The weight sinks into the knees, metres. */ low: number }

/** How far along the thighs the hands of whoever rests lie, left and right. */
const LAPS: Partial<Record<Rests, readonly [number, number]>> = { chair: [0.60, 0.80], sofa: [0, 0.58], side: [0.72, 0.62], squat: [0.97, 0] };
const LYING = [15, 19, 23, 28, 3, 12].map((a) => a * RAD);
/** How far shoulders come down when the arms hang, degrees; the clothes are cut for that (blender/clothes.py). */
const SLOPE = 8;
/** How a look to the side, down and up is shared by hips, belly, waist, chest, neck and head. */
const ASIDE = [0, 0.08, 0.20, 0.38, 0.55, 0.74, 1]; const DOWN = [0, 0, 0.02, 0.05, 0.30, 0.54, 0.86]; const UPWARD = [0, 0, 0.03, 0.08, 0.35, 0.60, 0.95];
/** How far the trunk is turned before the feet follow, and how far aside of the look the hips turn when going sideways. */
/** The recording of someone standing: how long it is, and when all weight is on one leg; how neck and head are held in between. */
const STAND = 9.5; const REST = [1.25, 3.6, 5.9, 8.1]; const EVEN = [-15, -8, 0].map((a) => new THREE.Quaternion().setFromAxisAngle(X, a * RAD));
const TWIST = 50 * RAD; const SLANT = 48 * RAD;
/** Half the width and depth of the clothes round the hips, with half a hand's thickness. */
const GIRTH = [0.205, 0.150] as const;
/** What of an arm is kept out of them. */
const CLEARS = SIDES.map((s) => [`hand${s}`, `index1${s}`, `middle2${s}`, `little1${s}`].map(joint));
const smooth = (v: number, to: number, time: number, dt: number): number => v + (to - v) * (1 - Math.exp(-dt / time));

/** Works out how somebody's body lies in the world at every moment. */
export class Body {
  readonly figure: Figure; readonly gait: Gait; readonly features: Face; readonly life = new Life();
  /** Something thick round the neck. */
  scarf = false;
  readonly pose = new Pose();
  /** Which way the hips face, and how fast that changes. */
  heading = 0; spin = 0;
  /** The middle of the body on the ground. */
  readonly root = new THREE.Vector3();
  /** Between the eyes, as the body has them; and how far looking up or down has moved them. */
  readonly eyes = new THREE.Vector3(); readonly peek = new THREE.Vector3();
  readonly hands: readonly [Grasp, Grasp] = [0, 1].map(() => ({ share: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: new Float64Array(HAND), out: 0.5 })) as unknown as [Grasp, Grasp];
  /** Asked for by whatever the hands are at, afresh in every frame; the trunk follows a little later. */
  readonly bow: Bow = { turn: 0, tip: 0, nod: 0, low: 0 }; private readonly bowed: Bow = { turn: 0, tip: 0, nod: 0, low: 0 };
  /** How far the shoulders are held out ahead of the chest, for arms whose shoulders nobody sees. */
  readonly shrug = new THREE.Vector3();
  /** Called when trunk and legs are laid out and the arms are not: says where the hands go. */
  onArms?: () => void;
  private readonly walk = new Pose(); private readonly other = new Pose();
  /** How far the eyes are ahead of the middle of the body, in every way of going. */
  private readonly before: Record<string, number> = {}; private far = 0;
  private idle = 0; private sway = 0; private wait = 4; private turning = false; private askew = 0; private backward = false; private lean = 0; private air = 0; private dip = 0; private dipping = 0; private sunk = 0; private fell = 0;
  private readonly speed = new THREE.Vector3(); private started = false;
  /** How hard the body is pushed ahead, and how fast it turned a moment ago. */
  private pushed = 0; private spun = 0;
  private readonly stride: Stride;

  constructor(readonly build: Build, readonly clips: Clips, ground: Ground) {
    this.figure = new Figure(build); this.features = new Face(this.figure); this.gait = new Gait(build, clips, ground);
    this.stride = { dt: 0, root: this.root, velocity: new THREE.Vector3(), heading: 0, spin: 0, wide: build.wide * 0.92, out: 8 * RAD, heels: [0, 0] };
    for (const name of ['stand', 'walk', 'run', 'back', 'crouch'] as const) { let sum = 0; for (let i = 0; i < 8; i++) { clips.sample(name, i / 8, this.pose); if (name === 'stand') this.quiet(); this.trunk(0, 0); sum -= this.eyes.z / 8; } this.before[name] = sum; }
    this.pose.copy(SQUAT); this.trunk(0, 0); this.before.squat = -this.eyes.z;
  }

  /** Stands there, at once. */
  reset(d: Doing): void {
    this.heading = d.look; this.spin = 0; this.turning = false; this.root.copy(d.at); this.air = 0; this.dip = 0; this.dipping = 0; this.sunk = 0; this.lean = 0; this.speed.set(0, 0, 0); this.gait.airborne = !d.grounded; this.gait.crouch = d.crouch; this.high = d.eyes; this.started = true; this.sway = 0; this.wait = 4; this.life.reset(); this.pushed = 0; this.spun = 0;
    this.compose(0, d); this.under(d); Object.assign(this.stride, { dt: 0, heading: this.heading, spin: 0 }); this.gait.reset(this.stride);
  }

  update(dt: number, d: Doing): void {
    if (!this.started || Math.hypot(d.at.x - this.root.x, d.at.z - this.root.z) > 1.5 || Math.abs(d.at.y - this.root.y) > 1.5) this.reset(d);
    const { gait, stride, build } = this; const speed = Math.hypot(d.velocity.x, d.velocity.z);
    this.recline(d); this.face(dt, d, speed); gait.crouch = d.crouch; this.high = d.eyes; gait.stairs = !!d.stairs; if (!d.grounded) this.fell = d.rise; gait.advance(dt, d.velocity, this.backward);
    // Leaning into speeding up, back when slowing down.
    const a = dt > 0 ? ((d.velocity.x - this.speed.x) * -Math.sin(this.heading) + (d.velocity.z - this.speed.z) * -Math.cos(this.heading)) / dt : 0; this.speed.copy(d.velocity); this.pushed = smooth(this.pushed, clamp(a, -14, 14), 0.05, dt); this.lean = smooth(this.lean, (clamp(a * 0.45, -4, 4) + 7 * Math.max(0, gait.climb)) * RAD, 0.09, dt);
    if (d.grounded === gait.airborne) { if (d.grounded) this.dipping -= clamp(-this.fell * 0.16, 0, 0.9); this.settleOn(d); }
    this.air = smooth(this.air, d.grounded ? 0 : 1, d.grounded ? 0.08 : 0.06, dt);
    // Knees give way when one lands, and straighten again.
    for (let left = Math.min(dt, 0.1); left > 1e-6;) { const h = Math.min(left, 1 / 120); this.dipping += (-this.dip * 190 - this.dipping * 21) * h; this.dip += this.dipping * h; left -= h; }

    this.resting = d.rest ?? null; this.compose(dt, d); this.under(d, dt); let aside = wrap(d.look - this.heading); if (d.free || d.rest) aside = clamp(aside, -75 * RAD, 75 * RAD) * (1 - smoothstep(Math.abs(aside), 110 * RAD, 155 * RAD)); aside *= 1 - this.lie; this.trunk(aside, 0); bob.set(0, 0, 0); if (d.swing) { bob.copy(this.eyes); this.lean += d.swing; this.trunk(aside, 0); bob.subVectors(this.eyes, bob); }

    stride.dt = dt; stride.velocity.copy(d.velocity); stride.heading = d.rest ? this.stood : this.heading; stride.spin = this.spin; stride.wide = build.wide * lerp(0.92, 1.35, d.crouch);
    this.trunk(aside, d.pitch * (1 - this.lie)); this.peek.add(bob); if (d.swing) this.lean -= d.swing; if (gait.airborne) this.float(dt); if (this.rested < 1) { if (d.rest && !gait.moving && gait.feet.every((f) => f.down)) this.planted(); else gait.place(stride); } this.limbs(d); this.legs(dt); this.onArms?.(); this.arms(); this.figure.share(); this.features.update(dt, this.scarf);
  }

  /** Puts the body where its eyes are above the walker, seen from inside; else over the walker's own place. */
  private under(d: Doing, dt = Infinity): void {
    const { gait, before } = this; let go = 0; for (const name of ['walk', 'run', 'back', 'crouch'] as const) go += gait.share(name) * before[name]; this.far = smooth(this.far, lerp(lerp(before.stand, before.squat, d.crouch), go, gait.going), 0.22, dt); const far = this.far * d.own * (1 - this.rested); this.root.set(d.at.x + Math.sin(this.heading) * far, d.at.y, d.at.z + Math.cos(this.heading) * far);
  }

  private settleOn(d: Doing): void { this.stride.velocity.copy(d.velocity); this.stride.heading = this.heading; this.root.y = d.at.y; this.gait.fly(!d.grounded, this.stride); }

  /** Feet where they last came down, whatever sitting down has done with them since. */
  private planted(): void { const { gait, build } = this; for (const k of [0, 1] as const) { const f = gait.feet[k]; f.pitch = 0; f.toes = plant(build, k, f.print, 0, f.ankle, f.turn); f.yaw = f.print.yaw; f.rise = f.print.rise; f.tip = f.print.tip; f.slip = 0; } }

  /** Which way the hips face. */
  private face(dt: number, d: Doing, speed: number): void {
    const before = this.heading; const { gait } = this; const { rest } = d;
    if (rest) { const to = rest.seat.yaw + rest.to.yaw; const from = rest.from ? rest.seat.yaw + rest.from.yaw : this.stood; this.heading = wrap(from + wrap(to - from) * (rest.from ? over(rest.u) : smoothstep(rest.u, 0, 0.66))); this.spin = 0; this.turning = false; return; } this.stood = this.heading;
    if (speed > 0.3 && (gait.moving || speed > 0.6)) {
      const travel = Math.atan2(-d.velocity.x, -d.velocity.z); let to = travel; this.backward = false; this.turning = false; this.askew = 0;
      if (!d.free) { const off = wrap(travel - d.look); this.backward = Math.abs(off) > (this.wasBackward ? 95 : 105) * RAD; to = d.look + SLANT * Math.sin(this.backward ? wrap(off - Math.PI) : off); }
      this.wasBackward = this.backward; this.heading += clamp(wrap(to - this.heading) * (1 - Math.exp(-dt / 0.12)), -8 * dt, 8 * dt);
    } else if (!d.free) {
      const off = wrap(d.look - this.heading); this.askew = Math.abs(off) > 18 * RAD ? this.askew + dt : 0; if (Math.abs(off) > TWIST || this.askew > 1.6) this.turning = true;
      if (this.turning) { this.heading += clamp(off * (1 - Math.exp(-dt / 0.15)), -6 * dt, 6 * dt); if (Math.abs(off) < 2.5 * RAD) this.turning = false; }
    }
    this.heading = wrap(this.heading); this.spin = dt > 0 ? smooth(this.spin, wrap(this.heading - before) / dt, 0.06, dt) : 0;
  }
  private wasBackward = false; private stood = 0;

  /** How far one has left one's feet; whoever gets up finds them where they will stand. */
  private recline(d: Doing): void {
    const { rest } = d; const was = this.rested; this.rested = rest ? (rest.from ? 1 : rest.u) : 0; this.lie = rest ? lerp(rest.from?.lie ?? 0, rest.to.lie, over(rest.u)) : 0;
    if (was === 1 && this.rested < 1) { this.stood = !rest ? this.heading : d.free ? wrap(rest.seat.yaw + rest.to.yaw) : d.look; this.root.copy(d.at); Object.assign(this.stride, { heading: this.stood, spin: 0 }); this.gait.reset(this.stride); }
  }
  /** Something done with the arms for a moment: raise a hand and wave it, or stretch. */
  play(what: 'wave' | 'stretch'): void { this.gesture = what; this.since = 0; this.ending = false; }
  /** Lets go of it. */
  stop(): void { this.ending = true; }
  get busy(): boolean { return this.gesture !== null; }
  private gesture: 'wave' | 'stretch' | null = null; private since = 0; private ending = false; private much = 0;
  private gesturing(dt: number, d: Doing): void {
    const { gesture, clips, pose, other, build } = this; if (!gesture) return; this.since += dt; const name = `stretch-${build.who}`; const long = gesture === 'wave' ? 2.3 : clips.info(name).seconds; if (this.since > long - 0.45) this.ending = true;
    this.much = smooth(this.much, this.ending ? 0 : 1.02, this.ending ? 0.13 : gesture === 'wave' ? 0.12 : 0.22, dt); if (this.ending && this.much < 0.004) { this.gesture = null; this.much = 0; return; } const much = Math.min(1, this.much);
    if (gesture === 'wave') { // The hand leads and the forearm follows; the first swing is the widest. The head tilts, the weight goes along.
      const at = this.since * 2 * Math.PI * 1.45; const wide = lerp(1, 0.62, smoothstep(this.since, 0.7, 2.2)); const swing = (a: number): number => 0.5 - 0.5 * wide * Math.cos(at - a); const [out, into] = WAVE[d.own > 0.5 ? 1 : 0]; other.copy(out).mix(into, swing(0.5)); q1.copy(out.turn[14]).slerp(into.turn[14], swing(-0.2)); other.turn[14].copy(q1); this.arm(other, 1, much, true);
      const seen = 1 - 0.8 * d.own; pose.turn[6].multiply(q0.setFromAxisAngle(Z, 5 * RAD * much * seen)); pose.turn[2].multiply(q0.setFromAxisAngle(Z, (-2.5 + 1.4 * Math.cos(at - 0.7)) * RAD * much * seen)); pose.turn[3].multiply(q0.setFromAxisAngle(Y, 5 * RAD * much * seen)); return; }
    clips.sample(name, Math.min(1, this.since / long), other); this.arm(other, 0, much); this.arm(other, 1, much);
    // Seen from outside back and neck stretch too; through one's own eyes the picture stays still.
    const all = much * (1 - d.own) * (1 - this.rested); if (all > 0) for (let i = 0; i < 7; i++) pose.turn[i].slerp(other.turn[i], all);
  }
  /** Takes one arm, the fingers too, from another pose. */
  private arm(from: Pose, k: 0 | 1, share: number, fingers = false): void { const { pose } = this; const o = k ? 11 : 7; for (let i = o; i < o + 4; i++) pose.turn[i].slerp(from.turn[i], share); if (fingers) for (let i = k * HAND; i < (k + 1) * HAND; i++) pose.hands[i] = lerp(pose.hands[i], from.hands[i], share); }

  /** Winter boots are on: they stay out of the lake. */
  boots = false;
  /** Toes dangling in the lake have stirred it. */
  onDip?: (at: THREE.Vector3) => void;
  /** The tip of a foot. */
  toe(k: 0 | 1, out: THREE.Vector3): THREE.Vector3 { const f = this.gait.feet[k]; return out.copy(this.build.toe).applyQuaternion(f.turn).add(f.ankle); }
  /** 0 on one's feet .. 1 on a seat; 0 upright .. 1 on the back. */
  rested = 0; private lie = 0;

  /** Feet that go where the way one rests has them. */
  private limbs(d: Doing): void {
    const { rest } = d; if (!rest) return; const { gait } = this;
    const tilt = (p: Posture, k: 0 | 1): number => (k && p.pitchR !== undefined ? p.pitchR : p.pitch);
    for (const k of [0, 1] as const) {
      // One foot after the other, and both stand before the weight comes down; onto a bed they follow each other up.
      const f = gait.feet[k]; const { seat, from, to, u } = rest; const w = from ? smoothstep(u, k ? 0.10 : 0, k ? 0.96 : 0.86) : to.kind === 'squat' ? smoothstep(u, k ? 0.06 : 0.02, k ? 0.62 : 0.40) : to.dips || to.kind === 'edge' ? smoothstep(u, k ? 0.40 : 0.30, k ? 1 : 0.90) : smoothstep(u, k ? 0.26 : 0, k ? 0.68 : 0.44); const m = k ? -1 : 1;
      if (from) { outOf(seat, from.feet[k], a0); f.yaw = seat.yaw + from.yaw + m * from.out; f.pitch = tilt(from, k); } else a0.copy(f.ankle);
      outOf(seat, to.feet[k], a1); const dip = to.dips && !this.boots; const low = to.dips ? (this.boots ? -9 : -40) * RAD : tilt(to, k); if (dip) this.dangle(k, seat.yaw + to.yaw, a1, w); else if (to.dips) a1.y += 0.02; const far = a0.distanceTo(a1); a0.lerp(a1, w); const step = Math.sin(Math.PI * w);
      a0.y += step * Math.min(from ? 0.20 : 0.075, far * 0.24); f.ankle.copy(a0); f.yaw += wrap(seat.yaw + to.yaw + m * to.out - f.yaw) * w; f.pitch = lerp(f.pitch, low, w) - (from ? 0.25 : 0.55 * (1 - w)) * step * Math.min(1, far * 3) * (1 - this.lie);
      f.rise *= 1 - w; f.tip *= 1 - w; f.toes = lerp(f.toes, low < -0.9 ? 0.95 : low < -0.1 ? 0.12 : 0, w); f.turn.setFromAxisAngle(Y, f.yaw).multiply(q0.setFromAxisAngle(X, f.pitch));
    }
  }

  /** Feet over water swing slowly, one after the other. */
  private dangle(k: 0 | 1, yaw: number, at: THREE.Vector3, w: number): void {
    const p = this.idle * 1.3 + k * 2.6; const s = Math.sin(p); at.x -= Math.sin(yaw) * 0.045 * s; at.z -= Math.cos(yaw) * 0.045 * s; at.y -= 0.012 * (1 - s * s);
    const turn = Math.floor(p / (2 * Math.PI)); if (turn !== this.dangled[k]) { this.dangled[k] = turn; if (w > 0.98) this.onDip?.(this.toe(k, a2)); }
  }
  private readonly dangled = [0, 0];

  /** Mixes the pose from what people do standing, walking, running, squatting, jumping. */
  private compose(dt: number, d: Doing): void {
    const { pose, walk, other, clips, gait } = this; this.idle += dt; this.weight(dt); clips.sample('stand', this.sway / clips.info('stand').seconds, pose); this.quiet(); pose.mixPart(HANGING, 0.88, 'left').mixPart(HANGING, 0.88, 'right');
    if (gait.going > 0) {
      let sum = 0; for (const name of ['walk', 'run', 'back', 'crouch'] as const) { const share = gait.share(name); if (share < 0.004) continue; sum += share; clips.sample(name, gait.phase, other); if (name === 'walk' || name === 'back') this.strolling(name, other); if (sum === share) walk.copy(other); else walk.mix(other, share / sum); }
    }
    walk.hips.y += 0.022 * (1 - d.crouch) * gait.run; const brace = d.brace ?? 0;
    if (d.crouch > 0) { if (brace) pose.mix(brace > 0 ? COIL : LANDING, Math.min(1, d.crouch / 0.18)); else { const up = smoothstep(d.crouch, 0.3, 1); for (let i = 0; i < 7; i++) pose.turn[i].slerp(SQUAT.turn[i], d.crouch); pose.hips.lerp(SQUAT.hips, d.crouch); pose.mixPart(SQUAT, up, 'left').mixPart(SQUAT, up, 'right'); } }
    if (d.rest) this.settling(d.rest);
    pose.mix(walk, gait.going);
    if (this.air > 0.002) { const { y } = pose.hips; const down = smoothstep(-this.fell, -1.6, 2.2); other.copy(LEAP).mix(FALL, down); pose.mix(other, this.air * (0.92 - 0.6 * smoothstep(gait.speed, 1, 3))); pose.hips.y = lerp(y, LEAP.hips.y, this.air); }
    this.gesturing(dt, d); this.bowing(dt, d); this.life.breathe(dt, pose, lerp(1, 0.45, d.own) * (1 - 0.7 * gait.going), this.lie, gait.run * gait.going);
    if (dt > 0) { const spin = clamp((this.spin - this.spun) / dt, -40, 40); this.spun = this.spin; this.life.swing(dt, pose, lerp(lerp(2.3, 5.5, gait.going), 5, Math.max(this.air, Math.abs(brace), this.gesture ? 0.5 : 0)), lerp(0.62, 0.8, gait.going), this.pushed * (1 - this.rested), spin * (1 - this.rested)); }
  }

  /** The trunk goes along with the hands. */
  private bowing(dt: number, d: Doing): void {
    const { bow, bowed, pose: { turn } } = this; for (const w of ['turn', 'tip', 'nod', 'low'] as const) bowed[w] = smooth(bowed[w], bow[w], 0.075, dt); const seen = 1 - 0.8 * d.own; const tip = bowed.tip * seen; if (Math.abs(bowed.turn) + Math.abs(tip) + Math.abs(bowed.nod) + bowed.low < 1e-4) return; this.pose.hips.y -= bowed.low * seen / this.build.leg;
    for (let i = 1; i < 4; i++) turn[i].multiply(q0.setFromAxisAngle(Y, bowed.turn / 3)).multiply(q0.setFromAxisAngle(X, -tip / 3)); for (const i of [4, 5]) turn[i].multiply(q0.setFromAxisAngle(Y, -bowed.turn * 0.45)); turn[6].multiply(q0.setFromAxisAngle(X, -bowed.nod * seen));
  }

  /** Arms that swing from the shoulder, and legs that are all but straight when the body is over them. */
  private strolling(name: 'walk' | 'back', out: Pose): void {
    const { gait } = this; const back = name === 'back'; const at = back ? -gait.phase : gait.phase; const much = clamp(gait.pace / 1.7, 0.25, 1.15) * (back ? 0.5 : 1); stroll(at, much, this.arms_); out.mixPart(this.arms_, 1, 'left').mixPart(this.arms_, 1, 'right'); out.hips.y = lerp(0.966 + 0.5 * (out.hips.y - 0.925) + 0.016 * (1 - Math.min(1, gait.pace / 1.7)), out.hips.y , gait.stairs ? 1 : Math.min(1, gait.flight * 4));
    // The shoulders turn against the hips.
    const turn = (back ? 1.5 : 3.2) * much * RAD * Math.cos(2 * Math.PI * (at - 0.03)); for (const i of [1, 2, 3]) out.turn[i].multiply(q0.setFromAxisAngle(Y, turn * 0.6)); out.turn[4].multiply(q0.setFromAxisAngle(Y, -turn * 0.9)); out.turn[5].multiply(q0.setFromAxisAngle(Y, -turn * 0.9));
  }
  private readonly arms_ = new Pose();

  /** From standing to sitting as people were recorded doing it, and to the pose the place asks for. */
  private settling(r: Resting): void {
    const { pose, clips, other } = this; const { x, y, z } = pose.hips; const { kind } = r.to;
    if (r.from) pose.copy(RESTING[r.from.kind]).mix(RESTING[kind], over(r.u));
    else {
      const bent = kind === 'lean' || kind === 'squat' || kind === 'bend' ? 0 : smoothstep(r.u, 0.02, 0.24) * (1 - smoothstep(r.u, 0.62, 1)); other.copy(pose); clips.sample('sit', r.u * 0.56, other); for (let i = 0; i < 7; i++) pose.turn[i].slerp(other.turn[i], bent * 0.9);
      const there = smoothstep(r.u, bent || kind === 'chair' ? 0.42 : 0.12, 1); for (let i = 0; i < 7; i++) pose.turn[i].slerp(RESTING[kind].turn[i], there); pose.mixPart(RESTING[kind], smoothstep(r.u, 0.30, 0.95), 'left').mixPart(RESTING[kind], smoothstep(r.u, 0.36, 1), 'right');
      // A hand feels for the seat before one's weight is on it.
      const b = BRACING[kind]; if (b) { const much = smoothstep(r.u, b.from - 0.14, b.from + 0.22) * (1 - smoothstep(r.u, b.to - 0.24, b.to)); for (const k of b.sides) this.arm(b.pose, k, much, true); }
    }
    pose.hips.set(x, y, z);
  }

  /** Somebody who stands rests on one leg and changes to the other every ten-odd seconds. */
  private weight(dt: number): void {
    const { gait } = this; if (gait.moving || gait.airborne) { if (gait.going > 0.97) this.sway = 0; this.wait = 3.5; return; } this.wait -= dt; if (this.wait > 0) return; const to = REST.find((t) => t > this.sway + 1e-6) ?? REST[0] + STAND; this.sway = Math.min(this.sway + dt, to); if (this.sway === to) { this.sway %= STAND; this.wait = 9 + 7 * Math.abs(Math.sin(this.idle * 7.3)); }
  }
  /** The recorded person looked about; ours looks where it is told to, and stands a little taller. */
  private quiet(): void {
    const { turn, hips } = this.pose; q0.copy(turn[0]).multiply(turn[1]).multiply(turn[2]).multiply(turn[3]); q1.copy(q0);
    for (let i = 4; i < 7; i++) { q0.multiply(turn[i]); q2.copy(q0).slerp(EVEN[i - 4], 0.75); turn[i].copy(q1).invert().multiply(q2); q1.copy(q2); } hips.x = 0.062 * Math.tanh(hips.x * 0.85 / 0.062); hips.y += 0.027; hips.z = -0.034 + (hips.z + 0.08) * 0.4;
  }

  /** Lays out hips, back, neck and head, looking `aside` of the hips and up or down by `pitch`. */
  private trunk(aside: number, pitch: number): void {
    const { figure, build, pose, root } = this; const { leg } = build; const level = pitch === 0; q1.setFromAxisAngle(Y, this.heading); axis.set(1, 0, 0).applyQuaternion(q0.setFromAxisAngle(Y, this.heading + aside)); across.set(1, 0, 0).applyQuaternion(q1);
    for (let i = 0; i < 7; i++) {
      const w = i ? this.told[i].copy(this.told[TOLD_ON[i]]).multiply(pose.turn[i]) : this.told[0].copy(q1).multiply(pose.turn[0]); q2.copy(w); if (i && i < 4) q2.premultiply(q0.setFromAxisAngle(across, -this.lean * i / 3));
      if (aside) q2.premultiply(q0.setFromAxisAngle(Y, aside * ASIDE[i])); if (!level) q2.premultiply(q0.setFromAxisAngle(axis, pitch * (pitch < 0 ? DOWN : UPWARD)[i])); figure.turn(TOLD_JOINT[i], q2);
    }
    // The hips over the feet; crouching, as high as leaves the eyes where they are to be.
    middle.set(pose.hips.x * leg, 0, pose.hips.z * leg).applyQuaternion(q1).add(root); middle.y = root.y + build.ankle + pose.hips.y * leg + this.dip - this.sunk; if (this.resting) this.rests(this.resting, middle); this.hipsAt(middle); this.lay();
    if (level) { const c = Math.min(1, this.gait.crouch * 2); this.lift = c > 0 ? (root.y + this.high - this.sunk - this.eyes.y) * c : 0; } if (this.lift) this.raise(this.lift);
    if (level) { this.level.copy(this.eyes); this.peek.set(0, 0, 0); } else this.peek.copy(this.eyes).sub(this.level);
  }
  private readonly told: Q[] = Array.from({ length: 7 }, () => new THREE.Quaternion()); private readonly level = new THREE.Vector3(); private lift = 0; private high = 1.5;

  /** The hips on their way to a seat. */
  private rests(r: Resting, m: V3): void { if (r.from) outOf(r.seat, r.from.hips, a0); else a0.copy(m); outOf(r.seat, r.to.hips, a1); const o = over(r.u); m.set(lerp(a0.x, a1.x, o), lerp(a0.y, a1.y, down(r.u)), lerp(a0.z, a1.z, o)); }
  private resting: Resting | null = null;
  private hipsAt(m: V3): void { const { figure, build } = this; figure.at[HIPS].copy(build.rest[HIPS]).sub(build.middle).applyQuaternion(figure.skin[HIPS]).add(m); }
  private lay(): void { const { figure, build } = this; for (let i = 1; i < 7; i++) figure.follow(TOLD_JOINT[i]); figure.carry(HEAD, build.eyes, this.eyes); }
  private raise(by: number): void { const { figure } = this; for (let i = 0; i < 7; i++) figure.at[TOLD_JOINT[i]].y += by; this.eyes.y += by; }

  /** Feet off the ground hang under the hips: drawn up a little, or apart in a running leap. */
  private float(dt: number): void {
    const { gait, build, figure } = this; const leap = smoothstep(gait.speed, 1.2, 3.2); const front = gait.feet[0].ankle.clone().sub(gait.feet[1].ankle).dot(gait.way) > 0 ? 0 : 1; const falling = clamp(0.5 - this.fell / 6, 0, 1);
    for (const k of [0, 1] as const) {
      const f = gait.feet[k]; figure.carry(HIPS, build.rest[joint(`thigh${SIDES[k]}`)], a0); const drawn = 0.10 * Math.sin(Math.PI * falling); const lead = k === front ? 1 : -1; const along = leap * (lead > 0 ? lerp(0.30, 0.36, falling) : lerp(-0.46, -0.34, falling));
      a0.y += -build.leg * (0.985 - drawn) + leap * (lead > 0 ? 0.10 * (1 - falling) : 0.22); a0.addScaledVector(gait.way, along).addScaledVector(across, (k ? 1 : -1) * 0.004); const pitch = lerp(lerp(-42, -14, falling), lead > 0 ? lerp(-6, 12, falling) : -58, leap) * RAD; const t = 1 - Math.exp(-dt / 0.055);
      f.ankle.lerp(a0, t); f.pitch = lerp(f.pitch, pitch, t); f.yaw += wrap(this.heading - (k ? 1 : -1) * 6 * RAD - f.yaw) * t; f.rise *= 1 - t; f.tip *= 1 - t; f.toes = lerp(f.toes, 0.1, t); f.turn.setFromAxisAngle(Y, f.yaw).multiply(q0.setFromAxisAngle(X, f.pitch));
    }
  }

  /** Legs from the hips to the feet. Hips come down, and heels up, as far as it takes to get there. */
  private legs(dt: number): void {
    const { gait, build, figure } = this; const most = build.leg * 0.995; const now = this.sunk; let need = 0;
    const short = (k: 0 | 1): number => { figure.carry(HIPS, build.rest[joint(`thigh${SIDES[k]}`)], a0); const f = gait.feet[k].ankle; const flat = Math.min(Math.hypot(f.x - a0.x, f.z - a0.z), most * 0.97); return a0.y - f.y - Math.sqrt(most * most - flat * flat); };
    if (!gait.airborne) for (const k of [0, 1] as const) {
      const f = gait.feet[k]; let by = short(k); if (by + now <= 0) continue;
      // The foot behind can stretch by coming up on its toes, no farther than it takes.
      if (by > 0 && f.down && gait.moving && f.pitch < 0.1 && (a0.x - f.ankle.x) * -Math.sin(f.yaw) + (a0.z - f.ankle.z) * -Math.cos(f.yaw) > 0.04) {
        const tilt = (p: number): number => { f.pitch = p; f.toes = plant(build, k, f.print, p, f.ankle, f.turn); return short(k); }; let flat = f.pitch; let best = f.pitch; let least = by;
        for (let i = 0; i < 20 && least > 0; i++) { const p = Math.max(-1.2, f.pitch - 0.06); const left = tilt(p); if (left < least) { least = left; flat = best; best = p; } if (p <= -1.2) break; }
        if (least <= 0) for (let i = 0; i < 8; i++) { const mid = (flat + best) / 2; if (tilt(mid) > 0) flat = mid; else best = mid; } by = Math.max(0, tilt(best));
      }
      need = Math.max(need, (now + by) * (f.down ? 1 : smoothstep(f.s, 0.55, 1)));
    }
    need = clamp(Math.max(need, (gait.climb < 0 ? 0.01 : 0.15) * gait.flight), 0, 0.34) * (1 - this.rested); const before = this.sunk; this.sunk = need > this.sunk ? Math.min(smooth(this.sunk, need, 0.03, dt), this.sunk + 1.4 * dt) : smooth(this.sunk, need, 0.10, dt); this.raise(before - this.sunk);
    for (const k of [0, 1] as const) {
      const s = SIDES[k]; const f = gait.feet[k]; const thigh = joint(`thigh${s}`); const shin = joint(`shin${s}`); const foot = joint(`foot${s}`); const toes = joint(`toes${s}`); figure.follow(thigh); const hip = figure.at[thigh];
      // Knees point between where the hips and where the foot points.
      a1.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)).addScaledVector(a2.set(0, 0, -1).applyQuaternion(figure.full[HIPS]).setY(0).normalize(), 0.8); a1.y = 0; if (this.lie > 0) a1.multiplyScalar(1 - this.lie).addScaledVector(a2.set(0, 0, -1).applyQuaternion(figure.full[HIPS]), 1.8 * this.lie); if (this.rested > 0) a1.y += 1.3 * this.rested * (1 - this.lie) * smoothstep((f.ankle.x - hip.x) * -Math.sin(this.heading) + (f.ankle.z - hip.z) * -Math.cos(this.heading), 0.02, 0.28); a1.normalize(); reach(hip, build.thigh, build.shin, f.ankle, a1, knee, ankle);
      a2.copy(knee).sub(hip); a3.copy(ankle).sub(knee); limb(a2, a3, a1, LEG, true, q0, q1); figure.turn(thigh, q0); figure.turn(shin, q1); figure.follow(shin); figure.follow(foot); figure.turn(foot, f.turn); figure.turn(toes, q0.copy(f.turn).multiply(q1.setFromAxisAngle(X, f.toes))); figure.follow(toes);
    }
  }

  /** How far a spot of a hand has to go to be outside the clothes about the hips. */
  private clear(p: V3, side: number, out: V3): void {
    const { figure, build } = this; const mid = build.rest[HIPS]; out.copy(p).sub(figure.at[HIPS]).applyQuaternion(q3.copy(figure.skin[HIPS]).conjugate()); const y = out.y + mid.y; const share = smoothstep(y, 0.62, 0.74) * (1 - smoothstep(y, 1.10, 1.24)); const x = out.x; const z = out.z + mid.z - 0.005;
    // Round the hips, never through them to the other side.
    const from = Math.max(x * side, 0.03); const e = Math.hypot(from / GIRTH[0], z / GIRTH[1]); if (e >= 1 || share === 0) { out.set(0, 0, 0); return; }
    const wide = GIRTH[0] * Math.sqrt(Math.max(0, 1 - (z / GIRTH[1]) ** 2)); const aside = wide - x * side; const radial = 1 / e - 1; const w = smoothstep(Math.abs(z) / GIRTH[1], 0.75, 1);
    out.set(lerp(aside * side, x * radial, w), 0, lerp(0, z * radial, w)).multiplyScalar(share).applyQuaternion(figure.skin[HIPS]);
  }

  /** Hands that lie on the legs of whoever sits, or on the knee one has put up: how far along the thigh, left and right, 0 where they do something else. */
  private onLap(k: 0 | 1): boolean {
    const r = this.resting; if (!r) return false; const along = LAPS[r.to.kind]?.[k] ?? 0; const before = r.from ? LAPS[r.from.kind]?.[k] ?? 0 : 0; const far = along || before; if (!far) return false; const { figure, lap: g } = this;
    g.share = (along ? (before ? 1 : smoothstep(r.u, 0.58, 1)) : 1 - smoothstep(r.u, 0, 0.35)); if (g.share < 0.002) return false; const s = SIDES[k]; const hip = figure.at[joint(`thigh${s}`)]; const kn = figure.at[joint(`shin${s}`)]; a1.copy(kn).sub(hip).normalize(); a3.set(0, 1, 0).addScaledVector(a1, -a1.y).normalize();
    // The palm on the thigh, the fingers toward the knee and a little inward; over the knee they hang down.
    a2.copy(hip).lerp(kn, far).addScaledVector(a3, lerp(0.092, 0.080, far)); axis.set(k ? 1 : -1, 0, 0).applyQuaternion(figure.full[HIPS]); a0.copy(a1).addScaledVector(axis, -0.30).addScaledVector(Y, -0.9 * smoothstep(far, 0.8, 1)).normalize(); g.at.copy(a2).addScaledVector(a0, -0.055).addScaledVector(axis, 0.012);
    a3.negate(); a3.addScaledVector(a0, -a3.dot(a0)).normalize(); framed(a0, a3, HANDS[k], g.turn); g.out = 0.42; for (let i = 0; i < HAND; i++) g.fingers[i] = LYING[i]; return true;
  }
  private readonly lap: Grasp = { share: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion(), fingers: new Float64Array(HAND), out: 0.4 };

  /** Brings a hand to where it is wanted, as far as it is wanted; `turn`: how the hand is turned, and will be. */
  private take(k: 0 | 1, g: Grasp, turn: Q): void {
    const { figure, build } = this; const s = SIDES[k]; const arm = joint(`arm${s}`); const fore = joint(`fore${s}`); const hand = joint(`hand${s}`);
    a2.copy(figure.at[hand]).lerp(g.at, g.share); a1.set((k ? 1 : -1) * lerp(0.12, 0.98, g.out), lerp(-0.95, -0.45, g.out), lerp(0.30, 0.60, g.out)).applyQuaternion(figure.full[CHEST]); reach(figure.at[arm], build.upper, build.lower, a2, a1, knee, ankle); a0.copy(knee).sub(figure.at[arm]); a3.copy(ankle).sub(knee); a1.negate(); limb(a0, a3, a1, ARMS[k], false, q0, q2);
    figure.turn(arm, q0); figure.turn(fore, q2); figure.follow(fore); figure.follow(hand); figure.turn(hand, turn.slerp(g.turn, g.share)); for (let i = 0; i < HAND; i++) fingers[i] += (g.fingers[i] - fingers[i]) * g.share;
  }

  private arms(): void {
    const { figure, pose, build } = this;
    for (const k of [0, 1] as const) {
      const s = SIDES[k]; const o = k ? 11 : 7; const clav = joint(`clav${s}`); const arm = joint(`arm${s}`); const fore = joint(`fore${s}`); const hand = joint(`hand${s}`); const g = this.hands[k];
      // A raised arm takes its shoulder along; over a hanging one it slopes.
      q0.copy(figure.full[CHEST]).multiply(pose.turn[o]); q1.copy(q0).multiply(pose.turn[o + 1]); a0.set(k ? 1 : -1, 0, 0).applyQuaternion(q1); a1.set(0, 0, k ? 1 : -1).applyQuaternion(figure.full[CHEST]); const lift = (smoothstep(a0.y, -0.2, 1) * 26 - (1 - smoothstep(a0.y, -0.95, -0.05)) * SLOPE) * RAD; q0.premultiply(q2.setFromAxisAngle(a1, lift)); figure.turn(clav, q0); figure.follow(clav); figure.at[clav].add(this.shrug); figure.turn(arm, q1); figure.follow(arm);
      q2.copy(q1).multiply(pose.turn[o + 2]); q1.copy(q2).multiply(pose.turn[o + 3]); figure.turn(fore, q2); figure.follow(fore); figure.turn(hand, q1); figure.follow(hand); for (let i = 0; i < HAND; i++) fingers[i] = pose.hands[k * HAND + i];
      // The recorded arms belonged to people slimmer than these clothes: they swing past them, not through.
      a0.set(0, 0, 0); for (const j of CLEARS[k]) { a1.copy(build.rest[j]).sub(build.rest[hand]).applyQuaternion(figure.skin[hand]).add(figure.at[hand]); this.clear(a1, k ? 1 : -1, a2); if (a2.lengthSq() > a0.lengthSq()) a0.copy(a2); }
      if (a0.lengthSq() > 1e-8) {
        a2.copy(figure.at[hand]).add(a0); a1.copy(figure.at[fore]).sub(figure.at[arm]).add(a0); reach(figure.at[arm], build.upper, build.lower, a2, a1, knee, ankle); a0.copy(knee).sub(figure.at[arm]); a3.copy(ankle).sub(knee); a1.set((k ? 1 : -1) * 0.2, 0, -1).applyQuaternion(figure.full[CHEST]);
        q3.copy(figure.full[arm]); figure.turn(arm, q3.premultiply(q0.setFromUnitVectors(a1.copy(figure.at[fore]).sub(figure.at[arm]).normalize(), a0.normalize()))); a1.copy(figure.at[hand]).sub(figure.at[fore]).normalize(); figure.follow(fore); q3.copy(q2); figure.turn(fore, q2.premultiply(q0.setFromUnitVectors(a1, a3.normalize()))); figure.follow(fore); figure.follow(hand);
      }
      if (this.onLap(k)) this.take(k, this.lap, q1); if (g.share > 0.001) this.take(k, g, q1);
      figure.fingers(k, fingers, 0);
    }
  }
}
const bob = new THREE.Vector3(); const q0 = new THREE.Quaternion(); const q1 = new THREE.Quaternion(); const q2 = new THREE.Quaternion(); const q3 = new THREE.Quaternion(); const a0 = new THREE.Vector3(); const a1 = new THREE.Vector3(); const a2 = new THREE.Vector3(); const a3 = new THREE.Vector3(); const axis = new THREE.Vector3(); const across = new THREE.Vector3(); const middle = new THREE.Vector3(); const knee = new THREE.Vector3(); const ankle = new THREE.Vector3(); const fingers = new Float64Array(HAND);
