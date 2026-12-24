import * as THREE from 'three';
import data from '../../layout/cat.json';

type V3 = THREE.Vector3;
const v = (a: number[], side = 1): V3 => new THREE.Vector3(a[0] * side, a[1], a[2]);
export const REST_HEAD = v(data.head);
const HIP = v(data.hip); const MID = v(data.mid); const CHEST = v(data.chest); const NECK = v(data.neck); const HEAD = v(data.head);
const TAIL = data.tail.map((p) => v(p)); const SIDES = [1, -1] as const;
const NECK_LONG = HEAD.distanceTo(NECK); const NECK_UP = Math.atan2(HEAD.y - NECK.y, NECK.z - HEAD.z);

/** The bones at rest: from, to, how thick the flesh round them is. Skin is bound to them by distance. */
const REST: { name: string; a: V3; b: V3; thick: number }[] = [
  { name: 'pelvis', a: v([0, 0.200, 0.135]), b: v([0, 0.205, 0.075]), thick: 0.050 }, { name: 'mid', a: v([0, 0.205, 0.040]), b: v([0, 0.205, -0.020]), thick: 0.050 },
  { name: 'chest', a: v([0, 0.198, -0.060]), b: v([0, 0.205, -0.115]), thick: 0.051 }, { name: 'neck', a: NECK, b: v([0, 0.256, -0.160]), thick: 0.032 }, { name: 'head', a: HEAD, b: HEAD.clone().add(v([0, -0.002, -0.025])), thick: 0.034 },
  ...TAIL.slice(0, 6).map((a, i) => ({ name: `tail${i}`, a, b: TAIL[i + 1], thick: 0.014 })),
  ...SIDES.flatMap((s) => [
    { name: 'upper', a: v(data.fore[0], s), b: v(data.fore[1], s), thick: 0.023 }, { name: 'lower', a: v(data.fore[1], s), b: v(data.fore[2], s), thick: 0.0155 }, { name: 'paw', a: v(data.fore[2], s), b: v(data.fore[3], s), thick: 0.0135 },
    { name: 'thigh', a: v(data.hind[0], s), b: v(data.hind[1], s), thick: 0.032 }, { name: 'shank', a: v(data.hind[1], s), b: v(data.hind[2], s), thick: 0.0175 }, { name: 'foot', a: v(data.hind[2], s), b: v(data.hind[3], s), thick: 0.0130 },
  ]),
];
export const BONES = REST.length;
const LEGS = 11;

/** How a cat holds itself. Lengths in metres, angles in radians; `Up` angles point the breast or tail upward. */
export interface Pose {
  hipY: number; hipZ: number; hipUp: number; chestY: number; chestZ: number; chestUp: number; arch: number;
  neckUp: number; headDown: number;
  foreX: number; foreZ: number; foreDown: number; hindX: number; hindZ: number; hindUp: number;
  /** For each piece of the tail: to the side, upward. */
  tailSide: number[]; tailUp: number[];
}
const deg = (...a: number[]): number[] => a.map((d) => d * Math.PI / 180);
/** The same, written in degrees. */
const pose = (p: Pose): Pose =>
  ({ ...p, hipUp: deg(p.hipUp)[0], chestUp: deg(p.chestUp)[0], neckUp: deg(p.neckUp)[0], headDown: deg(p.headDown)[0], foreDown: deg(p.foreDown)[0], hindUp: deg(p.hindUp)[0], tailSide: deg(...p.tailSide), tailUp: deg(...p.tailUp) });

export const POSES = {
  stand: pose({ hipY: 0.205, hipZ: 0.105, hipUp: 0, chestY: 0.205, chestZ: -0.085, chestUp: 0, arch: 0, neckUp: 46, headDown: 2, foreX: 0.033, foreZ: -0.112, foreDown: 45, hindX: 0.035, hindZ: 0.106, hindUp: 62, tailSide: [0, 2, 4, 6, 9, 12], tailUp: [-20, -28, -22, -5, 15, 30] }),
  /** On the move, tail up in greeting. */
  walk: pose({ hipY: 0.202, hipZ: 0.105, hipUp: -2, chestY: 0.198, chestZ: -0.085, chestUp: 1, arch: 0.003, neckUp: 30, headDown: 6, foreX: 0.028, foreZ: -0.108, foreDown: 45, hindX: 0.030, hindZ: 0.110, hindUp: 62, tailSide: [0, 0, 0, 0, 0, 0], tailUp: [35, 62, 76, 82, 72, 48] }),
  sit: pose({ hipY: 0.070, hipZ: 0.070, hipUp: 50, chestY: 0.190, chestZ: -0.030, chestUp: 46, arch: 0.012, neckUp: 64, headDown: 4, foreX: 0.024, foreZ: -0.084, foreDown: 48, hindX: 0.055, hindZ: 0.002, hindUp: 9, tailSide: [15, 48, 88, 122, 150, 178], tailUp: [-32, -10, 0, 0, 0, 0] }),
  /** Lying like a loaf, paws forward. */
  lie: pose({ hipY: 0.070, hipZ: 0.100, hipUp: 6, chestY: 0.088, chestZ: -0.078, chestUp: 14, arch: 0.012, neckUp: 52, headDown: 6, foreX: 0.030, foreZ: -0.205, foreDown: 8, hindX: 0.064, hindZ: 0.050, hindUp: 8, tailSide: [20, 50, 82, 112, 140, 160], tailUp: [-28, -8, 0, 0, 0, 0] }),
  /** Breast down, rump up, forelegs far out. */
  stretch: pose({ hipY: 0.218, hipZ: 0.105, hipUp: -20, chestY: 0.112, chestZ: -0.078, chestUp: -16, arch: -0.020, neckUp: 34, headDown: -8, foreX: 0.036, foreZ: -0.232, foreDown: 14, hindX: 0.038, hindZ: 0.118, hindUp: 60, tailSide: [0, 0, 0, 0, 0, 0], tailUp: [40, 66, 80, 88, 78, 60] }),
  /** Nose to the floor. */
  sniff: pose({ hipY: 0.205, hipZ: 0.105, hipUp: -4, chestY: 0.172, chestZ: -0.090, chestUp: -14, arch: 0.004, neckUp: -34, headDown: 38, foreX: 0.034, foreZ: -0.122, foreDown: 45, hindX: 0.036, hindZ: 0.106, hindUp: 62, tailSide: [0, 4, 8, 12, 16, 20], tailUp: [-10, -14, -6, 10, 28, 40] }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

const NUMBERS = Object.keys(POSES.stand).filter((k) => typeof POSES.stand[k as keyof Pose] === 'number') as Exclude<keyof Pose, 'tailSide' | 'tailUp'>[];
export const copyPose = (p: Pose): Pose => ({ ...p, tailSide: [...p.tailSide], tailUp: [...p.tailUp] });
/** Brings `from` a share of the way to `to`. */
export function blendPose(from: Pose, to: Pose, k: number, tail = k): void {
  for (const n of NUMBERS) from[n] += (to[n] - from[n]) * k;
  for (let i = 0; i < 6; i++) { from.tailSide[i] += (to.tailSide[i] - from.tailSide[i]) * tail; from.tailUp[i] += (to.tailUp[i] - from.tailUp[i]) * tail; }
}

/** What goes on over the pose: steps, looks, breath. */
export interface Motion {
  /** Where in the step cycle, 0..1; how long a cycle takes; how much of the walking is done, 0..1. */
  phase: number; period: number; going: number;
  /** Speed forward (m/s) and turning (radians per second). */
  speed: number; turn: number;
  look: number; nod: number; time: number;
  /** 0..1: washing its face with the right paw. */
  wash: number;
  /** How much higher the ground is under each foot than the level it stands on; in the order of `feet`. */
  under: [number, number, number, number];
}
export const STILL: Motion = { under: [0, 0, 0, 0], phase: 0, period: 0.6, going: 0, speed: 0, turn: 0, look: 0, nod: 0, time: 0, wash: 0 };

/** Order of the feet at a walk: right hind, right fore, left hind, left fore. */
const BEAT = { fore: [0.25, 0.75], hind: [0, 0.5] };
/** At a trot opposite feet go together. */
const TROT = { fore: [0.5, 0.0], hind: [0, 0.5] };

const Y = new THREE.Vector3(0, 1, 0); const X = new THREE.Vector3(1, 0, 0);

/** Works out where every bone is. The matrices carry skin from where it rests to where it goes, in the cat's own frame (feet at y = 0, facing -z). */
export class CatBody {
  readonly bones = REST.map(() => new THREE.Matrix4());
  /** The feet, as last worked out: right fore, right hind, left fore, left hind. */
  readonly feet = [0, 1, 2, 3].map(() => new THREE.Vector3());
  /** How far a leg had to be stretched beyond its length, at most; for the tests. */
  strain = 0;

  solve(p: Pose, m: Motion): void {
    const { feet } = this; this.strain = 0;
    const go = m.going; const cycle = m.phase * Math.PI * 2; const trot = THREE.MathUtils.smoothstep(m.speed, 0.7, 0.95); const duty = 0.62 - 0.14 * trot;
    // Hips and shoulders swing against each other, the back dips twice in each cycle.
    const sway = 0.075 * go * Math.sin(cycle + 0.6); const dip = 0.0035 * go * Math.sin(cycle * 2 + 0.4) * (1 + trot); const bend = THREE.MathUtils.clamp(m.turn * 0.13, -0.32, 0.32); const breath = Math.sin(m.time * 2.1) * 0.0012;
    const hip = new THREE.Vector3(0.004 * go * Math.sin(cycle), p.hipY + dip, p.hipZ); const chest = new THREE.Vector3(-0.003 * go * Math.sin(cycle), p.chestY - dip * 0.6 + breath, p.chestZ);
    const turned = (up: number, yaw: number, roll = 0): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(up, yaw, roll, 'YXZ'));
    const qHip = turned(p.hipUp, sway - bend, 0.05 * go * Math.sin(cycle)); const qChest = turned(p.chestUp, -sway * 0.7 + bend, -0.035 * go * Math.sin(cycle));
    // Turning, the trunk curves: the breast leads, the rump follows.
    chest.x -= Math.sin(bend) * 0.05; hip.x -= Math.sin(bend) * 0.035;
    this.place(0, HIP, hip, qHip); this.place(2, CHEST, chest, qChest);
    const mid = hip.clone().add(chest).multiplyScalar(0.5); mid.y += MID.y - (HIP.y + CHEST.y) / 2 + p.arch + breath; this.place(1, MID, mid, qHip.clone().slerp(qChest, 0.5));

    // Neck and head: a look to the side is shared between them.
    const neck = this.carry(2, NECK); const washing = m.wash * (0.12 * Math.sin(m.time * 14)); const lookNeck = m.look * 0.45; const neckUp = p.neckUp - m.wash * 0.75 + m.nod * 0.25 + 0.03 * go * Math.sin(cycle * 2 + 1.2);
    const qNeck = turned(neckUp - NECK_UP, bend * 1.2 + lookNeck); this.place(3, NECK, neck, qNeck);
    const top = neck.clone().add(new THREE.Vector3(0, Math.sin(neckUp), -Math.cos(neckUp)).applyAxisAngle(Y, bend * 1.2 + lookNeck).multiplyScalar(NECK_LONG));
    this.place(4, HEAD, top, turned(-p.headDown + m.nod - m.wash * 0.35 + washing, bend * 1.3 + m.look - m.wash * 0.28, 0.16 * m.wash));

    // The tail, piece by piece from its root; each piece a little later than the one before.
    let at = this.carry(0, TAIL[0]); const q = qHip.clone(); const now = new THREE.Vector3(); const next = new THREE.Vector3(); const bow = new THREE.Quaternion();
    for (let i = 0; i < 6; i++) {
      const long = TAIL[i].distanceTo(TAIL[i + 1]); const lively = p.tailUp[2] > 0.5 ? 1 : 0.5;
      const side = p.tailSide[i] + (i / 5) * (0.20 * lively * Math.sin(m.time * 1.3 - i * 0.55) + 0.12 * go * Math.sin(cycle - i * 0.7)) + (i > 3 ? 0.14 * Math.sin(m.time * 0.9 - i) : 0) - bend * 0.8; const up = p.tailUp[i] + (i / 5) * 0.08 * Math.sin(m.time * 0.8 - i * 0.6);
      const to = at.clone().add(new THREE.Vector3(Math.sin(side) * Math.cos(up), Math.sin(up), Math.cos(side) * Math.cos(up)).multiplyScalar(long)); to.y = Math.max(0.0165, to.y);
      // Bent on from the piece before, never twisted.
      now.subVectors(TAIL[i + 1], TAIL[i]).normalize().applyQuaternion(q); q.premultiply(bow.setFromUnitVectors(now, next.subVectors(to, at).normalize())); this.place(5 + i, TAIL[i], at, q); at = to;
    }

    SIDES.forEach((s, k) => {
      const bone = LEGS + k * 6;
      // How the ground passes under a foot while it bears weight; in the air it swings back to where it will stand next.
      const step = (x: number, z: number, beat: number, high: number): { x: number; y: number; z: number; air: number } => {
        const u = THREE.MathUtils.euclideanModulo(m.phase + beat, 1); const vx = m.turn * z; const vz = -m.speed - m.turn * x; const reach = m.period * duty * go; let along: number; let air = 0;
        if (u < duty) along = 0.5 - u / duty; else { const w = (u - duty) / (1 - duty); along = -0.5 + w * w * (3 - 2 * w); air = Math.sin(Math.PI * w); }
        return { x: x + vx * reach * along, y: air * high * go, z: z + vz * reach * along, air: air * go };
      };
      const mixBeat = (a: number[], b: number[]): number => { let d = b[k] - a[k]; if (d > 0.5) d -= 1; if (d < -0.5) d += 1; return a[k] + d * trot; };
      // Fore: shoulder blade, elbow, wrist, paw.
      const f = step(p.foreX * s, p.foreZ, mixBeat(BEAT.fore, TROT.fore), 0.030); const washes = s > 0 ? m.wash : 0;
      const paw = new THREE.Vector3(f.x, 0.014 + f.y + m.under[k * 2], f.z); let down = p.foreDown + f.air * 0.75;
      if (washes) { paw.lerp(new THREE.Vector3(0.020, 0.205 + 0.016 * Math.sin(m.time * 7), -0.135), washes); down += (-0.9 - down) * washes; }
      const wrist = paw.clone().add(new THREE.Vector3(0, Math.sin(down), Math.cos(down)).multiplyScalar(0.034));
      const shoulder = this.carry(2, REST[bone].a); const lean = f.z - p.foreZ; shoulder.z += lean * 0.24; shoulder.y += 0.007 * go * (f.air ? 0.3 : 1) - Math.abs(lean) * 0.05;
      const elbow = this.joint(shoulder, wrist, REST[bone].a.distanceTo(REST[bone].b), REST[bone + 1].a.distanceTo(REST[bone + 1].b), new THREE.Vector3(0.10 * s, -0.25, 1));
      this.span(bone, shoulder, elbow, X); this.span(bone + 1, elbow, wrist, X); this.span(bone + 2, wrist, paw, X); feet[k * 2].copy(paw);
      // Hind: hip, knee, hock, toes.
      const h = step(p.hindX * s, p.hindZ, mixBeat(BEAT.hind, TROT.hind), 0.024); const toe = new THREE.Vector3(h.x, 0.014 + h.y + m.under[k * 2 + 1], h.z); const push = (p.hindZ - h.z) * go;
      // The heel lifts as the leg is left behind.
      const heel = THREE.MathUtils.clamp(p.hindUp + h.air * 0.25 - push * 2.6, 0.1, 1.75);
      const hock = toe.clone().add(new THREE.Vector3(0, Math.sin(heel), Math.cos(heel)).multiplyScalar(0.0615)); const socket = this.carry(0, REST[bone + 3].a);
      const knee = this.joint(socket, hock, REST[bone + 3].a.distanceTo(REST[bone + 3].b), REST[bone + 4].a.distanceTo(REST[bone + 4].b), new THREE.Vector3(0.22 * s, 0.25, -1));
      this.span(bone + 3, socket, knee, X); this.span(bone + 4, knee, hock, X); this.span(bone + 5, hock, toe, X); feet[k * 2 + 1].copy(toe);
    });
  }

  /** Where a place on the body at rest has gone with bone `i`. */
  private carry(i: number, rest: V3): V3 { return rest.clone().applyMatrix4(this.bones[i]); }
  private place(i: number, rest: V3, at: V3, q: THREE.Quaternion): void {
    this.bones[i].makeRotationFromQuaternion(q).setPosition(at.clone().sub(rest.clone().applyQuaternion(q)));
  }
  /** Lays bone `i` from `a` toward `b`; `side` keeps it from twisting. */
  private span(i: number, a: V3, b: V3, side: V3): void {
    const frame = (p: V3, q: V3): THREE.Matrix4 => { const y = q.clone().sub(p).normalize(); const x = side.clone().addScaledVector(y, -side.dot(y)); if (x.lengthSq() < 0.02) x.set(0, 0, 1).addScaledVector(y, -y.z); x.normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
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

/** Ties every corner of the skin to the bones near it. Returns up to four of them with their shares. */
export function bindSkin(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute): { skinIndex: Uint16Array; skinWeight: Float32Array } {
  const n = position.count; let w = new Float32Array(n * BONES); const p = new THREE.Vector3(); const line = new THREE.Line3(); const near = new THREE.Vector3(); const d = new Float32Array(BONES);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(position, i);
    let least = 9;
    REST.forEach((b, k) => {
      line.set(b.a, b.b).closestPointToPoint(p, true, near); d[k] = near.distanceTo(p) - b.thick;
      // Left is left. And what lies behind the tail's root is tail only close by.
      if (k >= LEGS && Math.sign(b.a.x) !== Math.sign(p.x) && Math.abs(p.x) > 0.003) d[k] += 0.05;
      least = Math.min(least, d[k]);
    });
    // The head's own skin goes with the head and nothing else.
    const headed = p.z < -0.140 && (p.distanceTo(HEAD) < 0.056 || p.y > 0.286);
    let sum = 0;
    for (let k = 0; k < BONES; k++) { const soft = k < 3 ? 0.014 : 0.006; const s = headed && k !== 4 ? 0 : Math.exp(-Math.max(0, d[k] - least) / soft); w[i * BONES + k] = s; sum += s; }
    for (let k = 0; k < BONES; k++) w[i * BONES + k] /= sum;
  }
  // Evened out over the skin, so that nothing creases sharply. Corners at one place count as one.
  const same = new Map<string, number>(); const one = new Int32Array(n);
  for (let i = 0; i < n; i++) { const key = `${Math.round(position.getX(i) * 2e4)},${Math.round(position.getY(i) * 2e4)},${Math.round(position.getZ(i) * 2e4)}`; const seen = same.get(key); one[i] = seen ?? i; if (seen === undefined) same.set(key, i); }
  for (let round = 0; round < 5; round++) {
    const next = new Float32Array(w.length); const count = new Float32Array(n);
    for (let t = 0; t < index.count; t += 3) for (let e = 0; e < 3; e++) {
      const a = one[index.getX(t + e)]; const b = one[index.getX(t + (e + 1) % 3)]; count[a]++; count[b]++;
      for (let k = 0; k < BONES; k++) { next[a * BONES + k] += w[b * BONES + k]; next[b * BONES + k] += w[a * BONES + k]; }
    }
    for (let i = 0; i < n; i++) { const o = one[i]; if (count[o]) for (let k = 0; k < BONES; k++) next[i * BONES + k] = 0.5 * w[o * BONES + k] + 0.5 * next[o * BONES + k] / count[o]; else for (let k = 0; k < BONES; k++) next[i * BONES + k] = w[o * BONES + k]; }
    // Doubled corners take over what the first of them has come to.
    w = settle(next, one, n);
  }
  const skinIndex = new Uint16Array(n * 4); const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const best = Array.from({ length: BONES }, (_, k) => k).sort((a, b) => w[i * BONES + b] - w[i * BONES + a]).slice(0, 4); const sum = best.reduce((s, k) => s + w[i * BONES + k], 0);
    best.forEach((k, j) => { skinIndex[i * 4 + j] = k; skinWeight[i * 4 + j] = w[i * BONES + k] / sum; });
  }
  return { skinIndex, skinWeight };
}
function settle(w: Float32Array, one: Int32Array, n: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(w.length);
  for (let i = 0; i < n; i++) out.set(w.subarray(one[i] * BONES, one[i] * BONES + BONES), i * BONES);
  return out;
}
