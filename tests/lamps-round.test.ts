import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { expandHouse } from '../src/layout/house';
import { LampsRound, SHINING } from '../src/world/LampsRound';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z); const open = (): boolean => true;
let round: LampsRound; beforeEach(() => { round = new LampsRound(); });
const settle = (p: THREE.Vector3, on: (id: string) => number, clear = open): void => { for (let i = 0; i < 120; i++) round.update(1 / 60, p, on, clear); };
/** What reaches somebody there from all of them. */
const reaches = (p: THREE.Vector3): number => round.at.value.reduce((s, l) => s + l.w / (0.15 + (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2), 0);

describe('lamps that shine on whoever walks about', () => {
  it('knows every lamp of the house', () => { for (const id of ['living', 'kitchen', 'entry', 'stairs', 'corridor', 'bath', 'vanity', 'bedroom', 'study', 'floor-lamp', 'dining-pendant', 'bed-lamp', 'desk-lamp']) expect(SHINING.some((l) => l.id === id), id).toBe(true); });
  it('gives nothing while they are out', () => { settle(V(-1, 1.4, 0), () => 0); expect(reaches(V(-1, 1.4, 0))).toBe(0); });
  it('gives more the nearer one is, and most from the nearest', () => {
    const [x, y, z] = expandHouse().furniture.find((f) => f.id === 'floor-lamp')!.base; const near = V(x + 0.8, y + 1.2, z + 0.3); const far = V(x + 4, y + 1.2, z + 0.3); const only = (id: string): number => (id === 'floor-lamp' ? 1 : 0);
    settle(near, only); const a = reaches(near); settle(far, only); expect(a).toBeGreaterThan(4 * reaches(far)); expect(reaches(far)).toBeGreaterThan(0);
  });
  it('does not shine through floors and walls', () => {
    const p = V(-3.1, 1.4, 0.2); settle(p, (id) => (id === 'bedroom' || id === 'corridor' ? 1 : 0)); expect(reaches(p)).toBe(0); settle(p, () => 1, () => false); expect(reaches(p)).toBeLessThan(1e-3);
  });
  it('changes little by little as one walks through the house', () => {
    const p = V(-5, 1.4, 0.5); settle(p, () => 1); let was = reaches(p); for (; p.x < 6; p.x += 1.6 / 60) { round.update(1 / 60, p, () => 1, open); const now = reaches(p); expect(Math.abs(now - was)).toBeLessThan(0.06 * Math.max(was, 0.3)); was = now; }
  });
});
