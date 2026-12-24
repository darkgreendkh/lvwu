import { PARTS, POSES, type Motion, type Part, type Pose, type PoseName, copyPose } from './CatBody';

type Window = readonly [from: number, to: number];
/** How it gets from one pose into another: how long that takes, and in which share of the time each part of it moves. Feet are set down elsewhere one after the other: right fore, right hind, left fore, left hind. */
interface Plan { seconds: number; hip: Window; chest: Window; head: Window; tail: Window; feet: readonly [Window, Window, Window, Window] }
const PLANS = {
  /** Hind feet come forward, the rump goes down, then the forefeet are drawn in under the breast. */
  sit: { seconds: 1.25, hip: [0.08, 0.80], chest: [0.12, 0.92], head: [0.15, 1], tail: [0.35, 1.5], feet: [[0.58, 0.82], [0.02, 0.38], [0.74, 1], [0.20, 0.56]] },
  /** Breast first, sliding down behind the forepaws; then the rump, a little to the side. */
  down: { seconds: 1.75, hip: [0.30, 0.90], chest: [0.05, 0.68], head: [0.05, 0.9], tail: [0.45, 1.4], feet: [[0.00, 0.30], [0.40, 0.72], [0.22, 0.52], [0.55, 0.88]] },
  /** Rump first a little, then the breast is heaved up. */
  up: { seconds: 1.05, hip: [0.12, 0.92], chest: [0.00, 0.72], head: [0.0, 0.7], tail: [0.2, 1.7], feet: [[0.30, 0.62], [0.42, 0.78], [0.48, 0.80], [0.60, 0.96]] },
  /** Among poses on its feet, or among those of one that lies already. */
  shift: { seconds: 0.62, hip: [0, 1], chest: [0, 1], head: [0, 0.9], tail: [0, 1.8], feet: [[0, 0.5], [0.25, 0.75], [0.4, 0.9], [0.5, 1]] },
  /** Folding the paws in, sinking into sleep. */
  settle: { seconds: 2.6, hip: [0.1, 0.9], chest: [0.15, 1], head: [0.25, 1], tail: [0, 1.2], feet: [[0.02, 0.36], [0.3, 0.7], [0.36, 0.72], [0.4, 0.8]] },
  /** Forelegs walk out, the breast sinks between them. */
  stretch: { seconds: 1.3, hip: [0.0, 0.85], chest: [0.1, 1], head: [0.3, 1], tail: [0.2, 1.1], feet: [[0.0, 0.40], [0.1, 0.4], [0.28, 0.68], [0.2, 0.5]] },
} as const satisfies Record<string, Plan>;

const LYING: PoseName[] = ['lie', 'loaf', 'doze'];
export const isDown = (p: PoseName): boolean => p === 'sit' || LYING.includes(p);
const planFor = (from: PoseName, to: PoseName): Plan => (to === 'stretch' ? PLANS.stretch : LYING.includes(to) ? (LYING.includes(from) ? PLANS.settle : PLANS.down) : to === 'sit' ? PLANS.sit : isDown(from) ? PLANS.up : PLANS.shift);

/** Starts gently and comes to rest gently. */
const ease = (t: number, [a, b]: Window): number => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * k * (k * (k * 6 - 15) + 10); };

/** Carries the pose from where it is into the one wanted, each part in its own time, as weight goes over from one foot to the next. */
export class Course {
  to: PoseName = 'sit';
  private from: Pose; private t = 9; private plan: Plan = PLANS.shift; private left: [number, number][] = [];
  constructor(private readonly pose: Pose, private readonly shift: Motion['shift']) { this.from = copyPose(pose); }

  /** At once, without getting there. */
  jump(to: PoseName): void { this.to = to; this.t = 9; Object.assign(this.pose, copyPose(POSES[to])); for (const s of this.shift) s.fill(0); }
  get done(): boolean { return this.t >= 1.8; }

  take(to: PoseName): void {
    if (to === this.to) return;
    this.plan = planFor(this.to, to); this.from = copyPose(this.pose); this.left = this.shift.map((s) => [...s]); this.to = to; this.t = 0;
  }

  update(dt: number): void {
    if (this.done) return;
    const { pose, from, plan, shift, left } = this; const to: Pose = POSES[this.to]; this.t += dt / plan.seconds; const { t } = this;
    const lay = (part: Part, k: number): void => { for (const n of PARTS[part]) pose[n] = from[n] + (to[n] - from[n]) * k; };
    for (const part of ['hip', 'chest', 'head'] as const) lay(part, ease(t, plan[part]));
    (['fore', 'hind'] as const).forEach((part, i) => {
      const k = [plan.feet[i], plan.feet[i + 2]].map((w) => ease(t, w)); const mean = (k[0] + k[1]) / 2; lay(part, mean); const [z, x] = part === 'fore' ? ['foreZ', 'foreX'] as const : ['hindZ', 'hindX'] as const; const way = to[z] - from[z];
      // Each foot is lifted over to its new place while the other bears weight.
      const high = Math.min(0.020, Math.max(0, Math.hypot(way, to[x] - from[x]) - 0.004) * 0.45);
      k.forEach((one, s) => { const f = shift[i + s * 2]; const l = left[i + s * 2]; f[0] = way * (one - mean) + l[0] * (1 - one); f[1] = high * Math.sin(Math.PI * one) + l[1] * (1 - one); });
    });
    const k = ease(t, plan.tail); for (let i = 0; i < pose.tailUp.length; i++) { pose.tailUp[i] = from.tailUp[i] + (to.tailUp[i] - from.tailUp[i]) * k; pose.tailSide[i] = from.tailSide[i] + (to.tailSide[i] - from.tailSide[i]) * k; }
  }
}
