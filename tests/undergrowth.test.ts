import { describe, expect, it } from 'vitest';
import { GROUNDS, JETTY, WATER_Y, groundHeight, houseDistance, pathMask, shoreDistance } from '../src/layout/grounds';
import { treeSpots } from '../src/layout/trees';
import { GONE } from '../src/outdoors/undergrowth';
import { solidRocks, undergrowth, waterweed } from '../src/layout/undergrowth';

const spots = undergrowth();
const count = (kind: string): number => spots.filter((p) => p.kind.startsWith(kind)).length;

describe('undergrowth', () => {
  it('leaves paths, house and jetty clear', () => {
    for (const p of spots) {
      expect(pathMask(p.x, p.z), p.kind).toBe(0);
      if (!p.byHand) expect(houseDistance(p.x, p.z), p.kind).toBeGreaterThan(1);
      expect(p.x > JETTY.x0 && p.x < JETTY.x1 && p.z > JETTY.z0 && p.z < JETTY.z1, p.kind).toBe(false);
    }
    for (const r of solidRocks()) for (let a = 0; a < 6; a++) expect(pathMask(r.x + Math.cos(a) * r.r, r.z + Math.sin(a) * r.r)).toBe(0);
  });

  it('has ferns on both sides of the front door, clear of the steps and the way in, but none under snow', () => {
    const door = spots.filter((p) => p.byHand); const porch = GROUNDS.platforms.filter((p) => p.id.startsWith('porch'));
    expect(door.map((p) => p.kind)).toEqual(Array(6).fill('fern')); expect(door.filter((p) => p.x < -1.1)).toHaveLength(3);
    for (const p of door) { expect(p.z).toBeLessThan(-5.2); for (const s of porch) expect(p.x > s.min[0] - 0.2 && p.x < s.max[0] + 0.2 && p.z > s.min[2] && p.z < s.max[2], `${p.x}`).toBe(false); }
    expect(GONE.winter).toContain('fern');
  });

  it('keeps plants on their side of the waterline', () => {
    for (const p of spots) {
      const d = shoreDistance(p.x, p.z);
      if (p.kind === 'reed') expect(d).toBeLessThan(0);
      else if (!p.kind.startsWith('rock')) expect(d, p.kind).toBeGreaterThan(0);
    }
  });

  it('keeps the waterweed under water and off the beaches', () => {
    const weed = waterweed();
    expect(weed.length).toBeGreaterThan(60);
    expect(weed.length).toBeLessThan(400);
    for (const w of weed) {
      expect(shoreDistance(w.x, w.z)).toBeLessThan(-0.9);
      expect(groundHeight(w.x, w.z) + w.tall).toBeLessThan(WATER_Y - 0.1);
    }
  });

  it('has some of everything, within the drawing budget', () => {
    for (const [kind, min] of [['shrub', 100], ['fern', 80], ['reed', 50], ['rock', 60], ['log', 1], ['flower', 120]] as const) expect(count(kind), kind).toBeGreaterThanOrEqual(min);
    expect(spots.length).toBeLessThan(2500);
  });

  it('mixes all five species in every variant', () => {
    expect(new Set(treeSpots().map((t) => `${t.species}-${t.variant}`)).size).toBe(15);
  });
});
