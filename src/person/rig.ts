import * as THREE from 'three';
import data from '../../layout/person.json';

type V3 = THREE.Vector3; type Q = THREE.Quaternion;
export type Who = 'woman' | 'man';
export const PEOPLE: readonly Who[] = ['woman', 'man'];
/** The joints of both people, each after the one it hangs on; blender/human.py names them and ties the skin to them. */
export const JOINTS: readonly string[] = data.joints;
export const PARENT: readonly number[] = data.parent;
const number = new Map(JOINTS.map((n, i) => [n, i]));
export function joint(name: string): number { const i = number.get(name); if (i === undefined) throw new Error(`没有这个关节：${name}`); return i; }

/** The joints whose turn a pose tells, each against the one it hangs on; the order of motions.bin. */
export const TOLD = ['hips', 'belly', 'waist', 'chest', 'neck', 'neck2', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR'] as const;
/** Which joints those are, and which of TOLD each hangs on. */
export const TOLD_JOINT = TOLD.map(joint);
export const TOLD_ON = [-1, 0, 1, 2, 3, 4, 5, 3, 7, 8, 9, 3, 11, 12, 13];
/** Parts of a pose that can be mixed by themselves, as from and to in TOLD. */
export const PARTS = { trunk: [0, 7], head: [4, 7], left: [7, 11], right: [11, 15] } as const;
export const [HIPS, BELLY, WAIST, CHEST, NECK, NECK2, HEAD] = TOLD_JOINT;

/** What a foot is told by: how far to the right, up and back its ankle is (in legs; up from where it is when the foot lies flat), then toes up, turned left, rolled, toes bent up (radians). */
export const FOOT = 7;
/** What a hand is told by: how far index, middle, ring and little finger are curled, spread, and the thumb (radians). */
export const HAND = 6;

/** How somebody holds himself, whoever it is and wherever he faces: turns against a T-pose, lengths in legs. */
export class Pose {
  readonly turn: Q[] = TOLD.map(() => new THREE.Quaternion());
  /** The middle between the hip joints, from the ground under the body; its height from that of an ankle whose foot lies flat. */
  readonly hips = new THREE.Vector3(0, 0.97, 0);
  /** Left foot, then right. */
  readonly feet = new Float64Array(2 * FOOT);
  readonly hands = Float64Array.from([0.3, 0.32, 0.34, 0.36, 0.02, 0.2, 0.3, 0.32, 0.34, 0.36, 0.02, 0.2]);

  copy(p: Pose): this { this.turn.forEach((q, i) => q.copy(p.turn[i])); this.hips.copy(p.hips); this.feet.set(p.feet); this.hands.set(p.hands); return this; }

  /** Goes `share` of the way to another pose. */
  mix(p: Pose, share: number): this {
    if (share <= 0) return this; if (share >= 1) return this.copy(p);
    this.turn.forEach((q, i) => q.slerp(p.turn[i], share)); this.hips.lerp(p.hips, share);
    for (let i = 0; i < this.feet.length; i++) this.feet[i] += (p.feet[i] - this.feet[i]) * share;
    for (let i = 0; i < this.hands.length; i++) this.hands[i] += (p.hands[i] - this.hands[i]) * share;
    return this;
  }

  /** The same for one part of the body only. */
  mixPart(p: Pose, share: number, part: keyof typeof PARTS): this {
    if (share <= 0) return this; const [from, to] = PARTS[part]; for (let i = from; i < to; i++) this.turn[i].slerp(p.turn[i], Math.min(1, share));
    if (part === 'left' || part === 'right') { const o = part === 'left' ? 0 : HAND; for (let i = o; i < o + HAND; i++) this.hands[i] += (p.hands[i] - this.hands[i]) * Math.min(1, share); }
    return this;
  }
}

const v = (a: readonly number[]): V3 => new THREE.Vector3(a[0], a[1], a[2]);
/** Left, then right. */
export const SIDES = ['L', 'R'] as const;

/** One of the two people at rest: where the joints are, how their limbs are turned against the T-pose there, and what follows from it. */
export class Build {
  readonly rest: V3[]; readonly align: Q[]; readonly thumb: [V3, V3]; readonly tips: Record<string, V3>;
  /** Between the eyes. */
  readonly eyes: V3;
  /** Between the hip joints. */
  readonly middle: V3;
  readonly thigh: number; readonly shin: number; readonly leg: number; readonly upper: number; readonly lower: number;
  /** The ankle above the sole; from it: the toe joint, the tip of the shoe and the back of the heel, for a left foot pointing along -z. */
  readonly ankle: number; readonly ball: V3; readonly toe: V3; readonly heel: V3;
  /** Half the distance between the hip joints. */
  readonly wide: number;

  constructor(readonly who: Who) {
    const p = data.people[who]; this.rest = p.at.map(v); this.align = p.align.map((q) => new THREE.Quaternion(q[0], q[1], q[2], q[3])); this.thumb = [v(p.thumb[0]).normalize(), v(p.thumb[1]).normalize()];
    this.tips = Object.fromEntries(Object.entries(p.tips).map(([k, a]) => [k, v(a)])); const at = (n: string): V3 => this.rest[joint(n)];
    this.eyes = at('eyeL').clone().add(at('eyeR')).multiplyScalar(0.5); this.middle = at('thighL').clone().add(at('thighR')).multiplyScalar(0.5); this.wide = at('thighR').x;
    this.thigh = at('thighL').distanceTo(at('shinL')); this.shin = at('shinL').distanceTo(at('footL')); this.leg = this.thigh + this.shin; this.upper = at('armL').distanceTo(at('foreL')); this.lower = at('foreL').distanceTo(at('handL'));
    // The feet are drawn turned out a little; what follows is told for one that points straight ahead.
    const straight = this.align[joint('footL')]; const ankle = at('footL'); this.ankle = ankle.y; const seen = (p: V3): V3 => p.clone().sub(ankle).applyQuaternion(straight);
    this.ball = seen(at('toesL')); this.toe = seen(v(p.toes[0])); this.toe.z -= 0.018; this.toe.y = -ankle.y; this.heel = new THREE.Vector3(this.ball.x * 0.2, -ankle.y, 0.048);
  }
}

const A = new THREE.Vector3(); const B = new THREE.Vector3(); const C = new THREE.Vector3(); const M = new THREE.Matrix4();
/** The turn that carries (along, toward) of the T-pose, given as columns by `canon`, to the ones given. */
export function framed(along: V3, toward: V3, canon: Q, out: Q): Q {
  A.copy(along).normalize(); B.copy(toward).addScaledVector(A, -toward.dot(A)); if (B.lengthSq() < 1e-12) B.set(Math.abs(A.y) < 0.9 ? 0 : 1, Math.abs(A.y) < 0.9 ? 1 : 0, 0).addScaledVector(A, Math.abs(A.y) < 0.9 ? -A.y : -A.x); B.normalize(); C.crossVectors(A, B);
  return out.setFromRotationMatrix(M.makeBasis(A, B, C)).multiply(canon);
}
const canon = (along: V3, toward: V3): Q => { const c = new THREE.Vector3().crossVectors(along, toward); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, toward, c)).invert(); };
const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0); const Z = new THREE.Vector3(0, 0, 1);
/** In the T-pose: legs down and bending forward at the hip, arms out and bending forward, hands out with palms down. */
export const LEG = canon(Y.clone().negate(), Z.clone().negate()); export const ARMS = [canon(X.clone().negate(), Z.clone().negate()), canon(X.clone(), Z.clone().negate())] as const;
export const HANDS = [canon(X.clone().negate(), Y.clone().negate()), canon(X.clone(), Y.clone().negate())] as const;

/** Splits a turn into the twist about a direction and the rest: turn = swing * twist. */
export function untwist(q: Q, about: V3, swing: Q, twist: Q): void {
  const d = q.x * about.x + q.y * about.y + q.z * about.z; twist.set(about.x * d, about.y * d, about.z * d, q.w); if (twist.lengthSq() < 1e-12) twist.identity(); else twist.normalize(); swing.copy(twist).conjugate().premultiply(q);
}
const q0 = new THREE.Quaternion(); const q1 = new THREE.Quaternion(); const q2 = new THREE.Quaternion(); const q3 = new THREE.Quaternion(); const ONE = new THREE.Quaternion();
const FINGERS = ['index', 'middle', 'ring', 'little'] as const;
/** How the curl of a finger is shared by its three joints. */
const CURL = [1, 1.15, 0.7];

/** Where every joint of somebody is, and the matrices that carry the skin there. Told from the T-pose; what is not told follows the joint it hangs on. */
export class Figure {
  /** How each joint is turned against the T-pose. */
  readonly full: Q[] = JOINTS.map(() => new THREE.Quaternion());
  /** The same against how the skin rests. */
  readonly skin: Q[] = JOINTS.map(() => new THREE.Quaternion());
  readonly at: V3[] = JOINTS.map(() => new THREE.Vector3());
  readonly matrices: THREE.Matrix4[] = JOINTS.map(() => new THREE.Matrix4());

  constructor(readonly build: Build) {}

  /** Turns a joint. */
  turn(j: number, q: Q): void { this.full[j].copy(q); this.skin[j].copy(q).multiply(this.build.align[j]); }
  /** Puts a joint where the one it hangs on carries it. */
  follow(j: number): V3 { const p = PARENT[j]; return this.carry(p, this.build.rest[j], this.at[j]); }
  /** Where a spot of the resting skin goes with a joint. */
  carry(j: number, rest: V3, out: V3): V3 { return out.copy(rest).sub(this.build.rest[j]).applyQuaternion(this.skin[j]).add(this.at[j]); }

  /** The fingers of a hand that has been placed: curled as `hands` says from number `o` on. */
  fingers(side: 0 | 1, hands: ArrayLike<number>, o: number): void {
    const s = SIDES[side]; const hand = joint(`hand${s}`); const k = side ? 1 : -1; const base = this.full[hand];
    FINGERS.forEach((f, i) => {
      q0.copy(base).multiply(q1.setFromAxisAngle(Y, hands[o + 4] * (1.5 - i) * k));
      for (let n = 0; n < 3; n++) { const j = joint(`${f}${n + 1}${s}`); q0.multiply(q1.setFromAxisAngle(Z, -k * hands[o + i] * CURL[n])); this.turn(j, q0); this.follow(j); }
    });
    q0.copy(base); for (let n = 0; n < 3; n++) { const j = joint(`thumb${n + 1}${s}`); q0.multiply(q1.setFromAxisAngle(this.build.thumb[side], hands[o + 5] * (n ? 1 : 0.5))); this.turn(j, q0); this.follow(j); }
  }

  /** The joints that share out a twist: half of an arm's lift at the shoulder, and the turning of upper arm, forearm and thigh along their length. */
  share(): void {
    const { build: { rest }, skin, at } = this;
    SIDES.forEach((s) => {
      const clav = joint(`clav${s}`); const cap = joint(`cap${s}`); const arm = joint(`arm${s}`); const fore = joint(`fore${s}`); const hand = joint(`hand${s}`); const thigh = joint(`thigh${s}`); const shin = joint(`shin${s}`);
      skin[cap].copy(skin[clav]).slerp(skin[arm], 0.5); this.carry(clav, rest[cap], at[cap]);
      for (const [up, low, on, next, part] of [[arm, joint(`armb${s}`), clav, fore, 0.35], [thigh, joint(`thighb${s}`), HIPS, shin, 0.4]] as const) {
        A.copy(rest[next]).sub(rest[up]).normalize(); this.carry(up, rest[low], at[low]); skin[low].copy(skin[up]);
        q0.copy(skin[on]).conjugate().multiply(skin[up]); untwist(q0, A, q1, q2); skin[up].copy(skin[on]).multiply(q1).multiply(q3.copy(ONE).slerp(q2, part));
      }
      A.copy(rest[hand]).sub(rest[fore]).normalize(); q0.copy(skin[fore]).conjugate().multiply(skin[hand]); untwist(q0, A, q1, q2); if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
      const low = joint(`foreb${s}`); this.carry(fore, rest[low], at[low]); skin[low].copy(skin[fore]).multiply(q3.copy(ONE).slerp(q2, 0.6)); skin[fore].multiply(q3.copy(ONE).slerp(q2, 0.15));
      const calf = joint(`shinb${s}`); this.carry(shin, rest[calf], at[calf]); skin[calf].copy(skin[shin]);
    });
  }

  /** The matrices, seen from `origin`. */
  finish(origin: V3): void {
    const { build: { rest }, skin, at, matrices } = this;
    matrices.forEach((m, j) => { m.makeRotationFromQuaternion(skin[j]); A.copy(rest[j]).applyQuaternion(skin[j]); m.elements[12] = at[j].x - origin.x - A.x; m.elements[13] = at[j].y - origin.y - A.y; m.elements[14] = at[j].z - origin.z - A.z; });
  }
}
