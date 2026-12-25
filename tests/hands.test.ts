// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import { Hands, TOUCH } from '../src/person/Hands';
import { PEOPLE, type Who } from '../src/person/people';
import { Build, joint } from '../src/person/rig';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z); let clips: Clips;
beforeAll(async () => { const b = readFileSync('public/assets/person/motions.bin'); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

/** Somebody standing at the origin, looking along -z, and their hands. */
function somebody(who: Who = 'woman') {
  const body = new Body(new Build(who), clips, { height: () => 0 }); const hands = new Hands(); hands.body = body; body.onArms = () => hands.aim();
  const d: Doing = { at: V(0, 0, 0), velocity: V(0, 0, 0), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own: 1, eyes: 1.5 };
  const go = (s: number, dt = 1 / 60, see?: () => void): void => { for (let t = 0; t < s - 1e-9; t += dt) { d.at.addScaledVector(d.velocity, dt); hands.update(dt); body.update(dt, d); see?.(); } };
  /** Where the tip of a hand's forefinger is. */
  const tip = (k: 0 | 1): THREE.Vector3 => { const n = k ? 'index3R' : 'index3L'; return body.figure.carry(joint(n), body.build.tips[n.replace('3', '')], V(0, 0, 0)).clone(); };
  go(0.5); return { body, hands, d, go, tip };
}

describe('a hand that reaches out', () => {
  it('touches a quarter of a second later, near or far, at any frame rate', () => {
    expect(TOUCH).toBe(0.25);
    for (const at of [V(0.1, 1.15, -0.5), V(0.3, 1.2, -2.2)]) for (const dt of [1 / 144, 1 / 60, 0.1]) {
      const p = somebody(); let times = 0; let when = -1; let t = 0; p.hands.touch(at, () => { times++; when = t; }); p.go(1.2, dt, () => { t += dt; }); expect(times).toBe(1); expect(when).toBeGreaterThan(0.25 - dt - 1e-6); expect(when).toBeLessThan(0.25 + dt);
    }
  });

  it('gets there with its fingers, then hangs again', () => {
    for (const who of PEOPLE) for (const [at, k] of [[V(0.15, 1.15, -0.5), 1], [V(-0.42, 1.15, -0.32), 0], [V(0.1, 0.98, -0.40), 1]] as const) {
      const p = somebody(who); const hung = p.tip(k); let near = 9; let last = hung.clone(); let fast = 0; p.hands.touch(at, () => {});
      p.go(1.4, 1 / 60, () => { const now = p.tip(k); near = Math.min(near, now.distanceTo(at)); fast = Math.max(fast, now.distanceTo(last) * 60); last = now; });
      expect(near, `${who} ${k}`).toBeLessThan(0.035); expect(p.tip(k).distanceTo(hung)).toBeLessThan(0.03); expect(fast).toBeLessThan(7);
    }
  });

  it('stretches toward what is out of reach', () => {
    const p = somebody(); p.hands.touch(V(0, 1.2, -2.2), () => {}); p.go(0.3); expect(p.tip(1).z).toBeLessThan(-0.45); expect(Number.isFinite(p.tip(1).x)).toBe(true);
  });

  it('still does it once for whoever walks off meanwhile, and not twice', () => {
    const p = somebody(); let times = 0; p.hands.touch(V(0.1, 1.15, -0.5), () => { times++; }); p.go(0.1); p.d.velocity.set(0, 0, 2.1); p.go(2); expect(times).toBe(1);
  });

  it('does not lose what was asked for first when asked for something else', () => {
    const p = somebody(); const done: string[] = []; p.hands.touch(V(0.1, 1.15, -0.5), () => done.push('a')); p.go(0.05); p.hands.touch(V(-0.1, 1.15, -0.5), () => done.push('b')); expect(done).toEqual(['a']); p.go(1); expect(done).toEqual(['a', 'b']);
  });

  it('forgets everything when things are put back', () => {
    const p = somebody(); let times = 0; p.hands.touch(V(0.1, 1.15, -0.5), () => { times++; }); p.hands.reset(); p.go(1); expect(times).toBe(0); expect(p.body.hands[1].share).toBe(0);
  });

  it('takes the other hand when one holds something', () => {
    const p = somebody(); const at = V(0.2, 1.2, -0.3); p.hands.hold(1, (_, g) => { g.at.copy(at); }); p.go(1); const held = p.body.figure.at[joint('handR')].clone(); expect(held.distanceTo(at)).toBeLessThan(0.01);
    p.hands.touch(V(0.1, 1.15, -0.5), () => {}); let near = 9; p.go(1, 1 / 60, () => { near = Math.min(near, p.tip(0).distanceTo(V(0.1, 1.15, -0.5))); expect(p.body.figure.at[joint('handR')].distanceTo(at)).toBeLessThan(0.02); }); expect(near).toBeLessThan(0.04);
    p.hands.hold(1, null); p.go(1); expect(p.body.hands[1].share).toBe(0);
  });
});
