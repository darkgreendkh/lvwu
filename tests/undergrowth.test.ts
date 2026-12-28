import { describe, expect, it } from 'vitest';
import { JETTY, WATER_Y, groundHeight, houseDistance, pathMask, shoreDistance } from '../src/layout/grounds';
import { treeSpots } from '../src/layout/trees';
import { GONE } from '../src/outdoors/undergrowth';
import { porchDistance, wallDistance, wayDistance } from '../src/layout/porch';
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

  it('has ferns by the flagstones and the gate, clear of what one walks on, but none under snow', () => {
    const set = spots.filter((p) => p.byHand); expect(set.filter((p) => p.kind === 'fern')).toHaveLength(11); expect(set.filter((p) => p.kind.startsWith('rock'))).toHaveLength(3);
    for (const p of set) { expect(porchDistance(p.x, p.z), `${p.x}`).toBeGreaterThan(0.5); expect(wayDistance(p.x, p.z), `${p.x} ${p.z}`).toBeGreaterThan(0.1); if (p.kind === 'fern') expect(wallDistance(p.x, p.z), `${p.x} ${p.z}`).toBeGreaterThan(0.1); }
    for (const p of spots) if (!p.byHand) expect(Math.min(porchDistance(p.x, p.z), wayDistance(p.x, p.z), wallDistance(p.x, p.z)), `${p.kind} ${p.x} ${p.z}`).toBeGreaterThan(0.1);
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
