import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WATER_Y } from '../src/layout/grounds';
import { Stone, type Bed, type Touch } from '../src/outdoors/Stones';

const open: Bed = { ground: () => WATER_Y - 2.2, ice: () => false }; const frozen: Bed = { ground: () => WATER_Y - 2.2, ice: () => true };
/** Thrown from the beach, the look `down` degrees below level. */
function thrown(down: number, o: { bed?: Bed; dt?: number; luck?: number; height?: number } = {}) {
  const s = new Stone(); const a = down * Math.PI / 180; const touches: Touch[] = []; const path: THREE.Vector3[] = [];
  s.throw(new THREE.Vector3(0, WATER_Y + (o.height ?? 1.2), 0), new THREE.Vector3(0, -Math.sin(a), Math.cos(a)), o.luck ?? 0.5); const dt = o.dt ?? 1 / 60;
  for (let t = 0; t < 40 && s.state !== 'lies'; t += dt) { s.step(dt, o.bed ?? open, (e) => touches.push({ ...e })); path.push(s.at.clone()); } return { s, touches, path };
}

describe('skipping stones', () => {
  it('skips three to nine times when thrown flat', () => {
    for (const down of [-2, 0, 4, 8, 12]) for (const luck of [0, 0.3, 0.7, 1]) { const { s } = thrown(down, { luck }); expect(s.skips, `${down} degrees, luck ${luck}`).toBeGreaterThanOrEqual(3); expect(s.skips).toBeLessThanOrEqual(9); }
  });
  it('skips oftener the flatter it is thrown', () => { expect(thrown(4).s.skips).toBeGreaterThan(thrown(24).s.skips); });
  it('goes straight down when thrown steeply', () => {
    const { s, touches } = thrown(40); expect(s.skips).toBe(0); expect(touches.map((t) => t.kind)).toEqual(['sink']); expect(s.state).toBe('lies');
  });
  it('leaps lower every time, and leaves a ring wherever it touches', () => {
    const { s, touches, path } = thrown(5); const tops: number[] = []; for (let i = 1; i < path.length - 1; i++) if (path[i].y > WATER_Y && path[i].y >= path[i - 1].y && path[i].y > path[i + 1].y) tops.push(path[i].y);
    expect(tops.length).toBeGreaterThanOrEqual(3); for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeLessThan(tops[i - 1]);
    expect(touches.filter((t) => t.kind === 'skip')).toHaveLength(s.skips); expect(touches.at(-1)!.kind).toBe('sink'); for (let i = 1; i < touches.length; i++) expect(touches[i].z).toBeGreaterThan(touches[i - 1].z);
  });
  it('slides over ice and comes to rest on it', () => {
    const { s, path, touches } = thrown(5, { bed: frozen }); expect(s.state).toBe('lies'); expect(s.at.y).toBeGreaterThan(WATER_Y); expect(s.at.z).toBeGreaterThan(8); expect(Math.min(...path.map((p) => p.y))).toBeGreaterThan(WATER_Y); expect(touches.every((t) => t.kind === 'ice')).toBe(true);
  });
  it('falls in where the ice ends', () => { const { s, touches } = thrown(5, { bed: { ground: open.ground, ice: (_x, z) => z < 9 } }); expect(touches.at(-1)!.kind).toBe('sink'); expect(s.at.y).toBeLessThan(WATER_Y - 1); });
  it('lies on the bed or on the ground, never below, even at ten pictures a second', () => {
    for (const dt of [1 / 120, 0.1]) for (const down of [0, 20, 60, 90]) for (const y of [WATER_Y - 2.2, WATER_Y + 0.3]) { const { s, path } = thrown(down, { dt, bed: { ground: () => y, ice: () => false } }); expect(s.state).toBe('lies'); expect(Math.min(...path.map((p) => p.y))).toBeGreaterThanOrEqual(y - 1e-6); }
  });
  it('is thrown the same whatever the frame rate', () => { expect(thrown(5, { dt: 0.1 }).s.skips).toBe(thrown(5).s.skips); });
});
