// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Body, type Doing } from '../src/person/Body';
import { Clips } from '../src/person/Clips';
import { Habits } from '../src/person/Habits';
import { PEOPLE } from '../src/person/people';
import { Build, CHEST, joint } from '../src/person/rig';

let clips: Clips;
beforeAll(async () => { const b = readFileSync('public/assets/person/motions.bin'); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

describe('small habits', () => {
  it('stretch after about a minute of standing about, and count again after any move', () => {
    for (const dt of [1 / 60, 0.1]) {
      const h = new Habits(); const wait = (still: (t: number) => boolean): number => { for (let t = 0; t < 200; t += dt) if (h.update(dt, still(t))) return t; return 999; };
      for (let i = 0; i < 5; i++) { const t = wait(() => true); expect(t).toBeGreaterThan(49); expect(t).toBeLessThan(71); }
      const t = wait((s) => Math.abs(s - 40) > 0.06); expect(t).toBeGreaterThan(88); expect(wait((s) => s % 30 > 0.2)).toBe(999);
    }
  });

  it('wave a raised hand, and stretch, without moving the eyes one sees with', () => {
    for (const who of PEOPLE) for (const own of [0, 1]) for (const what of ['wave', 'stretch'] as const) {
      const [body, twin] = [0, 1].map(() => new Body(new Build(who), clips, { height: () => 0 })); const d: Doing = { at: new THREE.Vector3(), velocity: new THREE.Vector3(), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, own, eyes: 1.5, free: !own }; for (let i = 0; i < 30; i++) for (const b of [body, twin]) b.update(1 / 60, d);
      body.play(what); expect(body.busy).toBe(true); let top = -9; let moved = 0; let last = body.figure.at[joint('handR')].clone(); let fast = 0;
      for (let i = 0; i < 400; i++) { for (const b of [body, twin]) b.update(1 / 60, d); const hand = body.figure.at[joint('handR')]; top = Math.max(top, hand.y - body.figure.at[CHEST].y, body.figure.at[joint('handL')].y - body.figure.at[CHEST].y); moved = Math.max(moved, body.eyes.distanceTo(twin.eyes)); fast = Math.max(fast, hand.distanceTo(last) * 60); last = hand.clone(); }
      expect(top, `${who} ${what}`).toBeGreaterThan(0.12); expect(body.busy).toBe(false); expect(fast).toBeLessThan(7); if (own) expect(moved, `${who} ${what}`).toBeLessThan(0.03);
    }
  });
});
