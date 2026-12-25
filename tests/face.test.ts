import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Face } from '../src/person/Face';
import { Build, CHEST, Figure, HEAD, joint } from '../src/person/rig';

/** Somebody at rest, whose head and chest are moved by hand. */
function person() {
  const build = new Build('woman'); const f = new Figure(build); const face = new Face(f); const spot = new THREE.Vector3(); const turn = new THREE.Quaternion();
  const hold = (yaw: number, pitch: number): void => {
    turn.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')); for (const j of [CHEST, HEAD]) { f.skin[j].copy(turn); f.full[j].copy(turn); f.at[j].copy(build.rest[j]).applyQuaternion(turn).add(spot); }
  };
  return { build, f, face, spot, hold };
}
const TAIL = [1, 2, 3, 4].map((i) => joint(`tail${i}`));

describe('the face', () => {
  it('blinks now and then, for a moment', () => {
    const { f, face, hold } = person(); hold(0, 0); let shut = 0; let times = 0; let was = false; const lid = joint('lidL');
    for (let i = 0; i < 60 * 60; i++) { face.update(1 / 60, false); const bent = f.skin[lid].angleTo(f.skin[HEAD]); const now = bent > 0.3; if (now) shut++; if (now && !was) times++; was = now; }
    expect(times).toBeGreaterThan(8); expect(times).toBeLessThan(30); expect(shut / 60 / times).toBeLessThan(0.25);
  });

  it('has a ponytail that hangs from the head, swings, and keeps its length and off the back', () => {
    for (const dt of [1 / 60, 0.1]) {
      const { build, f, face, spot, hold } = person(); hold(0, 0); face.update(dt, false); const long = build.rest[TAIL[1]].distanceTo(build.rest[TAIL[0]]); let swung = 0;
      for (let t = 0; t < 12; t += dt) {
        hold(Math.sin(t * 3) * 0.7, Math.sin(t * 1.7) * 0.5); spot.x = Math.sin(t * 2); face.update(dt, false);
        const back = f.skin[CHEST].clone().invert(); const tip = f.at[TAIL[3]].clone().sub(f.at[CHEST]).applyQuaternion(back).add(build.rest[CHEST]);
        for (let i = 1; i < 4; i++) expect(f.at[TAIL[i]].distanceTo(f.at[TAIL[i - 1]])).toBeCloseTo(long, 2);
        expect(tip.z).toBeGreaterThan(0.09); swung = Math.max(swung, Math.abs(tip.x));
      }
      expect(swung).toBeGreaterThan(0.01); hold(0, 0); for (let t = 0; t < 4; t += dt) face.update(dt, false);
      expect(f.at[TAIL[3]].x - spot.x).toBeCloseTo(0, 2); expect(f.at[TAIL[3]].y).toBeLessThan(1.32);
    }
  });

  it('has a ponytail that lifts a little in a jump, and no more', () => {
    for (const dt of [1 / 60, 1 / 30]) {
      const { f, face, spot, hold } = person(); hold(0, 0); for (let t = 0; t < 1; t += dt) face.update(dt, false); const hung = f.at[TAIL[0]].y - f.at[TAIL[3]].y; let least = hung;
      for (let t = 0; t < 0.9; t += dt) { spot.y = Math.max(0, 3.55 * t - 9 * t * t); hold(0, 0); face.update(dt, false); least = Math.min(least, f.at[TAIL[0]].y - f.at[TAIL[3]].y); }
      expect(hung).toBeGreaterThan(0.13); expect(least).toBeGreaterThan(0.08);
    }
  });
});
