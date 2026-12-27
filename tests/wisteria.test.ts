import { describe, expect, it } from 'vitest';
import { GLASSHOUSE as G, POSTS, glassAt } from '../src/layout/glasshouse';
import { expandHouse } from '../src/layout/house';
import { BLOOM, HIGHEST, LOWEST, shed, wisteria } from '../src/layout/wisteria';
import { fallen, pinnate, pod, raceme, sprayLook } from '../src/world/Wisteria';

const { stems, leaves, racemes } = wisteria(); const { roof } = G;
const over = (x: number, z: number): boolean => x > roof.x0 && z < roof.z1 && z > roof.z0;

describe('the wisteria', () => {
  it('grows within its budget', () => {
    expect(leaves.length).toBeGreaterThan(800); expect(leaves.length).toBeLessThan(1400); expect(racemes.length).toBeGreaterThan(130); expect(racemes.length).toBeLessThan(180); expect(BLOOM.summer.hang).toBeLessThan(racemes.length * 0.9);
    const size = (g: { index: { count: number } | null }): number => g.index!.count / 3;
    expect(size(pinnate(true))).toBeLessThanOrEqual(48); expect(size(pinnate(false))).toBeLessThanOrEqual(24); expect(size(raceme(true))).toBeLessThanOrEqual(460); expect(size(raceme(false))).toBeLessThanOrEqual(64); expect(size(pod())).toBeLessThan(20);
    expect(stems.reduce((n, s) => n + (s.points.length - 1) * 10, 0)).toBeLessThan(12000);
  });

  it('touches no head, and stands before no window upstairs', () => {
    expect(LOWEST - G.floor).toBeGreaterThanOrEqual(2.05); const sill = expandHouse().solids.find((s) => s.id === 'f2-west-window-glass')!; expect(HIGHEST).toBeLessThan(sill.center[1] - sill.size[1] / 2 - 0.05);
    for (const r of racemes) expect(r.at[1] - r.length, r.at.join()).toBeGreaterThanOrEqual(LOWEST - 1e-6);
    for (const l of leaves) for (const y of [l.at[1], l.at[1] + l.out[1] * l.size]) { expect(y, l.at.join()).toBeLessThan(HIGHEST); if (y < LOWEST) expect(Math.min(...POSTS.map((p) => Math.hypot(p.x - l.at[0], p.z - l.at[2]))) + l.size, l.at.join()).toBeLessThan(0.28); }
    for (const s of stems) for (const [x, y, z] of s.points) { expect(y).toBeLessThan(HIGHEST); if (y < LOWEST) expect(Math.min(...POSTS.map((p) => Math.hypot(p.x - x, p.z - z))), `${x} ${y} ${z}`).toBeLessThan(0.16); }
  });

  it('lies on the glass or hangs beneath it, and goes through nowhere', () => {
    for (const l of leaves) { const tip = l.at.map((v, i) => v + l.out[i] * l.size); if (over(l.at[0], l.at[2]) && over(tip[0], tip[2])) expect(Math.sign(l.at[1] - glassAt(l.at[0])), l.at.join()).toBe(Math.sign(tip[1] - glassAt(tip[0]))); }
    for (const s of stems) for (const [x, y, z] of s.points) if (over(x, z)) expect(Math.abs(y - glassAt(x)), `${x} ${y} ${z}`).toBeGreaterThan(0.015);
    for (const r of racemes) expect(r.at[1]).toBeLessThan(glassAt(r.at[0]));
  });

  it('leaves the middle of the roof open to the sky, and is thickest over the lake side', () => {
    const middle = leaves.filter((l) => l.at[0] > -9.8 && l.at[2] > 0.8 && l.at[2] < 3.9); expect(middle.length).toBeLessThan(leaves.length * 0.02);
    expect(leaves.filter((l) => l.at[2] > 4).length).toBeGreaterThan(leaves.length * 0.6); expect(leaves.filter((l) => l.at[0] > -7).length).toBeGreaterThan(8);
  });

  it('changes with the seasons', () => {
    const shown = (plants: 'spring' | 'summer' | 'autumn' | 'winter') => leaves.map((l) => sprayLook(l, plants)); const mean = (list: { rgb: number[]; size: number }[]): number[] => { const some = list.filter((l) => l.size); return [0, 1, 2].map((i) => some.reduce((s, l) => s + l.rgb[i], 0) / some.length); };
    const [spring, summer, autumn, winter] = (['spring', 'summer', 'autumn', 'winter'] as const).map(shown);
    expect(winter.every((l) => !l.size)).toBe(true); expect(spring.filter((l) => l.size).length).toBeLessThan(0.7 * leaves.length); expect(summer.every((l) => l.size)).toBe(true); expect(autumn.filter((l) => l.size).length).toBeGreaterThan(0.6 * leaves.length);
    const [a, b, c] = [mean(spring), mean(summer), mean(autumn)]; expect(a[1]).toBeGreaterThan(b[1] * 1.3); expect(c[0]).toBeGreaterThan(c[1]); expect(c[2]).toBeLessThan(0.3 * c[1]);
    expect(BLOOM.spring.hang).toBeGreaterThan(racemes.length); expect(BLOOM.winter).toEqual({ hang: 0, lie: 0 });
  });

  it('sheds petals onto paving and grass, not in the air or into a step', () => {
    // Hollow side up, no part of it in the paving.
    const one = fallen(); const at = one.getAttribute('position'); const up = one.getAttribute('normal'); for (let i = 0; i < at.count; i++) { expect(at.getY(i)).toBeGreaterThanOrEqual(-1e-6); expect(up.getY(i)).toBeGreaterThan(0.3); }
    const lying = shed(); expect(lying).toHaveLength(BLOOM.spring.lie); const house = expandHouse().solids.filter((s) => s.id.startsWith('glasshouse-') && !s.id.includes('post'));
    for (const p of lying) { const tops = house.filter((s) => Math.abs(p.x - s.center[0]) < s.size[0] / 2 && Math.abs(p.z - s.center[2]) < s.size[2] / 2).map((s) => s.center[1] + s.size[1] / 2); if (tops.length) expect(p.y - Math.max(...tops)).toBeCloseTo(0.003); }
    expect(lying.filter((p) => p.y > 0.1).length).toBeGreaterThan(150);
  });
});
