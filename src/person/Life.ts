import * as THREE from 'three';
import type { Pose } from './rig';

type V3 = THREE.Vector3; type Q = THREE.Quaternion;
const { lerp } = THREE.MathUtils; const RAD = Math.PI / 180; const TURN = 2 * Math.PI;
const X = new THREE.Vector3(1, 0, 0); const Y = new THREE.Vector3(0, 1, 0); const Z = new THREE.Vector3(0, 0, 1);

/** The turn that `v`, an axis as long as the angle, stands for. */
function turned(v: V3, out: Q): Q { const a = v.length(); return a < 1e-9 ? out.identity() : out.setFromAxisAngle(axis.copy(v).divideScalar(a), a); }

/** Something that hangs on a spring: it follows where it is wanted, a little late, and swings a little past it. */
export class Spring {
  private readonly q = new THREE.Quaternion(); private readonly w = new THREE.Vector3(); private set = false;
  reset(): void { this.set = false; }
  /** `rate`: how often it would swing by itself in a second; `calm`: 1 not past it at all; `push`: what throws it, radians/s². */
  follow(dt: number, to: Q, rate: number, calm: number, push: V3 | null): void {
    const { q, w } = this; if (!this.set) { q.copy(to); w.set(0, 0, 0); this.set = true; return; } const k = (TURN * rate) ** 2; const c = 2 * calm * TURN * rate;
    for (let left = Math.min(dt, 0.1); left > 1e-6;) {
      const h = Math.min(left, 1 / 120); left -= h; d.copy(to).multiply(e.copy(q).conjugate()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const s = Math.hypot(d.x, d.y, d.z); v.set(d.x, d.y, d.z).multiplyScalar(s < 1e-7 ? 2 : 2 * Math.atan2(s, d.w) / s);
      // Damped by what comes after the step, so that it never runs away.
      w.addScaledVector(v, k * h); if (push) w.addScaledVector(push, h); w.multiplyScalar(1 / (1 + c * h)); q.premultiply(turned(v.copy(w).multiplyScalar(h), e)).normalize();
    }
    to.copy(q);
  }
}

/** Slow wandering between -1 and 1 that never quite repeats. */
const drift = (t: number, k: number): number => 0.5 * Math.sin(t * (0.37 + 0.05 * k) + k * 1.7) + 0.32 * Math.sin(t * (0.83 - 0.07 * k) + k * 2.9) + 0.18 * Math.sin(t * 1.71 + k * 4.1);

/** What never stops in somebody who does nothing: breath, small shifts of weight and hands, arms that swing on after the body has stopped. */
export class Life {
  /** 0..1: out of breath from running. */
  puffed = 0;
  private t = 0; private breath = 0;
  private readonly arms = Array.from({ length: 8 }, () => new Spring());
  reset(): void { for (const s of this.arms) s.reset(); }

  /** `much`: how much of the breathing shows, 0..1. `lie`: on the back, where the belly does it. `run`: 0..1. */
  breathe(dt: number, pose: Pose, much: number, lie: number, run: number): void {
    this.t += dt; this.puffed += (run - this.puffed) * (1 - Math.exp(-dt / (run > this.puffed ? 6 : 9))); this.breath = (this.breath + dt * lerp(0.23, 0.62, this.puffed)) % 1; const { turn, hands } = pose; const { t } = this;
    // In faster than out, and a little rest before the next.
    const b = this.breath; const full = b < 0.4 ? 0.5 - 0.5 * Math.cos(Math.PI * b / 0.4) : b < 0.86 ? 0.5 + 0.5 * Math.cos(Math.PI * (b - 0.4) / 0.46) : 0; const deep = full * much * lerp(1, 2.4, this.puffed);
    turn[1].multiply(q.setFromAxisAngle(X, 0.5 * RAD * deep * (1 + lie))); turn[3].multiply(q.setFromAxisAngle(X, 1.3 * RAD * deep * (1 - 0.6 * lie))); turn[4].multiply(q.setFromAxisAngle(X, -1.5 * RAD * deep * (1 - 0.6 * lie)));
    for (const k of [0, 1]) turn[k ? 11 : 7].premultiply(q.setFromAxisAngle(Z, (k ? 1 : -1) * 1.7 * RAD * deep));
    turn[1].multiply(q.setFromAxisAngle(Y, 0.9 * RAD * much * drift(t, 1))); turn[2].multiply(q.setFromAxisAngle(Z, 0.6 * RAD * much * drift(t, 2))); turn[5].multiply(q.setFromAxisAngle(Y, 1.4 * RAD * much * drift(t, 3))); turn[6].multiply(q.setFromAxisAngle(Z, 1.0 * RAD * much * drift(t, 4))).multiply(q.setFromAxisAngle(X, 0.9 * RAD * much * drift(t, 5)));
    for (const k of [0, 1]) { const o = k ? 11 : 7; turn[o + 1].premultiply(q.setFromAxisAngle(X, 1.0 * RAD * much * drift(t, 6 + k))); turn[o + 3].multiply(q.setFromAxisAngle(Z, 2.0 * RAD * much * drift(t, 8 + k))); for (let i = 0; i < 4; i++) hands[k * 6 + i] += 2.6 * RAD * much * drift(t * 1.3, 10 + i + 5 * k); }
  }

  /** Arms follow what they are to do as arms of flesh do. `ahead`: how hard the body is pushed forward (m/s²); `spin`: how hard it is turned to the left (radians/s²). */
  swing(dt: number, pose: Pose, rate: number, calm: number, ahead: number, spin: number): void {
    for (const k of [0, 1]) for (let i = 0; i < 4; i++) {
      const loose = i === 1 ? 1 : i === 2 ? 0.7 : 0; push.set(-loose * (ahead + (k ? 1 : -1) * 0.2 * spin) / 0.65, 0, 0); this.arms[k * 4 + i].follow(dt, pose.turn[(k ? 11 : 7) + i], rate * (i === 3 ? 1.25 : 1), i === 3 ? Math.min(calm, 0.6) : calm, loose ? push : null);
    }
  }
}
const axis = new THREE.Vector3(); const v = new THREE.Vector3(); const push = new THREE.Vector3(); const d = new THREE.Quaternion(); const e = new THREE.Quaternion(); const q = new THREE.Quaternion();
