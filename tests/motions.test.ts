// @ts-expect-error Node's types are not installed; only the tests read files.
import { readFileSync, statSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Clips, GAITS } from '../src/person/Clips';
import { Pose, TOLD } from '../src/person/rig';

const FILE = 'public/assets/person/motions.bin';
const DEG = 180 / Math.PI;

describe('the recorded motions', () => {
  let clips: Clips;
  beforeAll(async () => { const b = readFileSync(FILE); clips = await Clips.open(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });

  it('are small', () => { expect(statSync(FILE).size).toBeLessThan(600_000); });

  it('go round without a jolt', () => {
    const a = new Pose(); const b = new Pose(); const c = new Pose();
    for (const name of clips.names) {
      const { loop, seconds, frames } = clips.info(name); if (!loop) continue; const step = 1 / frames; clips.sample(name, 0, a); clips.sample(name, 1 - step, b); clips.sample(name, 1 - 2 * step, c);
      // Over the seam no joint turns faster than it does anywhere else by much.
      let most = 0; const p = new Pose(); const q = new Pose(); for (let i = 0; i < frames; i++) { clips.sample(name, i * step, p); clips.sample(name, (i + 1) * step, q); if (i < frames - 1) TOLD.forEach((_, j) => { most = Math.max(most, p.turn[j].angleTo(q.turn[j])); }); }
      TOLD.forEach((n, j) => expect(a.turn[j].angleTo(b.turn[j]) * DEG, `${name} ${n} (${seconds} s)`).toBeLessThan(most * DEG + 0.5)); expect(a.hips.distanceTo(b.hips), name).toBeLessThan(0.03);
    }
  });

  it('say how fast they go: the foot on the ground stays where it is', () => {
    const a = new Pose(); const b = new Pose();
    for (const name of GAITS) {
      const { speed, up, seconds, ahead } = clips.info(name);
      for (const foot of [0, 1]) {
        // From when it lies flat until its heel comes up.
        const from = 0.35 * up; const to = 0.6 * up; clips.sample(name, from + foot * 0.5, a); clips.sample(name, to + foot * 0.5, b); const went = (b.feet[foot * 7 + 2] - a.feet[foot * 7 + 2]) * ahead / ((to - from) * seconds);
        expect(went / speed, `${name}, ${foot ? 'right' : 'left'} foot`).toBeGreaterThan(0.9); expect(went / speed, name).toBeLessThan(1.1);
      }
    }
  });

  // The recorded ankle sinks by up to three centimetres where the weight goes onto the heel; the page sets feet down by their soles, not by this.
  it('put a foot down flat, no deeper than the ground', () => {
    const p = new Pose();
    for (const name of GAITS) { const { up, frames } = clips.info(name); for (let i = 0; i < frames; i++) for (const foot of [0, 1]) { clips.sample(name, i / frames, p); const at = (i / frames - foot * 0.5 + 1) % 1; const y = p.feet[foot * 7 + 1]; expect(y, `${name} ${i}`).toBeGreaterThan(-0.04); if (at > 0.3 * up && at < 0.55 * up) { expect(Math.abs(y), `${name} ${i}`).toBeLessThan(0.03); expect(Math.abs(p.feet[foot * 7 + 3]) * DEG, `${name} ${i}`).toBeLessThan(12); } } }
  });

  // Two of the recordings say they are twice as fast as they are; then one would fall four times too fast.
  it('fall as things fall', () => {
    const p = new Pose(); const { seconds, frames } = clips.info('jump'); const LEG = 0.8; const high = Array.from({ length: frames }, (_, i) => clips.sample('jump', i / (frames - 1), p).hips.y * LEG); const top = high.indexOf(Math.max(...high)); const dt = seconds / (frames - 1);
    const g = -(high[top + 3] - 2 * high[top] + high[top - 3]) / (3 * dt) ** 2; expect(g).toBeGreaterThan(6.5); expect(g).toBeLessThan(12.5);
    // And one sits down in about a second and a half, not in half that.
    const sit = clips.info('sit'); const at = (share: number): number => { const all = Array.from({ length: 100 }, (_, i) => clips.sample('sit', i / 99, p).hips.y); const lo = Math.min(...all); const hi = all[0]; return all.findIndex((y) => y < hi + (lo - hi) * share) / 99 * sit.seconds; }; expect(at(0.95) - at(0.05)).toBeGreaterThan(0.7); expect(at(0.95) - at(0.05)).toBeLessThan(2);
  });
});
