// @ts-expect-error Node's types are not installed; only this test reads files.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GROUNDS, JETTY, groundHeight, houseDistance, pathMask, shoreDistance } from '../src/layout/grounds';
import { afloat, fallenLeaves, fallenPetals, leafFall, leavesOnBoards, letsGo, petalFall } from '../src/layout/litter';
import { blossoming, treeSpots } from '../src/layout/trees';
import { undergrowth } from '../src/layout/undergrowth';
import { SCENES, SEASONS, isMade, type Season } from '../src/scenes';
import { SHED } from '../src/weather/season';

const trees = treeSpots();
const cherries = [...blossoming(trees)];
const leaves = fallenLeaves();

describe('the scenes', () => {
  it('are all there, each season in its own plants', () => {
    for (const s of Object.keys(SEASONS) as Season[]) for (const w of ['clear', 'wet'] as const) for (const t of ['day', 'night'] as const) expect(isMade(s, w, t), `${s} ${w} ${t}`).toBe(true);
    for (const [id, s] of Object.entries(SCENES)) expect(s.plants, id).toBe(id.split('-')[0]);
  });

  it('keep the sun in the same quarter, lower in spring and lower still in autumn', () => {
    const at = (id: keyof typeof SCENES): number => SCENES[id]!.sun.elevationDeg;
    for (const night of [false, true]) expect(new Set(Object.entries(SCENES).filter(([id, s]) => !!s.night === night && !/-(dawn|dusk)$/.test(id)).map(([, s]) => s.sun.azimuthDeg)).size).toBe(1);
    expect(at('summer-clear')).toBeGreaterThan(at('spring-clear'));
    expect(at('spring-clear')).toBeGreaterThan(at('autumn-clear'));
    expect(at('autumn-clear')).toBeGreaterThan(at('winter-clear'));
    // The full moon runs the other way round.
    expect(at('winter-clear-night')).toBeGreaterThan(at('summer-clear-night'));
    // Spring rain is finer than summer's.
    expect(SCENES['spring-rain']!.drops!).toBeLessThan(SCENES['summer-rain']!.drops ?? 1);
  });

  it('thin the crowns by the same share in Blender and on the page', () => {
    const said = /^SHED = (\{.*\})/m.exec(readFileSync('blender/plants.py', 'utf8') as string)![1];
    expect(JSON.parse(said.replace(/'/g, '"'))).toEqual(SHED);
  });
});

describe('wild cherries', () => {
  it('are few, broadleaf, apart, and near the house or the lake', () => {
    expect(cherries.length).toBeGreaterThanOrEqual(5);
    expect(cherries.length).toBeLessThanOrEqual(8);
    for (const t of cherries) {
      expect(t.conifer).toBe(false);
      expect(Math.min(houseDistance(t.x, t.z), shoreDistance(t.x, t.z))).toBeLessThan(10.5);
      for (const o of cherries) if (o !== t) expect(Math.hypot(o.x - t.x, o.z - t.z)).toBeGreaterThan(10);
    }
  });
});

describe('fallen leaves and petals', () => {
  it('lie on dry ground, thickest under the trees that shed them', () => {
    for (const f of leaves) {
      expect(shoreDistance(f.x, f.z)).toBeGreaterThan(0);
      expect(houseDistance(f.x, f.z)).toBeGreaterThan(0);
      const above = f.y - groundHeight(f.x, f.z);
      expect(above).toBeGreaterThan(0); expect(above).toBeLessThan(0.15);
    }
    const oak = trees.find((t) => t.species === 'oak')!; const cherry = cherries[0];
    expect(leafFall(oak.x + 1, oak.z)).toBeGreaterThan(0.6);
    expect(petalFall(cherry.x + 1, cherry.z)).toBeGreaterThan(0.6);
    // In front of the house there are no trees.
    expect(leafFall(0, 10)).toBe(0);
    for (const f of fallenPetals()) expect(petalFall(f.x, f.z)).toBeGreaterThan(0);
  });

  it('leave the middle of the path to the walker, and stay within the drawing budget', () => {
    const share = (on: boolean): number => leaves.filter((f) => leafFall(f.x, f.z) === 0 && (pathMask(f.x, f.z) > 0.9) === on).length;
    expect(share(true)).toBeGreaterThan(20);
    expect(leaves.length).toBeGreaterThan(5000);
    expect(leaves.length).toBeLessThan(40000);
    expect(undergrowth().length).toBeLessThan(4000);
  });

  it('come to rest on the boards only where the sky is open, and float only on the lake', () => {
    expect(leavesOnBoards(() => false)).toEqual([]);
    const tops = GROUNDS.platforms.map((p) => p.max[1] + 0.004);
    const lying = leavesOnBoards(() => true);
    expect(lying.length).toBeGreaterThan(60);
    for (const f of lying) expect(tops.some((y) => Math.abs(y - f.y) < 1e-6)).toBe(true);
    for (const petals of [true, false]) for (const f of afloat(petals)) {
      expect(shoreDistance(f.x, f.z)).toBeLessThan(0);
      expect(f.x > JETTY.x0 && f.x < JETTY.x1 && f.z > JETTY.z0 && f.z < JETTY.z1).toBe(false);
    }
  });

  it('fall downward', () => {
    for (const petals of [true, false]) { const all = letsGo(petals); expect(all.length).toBeGreaterThan(100); for (const f of all) expect(f.from).toBeGreaterThan(f.to + 0.5); }
  });
});
