// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import type { Ground } from '../src/person/Gait';
import { reach } from '../src/person/ik';
import { PEOPLE, type Who } from '../src/person/people';
import { Build, joint } from '../src/person/rig';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const FLAT: Ground = { height: () => 0 };
let clips: Clips;
beforeAll(async () => { const b = readFileSync('public/assets/person/motions.bin'); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

/** Somebody who can be walked about without the house. */
function somebody(who: Who = 'woman', ground: Ground = FLAT) {
  const body = new Body(new Build(who), clips, ground); const d: Doing = { at: V(0, ground.height(0, 0, 0) ?? 0, 0), velocity: V(0, 0, 0), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 1, eyes: 1.5 };
  const steps: { t: number; foot: number }[] = []; let t = 0; body.gait.onStep = (foot) => steps.push({ t, foot });
  /** Goes on for `seconds` at (x, z) metres a second; `see` is called after every frame. */
  const go = (seconds: number, x: number, z: number, dt = 1 / 60, see?: (t: number) => void): void => {
    for (let s = 0; s < seconds - 1e-6; s += dt) {
      const k = 1 - Math.exp(-3 * dt / 0.24); d.velocity.x += (x - d.velocity.x) * k; d.velocity.z += (z - d.velocity.z) * k; if (!x && !z && d.velocity.length() < 0.01) d.velocity.set(0, 0, 0);
      d.at.x += d.velocity.x * dt; d.at.z += d.velocity.z * dt; const y = ground.height(d.at.x, d.at.z, d.at.y); if (y !== null) d.at.y = y; t += dt; body.update(dt, d); see?.(t);
    }
  };
  const { figure, build } = body; const at = (n: string): THREE.Vector3 => figure.at[joint(n)];
  /** Heel, ball and tip of a shoe, on its sole. */
  const sole = (k: 0 | 1): THREE.Vector3[] => { const s = 'LR'[k]; const side = k ? -1 : 1; const foot = at(`foot${s}`); const q = figure.full[joint(`foot${s}`)]; const toes = figure.full[joint(`toes${s}`)]; const ball = V(build.ball.x * side, build.ball.y, build.ball.z); const joined = ball.clone().applyQuaternion(q).add(foot); return [V(build.heel.x * side, build.heel.y, build.heel.z).applyQuaternion(q).add(foot), V(0, -(build.ankle + build.ball.y), 0).applyQuaternion(toes).add(joined), V(build.toe.x * side - ball.x, build.toe.y - ball.y, build.toe.z - ball.z).applyQuaternion(toes).add(joined)]; };
  return { body, d, go, steps, at, sole, ground, figure };
}

describe('standing about', () => {
  it('takes the weight from one leg to the other without swaying out over a foot', () => {
    for (const who of ['woman', 'man'] as const) { const p = somebody(who); let left = 0; let right = 0; p.go(60, 0, 0, 1 / 30, () => { const x = p.figure.at[joint('hips')].x - (p.at('footL').x + p.at('footR').x) / 2; left = Math.min(left, x); right = Math.max(right, x); }); expect(right - left, who).toBeGreaterThan(0.05); expect(Math.max(right, -left), who).toBeLessThan(0.075); }
  });
});

describe('a ponytail', () => {
  it('swings in one easy curve, never folded, walking, running and stopping', () => {
    const p = somebody(); let most = 0; const tails = [1, 2, 3, 4].map((n) => joint(`tail${n}`)); const a = V(0, 0, 0); const b = V(0, 0, 0);
    const see = (): void => { const at = tails.map((j) => p.figure.at[j]); for (let i = 1; i < 3; i++) most = Math.max(most, a.copy(at[i]).sub(at[i - 1]).angleTo(b.copy(at[i + 1]).sub(at[i])) * 180 / Math.PI); };
    p.go(0.5, 0, 0); p.go(4, 0, -1.9, 1 / 60, see); p.go(3, 0, -4, 1 / 60, see); p.go(2, 0, 0, 1 / 60, see); expect(most).toBeLessThan(38);
  });
});

describe('a limb of two pieces', () => {
  it('gets where it can, and stretches out where it cannot', () => {
    const mid = V(0, 0, 0); const end = V(0, 0, 0); const from = V(0.1, 0.8, 0); const long = 0.37; const short = 0.39;
    for (let i = 0; i < 400; i++) {
      const a = i * 2.4; const h = Math.cos(i * 0.37); const far = 0.05 + i * 0.003; const to = V(Math.sin(a) * Math.sqrt(1 - h * h), h, Math.cos(a) * Math.sqrt(1 - h * h)).multiplyScalar(far).add(from); reach(from, long, short, to, V(0, 0, -1), mid, end);
      expect(Number.isFinite(mid.x + mid.y + mid.z + end.x + end.y + end.z)).toBe(true); expect(mid.distanceTo(from)).toBeCloseTo(long, 5); expect(mid.distanceTo(end)).toBeCloseTo(short, 5);
      if (far > 0.06 && far < (long + short) * 0.98) expect(end.distanceTo(to), `${far.toFixed(3)} m away`).toBeLessThan(0.001);
      if (far > long + short) expect(end.distanceTo(from)).toBeGreaterThan((long + short) * 0.99);
    }
  });
});

describe('walking', () => {
  it('takes as many steps a second as people do at that speed', () => {
    for (const [speed, wanted, crouch] of [[2.1, 2.5, 0], [4.6, 3.0, 0], [0.9, 1.6, 1]] as const) for (const dt of [1 / 60, 0.1]) {
      const { d, go, steps } = somebody(); d.crouch = crouch; if (crouch) d.eyes = 0.95; go(2, 0, -speed, dt); steps.length = 0; go(10, 0, -speed, dt); expect(steps.length / 10, `${speed} m/s, ${dt.toFixed(3)} s`).toBeGreaterThan(wanted - 0.15); expect(steps.length / 10).toBeLessThan(wanted + 0.15);
      steps.forEach((s, i) => { if (i) expect(s.foot).not.toBe(steps[i - 1].foot); });
    }
  });

  for (const who of PEOPLE) for (const [name, speed, crouch] of [['walks', 2.1, 0], ['runs', 4.6, 0], ['creeps', 0.9, 1], ['strolls', 1.0, 0]] as const) {
    it(`${who} ${name} without sliding, sinking in or bending a knee backward`, () => {
      for (const dt of [1 / 60, 0.1]) {
        const p = somebody(who); p.d.crouch = crouch; if (crouch) p.d.eyes = 0.95; const { body, go, at, sole } = p; const held: (THREE.Vector3 | null)[] = [null, null]; let slip = 0; let deep = 0; let back = 0; let stretched = 0;
        go(5, 0, -speed, dt, () => {
          for (const k of [0, 1] as const) {
            const s = 'LR'[k]; const spots = sole(k); for (const q of spots) { deep = Math.min(deep, q.y); expect(Number.isFinite(q.x + q.y + q.z)).toBe(true); }
            const low = spots.reduce((a, b) => (b.y < a.y ? b : a)); const foot = body.gait.feet[k]; const which = spots.indexOf(low);
            // What touches the ground stays where it touches it.
            const mark = held[k]; if (foot.down && mark && mark.y === which) slip = Math.max(slip, Math.hypot(low.x - mark.x, low.z - mark.z)); held[k] = foot.down ? (mark && mark.y === which ? mark : V(low.x, which, low.z)) : null;
            const hip = at(`thigh${s}`); const knee = at(`shin${s}`); const ankle = at(`foot${s}`); const line = ankle.clone().sub(hip); const t = knee.clone().sub(hip).dot(line) / line.lengthSq(); const bend = knee.clone().sub(hip).addScaledVector(line, -t); back = Math.min(back, -bend.z);
            if (foot.down) stretched = Math.max(stretched, ankle.distanceTo(foot.ankle));
          }
        });
        expect(slip, `slides, ${dt.toFixed(3)}`).toBeLessThan(0.01); expect(deep, `sinks in, ${dt.toFixed(3)}`).toBeGreaterThan(-0.005); expect(back, 'knee').toBeGreaterThan(-0.01); expect(stretched, 'leg too short').toBeLessThan(0.02);
      }
    });
  }

  it('never jumps from one moment to the next', () => {
    const p = somebody(); const last = new Map<string, THREE.Vector3>(); let worst = ''; let most = 0;
    const see = (t: number): void => { for (const n of ['hips', 'head', 'footL', 'footR', 'shinL', 'shinR', 'handL', 'handR']) { const at = p.at(n); const was = last.get(n); if (was) { const far = at.distanceTo(was) * 60; const free = n.startsWith('foot') || n.startsWith('shin') ? 11 : 7; if (far / free > most) { most = far / free; worst = `${n} at ${t.toFixed(2)} s: ${far.toFixed(1)} m/s`; } } last.set(n, at.clone()); } };
    p.go(1, 0, 0, 1 / 60, see); p.go(1.3, 0, -2.1, 1 / 60, see); p.go(1.1, 0, -4.6, 1 / 60, see); p.go(0.7, 0, 0, 1 / 60, see); p.go(1, 2.1, 0, 1 / 60, see); p.go(1, 0, 2.1, 1 / 60, see); p.go(0.13, 0, -2.1, 1 / 60, see); p.go(1, 0, 0, 1 / 60, see); expect(most, worst).toBeLessThan(1);
  });

  it('stops on both feet and stands still', () => {
    for (const ahead of [0.31, 0.8, 1.13, 1.57]) {
      const p = somebody(); p.go(ahead, 0, -2.1); p.go(1.2, 0, 0); for (const k of [0, 1] as const) { expect(p.body.gait.feet[k].down).toBe(true); for (const q of p.sole(k)) expect(Math.abs(q.y)).toBeLessThan(0.012); }
      const feet = [p.at('footL').clone(), p.at('footR').clone()]; expect(Math.abs(feet[0].z - feet[1].z), `after ${ahead} s`).toBeLessThan(0.18); expect(feet[1].x - feet[0].x).toBeGreaterThan(0.1); expect(feet[1].x - feet[0].x).toBeLessThan(0.3); p.go(2, 0, 0); expect(p.at('footL').distanceTo(feet[0])).toBeLessThan(0.002);
    }
  });

  it('walks off from one leg without a jerk', () => {
    const p = somebody(); p.go(5.2, 0, 0); expect(Math.abs(p.body.pose.hips.x)).toBeGreaterThan(0.05); let last = p.at('hips').clone(); let fast = 0; p.go(0.8, 0, -2, 1 / 60, () => { const now = p.at('hips').clone(); fast = Math.max(fast, now.distanceTo(last) * 60); last = now; }); expect(fast).toBeLessThan(2.6);
  });
  it('turns the trunk first and the feet after it', () => {
    const p = somebody(); p.go(1, 0, 0); const feet = [p.at('footL').clone(), p.at('footR').clone()]; p.d.look = 0.6; p.go(0.6, 0, 0); expect(p.at('footL').distanceTo(feet[0])).toBeLessThan(0.002);
    p.d.look = 1.6; p.go(1.8, 0, 0); expect(p.body.heading).toBeGreaterThan(1.3); for (const k of [0, 1] as const) { const f = V(0, 0, -1).applyQuaternion(p.body.figure.full[joint(`foot${'LR'[k]}`)]); expect(Math.atan2(-f.x, -f.z)).toBeGreaterThan(1.0); expect(p.body.gait.feet[k].down).toBe(true); }
  });

  it('keeps the eyes where the walker has them, seen from inside', () => {
    const p = somebody(); p.go(3, 0, -2.1, 1 / 60, (t) => { if (t < 1) return; const e = p.body.eyes; expect(Math.hypot(e.x - p.d.at.x, e.z - p.d.at.z)).toBeLessThan(0.04); expect(Math.abs(e.y - p.d.at.y - 1.5)).toBeLessThan(0.07); });
    p.d.crouch = 1; p.d.eyes = 0.95; p.go(1, 0, 0); expect(Math.abs(p.body.eyes.y - 0.95)).toBeLessThan(0.03); p.go(3, 0, -0.9, 1 / 60, (t) => { if (t > 6) expect(Math.abs(p.body.eyes.y - 0.95)).toBeLessThan(0.05); });
  });
});

describe('stairs', () => {
  // Like those in the house: treads 0.3 deep, 0.176 high; the walker himself is carried by a slope through their edges.
  const RISE = 0.17647; const tread = (z: number): number => Math.max(0, Math.min(9, Math.floor((-1 - z) / 0.3) + 1)); const stairs: Ground = { height: (_x, z) => tread(z) * RISE, tread: (_x, z) => { const n = tread(z); return n > 0 && n < 9 ? { y: n * RISE, z0: -1 - n * 0.3, z1: -1 - (n - 1) * 0.3, up: -1, rise: RISE } : null; } };
  const slope = (z: number): number => Math.max(0, Math.min(9 * RISE, (-1 - z + 0.3) / 0.3 * RISE));
  it('are landed on with both feet after a fall, walking on at once', () => {
    for (const drop of [0.35, 0.8, 1.4]) for (let start = 0; start < 0.6; start += 0.1) {
      const edge = -2 - start; const p = somebody('man', { height: (_x, z) => (z < edge ? 0 : drop) }); const { d, body } = p; d.at.set(0, drop, 0); body.reset(d); let fall = 0; let high = -9; let since = 0;
      for (let i = 0; i < 200; i++) {
        const v = 1.7; d.velocity.set(0, 0, -v); d.at.z -= v / 60; const to = d.at.z < edge ? 0 : drop; if (d.at.y > to + 1e-6) { fall -= 9.8 / 60; d.at.y = Math.max(to, d.at.y + fall / 60); } d.grounded = d.at.y <= to + 1e-6; d.rise = d.grounded ? 0 : fall; if (d.grounded) fall = 0;
        body.update(1 / 60, d); if (d.at.z < edge && d.grounded) { since++; if (since > 6) for (const s of 'LR') high = Math.max(high, p.at(`foot${s}`).y - p.at(`thigh${s}`).y); }
      }
      expect(high, `${drop} m, ${start.toFixed(1)}`).toBeLessThan(-0.35);
    }
  });

  it('are set out on from any spot of the landing, up or down, with no foot flying up', () => {
    for (const who of ['woman', 'man'] as const) for (const up of [true, false]) for (let from = 0.05; from < 1; from += 0.12) {
      const p = somebody(who, stairs); const { d, body } = p; const way = up ? -1 : 1; d.at.set(0, up ? 0 : 9 * RISE, up ? -1 + from : -3.7 - from); d.look = up ? 0 : Math.PI; body.reset(d); let high = -9; let v = 0;
      for (let i = 0; i < 140; i++) { v += (1.6 - v) * 0.12; if (i < 30) v = 0; const z = d.at.z + v * way / 60; d.velocity.set(0, 0, v * way); d.at.z = z; d.at.y = Math.max(0, Math.min(9 * RISE, (-0.85 - z) / 0.3 * RISE)); d.stairs = d.at.y > 0.02 && d.at.y < 9 * RISE - 0.02; body.update(1 / 60, d); for (const s of 'LR') high = Math.max(high, p.at(`foot${s}`).y - p.at(`thigh${s}`).y); }
      expect(high, `${who} ${up ? 'up' : 'down'} from ${from.toFixed(2)}`).toBeLessThan(-0.11);
    }
  });

  it('are gone down without pulling the feet up under the seat', () => {
    for (const who of ['woman', 'man'] as const) {
      const p = somebody(who, stairs); const { d, body } = p; d.at.set(0, 9 * RISE, -4.4); d.look = Math.PI; body.reset(d); let least = 9; let y = 9 * RISE;
      for (let i = 0; i < 400; i++) { const z = d.at.z + 1.5 / 60; if (z > 0.6) break; d.velocity.set(0, 0, 1.5); d.at.z = z; y = Math.max(0, Math.min(9 * RISE, (-0.85 - z) / 0.3 * RISE)); d.at.y = y; d.stairs = y > 0.02 && y < 9 * RISE - 0.02; body.update(1 / 60, d); if (d.stairs) for (const s of 'LR') least = Math.min(least, p.at(`thigh${s}`).distanceTo(p.at(`foot${s}`))); }
      // Two treads at a time leave at most 0.59 of the leg; folded up under the seat it was 0.33.
      expect(least / (body.build.thigh + body.build.shin), who).toBeGreaterThan(0.53);
    }
  });

  for (const up of [true, false]) it(`climbs ${up ? 'up' : 'down'} two at a time, each foot whole on a tread`, () => {
    const p = somebody('woman', stairs); const { d, body } = p; d.at.set(0, up ? 0 : 9 * RISE, up ? 0.4 : -4.4); d.look = up ? 0 : Math.PI; body.reset(d); let deep = 0; const trod: number[] = []; const was = [true, true]; const way = up ? -1 : 1;
    for (let t = 0; t < 4.2; t += 1 / 60) {
      const on = d.at.y > 0.02 && d.at.y < 9 * RISE - 0.02; const v = (on ? 1.5 : 1.8) * way; const z = d.at.z + v / 60; if (z < -4.6 || z > 0.6) break; d.velocity.set(0, 0, v); d.at.z = z; d.at.y = slope(z); d.stairs = on; body.update(1 / 60, d);
      for (const k of [0, 1] as const) { const f = body.gait.feet[k]; if (f.down && !was[k]) { const spots = p.sole(k); const zs = spots.map((q) => q.z); const n = tread((zs[0] + zs[2]) / 2); if (n > 0 && n < 9) { trod.push(n); expect(Math.max(...zs), `tread ${n}`).toBeLessThan(-1 - (n - 1) * 0.3 + 0.03); expect(Math.min(...zs)).toBeGreaterThan(-1 - n * 0.3 - 0.03); } } was[k] = f.down; for (const q of p.sole(k)) deep = Math.min(deep, q.y - stairs.height(q.x, q.z, 0)!); }
    }
    expect(trod.length).toBeGreaterThanOrEqual(3); trod.forEach((n, i) => { if (i) expect(Math.abs(n - trod[i - 1]), trod.join()).toBeLessThanOrEqual(3); }); expect(deep).toBeGreaterThan(-0.04);
  });
});

it('hands keep out of the clothes, whatever the arms do', () => {
  for (const who of PEOPLE) for (const speed of [0, 1.9, 4.4]) {
    const { body, go, at } = somebody(who); const { figure } = body; let least = 9; const p = V(0, 0, 0); const q = new THREE.Quaternion();
    go(1, 0, -speed); go(speed ? 4 : 24, 0, -speed, 1 / 30, () => {
      q.copy(figure.full[joint('hips')]).invert();
      for (const n of ['handL', 'handR', 'index1L', 'index1R', 'middle2L', 'middle2R']) { p.copy(at(n)).sub(at('hips')).applyQuaternion(q); if (p.y > -0.12 && p.y < 0.24) least = Math.min(least, Math.hypot(p.x / 0.19, (p.z + figure.build.rest[joint('hips')].z - 0.005) / 0.135)); }
    });
    expect(least, `${who} ${speed}`).toBeGreaterThan(1);
  }
});

describe('jumping', () => {
  /** One jump as PlayerController makes it. */
  const jump = (p: ReturnType<typeof somebody>, x: number, dt: number, see: (t: number) => void): void => {
    const { d, body } = p; for (let t = dt; t < 1; t += dt) { d.at.x += x * dt; d.velocity.set(x, 0, 0); const y = 3.55 * t - 9 * t * t; d.grounded = y <= 0; d.at.y = Math.max(0, y); d.rise = d.grounded ? 0 : 3.55 - 18 * t; d.eyes = 1.5; body.update(dt, d); see(t); }
  };
  it('takes both feet off, brings both down, and stands as before', () => {
    for (const dt of [1 / 60, 1 / 20]) {
      const p = somebody(); p.go(1, 0, 0, dt); let high = 0; jump(p, 0, dt, () => { const low = Math.min(...p.sole(0).map((v) => v.y), ...p.sole(1).map((v) => v.y)); high = Math.max(high, low); expect(low).toBeGreaterThan(-0.03); }); p.go(1.2, 0, 0, dt);
      expect(high).toBeGreaterThan(0.2); for (const k of [0, 1] as const) expect(Math.abs(p.sole(k)[1].y)).toBeLessThan(0.01); expect(p.steps.length).toBeGreaterThan(0);
    }
  });
  it('goes on running after a leap, one foot after the other', () => {
    const p = somebody(); p.go(2, 0, 0); p.d.look = -Math.PI / 2; p.go(3, 3.5, 0); p.steps.length = 0; let last = p.body.gait.phase; let broken = 0;
    jump(p, 3.5, 1 / 60, (t) => { const { gait } = p.body; if (t > 0.42) { const by = ((gait.phase - last) % 1 + 1) % 1; if (by > 0.15) broken++; } last = gait.phase; }); p.go(2, 3.5, 0);
    expect(broken).toBe(0); for (let i = 1; i < p.steps.length; i++) { expect(p.steps[i].foot).not.toBe(p.steps[i - 1].foot); }
  });
});
