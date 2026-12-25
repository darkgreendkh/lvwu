import * as THREE from 'three';
import type { Rests } from '../player/Posture';
import { ARMS, HAND, HANDS, LEG, Pose, TOLD, TOLD_ON, framed } from './rig';

type V3 = THREE.Vector3; type Q = THREE.Quaternion;
type Dir = readonly [right: number, up: number, back: number];
const RAD = Math.PI / 180; const X = new THREE.Vector3(1, 0, 0);
const u = new THREE.Vector3(); const l = new THREE.Vector3(); const b = new THREE.Vector3();

/** Turns of the two halves of a limb that point `up` and `low`. `hinge`: which way it bends when it is all but straight; a knee points the other way than its shin goes. */
export function limb(up: V3, low: V3, hinge: V3, canon: Q, knee: boolean, outUp: Q, outLow: Q): void {
  u.copy(up).normalize(); l.copy(low).normalize(); b.copy(l).addScaledVector(u, -l.dot(u)); if (knee) b.negate(); if (b.lengthSq() < 0.0025) b.copy(hinge).addScaledVector(u, -hinge.dot(u)); b.normalize();
  framed(u, b, canon, outUp); const t = Math.atan2(l.dot(b), l.dot(u)); b.multiplyScalar(Math.cos(t)).addScaledVector(u, -Math.sin(t)); framed(l, b, canon, outLow);
}

/** Draws a pose by directions as the body sees them: right, up, back. Right side; the left one is its mirror image unless told apart. */
export class Sketch {
  private readonly world: Q[] = TOLD.map(() => new THREE.Quaternion());
  readonly pose = new Pose();

  /** How far each part of the trunk leans back, degrees. */
  trunk(hips: number, belly: number, waist: number, chest: number, neck: number, neck2: number, head: number): this { [hips, belly, waist, chest, neck, neck2, head].forEach((a, i) => this.world[i].setFromAxisAngle(X, a * RAD)); for (const i of [7, 11]) this.world[i].copy(this.world[3]); return this; }
  /** The middle of the hips: how high above a standing ankle, and how far ahead of the feet, in legs. */
  hips(high: number, ahead = 0): this { this.pose.hips.set(0, high, -ahead); return this; }

  /** An arm: upper arm, forearm, along the hand, out of its palm. `sides`: 1 right, 0 left. */
  arm(up: Dir, low: Dir, along: Dir, palm: Dir, o: { hinge?: Dir; shrug?: number; sides?: readonly (0 | 1)[] } = {}): this {
    for (const k of o.sides ?? [0, 1]) {
      const m = k ? 1 : -1; const v = (d: Dir): V3 => new THREE.Vector3(d[0] * m, d[1], d[2]); const i = k ? 11 : 7;
      this.world[i].copy(this.world[3]).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), m * (o.shrug ?? 0) * RAD)); limb(v(up), v(low), v(o.hinge ?? [-0.35, 0, -1]), ARMS[k], false, this.world[i + 1], this.world[i + 2]); framed(v(along).normalize(), v(palm).normalize(), HANDS[k], this.world[i + 3]);
    }
    return this;
  }
  /** Fingers from index to little one, how far they are spread, and the thumb; degrees. */
  fingers(index: number, middle: number, ring: number, little: number, spread: number, thumb: number, sides: readonly (0 | 1)[] = [0, 1]): this { for (const k of sides) [index, middle, ring, little, spread, thumb].forEach((a, i) => { this.pose.hands[k * HAND + i] = a * RAD; }); return this; }

  done(): Pose { TOLD.forEach((_, i) => { const on = TOLD_ON[i]; this.pose.turn[i].copy(this.world[i]); if (on >= 0) this.pose.turn[i].premultiply(new THREE.Quaternion().copy(this.world[on]).invert()); }); return this.pose; }
}
export const LEGS = LEG;

/** Squatting on both feet, forearms on the thighs. */
export const SQUAT = new Sketch().trunk(-8, -15, -21, -25, -14, -8, 0).hips(0.34, -0.14).arm([0.24, -0.75, -0.8], [-0.25, -0.35, -1], [-0.4, -0.35, -1], [0, -1, 0.3], { hinge: [0, 0.2, -1] }).fingers(22, 24, 26, 28, 3, 12).done();
/** Off the ground: just after leaving it, at the top, and about to land. Feet in metres below the hips are told in Body. */
export const LEAP = new Sketch().trunk(-6, -5, -4, -5, -6, -4, 0).hips(0.99).arm([0.42, -0.72, -0.42], [0.10, -0.35, -0.9], [0.05, -0.2, -1], [-0.5, -1, 0], { hinge: [0, 0.2, -1] }).fingers(14, 16, 18, 20, 5, 10).done();

const onLap = (s: Sketch, apart: number): Sketch => s.arm([apart, -0.93, -0.30], [-0.10, -0.42, -0.90], [-0.12, -0.38, -0.92], [0, -0.92, 0.38], { hinge: [0, 0.2, -1] }).fingers(12, 14, 17, 20, 3, 10);
/** Ways to rest; where the hips and the feet are is told by the place (src/player/Posture.ts). */
export const RESTING: Record<Rests, Pose> = {
  chair: onLap(new Sketch().trunk(6, 4, 0, -4, -13, -7, 0), 0.20).done(),
  sofa: onLap(new Sketch().trunk(26, 22, 17, 12, -4, -3, 0), 0.24).done(),
  side: onLap(new Sketch().trunk(4, 0, -4, -8, -15, -8, 0), 0.26).done(),
  // One hand on the belly, the other beside one.
  bed: new Sketch().trunk(90, 82, 73, 64, 50, 45, 42).arm([0.36, -0.90, 0.02], [-0.72, -0.62, -0.22], [-0.86, -0.42, 0.02], [0, 0.15, 1], { sides: [1], hinge: [-1, 0, 0] }).arm([0.36, -0.78, 0.40], [0.10, -0.98, 0.10], [0.0, -1, 0.05], [0, 0.05, 1], { sides: [0] }).fingers(14, 16, 19, 22, 4, 12).done(),
  lounge: new Sketch().trunk(80, 66, 57, 52, 40, 36, 33).arm([0.34, -0.72, 0.42], [-0.62, -0.70, -0.30], [-0.80, -0.55, -0.05], [0.05, 0.2, 1], { hinge: [-1, 0, 0] }).fingers(14, 16, 19, 22, 4, 12).done(),
  // Arms round the knees, one hand over the other wrist.
  ground: new Sketch().trunk(2, -8, -17, -22, -18, -10, 0).arm([0.30, -0.42, -0.86], [-0.52, -0.40, -0.76], [-0.82, -0.32, -0.42], [-0.35, -0.2, 0.9], { hinge: [0, 0.2, -1] }).fingers(20, 23, 27, 30, 3, 14).done(),
  // Hands on the edge, beside the thighs.
  edge: new Sketch().trunk(-2, -5, -8, -10, -14, -8, 0).arm([0.42, -0.88, 0.22], [-0.05, -0.92, -0.40], [0.12, -0.42, -0.90], [0, -1, 0.35], { hinge: [0, 0.1, -1] }).fingers(16, 18, 20, 22, 6, 6).done(),
  lean: new Sketch().trunk(-24, -27, -28, -27, -20, -11, 0).arm([0.42, -0.46, -0.78], [-0.86, -0.10, -0.50], [-0.93, -0.16, -0.32], [0, -1, 0.10], { hinge: [0, 0.4, -1] }).fingers(14, 16, 19, 22, 3, 10).done(),
  // One hand on the knee, the other free.
  squat: new Sketch().trunk(-24, -36, -47, -54, -30, -15, 0).arm([0.50, -0.75, 0.10], [-0.42, -0.60, -0.62], [-0.50, -0.62, -0.60], [0, -0.7, 0.7], { hinge: [0.6, 0.2, -0.6] }).fingers(22, 24, 26, 28, 3, 12).done(),
  bend: new Sketch().trunk(-34, -42, -48, -52, -34, -18, 0).arm([0.30, -0.86, -0.30], [-0.06, -0.96, -0.24], [-0.05, -0.90, -0.40], [0, -0.35, 1], { hinge: [0, 0.2, -1] }).fingers(16, 18, 21, 24, 4, 12).done(),
  row: new Sketch().trunk(-4, -8, -12, -14, -16, -9, 0).arm([0.30, -0.70, -0.64], [0.05, -0.12, -1], [0, 0.05, -1], [0, -1, 0], { hinge: [0, 0.2, -1] }).fingers(48, 52, 56, 60, 1, 20).done(),
};

/** A raised hand, tilted out and in: waving goes to and fro between the two. Seen from outside; and through one's own eyes, farther ahead so that one sees it. */
const raised = (tilt: number, own: boolean): Pose => new Sketch().trunk(-2, -2, -2, -2, -12, -6, 0).arm(own ? [0.10, -0.22, -0.96] : [0.62, -0.42, -0.66], own ? [tilt - 0.02, 0.62, -0.78] : [0.02 + tilt, 0.94, -0.36], [0.02 + tilt * 1.6, 0.97, own ? -0.30 : -0.20], [0, 0.2, -1], { sides: [1], hinge: [0, 1, 0] }).fingers(4, 4, 6, 9, 10, 4).done();
export const WAVE = [false, true].map((own) => [raised(0.30, own), raised(-0.26, own)]);
