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

/** Arms that hang: a little ahead of the seams, elbows hardly bent, palms to the thighs, fingers curled as they are when nobody minds them. */
const HANG = [15, 21, 27, 32, 1, 13] as const;
export const HANGING = new Sketch().trunk(0, 0, 0, 0, 0, 0, 0).arm([0.115, -1, 0.035], [0.035, -1, -0.17], [-0.03, -1, -0.10], [-1, 0, 0.30], { hinge: [0, 0, -1] }).fingers(...HANG).done();

/** One round of walking for the arms: each goes with the other leg; elbows bend on the way ahead and trail on the way back. The left foot touches the ground at 0. */
const ROUND = 24;
const STROLL = Array.from({ length: ROUND }, (_, i) => {
  const s = new Sketch().trunk(0, 0, 0, 0, 0, 0, 0);
  for (const k of [0, 1] as const) {
    const at = 2 * Math.PI * (i / ROUND + (k ? 0 : 0.5)); const up = (1 + 23 * Math.cos(at - 0.12)) * RAD; const bend = (19 + 14 * Math.cos(at - 0.62)) * RAD; const wrist = 9 * Math.cos(at - 1.5) * RAD; const go = 0.5 + 0.5 * Math.cos(at - 0.3);
    const down = (a: number, aside: number): Dir => [aside, -Math.cos(a), -Math.sin(a)];
    s.arm(down(up, 0.125), down(up + bend, 0.045 - 0.085 * go), down(up + bend - wrist, 0.01 - 0.07 * go), [-1, 0, 0.42], { sides: [k], hinge: [0, 0, -1] });
  }
  return s.fingers(...HANG).done();
});
/** The arms of somebody walking, at `phase` of the round, swinging `much` of all they might. */
export function stroll(phase: number, much: number, out: Pose): Pose {
  const x = (phase - Math.floor(phase)) * ROUND; const i = Math.floor(x) % ROUND; const a = STROLL[i]; const b = STROLL[(i + 1) % ROUND]; const u = x - Math.floor(x);
  for (let j = 7; j < 15; j++) out.turn[j].copy(HANGING.turn[j]).slerp(q.copy(a.turn[j]).slerp(b.turn[j], u), much); out.hands.set(a.hands); return out;
}
const q = new THREE.Quaternion();

/** Down on one's heels: forearms on the knees, hands hanging between them. */
export const SQUAT = new Sketch().trunk(-10, -18, -26, -31, -18, -10, 0).hips(0.34, -0.14).arm([0.30, -0.62, -0.74], [-0.42, -0.30, -0.90], [-0.42, -0.85, -0.50], [-0.35, -0.35, 0.9], { hinge: [0, 0.3, -1] }).fingers(20, 26, 32, 37, 2, 14).done();
/** Knees bent for a jump, arms drawn back; coming down again, arms ahead and out. */
export const COIL = new Sketch().trunk(-16, -24, -30, -33, -18, -9, 0).hips(0.84, 0.05).arm([0.26, -0.80, 0.56], [0.06, -0.97, 0.18], [0.02, -1, 0.10], [-1, 0, 0.2], { hinge: [0, 0, -1] }).fingers(...HANG).done();
export const LANDING = new Sketch().trunk(-14, -21, -27, -30, -18, -9, 0).hips(0.83, 0.04).arm([0.46, -0.80, -0.34], [0.10, -0.72, -0.72], [0.05, -0.65, -0.75], [-0.6, -0.8, 0.2], { hinge: [0, 0.2, -1] }).fingers(12, 16, 20, 24, 4, 10).done();
/** Off the ground: just after leaving it, arms thrown up; and about to land. */
export const LEAP = new Sketch().trunk(-2, 0, 2, 3, -4, -3, 0).hips(0.99).arm([0.40, -0.38, -0.84], [0.06, 0.22, -0.98], [0.02, 0.34, -0.94], [-0.75, -0.6, 0], { hinge: [0, 0.4, -1] }).fingers(14, 18, 22, 26, 3, 10).done();
export const FALL = new Sketch().trunk(-8, -9, -10, -11, -10, -6, 0).hips(0.99).arm([0.66, -0.62, -0.40], [0.34, -0.60, -0.72], [0.26, -0.45, -0.85], [-0.4, -0.9, 0], { hinge: [0, 0.2, -1] }).fingers(10, 13, 16, 20, 6, 8).done();

const onLap = (s: Sketch, apart: number): Sketch => s.arm([apart, -0.95, -0.24], [-0.04, -0.50, -0.86], [-0.16, -0.36, -0.92], [-0.12, -0.92, 0.36], { hinge: [0, 0.2, -1] }).fingers(16, 19, 23, 27, 2, 11);
const BELLY: readonly [Dir, Dir, Dir, Dir] = [[0.44, -0.30, -0.84], [-0.80, 0.16, -0.58], [-0.96, 0.02, -0.26], [0, -1, -0.10]];
/** Ways to rest; where the hips and the feet are is told by the place (src/player/Posture.ts). */
export const RESTING: Record<Rests, Pose> = {
  // Not alike on both sides: one hand on the knee, the other higher up the thigh.
  chair: onLap(new Sketch().trunk(5, 2, -3, -7, -14, -8, 0), 0.17).arm([0.20, -0.96, -0.10], [-0.22, -0.52, -0.83], [-0.50, -0.34, -0.80], [-0.10, -0.92, 0.36], { sides: [0], hinge: [0, 0.2, -1] }).done(),
  sofa: onLap(new Sketch().trunk(27, 22, 16, 11, -4, -3, 0), 0.26).arm([0.42, -0.84, -0.10], [-0.06, -0.55, -0.83], [-0.24, -0.34, -0.90], [-0.05, -0.92, 0.38], { sides: [1], hinge: [0.3, 0, -1] }).done(),
  side: onLap(new Sketch().trunk(3, -2, -7, -11, -16, -9, 0), 0.24).done(),
  // One hand on the belly, the other beside one.
  bed: new Sketch().trunk(90, 84, 76, 66, 54, 49, 46).arm(...BELLY, { sides: [1], hinge: [-1, 0.2, 0] }).arm([0.36, -0.36, -0.86], [0.10, -0.10, -0.99], [0.02, -0.04, -1], [-0.25, -1, 0], { sides: [0], hinge: [0, 1, 0] }).fingers(16, 19, 23, 27, 3, 12).done(),
  lounge: new Sketch().trunk(80, 66, 57, 52, 40, 36, 33).arm([0.40, -0.52, -0.75], [-0.72, 0.08, -0.68], [-0.94, -0.06, -0.34], [0.0, -1, -0.05], { hinge: [-1, 0.3, 0] }).fingers(16, 19, 23, 27, 3, 12).done(),
  // Arms round the knees, one hand over the other wrist.
  ground: new Sketch().trunk(4, -8, -19, -26, -20, -11, 0).arm([0.30, -0.42, -0.86], [-0.52, -0.30, -0.80], [-0.86, -0.28, -0.42], [-0.30, -0.35, 0.9], { hinge: [0, 0.2, -1] }).fingers(24, 28, 33, 37, 2, 16).done(),
  // Hands on the edge, beside the thighs, the arms not locked.
  edge: new Sketch().trunk(0, -5, -11, -15, -15, -8, 0).arm([0.40, -0.88, 0.26], [-0.02, -0.96, -0.28], [0.14, -0.40, -0.91], [0, -1, 0.35], { hinge: [0, 0.1, -1] }).fingers(20, 22, 25, 28, 5, 8).done(),
  // Forearms crossed on the rail.
  lean: new Sketch().trunk(-24, -29, -32, -32, -20, -10, 0).arm([0.46, -0.52, -0.72], [-0.93, 0.02, -0.36], [-0.97, -0.20, -0.10], [0, -1, 0.10], { hinge: [0, 0.4, -1] }).fingers(20, 24, 29, 33, 2, 12).done(),
  // Down on one knee, a hand on the other one.
  squat: new Sketch().trunk(-14, -26, -37, -44, -26, -13, 0).arm([0.34, -0.72, -0.60], [-0.10, -0.36, -0.93], [-0.18, -0.52, -0.83], [-0.1, -0.88, 0.46], { hinge: [0.4, 0.2, -0.8] }).fingers(20, 23, 27, 31, 2, 12).done(),
  // Bent over, one hand on the thigh.
  bend: new Sketch().trunk(-32, -40, -46, -50, -32, -17, 0).arm([0.34, -0.90, -0.26], [-0.14, -0.95, -0.28], [-0.18, -0.82, -0.54], [-0.2, -0.5, 0.85], { hinge: [0, 0.2, -1] }).fingers(18, 21, 25, 29, 2, 12).done(),
  row: new Sketch().trunk(-4, -8, -12, -14, -16, -9, 0).arm([0.30, -0.70, -0.64], [0.05, -0.12, -1], [0, 0.05, -1], [0, -1, 0], { hinge: [0, 0.2, -1] }).fingers(48, 52, 56, 60, 1, 20).done(),
};

/** What the hands do on the way down: feel for the seat, for the ground behind, or go along the thighs. */
const bowed = (): Sketch => new Sketch().trunk(-20, -26, -32, -36, 0, 0, 0);
const reachBack = bowed().arm([0.40, -0.88, 0.30], [0.14, -0.98, 0.10], [0.26, -0.80, 0.42], [0, -0.7, -0.7], { hinge: [0, 0, -1] }).fingers(10, 11, 13, 16, 7, 6).done();
const besides = bowed().arm([0.38, -0.92, 0.16], [0.08, -0.99, -0.08], [0.16, -0.80, -0.5], [0, -0.6, 0.8], { hinge: [0, 0, -1] }).fingers(12, 14, 16, 19, 6, 8).done();
const alongThighs = bowed().arm([0.20, -0.99, -0.12], [-0.02, -0.90, -0.44], [-0.06, -0.72, -0.68], [0, -0.66, 0.75], { hinge: [0, 0.2, -1] }).fingers(16, 18, 21, 25, 3, 10).done();
export const BRACING: Partial<Record<Rests, { pose: Pose; sides: readonly (0 | 1)[]; from: number; to: number }>> = {
  chair: { pose: alongThighs, sides: [0, 1], from: 0.34, to: 0.92 }, sofa: { pose: reachBack, sides: [1], from: 0.44, to: 0.96 }, side: { pose: besides, sides: [0, 1], from: 0.40, to: 0.96 }, ground: { pose: reachBack, sides: [1], from: 0.50, to: 0.98 }, edge: { pose: reachBack, sides: [0, 1], from: 0.46, to: 0.92 },
};

/** A raised hand, tilted out and in: waving goes to and fro between the two. Seen from outside; and through one's own eyes, farther ahead so that one sees it. */
const raised = (tilt: number, own: boolean): Pose => new Sketch().trunk(-2, -2, -2, -2, -12, -6, 0).arm(own ? [0.10, -0.22, -0.96] : [0.62, -0.42, -0.66], own ? [tilt - 0.02, 0.62, -0.78] : [0.02 + tilt, 0.94, -0.36], [0.02 + tilt * 1.6, 0.97, own ? -0.30 : -0.20], [0, 0.2, -1], { sides: [1], hinge: [0, 1, 0] }).fingers(4, 4, 6, 9, 10, 4).done();
export const WAVE = [false, true].map((own) => [raised(0.30, own), raised(-0.26, own)]);
