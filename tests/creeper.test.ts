import { describe, expect, it } from 'vitest';
import { HOLES, creeper, leafShare, type Leaf } from '../src/layout/creeper';
import { glasshouseDistance, inGlasshouse } from '../src/layout/glasshouse';
import { GROUNDS, groundHeight, rectDistance } from '../src/layout/grounds';
import { OUTER } from '../src/layout/house';
import { PORCH, PORCH_POSTS, WAY, porchRoofAt, underPorch } from '../src/layout/porch';
import { belowCreeper } from '../src/layout/litter';
import { blade, leafLook } from '../src/world/Creeper';

const { leaves, shoots } = creeper();
/** Where a leaf is along its wall. */
const along = (l: Leaf): number => l.at[l.side === 'west' ? 2 : 0];
const on = (side: Leaf['side']): Leaf[] => leaves.filter((l) => l.side === side && !l.climbs);

describe('the creeper', () => {
  it('grows alike every time, within its budget', () => {
    expect(creeper()).toEqual({ leaves, shoots }); expect(leaves.length).toBeGreaterThan(9000); expect(leaves.length).toBeLessThanOrEqual(12000);
    const [near, far] = [true, false].map((fine) => blade(fine).index!.count / 3);
    expect(near).toBeLessThanOrEqual(24); expect(far).toBeLessThanOrEqual(10);
    expect(leaves.length * far + shoots.reduce((n, s) => n + (s.points.length - 1) * 4, 0)).toBeLessThanOrEqual(138000);      // 8000 of them on the porch
  });

  it('holds each leaf by a stalk that starts from a shoot, or from its strand at the roof', () => {
    const off = (p: number[], a: number[], b: number[]): number => { const d = b.map((v, i) => v - a[i]); const t = Math.max(0, Math.min(1, d.reduce((s, v, i) => s + v * (p[i] - a[i]), 0) / d.reduce((s, v) => s + v * v, 0))); return Math.hypot(...p.map((v, i) => v - a[i] - d[i] * t)); };
    leaves.filter((_, i) => i % 40 === 0).forEach((l) => {
      expect(Math.hypot(...l.from.map((v, i) => v - l.at[i]))).toBeLessThan(0.55);
      if (l.at[1] > 5.75) return;
      expect(Math.min(...shoots.filter((s) => s.side === l.side).flatMap((s) => s.points.slice(1).map((p, i) => off(l.from, s.points[i], p))))).toBeLessThan(0.04);
    });
  });

  it('has leaves that are hollowed and drooping, not flat stars, near by and far off', () => {
    for (const fine of [true, false]) {
      const g = blade(fine); const facing = g.getAttribute('normal'); for (let i = 0; i < facing.count; i++) expect(facing.getZ(i), 'faces out of the wall').toBeGreaterThan(0.3); const at = g.getAttribute('position'); const uv = g.getAttribute('uv'); const stalk = g.getAttribute('stalk'); const z: number[] = [];
      for (let i = 0; i < at.count; i++) {
        if (stalk.getX(i) > 0) { expect(fine).toBe(true); continue; }
        z.push(at.getZ(i));
        // Where the picture of a leaf lies: scripts/make_ivy.py.
        expect(uv.getX(i)).toBeCloseTo((at.getX(i) + 0.625) / 1.25); expect(uv.getY(i)).toBeCloseTo(1 - (at.getY(i) + 0.16) / 1.25);
        expect(Math.min(uv.getX(i), uv.getY(i))).toBeGreaterThanOrEqual(0); expect(Math.max(uv.getX(i), uv.getY(i))).toBeLessThanOrEqual(1);
      }
      expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.12);
    }
  });

  it('hangs before no window, door, lamp, switch or name board, and not in the glasshouse', () => {
    for (const l of leaves) {
      if (l.climbs) continue;
      expect(HOLES[l.side].some(([u0, u1, y0, y1]) => along(l) > u0 && along(l) < u1 && l.at[1] > y0 && l.at[1] < y1)).toBe(false);
      expect(inGlasshouse({ x: l.at[0], y: l.at[1], z: l.at[2] }, 0.03)).toBe(false);
    }
  });

  it('keeps clear of what is mounted on the walls', () => {
    const barred = (side: Leaf['side'], u: number, y: number): boolean => HOLES[side].some(([u0, u1, y0, y1]) => u > u0 && u < u1 && y > y0 && y < y1);
    for (const [side, u, y] of [['north', -1.87, 1.5], ['north', -1.1, 1.2], ['north', -4, 1.5], ['south', -5.55, 2.15], ['south', -5.55, 1.45], ['south', 0, 1.5], ['west', 2.4, 4.8]] as const) expect(barred(side, u, y), `${side} ${u} ${y}`).toBe(true);
    // Open wall between them stays open to it.
    for (const [side, u, y] of [['north', -4, 4], ['south', -5.8, 3], ['west', -3, 3]] as const) expect(barred(side, u, y), `${side} ${u} ${y}`).toBe(false);
  });

  it('gets onto the north wall over the porch: up a post, along the edge of the roof', () => {
    const { roof } = PORCH; const climbing = leaves.filter((l) => l.climbs); const { x: [px], z: pz } = PORCH_POSTS;
    // None on the wall that the roof keeps dry; it is where one sits.
    for (const l of on('north')) if (l.at[0] > roof.x0 && l.at[0] < roof.x1) expect(l.at[1]).toBeGreaterThan(porchRoofAt(PORCH.z1));
    for (const x of [-5.5, -4, -2.6]) expect(on('north').some((l) => Math.abs(l.at[0] - x) < 0.4 && l.at[1] < 3.7), `out from behind the roof at ${x}`).toBe(true);
    const post = climbing.filter((l) => Math.hypot(l.at[0] - px, l.at[2] - pz) < 0.35 && l.at[1] < 2.3); expect(post.length).toBeGreaterThan(120);
    for (let y = 0.6; y < 2.2; y += 0.3) expect(post.some((l) => Math.abs(l.at[1] - y) < 0.15), `${y.toFixed(1)}`).toBe(true);
    // One walks upright everywhere else, and looks out from the swing.
    for (const l of climbing) if (Math.hypot(l.at[0] - px, l.at[2] - pz) > 0.6) expect(l.at[1] + l.down[1] * l.size).toBeGreaterThan(2.2);
    for (const l of climbing) if (underPorch({ x: l.at[0], y: l.at[1], z: l.at[2] }) && l.at[1] < 2.2) expect(l.at[2] - pz).toBeLessThan(0.3);
    for (const l of climbing) expect(Math.min(...WAY.map(([x, z]) => Math.hypot(l.at[0] - x, l.at[2] - z)))).toBeGreaterThan(0.7);
  });

  it('covers about two fifths of what the porch leaves of the north wall, most of it west of the door', () => {
    const covered = new Set<string>(); const north = on('north');
    for (const l of north) { const r = 0.4 * l.size; for (let i = Math.floor((along(l) - r) * 10); i <= Math.floor((along(l) + r) * 10); i++) for (let j = Math.floor((l.at[1] - r) * 10); j <= Math.floor((l.at[1] + r) * 10); j++) if (i >= -60 && i < 75 && j >= 0 && j < 60) covered.add(`${i} ${j}`); }
    const share = covered.size / (135 * 60 - 69 * 31);
    expect(share).toBeGreaterThan(0.32); expect(share).toBeLessThan(0.48);
    const west = north.filter((l) => along(l) < -1.6).length / 4.4; const east = north.filter((l) => along(l) > -0.6).length / 8.1;
    expect(west).toBeGreaterThan(1.5 * east);
  });

  it('leaves the lake side open', () => {
    for (const l of on('south')) { expect(along(l) > -1.2 && along(l) < 4.3).toBe(false); if (along(l) > -5.28) expect(l.at[1]).toBeGreaterThan(5.8); }
  });

  it('grows thinner, not bald, when fewer leaves are drawn', () => {
    const perMetre = (some: Leaf[]): Map<string, number> => some.reduce((m, l) => { const s = `${l.side} ${Math.floor(along(l))} ${Math.floor(l.at[1])}`; return m.set(s, (m.get(s) ?? 0) + 1); }, new Map<string, number>());
    const quarter = perMetre(leaves.slice(0, leaves.length / 4));
    for (const [square, n] of perMetre(leaves)) if (n >= 150) expect((quarter.get(square) ?? 0) / n, square).toBeGreaterThan(0.14);
  });

  it('is drawn whole near by, and thinner far off or on a weaker machine', () => {
    expect([5, 28, 60].map((d) => leafShare(d, 'high'))).toEqual([1, 0.5, 0.25]);
    expect(leafShare(5, 'medium')).toBeCloseTo(0.6);
    for (let d = 0; d < 80; d += 0.5) expect(leafShare(d + 0.5, 'high')).toBeLessThanOrEqual(leafShare(d, 'high'));
  });

  it('goes through the year: small and yellowish in spring, red in autumn, bare in winter', () => {
    const [young, old] = [leaves.find((l) => l.tip > 0.9)!, leaves.find((l) => l.tip < 0.3)!];
    expect(leafLook(old, 'summer').size).toBe(old.size); expect(leafLook(old, 'spring').size).toBeCloseTo(0.6 * old.size);
    expect(leafLook(young, 'spring').size).toBe(0); expect(leafLook(young, 'autumn').size).toBe(young.size);
    expect(leafLook(old, 'winter').size).toBe(0);
    const mostly = (plants: 'spring' | 'summer' | 'autumn', yes: (rgb: number[]) => boolean): number => leaves.filter((l) => yes(leafLook(l, plants).rgb)).length / leaves.length;
    expect(mostly('summer', ([r, g]) => g > 1.3 * r)).toBe(1); expect(mostly('spring', ([r, g]) => g > 1.3 * r)).toBe(1);
    // A few stay green for long.
    expect(mostly('autumn', ([r, g]) => r > 2 * g)).toBeGreaterThan(0.85); expect(mostly('autumn', ([r, g]) => r > 2 * g)).toBeLessThan(0.97);
  });

  it('drops some of its leaves at the foot of its walls and on the front step', () => {
    const { ground, boards } = belowCreeper();
    expect(ground.length + boards.length).toBeGreaterThanOrEqual(30); expect(ground.length + boards.length).toBeLessThan(60); expect(boards.length).toBeGreaterThanOrEqual(4);
    for (const f of ground) { const d = rectDistance([OUTER.x0, PORCH.z0, OUTER.x1, OUTER.z1], f.x, f.z); expect(d).toBeGreaterThan(0.05); expect(d).toBeLessThan(1.4); expect(Math.min(f.x - OUTER.x0, f.z - OUTER.z0)).toBeLessThan(0); expect(glasshouseDistance(f.x, f.z)).toBeGreaterThan(0.1); expect(f.y).toBeCloseTo(groundHeight(f.x, f.z), 0); }
    const step = GROUNDS.platforms.find((p) => p.id === 'porch-step')!;
    for (const f of boards) { expect(f.x).toBeGreaterThan(step.min[0]); expect(f.x).toBeLessThan(step.max[0]); expect(f.z).toBeGreaterThan(step.min[2]); expect(f.z).toBeLessThan(step.max[2]); expect(f.y).toBeCloseTo(step.max[1] + 0.004); }
  });
});
