import { describe, expect, it } from 'vitest';
import { starField } from '../src/outdoors/nightsky';

describe('the stars', () => {
  const n = 3600; const { at, tint } = starField(n);

  it('stand above the horizon, the same every night', () => {
    for (let i = 0; i < n; i++) { expect(Math.hypot(at[i * 3], at[i * 3 + 1], at[i * 3 + 2])).toBeCloseTo(1, 4); expect(at[i * 3 + 1]).toBeGreaterThan(0); }
    expect([...starField(n).at.slice(0, 30)]).toEqual([...at.slice(0, 30)]);
  });

  it('are mostly faint: few bright ones, and far from even', () => {
    const light = Array.from({ length: n }, (_, i) => tint[i * 4 + 3]);
    const over = (v: number): number => light.filter((l) => l > v).length;
    // Magnitude 1 and brighter: a handful; magnitude 4 and brighter: some hundreds.
    expect(over(2.5)).toBeGreaterThan(5); expect(over(2.5)).toBeLessThan(50);
    expect(over(0.16)).toBeGreaterThan(200); expect(over(0.16)).toBeLessThan(900);
  });
});
