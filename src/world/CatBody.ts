import * as THREE from 'three';
import data from '../../layout/cat.json';

type V3 = THREE.Vector3;
const v = (a: number[], side = 1): V3 => new THREE.Vector3(a[0] * side, a[1], a[2]);
const SIDES = [1, -1] as const;
const SPINE = data.spine.map((p) => v(p)); const NECK = data.neck.map((p) => v(p)); const TAIL = data.tail.map((p) => v(p));
export const REST_HEAD = v(data.head);

/** The bones at rest, from and to, in the order blender/cat.py ties the skin to them: five along the back, two in the neck, head, ears, the tail; then for each side blade, upper arm, forearm, paw, its toes, thigh, shank, foot, toes. */
const REST: { a: V3; b: V3 }[] = [
  ...SPINE.map((a, i) => ({ a, b: SPINE[i + 1] ?? NECK[0] })), { a: NECK[0], b: NECK[1] }, { a: NECK[1], b: REST_HEAD }, { a: REST_HEAD, b: REST_HEAD.clone().add(v([0, 0, -0.03])) },
  ...SIDES.map((s) => ({ a: v(data.ear[0], s), b: v(data.ear[1], s) })), ...TAIL.slice(0, -1).map((a, i) => ({ a, b: TAIL[i + 1] })),
  ...SIDES.flatMap((s) => [data.fore, data.hind].flatMap((leg) => leg.slice(0, -1).map((p, i) => ({ a: v(p, s), b: v(leg[i + 1], s) })))),
];
export const BONES = REST.length;
export const HEAD = 7; const EAR = 8; const FIRST_TAIL = 10; const LEGS = 17; const CHEST = 4; export const TAILS = TAIL.length - 1;
const long = REST.map(({ a, b }) => a.distanceTo(b));
/** How steeply neck, blade and paws stand at rest. */
const NECK_UP = [0, 1].map((i) => { const { a, b } = REST[5 + i]; return Math.atan2(b.y - a.y, a.z - b.z); });
const PAW_UP = Math.atan2(data.fore[3][1] - data.fore[4][1], data.fore[3][2] - data.fore[4][2]); const BALL = data.fore[4][1]; const TOE = data.hind[3][1];

/** How a cat holds itself. Lengths in metres, angles in radians; `Up` angles point the breast or tail upward. */
export interface Pose {
  /** The two ends of the back: where they are and how steeply they rise. The back between them bends like a bow, `arch` higher in the middle. `roll`: rump tipped to the side. */
  hipY: number; hipZ: number; hipUp: number; roll: number; chestY: number; chestZ: number; chestUp: number; arch: number;
  neckUp: number; headDown: number;
  /** Paws: how far out, forward, off the ground; the wrist (heel) behind and above them. `elbowOut`, `kneeOut`: which way those point. */
  foreX: number; foreZ: number; foreDown: number; elbowOut: number; hindX: number; hindZ: number; hindUp: number; kneeOut: number;
  /** For each piece of the tail: to the side, upward. */
  tailSide: number[]; tailUp: number[];
}
const RAD = Math.PI / 180; const deg = (...a: number[]): number[] => a.map((d) => d * RAD);
/** The same, written in degrees; what is left out is as when standing. */
const pose = (p: Partial<Pose>): Pose => {
  const full: Pose = { hipY: 0.206, hipZ: 0.128, hipUp: 0, roll: 0, chestY: 0.202, chestZ: -0.105, chestUp: 0, arch: 0, neckUp: 47, headDown: 2, foreX: 0.032, foreZ: -0.122, foreDown: 51, elbowOut: 0.12, hindX: 0.034, hindZ: 0.144, hindUp: 75, kneeOut: 0.24, tailSide: [0, 1, 3, 5, 7, 9, 12], tailUp: [-16, -26, -26, -14, 4, 20, 34], ...p };
  for (const k of ['hipUp', 'roll', 'chestUp', 'neckUp', 'headDown', 'foreDown', 'hindUp'] as const) full[k] *= RAD;
  return { ...full, tailSide: deg(...full.tailSide), tailUp: deg(...full.tailUp) };
};
/** Laid round the right side of a sitting or lying cat. */
const ROUND = { tailSide: [26, 62, 98, 128, 150, 166, 184], tailUp: [-34, -10, 0, 0, 0, 0, 0] };

export const POSES = {
  stand: pose({}),
  /** On the move. */
  walk: pose({ hipY: 0.205, hipUp: -2, chestY: 0.202, chestUp: 1, arch: 0.004, neckUp: 24, headDown: 8, foreX: 0.024, foreZ: -0.120, hindX: 0.026, hindZ: 0.150, tailSide: [0, 0, 1, 2, 3, 4, 5], tailUp: [-6, -14, -14, -6, 8, 22, 34] }),
  sit: pose({ hipY: 0.070, hipZ: 0.080, hipUp: 60, chestY: 0.216, chestZ: -0.040, chestUp: 34, arch: 0.012, neckUp: 60, headDown: 4, foreX: 0.021, foreZ: -0.080, foreDown: 74, elbowOut: 0.05, hindX: 0.054, hindZ: 0.008, hindUp: 9, kneeOut: 0.40, ...ROUND }),
  /** Breast up, forelegs out in front. */
  lie: pose({ hipY: 0.060, hipZ: 0.092, hipUp: 16, roll: 7, chestY: 0.084, chestZ: -0.092, chestUp: 14, arch: 0.026, neckUp: 50, headDown: 5, foreX: 0.031, foreZ: -0.160, foreDown: 9, elbowOut: 0.12, hindX: 0.060, hindZ: 0.018, hindUp: 9, kneeOut: 0.30, ...ROUND }),
  /** Like a loaf: paws folded in under the breast. */
  loaf: pose({ hipY: 0.058, hipZ: 0.078, hipUp: 15, chestY: 0.079, chestZ: -0.090, chestUp: 4, arch: 0.027, neckUp: 36, headDown: 7, foreX: 0.024, foreZ: -0.068, foreDown: 168, elbowOut: 0.15, hindX: 0.056, hindZ: 0.004, hindUp: 9, kneeOut: 0.25, ...ROUND }),
  /** The same with its head sunk down between the shoulders. */
  doze: pose({ hipY: 0.057, hipZ: 0.078, hipUp: 16, chestY: 0.076, chestZ: -0.088, chestUp: 0, arch: 0.030, neckUp: 4, headDown: 11, foreX: 0.024, foreZ: -0.068, foreDown: 168, elbowOut: 0.15, hindX: 0.056, hindZ: 0.004, hindUp: 9, kneeOut: 0.25, ...ROUND }),
  /** Breast down, rump up, forelegs far out. */
  stretch: pose({ hipY: 0.214, hipZ: 0.128, hipUp: -24, chestY: 0.112, chestZ: -0.094, chestUp: -10, arch: -0.016, neckUp: 40, headDown: -10, foreX: 0.036, foreZ: -0.262, foreDown: 14, elbowOut: 0.2, hindZ: 0.160, hindUp: 62, tailSide: [0, 0, 0, 0, 0, 0, 0], tailUp: [34, 58, 74, 86, 92, 84, 64] }),
  /** Nose to the floor. */
  sniff: pose({ hipY: 0.200, hipUp: -6, chestY: 0.166, chestZ: -0.112, chestUp: -17, arch: 0.006, neckUp: -46, headDown: 40, foreX: 0.036, foreZ: -0.130, foreDown: 46, elbowOut: 0.2, hindZ: 0.150, tailSide: [0, 3, 6, 9, 12, 16, 20], tailUp: [-10, -16, -12, 2, 18, 32, 42] }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

/** The tail straight up, its end bent over like a hook. */
const GREETING = deg(34, 60, 76, 86, 84, 64, 34);

/** What moves together when it gets from one pose into another. */
export const PARTS = { hip: ['hipY', 'hipZ', 'hipUp', 'roll'], chest: ['chestY', 'chestZ', 'chestUp', 'arch'], head: ['neckUp', 'headDown'], fore: ['foreX', 'foreZ', 'foreDown', 'elbowOut'], hind: ['hindX', 'hindZ', 'hindUp', 'kneeOut'] } as const satisfies Record<string, readonly Exclude<keyof Pose, 'tailSide' | 'tailUp'>[]>;
export type Part = keyof typeof PARTS;
export const copyPose = (p: Pose): Pose => ({ ...p, tailSide: [...p.tailSide], tailUp: [...p.tailUp] });

/** What goes on over the pose: steps, looks, breath. */
export interface Motion {
  /** Where in the step cycle, 0..1; how long a cycle takes; how much of the walking is done, 0..1. */
  phase: number; period: number; going: number;
  /** Speed forward (m/s) and turning (radians per second). */
  speed: number; turn: number;
  /** The head: turned aside, raised, tilted. */
  look: number; nod: number; tilt: number; time: number;
  /** 0..1: washing its face with the right paw. */
  wash: number;
  /** How far each ear, right and left, is turned aside and laid flat. */
  ears: [number, number, number, number];
  /** 0..1: how briskly the end of the tail beats; and how far it is held up in greeting. */
  flick: number; perk: number;
  /** How much higher the ground is under each foot than the level it stands on; in the order of `feet`. */
  under: [number, number, number, number];
  /** For each foot, while it is being set elsewhere: how far it is from where the pose has it (forward, up). */
  shift: [number, number][];
}
export const still = (): Motion => ({ under: [0, 0, 0, 0], shift: [[0, 0], [0, 0], [0, 0], [0, 0]], ears: [0, 0, 0, 0], phase: 0, period: 0.6, going: 0, speed: 0, turn: 0, look: 0, nod: 0, tilt: 0, time: 0, wash: 0, flick: 0, perk: 0 });
export const STILL: Readonly<Motion> = still();

/** Order of the feet at a walk: right hind, right fore, left hind, left fore. */
const BEAT = { fore: [0.25, 0.75], hind: [0, 0.5] };
/** At a trot opposite feet go together. */
const TROT = { fore: [0.5, 0.0], hind: [0, 0.5] };

const X = new THREE.Vector3(1, 0, 0);
const { smoothstep, clamp, lerp } = THREE.MathUtils;
const turned = (up: number, yaw: number, roll = 0): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(up, yaw, roll, 'YXZ'));
const ahead = (up: number, yaw = 0): V3 => new THREE.Vector3(-Math.sin(yaw) * Math.cos(up), Math.sin(up), -Math.cos(yaw) * Math.cos(up));

/** One round of washing takes so long: it licks the paw, then wipes with it from behind the ear down over the face, twice. */
const WASH = 4.6; const LICKS = 0.56;

/** Works out where every bone is. The matrices carry skin from where it rests to where it goes, in the cat's own frame (feet at y = 0, facing -z). */
export class CatBody {
  readonly bones = REST.map(() => new THREE.Matrix4());
  /** The feet, as last worked out: right fore, right hind, left fore, left hind. */
  readonly feet = [0, 1, 2, 3].map(() => new THREE.Vector3());
  /** How far a leg had to be stretched beyond its length, at most; for the tests. */
  strain = 0;

  solve(p: Pose, m: Readonly<Motion>): void {
    const { feet, bones } = this; this.strain = 0;
    const go = m.going; const cycle = m.phase * Math.PI * 2; const trot = smoothstep(m.speed, 0.7, 0.95); const duty = 0.64 - 0.15 * trot;
    // Hips and shoulders swing against each other; rump and withers rise and fall twice in each cycle, one after the other.
    const sway = 0.085 * go * Math.sin(cycle + 0.6); const bob = (at: number): number => 0.0042 * go * Math.sin(cycle * 2 + at) * (1 + 0.8 * trot); const bend = clamp(m.turn * 0.13, -0.34, 0.34); const breath = Math.sin(m.time * 2.1) * 0.0010;
    const hip = new THREE.Vector3(0.005 * go * Math.sin(cycle), p.hipY + bob(0.4), p.hipZ); const chest = new THREE.Vector3(-0.004 * go * Math.sin(cycle - 0.5), p.chestY + bob(2.2) + breath, p.chestZ);
    // Turning, the trunk curves: the breast leads, the rump follows.
    chest.x -= Math.sin(bend) * 0.058; hip.x -= Math.sin(bend) * 0.040;
    const hipYaw = sway - bend; const chestYaw = -sway * 0.7 + bend; const hipRoll = p.roll + 0.07 * go * Math.sin(cycle); const chestRoll = -0.05 * go * Math.sin(cycle - 0.4);
    // The back: a bow from the hips to the shoulders, leaving either end the way that end points.
    const reach = hip.distanceTo(chest); const from = ahead(p.hipUp, hipYaw).multiplyScalar(reach); const to = ahead(p.chestUp, chestYaw).multiplyScalar(reach); const at = new THREE.Vector3(); const way = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      const t = i / 4; const t2 = t * t; const t3 = t2 * t; const bow = Math.sin(Math.PI * t);
      at.set(0, 0, 0).addScaledVector(hip, 2 * t3 - 3 * t2 + 1).addScaledVector(from, t3 - 2 * t2 + t).addScaledVector(chest, 3 * t2 - 2 * t3).addScaledVector(to, t3 - t2); at.y += p.arch * bow + breath * bow;
      way.set(0, 0, 0).addScaledVector(hip, 6 * t2 - 6 * t).addScaledVector(from, 3 * t2 - 4 * t + 1).addScaledVector(chest, 6 * t - 6 * t2).addScaledVector(to, 3 * t2 - 2 * t); way.y += p.arch * Math.PI * Math.cos(Math.PI * t); way.normalize();
      this.place(i, at, turned(Math.asin(clamp(way.y, -1, 1)), Math.atan2(-way.x, -way.z), lerp(hipRoll, chestRoll, t)));
    }

    // Neck and head: a look to the side is shared between them. At a walk the head hangs still in the air while the shoulders work.
    const washing = m.wash; const round = (m.time / WASH) % 1; const licks = washing * (1 - smoothstep(round, LICKS - 0.05, LICKS + 0.03)) + washing * smoothstep(round, 0.97, 1); const wipes = washing - licks;
    const lap = Math.sin(m.time * 17); const wipe = clamp((round - LICKS) / (0.97 - LICKS), 0, 1); const stroke = 0.5 - 0.5 * Math.cos(wipe * Math.PI * 4);
    const neckUp = p.neckUp + m.nod * 0.25 - licks * 0.62 - wipes * 0.40 - bob(2.2) * 6; const lookNeck = m.look * 0.5 * (1 - washing) - 0.10 * washing;
    let joint = this.carry(CHEST, NECK[0]); const c = bend * 1.2;
    for (let i = 0; i < 2; i++) { const up = neckUp + (i ? 0.10 : -0.10) * (p.neckUp - 0.8); const yaw = c + lookNeck * (i ? 1 : 0.5); this.place(5 + i, joint, turned(up - NECK_UP[i], yaw)); joint = joint.clone().addScaledVector(ahead(up, yaw), long[5 + i]); }
    this.place(HEAD, joint, turned(-p.headDown + m.nod - licks * (0.42 - 0.075 * lap) - wipes * (0.30 + 0.16 * stroke), c + m.look * (1 - washing) - 0.10 * licks + wipes * (0.16 - 0.30 * stroke), m.tilt + 0.10 * licks + wipes * (0.34 - 0.22 * stroke)));
    const skull = new THREE.Quaternion().setFromRotationMatrix(bones[HEAD]);
    SIDES.forEach((s, k) => { const folds = wipes * (s > 0 ? stroke : 0); this.place(EAR + k, this.carry(HEAD, REST[EAR + k].a), skull.clone().multiply(turned(-0.10 * m.ears[2 + k] - 0.35 * folds, -s * (0.95 * m.ears[k] + 0.5 * m.ears[2 + k]), -s * (0.85 * m.ears[2 + k] + 0.55 * folds)))); });

    // The tail, piece by piece from its root; each piece a little later than the one before.
    let tip = this.carry(0, TAIL[0]); const q = new THREE.Quaternion().setFromRotationMatrix(bones[0]); const now = new THREE.Vector3(); const next = new THREE.Vector3(); const turn = new THREE.Quaternion(); const raised = 0.5 + 0.5 * m.perk;
    for (let i = 0; i < TAILS; i++) {
      const u = i / (TAILS - 1);
      const side = p.tailSide[i] * (1 - m.perk) + u * (0.20 * raised * Math.sin(m.time * 1.3 - i * 0.5) + 0.14 * go * Math.sin(cycle - i * 0.6)) + u ** 2.5 * (0.10 + 0.85 * m.flick) * Math.sin(m.time * (1.1 + 5.2 * m.flick) - i * 0.8) - bend * 0.8; const up = lerp(p.tailUp[i], GREETING[i], m.perk) + u * 0.08 * Math.sin(m.time * 0.8 - i * 0.6) + u ** 3 * 0.35 * m.flick * Math.max(0, Math.sin(m.time * 6.3 - 4));
      const end = tip.clone().add(new THREE.Vector3(Math.sin(side) * Math.cos(up), Math.sin(up), Math.cos(side) * Math.cos(up)).multiplyScalar(long[FIRST_TAIL + i])); end.y = Math.max(0.0135, end.y);
      // Bent on from the piece before, never twisted.
      now.subVectors(TAIL[i + 1], TAIL[i]).normalize().applyQuaternion(q); q.premultiply(turn.setFromUnitVectors(now, next.subVectors(end, tip).normalize())); this.place(FIRST_TAIL + i, tip, q); tip = end;
    }

    SIDES.forEach((s, k) => {
      const bone = LEGS + k * 9;
      // How the ground passes under a foot while it bears weight, 0.5 to -0.5; in the air it swings back to where it will stand next. `swing`: how far it is through the air, 0 on the ground.
      const step = (x: number, z: number, beat: number, high: number): { x: number; y: number; z: number; along: number; swing: number } => {
        const u = THREE.MathUtils.euclideanModulo(m.phase + beat, 1); const vx = m.turn * z; const vz = -m.speed - m.turn * x; const span = m.period * duty * go; let along: number; let swing = 0;
        if (u < duty) along = 0.5 - u / duty; else { swing = (u - duty) / (1 - duty); along = -0.5 + swing * swing * swing * (swing * (swing * 6 - 15) + 10); }
        return { x: x + vx * span * along, y: Math.sin(Math.PI * swing ** 0.8) * high * go, z: z + vz * span * along, along: along * go, swing };
      };
      const mixBeat = (a: number[], b: number[]): number => { let d = b[k] - a[k]; if (d > 0.5) d -= 1; if (d < -0.5) d += 1; return a[k] + d * trot; };
      const brisk = clamp(m.speed / 0.5, 0, 1.4);

      // Fore: the blade swings on the ribs, elbow and wrist follow, the paw folds back as it leaves the ground and reaches out flat before it comes down.
      const f = step(p.foreX * s, p.foreZ, mixBeat(BEAT.fore, TROT.fore), 0.026 + 0.008 * trot); const [away, lifted] = m.shift[k * 2]; const washes = s > 0 ? washing : 0; const folded = Math.sin(Math.PI * Math.min(1, f.swing * 1.25)) * go;
      const paw = new THREE.Vector3(f.x, BALL + f.y + lifted + m.under[k * 2], f.z + away); let down = p.foreDown - (f.swing ? 0 : f.along * 0.95 * brisk) + (f.swing ? lerp(0.475, -0.475, smoothstep(f.swing, 0.45, 1)) * brisk * go : 0) + folded * 1.15 + lifted * 22;
      // Its toes lie flat on the ground however the wrist above them leans; in the air they trail, and in a paw folded right in they go with it.
      let toes = smoothstep(p.foreDown, 1.1, 2) * (PAW_UP - down) - 0.9 * folded - lifted * 14;
      if (washes) {
        // At the mouth to be licked; then round the ear and down over the cheek.
        const lick = new THREE.Vector3(0.006, -0.040 + 0.004 * lap, -0.066); const swipe = new THREE.Vector3(0.050 - 0.034 * stroke, 0.034 - 0.062 * stroke, -0.012 - 0.052 * stroke); const goal = lick.lerp(swipe, wipes / Math.max(1e-3, washing)).applyQuaternion(skull).add(joint);
        paw.lerp(goal, washes); down += ((-1.25 * licks - 1.0 * wipes) / Math.max(1e-3, washing) - down) * washes; toes = lerp(toes, PAW_UP - down - 0.35, washes);
      }
      const wrist = paw.clone().add(new THREE.Vector3(0, Math.sin(down), Math.cos(down)).multiplyScalar(long[bone + 3]));
      const top = this.carry(CHEST, REST[bone].a); top.y += 0.007 * go * (f.swing ? -Math.sin(Math.PI * f.swing) : Math.sin(Math.PI * (0.5 - f.along / Math.max(go, 0.01)))); const arm = REST[bone].b.clone().sub(REST[bone].a).applyMatrix3(new THREE.Matrix3().setFromMatrix4(bones[CHEST]));
      const blade = (by: number): V3 => arm.clone().applyAxisAngle(X, by).add(top); const most = (long[bone + 1] + long[bone + 2]) * 0.985; // Lying down, the ribs sink between the blades: those stand up steeply.
      const low = 1 - smoothstep(chest.y, 0.090, 0.150); top.y += 0.026 * low; let by = -0.55 * p.chestUp - (f.z + away - p.foreZ) * 2.6 - 0.25 * washes - 0.12 * low; let shoulder = blade(by);
      // Where the leg would not reach, the blade lets the shoulder down.
      for (let i = 0; i < 8 && shoulder.distanceTo(wrist) > most; i++) shoulder = blade(by += shoulder.z < wrist.z ? 0.09 : -0.09);
      const back = new THREE.Vector3((p.elbowOut + 0.35 * washes) * s, -0.25, 1); let elbow = this.joint(shoulder, wrist, long[bone + 1], long[bone + 2], back);
      // Nor does the elbow go into the floor: rather outward.
      for (let i = 0; i < 12 && elbow.y < 0.019; i++) { back.x += 0.22 * s; back.y += 0.10; elbow = this.joint(shoulder, wrist, long[bone + 1], long[bone + 2], back); }
      this.span(bone, top, shoulder); this.span(bone + 1, shoulder, elbow); this.span(bone + 2, elbow, wrist); this.span(bone + 3, wrist, paw); this.place(bone + 4, paw, turned(toes, 0)); feet[k * 2].copy(paw);

      // Hind: hip, knee, heel, toes. The heel lifts as the leg is left behind, and the toes trail.
      const h = step(p.hindX * s, p.hindZ, mixBeat(BEAT.hind, TROT.hind), 0.021 + 0.008 * trot); const [behind, off] = m.shift[k * 2 + 1]; const toe = new THREE.Vector3(h.x, TOE + h.y + off + m.under[k * 2 + 1], h.z + behind); const push = (p.hindZ - h.z) * go; const tuck = Math.sin(Math.PI * Math.min(1, h.swing * 1.2)) * go;
      const heel = clamp(p.hindUp - push * 2.8 - (h.swing ? 0.12 : 0) * tuck, 0.1, 1.9);
      const hock = toe.clone().add(new THREE.Vector3(0, Math.sin(heel), Math.cos(heel)).multiplyScalar(long[bone + 7])); const socket = this.carry(0, REST[bone + 5].a);
      const knee = this.joint(socket, hock, long[bone + 5], long[bone + 6], new THREE.Vector3(p.kneeOut * s, 0.25, -1));
      this.span(bone + 5, socket, knee); this.span(bone + 6, knee, hock); this.span(bone + 7, hock, toe); this.place(bone + 8, toe, turned(-0.85 * tuck - 8 * off, 0)); feet[k * 2 + 1].copy(toe);
    });
  }

  /** Where a place on the body at rest has gone with bone `i`. */
  carry(i: number, rest: V3): V3 { return rest.clone().applyMatrix4(this.bones[i]); }
  /** Puts the root of bone `i` at `at`, turned by `q` from how it rests. */
  private place(i: number, at: V3, q: THREE.Quaternion): void {
    this.bones[i].makeRotationFromQuaternion(q).setPosition(at.clone().sub(REST[i].a.clone().applyQuaternion(q)));
  }
  /** Lays bone `i` from `a` toward `b`, without twisting it. */
  private span(i: number, a: V3, b: V3): void {
    const frame = (p: V3, q: V3): THREE.Matrix4 => { const y = q.clone().sub(p).normalize(); const x = X.clone().addScaledVector(y, -y.x); if (x.lengthSq() < 0.02) x.set(0, 0, 1).addScaledVector(y, -y.z); x.normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
    const { a: ra, b: rb } = REST[i]; const turn = frame(a, b).multiply(frame(ra, rb).transpose());
    this.bones[i].copy(turn).setPosition(a.clone().sub(ra.clone().applyMatrix4(turn)));
  }
  /** Elbow or knee between `a` and `c`; `c` comes nearer if it is out of reach. */
  private joint(a: V3, c: V3, ab: number, bc: number, toward: V3): V3 {
    const way = c.clone().sub(a); let far = way.length(); const most = (ab + bc) * 0.995;
    if (far > most) { this.strain = Math.max(this.strain, far - most); c.copy(a).addScaledVector(way, most / far); far = most; }
    const least = Math.abs(ab - bc) * 1.02 + 0.004; if (far < least) far = least;
    way.normalize(); const along = (ab * ab + far * far - bc * bc) / (2 * far); const out = toward.clone().addScaledVector(way, -toward.dot(way)).normalize();
    return a.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, ab * ab - along * along)));
  }
}
