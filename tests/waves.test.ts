import { describe, expect, it } from 'vitest';
import { FINE, LONG, pace, trains } from '../src/outdoors/waves';

describe('ripples on the lake', () => {
  it('travel as fast as water lets them, never slower than 23 cm a second', () => {
    for (let k = 1; k < 200; k++) expect(pace(k) / k).toBeGreaterThan(0.23);
    // Long ones overtake short ones.
    expect(pace(3) / 3).toBeGreaterThan(pace(20) / 20);
  });

  it('fit the square they repeat in, mostly run with the wind, and keep the slope asked for', () => {
    for (const [tile, least, most] of [[LONG, 0.34, 2.6], [FINE, 0.055, 0.36]]) {
      const all = trains(tile, least, most, 71);
      expect(all).toHaveLength(26);
      expect(new Set(all.map((t) => `${t.i} ${t.j}`)).size).toBe(26);
      for (const t of all) { expect(Number.isInteger(t.i) && Number.isInteger(t.j)).toBe(true); expect(Math.hypot(t.i, t.j)).toBeGreaterThan(0); }
      expect(all.filter((t) => t.i * 0.78 + t.j * 0.62 > 0).length).toBeGreaterThan(20);
      expect(all.reduce((sum, t) => sum + t.slope ** 2 / 2, 0)).toBeCloseTo(1, 6);
      // The picture of 256 dots has at least four for the finest wave.
      expect(Math.max(...all.map((t) => Math.max(Math.abs(t.i), Math.abs(t.j))))).toBeLessThan(64);
    }
  });
});
