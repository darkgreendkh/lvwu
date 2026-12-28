import { describe, expect, it } from 'vitest';
import { GLASSHOUSE as G, STEPS } from '../src/layout/glasshouse';
import { FOOTPATH, GROUNDS, groundHeight, pathDistance, pathMask, rectDistance } from '../src/layout/grounds';
import { OUTER, expandHouse } from '../src/layout/house';
import { GATE, NORTH_STONES, PORCH, WALLS, WAY, builtDistance, gatePoint, gateRoofAt, inGate, porchDistance, porchRoofAt, underGate, underPorch, wallDistance, wayDistance } from '../src/layout/porch';
import { treeSpots } from '../src/layout/trees';

const house = expandHouse(); const F = PORCH.floor;
const holds = (x: number, y: number, z: number, grow = 0): string | undefined => house.solids.find((s) => {
  if (!s.collide) return false; const [dx, dz] = [x - s.center[0], z - s.center[2]]; const [c, n] = [Math.cos(s.rotY), Math.sin(s.rotY)];
  return Math.abs(y - s.center[1]) < s.size[1] / 2 && Math.abs(dx * c - dz * n) < s.size[0] / 2 + grow && Math.abs(dx * n + dz * c) < s.size[2] / 2 + grow;
})?.id;

describe('the porch', () => {
  it('has the size of the design', () => {
    expect([PORCH.x0, PORCH.z0, PORCH.x1, PORCH.z1, F]).toEqual([-6, -7.7, 0.45, OUTER.z0, 0.3]);
    expect(porchRoofAt(-5)).toBeCloseTo(3.12); expect(porchRoofAt(-8.15)).toBeCloseTo(2.66);
    // Its roof stays under the upper windows.
    const above = house.solids.filter((s) => s.id === 'f2-bath-window-glass'); expect(above.length).toBeGreaterThan(0);
    for (const s of above) expect(s.center[1] - s.size[1] / 2).toBeGreaterThan(porchRoofAt(-5) + 0.1);
  });

  it('leaves 3.2 m free before the door and a metre before the swing', () => {
    for (let z = -7.6; z < -5.15; z += 0.1) for (let x = -3.2; x < 0; x += 0.1) for (const y of [0.4, 1.0, 1.6]) expect(holds(x, y, z), `${x.toFixed(1)} ${z.toFixed(1)}`).toBeUndefined();
    for (let x = -5.2; x < -3.7; x += 0.1) for (let z = -7.6; z < -6.6; z += 0.1) expect(holds(x, 0.8, z), `${x.toFixed(1)} ${z.toFixed(1)}`).toBeUndefined();
  });

  it('hides the door from no spot of the way there', () => {
    for (const [x, z] of WAY.filter((p) => p[1] > GATE.z)) for (const aim of [-1.55, -1.1, -0.65]) for (const y of [0.6, 1.3, 2.2]) {
      const eye = groundHeight(x, z) + 1.5;
      for (let t = 0; t < 0.98; t += 0.004) { const at = [x + (aim - x) * t, eye + (F + y - eye) * t, z + (OUTER.z0 - z) * t] as const; const by = holds(...at); expect(by === undefined || by.startsWith('gate') && t < 0.05, `${by} from ${x.toFixed(1)} ${z.toFixed(1)}`).toBe(true); }
    }
  });

  it('knows what lies under its roof and under that of the gate', () => {
    for (const [x, y, z, under] of [[-1.1, 0.3, -6, true], [-4.45, 1, -8, true], [-1.1, 0.3, -8.3, false], [-1.1, 3.4, -6, false], [1, 0.3, -6, false], [-1, 0.3, -4.5, false]] as const) expect(underPorch({ x, y, z }), `${x} ${y} ${z}`).toBe(under);
    const [mx, mz] = gatePoint(0, 0); expect(underGate({ x: mx, y: GATE.y, z: mz })).toBe(true); expect(underGate({ x: mx, y: GATE.y + 3.2, z: mz })).toBe(false);
    const [ox, oz] = gatePoint(0, 1); expect(underGate({ x: ox, y: GATE.y, z: oz })).toBe(false); expect(inGate(ox, oz).map((v) => +v.toFixed(6))).toEqual([0, 1]);
    expect(gateRoofAt(0) - GATE.y).toBeCloseTo(2.98); expect(gateRoofAt(0.74) - GATE.y).toBeCloseTo(2.46);
  });
});

describe('the gate and the ways to it', () => {
  it('opens toward the house, both leaves as in the design, a metre and more wide', () => {
    const d = house.doors.find((q) => q.id === 'gate')!; expect(d.open!.map((a) => Math.round(a * 180 / Math.PI))).toEqual([74, 52]); expect(d.type).toBe('double');
    expect(d.swing[1]).toBeGreaterThan(0.8); expect(d.along[0] * d.swing[0] + d.along[1] * d.swing[1]).toBeCloseTo(0);
    for (let x = -0.55; x <= 0.56; x += 0.1) expect(holds(...((p) => [p[0], GATE.y + 1, p[1]] as const)(gatePoint(x, 0)))).toBeUndefined();
    expect(holds(...((p) => [p[0], GATE.y + 1, p[1]] as const)(gatePoint(0.78, 0)))).toBe('gate-post-1');
  });

  it('lays the flagstones through the gate up to the step', () => {
    expect(wayDistance(GATE.x, GATE.z)).toBeCloseTo(-0.57); const [x, z] = WAY[WAY.length - 1]; expect(porchDistance(x, z)).toBeLessThan(0.05);
    // Nowhere steep.
    WAY.slice(1).forEach(([bx, bz], i) => { const [ax, az] = WAY[i]; expect(Math.abs(groundHeight(bx, bz) - groundHeight(ax, az)) / Math.hypot(bx - ax, bz - az)).toBeLessThan(0.35); });
  });

  it('leads on by a footpath to the path round the lake, clear of trees and walls, and no tree has moved unnoticed', () => {
    const trees = treeSpots();
    expect(`${trees.length} ${[...JSON.stringify(trees)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)}`).toBe('1048 218340162');
    FOOTPATH.forEach(([x, z], i) => {
      expect(pathMask(x, z)).toBeCloseTo(1); expect(Math.hypot(x, z - 25)).toBeLessThan(GROUNDS.play.radius - 0.5); expect(Math.min(...trees.map((t) => Math.hypot(t.x - x, t.z - z))), `${x} ${z}`).toBeGreaterThan(1.2);
      expect(wallDistance(x, z)).toBeGreaterThan(0.6); expect(rectDistance([G.x0, G.z0, G.x1, G.z1], x, z)).toBeGreaterThan(1.5);
      if (i > 3) { const [ax, az] = FOOTPATH[i - 4]; expect(Math.abs(groundHeight(x, z) - groundHeight(ax, az)) / Math.hypot(x - ax, z - az), `${x} ${z}`).toBeLessThan(0.4); }
    });
    const [[ax, az], [bx, bz]] = [FOOTPATH[0], FOOTPATH[FOOTPATH.length - 1]]; expect(wayDistance(ax, az)).toBeLessThan(0.1); expect(pathDistance(bx, bz)).toBeLessThan(GROUNDS.loop.halfWidth);
    // The path round the lake does not know it.
    expect(pathDistance(-13.8, 3.25)).toBeGreaterThan(5); expect(pathMask(-13.8, 4.4)).toBeLessThan(0.02 + pathMask(-13.8, 3.25));
  });

  it('walls in a few metres on either side and no more', () => {
    expect(WALLS.map((w) => w.length)).toEqual([3, 4]); const [x, z] = gatePoint(1.98, 0.05); expect(wallDistance(x, z)).toBeCloseTo(-0.2); expect(holds(x, groundHeight(x, z) + 0.5, z)).toMatch(/^gate-wall/);
    const [fx, fz] = gatePoint(5.2, -0.6); expect(holds(fx, groundHeight(fx, fz) + 0.5, fz)).toBeUndefined();
  });

  it('goes round to the arbour over stones one step apart', () => {
    const north = STEPS.find((q) => q.id === 'glasshouse-step-north')!;
    NORTH_STONES.slice(1).forEach(([x, z], i) => { const far = Math.hypot(x - NORTH_STONES[i][0], z - NORTH_STONES[i][1]); expect(far, `stone ${i + 1}`).toBeGreaterThan(0.65); expect(far, `stone ${i + 1}`).toBeLessThan(0.95); });
    const [first, last] = [NORTH_STONES[0], NORTH_STONES[NORTH_STONES.length - 1]]; expect(porchDistance(first[0], first[1])).toBeLessThan(0.5); expect(rectDistance(north.rect, last[0], last[1])).toBeLessThan(0.6);
    // Nothing of the arbour stands in the way in.
    for (let x = -6.95; x < -6.3; x += 0.1) for (let z = -0.2; z < 1.4; z += 0.1) { expect(holds(x, 1, z), `${x.toFixed(1)} ${z.toFixed(1)}`).toBeUndefined(); expect(house.furniture.find((f) => Math.abs(f.base[0] - x) < f.size[0] / 2 && Math.abs(f.base[2] - z) < f.size[2] / 2 && f.level === 'f1')?.id).toBeUndefined(); }
    for (const [x, z] of [[-1.1, -6], WAY[20], NORTH_STONES[2]]) expect(builtDistance(x, z)).toBeLessThanOrEqual(0);
    expect(builtDistance(8, 8)).toBe(3);
  });
});

describe('eyes in the shade of the porch', () => {
  it('open under its roof, whichever way one looks, and towards the woods from the way, but nowhere else', async () => {
    const { Vector3 } = await import('three'); const { inPorchShade } = await import('../src/world/rooms');
    const at = (x: number, z: number, south: number, y = 0.3): number => inPorchShade(new Vector3(x, y, z), south);
    expect(at(-4.45, -6.25, -1)).toBe(1); expect(at(-1.1, -5.6, 1)).toBe(2); expect(at(-1.9, -7.25, 0.37)).toBe(2); expect(at(-3.9, -10.6, -1)).toBeCloseTo(0.7); expect(at(-3.9, -10.6, 1)).toBeLessThan(0.05);
    expect(at(-15, 5, -1)).toBe(0); expect(at(0, 8, -1)).toBe(0); expect(at(-1, -4, -1, 3.3)).toBe(0);
    // Nothing jumps as one walks.
    for (let z = -16; z < -5; z += 0.1) expect(Math.abs(at(-3, z + 0.1, -1) - at(-3, z, -1))).toBeLessThan(0.17);
  });
});
