import * as THREE from 'three';
import type { Body, Grasp } from './Body';
import { HAND, HANDS, SIDES, framed, joint, type Build } from './rig';

type V3 = THREE.Vector3;
const { smootherstep } = THREE.MathUtils; const RAD = Math.PI / 180;
/** Seconds until a hand is there, that it stays, and that it takes to come back. */
export const TOUCH = 0.25; const STAYS = 0.12; const BACK = 0.42;
/** Seconds to take hold of something, and to let go. */
const HOLD = 0.28; const LEAVE = 0.34;
/** Pointing, the other fingers drawn in a little; from index to little one, spread, thumb: degrees. */
const POINTS = [6, 24, 34, 42, 2, 16].map((a) => a * RAD);

interface Reach { k: 0 | 1; readonly at: V3; then: (() => void) | null; t: number }
/** Says every moment where a hand that holds something is to be. */
export type Hold = (body: Body, g: Grasp) => void;

/** What the hands do besides swinging along: reach out and touch, hold things, follow them. */
export class Hands {
  body: Body | null = null;
  private reaching: Reach | null = null;
  private readonly holds: [Hold | null, Hold | null] = [null, null]; private readonly held = [0, 0];

  /** Whether a hand has something in it. */
  full(k: 0 | 1): boolean { return this.holds[k] !== null; }

  /** Reaches for a place in the world; `then` happens when the hand is there. */
  touch(at: V3, then: () => void): void {
    this.finish(); const { body } = this; if (!body) { then(); return; }
    const aside = (at.x - body.root.x) * Math.cos(body.heading) - (at.z - body.root.z) * Math.sin(body.heading); const near = Math.hypot(at.x - body.root.x, at.z - body.root.z);
    const k = this.full(1) ? 0 : this.full(0) ? 1 : aside < -0.45 * near ? 0 : 1; this.reaching = { k, at: at.clone(), then, t: 0 };
  }
  /** Has a hand hold something from now on, or let it go. */
  hold(k: 0 | 1, how: Hold | null): void { this.holds[k] = how; if (how) this.last[k] = how; }
  private readonly last: [Hold | null, Hold | null] = [null, null];

  /** Whatever was reached for happens now. */
  private finish(): void { const r = this.reaching; if (r?.then) { const { then } = r; r.then = null; then(); } }
  /** Empty hands, hanging down; nothing more happens. */
  reset(): void { this.reaching = null; this.holds.fill(null); this.held.fill(0); if (this.body) for (const g of this.body.hands) g.share = 0; }

  /** Before the body is laid out. */
  update(dt: number): void {
    const r = this.reaching; if (r) { r.t += dt; if (r.t >= TOUCH - 1e-9) this.finish(); if (this.reaching === r && r.t > TOUCH + STAYS + BACK) this.reaching = null; }
    for (const k of [0, 1] as const) this.held[k] = THREE.MathUtils.clamp(this.held[k] + (this.holds[k] ? dt / HOLD : -dt / LEAVE), 0, 1);
  }

  /** Once the body stands and the arms are still to be laid out. */
  aim(): void {
    const { body, reaching: r } = this; if (!body) return;
    for (const k of [0, 1] as const) {
      const g = body.hands[k]; g.share = 0;
      if (this.held[k] > 0) { this.last[k]?.(body, g); g.share = smootherstep(this.held[k], 0, 1); continue; }
      if (r?.k !== k) continue; g.share = r.t < TOUCH + STAYS ? smootherstep(r.t / TOUCH, 0, 1) : 1 - smootherstep((r.t - TOUCH - STAYS) / BACK, 0, 1); point(body, k, r.at, g);
    }
  }
}

const from = new THREE.Vector3(); const along = new THREE.Vector3(); const palm = new THREE.Vector3(); const tip = new THREE.Vector3();
const still = new THREE.Quaternion(); const spare = new Float64Array(HAND); const lengths = new WeakMap<Build, [V3, V3]>();
/** The tip of the forefinger from the wrist, pointing, in a hand as the T-pose has it: found out by trying. */
function finger(body: Body, k: 0 | 1, out: V3): V3 {
  const { build, figure } = body; let got = lengths.get(build);
  if (!got) { got = [0, 1].map((n) => { const s = SIDES[n]; const hand = joint(`hand${s}`); figure.turn(hand, still); spare.set(POINTS); figure.fingers(n as 0 | 1, spare, 0); return figure.carry(joint(`index3${s}`), build.tips[`index${s}`], new THREE.Vector3()).sub(figure.at[hand]); }) as [V3, V3]; lengths.set(build, got); }
  return out.copy(got[k]);
}

/** A hand whose forefinger is at that place, or stretched out toward it. */
export function point(body: Body, k: 0 | 1, at: V3, g: Grasp): void {
  const { figure, build } = body; from.copy(figure.at[joint(`arm${SIDES[k]}`)]); along.copy(at).sub(from); along.normalize(); const most = build.upper + build.lower;
  // Fingers a little higher than the arm, the palm down and toward the thing.
  palm.set(0, -1, 0).addScaledVector(along, 0.35); along.y += 0.12; framed(along.normalize(), palm, HANDS[k], g.turn); finger(body, k, tip).applyQuaternion(g.turn);
  g.at.copy(at).sub(tip); const reach = g.at.distanceTo(from); if (reach > most * 0.97) g.at.sub(from).multiplyScalar(most * 0.97 / reach).add(from); for (let i = 0; i < HAND; i++) g.fingers[i] = POINTS[i];
}
