import { describe, expect, it } from 'vitest';
import { GROUNDS, LOOP_LINE, SHORELINE, WATER_Y, beach, groundHeight, pathDistance, shoreDistance, shorePoint } from '../src/layout/grounds';
import { treeSpots } from '../src/layout/trees';
import { groundCover } from '../src/outdoors/terrain';

/** Whether the straight line from a to b crosses dry land that stands above the water. */
const landBetween = (a: [number, number], b: [number, number]): boolean => {
  let wet = false;
  for (let t = 0; t <= 1; t += 0.005) {
    const d = shoreDistance(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (d < -0.5) wet = true;
    if (wet && d > 1) return true;
  }
  return false;
};

describe('the lake', () => {
  it('is nothing like a circle', () => {
    const n = SHORELINE.length;
    let area = 0; let round = 0;
    SHORELINE.forEach(([x, z], i) => { const [u, v] = SHORELINE[(i + 1) % n]; area += (x * v - u * z) / 2; round += Math.hypot(u - x, v - z); });
    // 1 for a circle.
    expect((4 * Math.PI * Math.abs(area)) / round ** 2).toBeLessThan(0.7);
    expect(Math.abs(area)).toBeGreaterThan(1050);
  });

  it('hides its far arm behind the headland, seen from the deck', () => {
    expect(shoreDistance(21, 49)).toBeLessThan(-1.5);
    expect(landBetween([0, 7], [21, 49])).toBe(true);
    expect(landBetween([0, 7], [-6, 45])).toBe(false);
  });

  it('knows how far away the shore is', () => {
    for (let i = 0; i < 500; i++) {
      const x = -60 + 120 * ((i * 0.618) % 1); const z = -20 + 110 * ((i * 0.382) % 1);
      let least = Infinity;
      SHORELINE.forEach(([ax, az], k) => {
        const [bx, bz] = SHORELINE[(k + 1) % SHORELINE.length];
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
        least = Math.min(least, Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t));
      });
      expect(Math.abs(shoreDistance(x, z))).toBeCloseTo(least, 6);
    }
    for (let i = 0; i < 100; i++) {
      expect(shoreDistance(...shorePoint(i / 100, 0.8))).toBeGreaterThan(0);
      expect(shoreDistance(...shorePoint(i / 100, -0.8))).toBeLessThan(0);
    }
  });

  it('has pebbles on its beaches only, and none on the bottom', () => {
    let pebbly = 0; let grassy = 0;
    for (let i = 0; i < 200; i++) {
      const [x, z] = shorePoint(i / 200, 0.1);
      if (groundCover(x, z)[2] > 0.6) pebbly++; else if (groundCover(x, z)[2] < 0.1) grassy++;
      expect(groundCover(...shorePoint(i / 200, -1.8))[2]).toBeLessThan(0.05);
      expect(groundCover(...shorePoint(i / 200, -1.8))[3]).toBe(1);
    }
    expect(pebbly).toBeGreaterThan(30);
    expect(grassy).toBeGreaterThan(70);
    expect(beach(3, 16)).toBe(1);
  });

  it('is shallow in the arm and deep in the middle', () => {
    expect(WATER_Y - groundHeight(0, 34)).toBeGreaterThan(2);
    expect(WATER_Y - groundHeight(20, 49)).toBeGreaterThan(0.4);
    expect(WATER_Y - groundHeight(20, 49)).toBeLessThan(1.4);
  });
});

describe('the path round the lake', () => {
  it('stays on dry land and inside the woods, now near the water and now away from it', () => {
    const far = LOOP_LINE.map(([x, z]) => shoreDistance(x, z));
    expect(Math.min(...far)).toBeGreaterThan(1.4);
    expect(Math.min(...far)).toBeLessThan(2.6);
    expect(Math.max(...far)).toBeGreaterThan(6);
    for (const [x, z] of LOOP_LINE) expect(Math.hypot(x - GROUNDS.play.center[0], z - GROUNDS.play.center[1])).toBeLessThan(GROUNDS.play.radius - 1.5);
  });

  it('is not blocked by trees, and no tree stands in the water', () => {
    for (const t of treeSpots()) {
      expect(pathDistance(t.x, t.z), `${t.x} ${t.z}`).toBeGreaterThan(1.2);
      expect(shoreDistance(t.x, t.z), `${t.x} ${t.z}`).toBeGreaterThan(0.9);
    }
  });
});
