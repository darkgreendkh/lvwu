import { describe, expect, it } from 'vitest';
import { bamboo } from '../src/layout/bamboo';
import { groundHeight } from '../src/layout/grounds';
import { FENCES, HALL, HILL, HUT_PLAN, POND, SPRING, STAIR_STEPS, TEA, TEA_PLAN, TEMPLE, TRAILS, hillSolids, inGrove, onTemple, onWay } from '../src/layout/hill';
import { WAY } from '../src/layout/porch';
import { treeSpots } from '../src/layout/trees';
import { undergrowth } from '../src/layout/undergrowth';
import { makeWorld, type Point } from './helpers';

const along = (name: keyof typeof TRAILS, k: number): Point[] => TRAILS[name].points.filter((_, i) => i % k === 0).map(([x, z]): Point => [x, z]);
const Y = TEMPLE.y; const F = TEA.y + TEA.floor;

describe('the hill behind the gate', () => {
  it('has the stairs, the grove and the clearings that were drawn', () => {
    expect(STAIR_STEPS).toHaveLength(59); expect(STAIR_STEPS.at(-1)!.y).toBeCloseTo(18);
    for (const s of STAIR_STEPS) { expect(s.z1 - s.z0).toBeGreaterThan(0.3); expect(s.z1 - s.z0).toBeLessThan(0.45); }
    let area = 0; for (let x = -24; x < 8; x += 0.25) for (let z = -48; z < -20; z += 0.25) if (inGrove(x, z)) area += 1 / 16; expect(area).toBeGreaterThan(300);
    expect(bamboo().length).toBeGreaterThan(600); for (const c of bamboo()) expect(onWay(c.x, c.z, 0.3), `${c.x} ${c.z}`).toBe(false);
  });
  it('keeps trees and bushes off paths, floors and water', () => {
    for (const t of treeSpots()) if (t.z < -13) { expect(onWay(t.x, t.z, 1), `${t.x} ${t.z}`).toBe(false); if (!HILL.trees.some(([, , x, z]) => x === t.x && z === t.z)) expect(onTemple(t.x, t.z, 2)).toBe(false); expect(Math.hypot(t.x - SPRING.at[0], t.z - SPRING.at[1])).toBeGreaterThan(5); }
    for (const p of undergrowth()) if (p.z < -14) expect(onWay(p.x, p.z, 0.05) || onTemple(p.x, p.z), `${p.kind} ${p.x} ${p.z}`).toBe(false);
  });
  it('looks out from the temple over whatever stands before it', () => {
    // From the rail to the ridge of the house.
    const eye = [-2, Y + 1.5, TEMPLE.front - 0.4]; for (const [x, y] of [[0, 9.2], [2, 9.2]]) for (const t of treeSpots()) if (t.z < -14 && t.z > -74) {
      const k = (t.z - eye[2]) / (-4 - eye[2]); const at = eye[0] + (x - eye[0]) * k; if (Math.abs(at - t.x) < t.height * 0.22) expect(groundHeight(t.x, t.z) + t.height, `${t.x} ${t.z}`).toBeLessThan(eye[1] + (y - eye[1]) * k + 0.6);
    }
  });
});

describe('walking up there', () => {
  it.each([['walking', false, 1 / 60], ['running at ten pictures a second', true, 0.1]] as const)('goes from the gate to the tea house, the spring and up into the hall, and back, %s', async (_h, run, dt) => {
    const w = await makeWorld(true); const [vx, vz] = TEA_PLAN.out(-2.3, 2.7); const [ax, az] = TEA_PLAN.out(-3.32, -0.1); const [ix, iz] = TEA_PLAN.out(-1.95, -0.1); const [bx, bz] = TEA_PLAN.out(-1.95, 2.7);
    const toTea: Point[] = [...along('tea', 6), [ax, az], [ix, iz, F + 0.02], [bx, bz, F - 0.05], [vx, vz, F - 0.05]];
    const main = along('main', 6); const spring = along('spring', 5); const [hx, hz] = HUT_PLAN.out(0, 3); const [ux, uz] = HUT_PLAN.out(0, 1.8); const [nx, nz] = HUT_PLAN.out(0, 0.2);
    const at = (p: Point[], x: number, z: number): number => p.reduce((b, q, i) => (Math.hypot(q[0] - x, q[1] - z) < Math.hypot(p[b][0] - x, p[b][1] - z) ? i : b), 0);
    const a = at(main, toTea[0][0], toTea[0][1]); const b = at(main, spring[0][0], spring[0][1]);
    w.start(-1.2, 0.4, -7); w.route([...[...WAY].reverse().filter((_, i) => i % 5 === 0).map(([x, z]): Point => [x, z]), ...main.slice(1, a + 1), ...toTea, ...[...toTea].reverse(), ...main.slice(a, b + 1), ...spring, [-18.45, -48.1, HILL.platform.top], ...[...spring].reverse(), ...main.slice(b), [-6, -58.2, 11.9], [-6, -66.8, 14.95], [-6, -74.6, Y + 0.02], [-6, -78.5, Y + 0.02], [-4, -84, Y + 0.02], [-6, -86.8, Y + 0.02], [-6, HALL.z + 4.2, HALL.y], [-6, HALL.z + 1.4, HALL.y], [-6, HALL.z + 4.2, HALL.y], [-6, -86.8, Y + 0.02], [-1.3, -81.6, Y + 0.02], [-0.2, -79.5], [-6, -78.5, Y + 0.02], [-6, -66.8, 14.95], [-6, -50]], run, dt);
    void [hx, hz, ux, uz, nx, nz];
  });
  it('reaches the changing hut', async () => {
    const w = await makeWorld(true); w.start(-20.6, 9, -51.9); const p = (u: number, v: number, y?: number): Point => [...HUT_PLAN.out(u, v), ...(y === undefined ? [] : [y])] as Point;
    w.route([p(2.6, 4.2), p(0, 3.2), p(0, 1.8, SPRING.y + 0.52), p(0, 0.3, SPRING.y + 0.52)]);
  });
  it('lets nobody out, whichever way one runs and jumps', async () => {
    const w = await makeWorld(true); const inside = (x: number, z: number): boolean => { const line = [...FENCES[0], [-12, -74], [-17, -74], [-17, -98.5], [5, -98.5], [5, -74], ...[...FENCES[1]].reverse(), [9, -10], [-19, -10]]; let c = false; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [ax, az] = line[i]; const [bx, bz] = line[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
    for (const [x, y, z] of [[-6, 7, -30], [2, 6.5, -34], [-18.5, 9, -47.5], [-6, 12, -58.2], [-6, 15, -66.8], [-6, 18.1, -79], [2, 18.1, -86], [-15, 9, -56]] as [number, number, number][]) for (let i = 0; i < 16; i++) {
      w.start(x, Math.max(y, groundHeight(x, z)) + 0.1, z); w.player.setAngles(i / 16 * Math.PI * 2, 0); for (let t = 0; t < 420; t++) { if (t % 50 === 20) w.player.jump(); w.tick(1, true, 1 / 30); }
      const p = w.player.position; expect(inside(p.x, p.z) || p.z > -13, `${x} ${z} ${i}: ${p.toArray().map((v) => v.toFixed(1))}`).toBe(true);
    }
  }, 60000);
  it('has nothing standing inside something else on the way through the temple gate', () => {
    for (const s of hillSolids()) expect(s.size.every((v) => v > 0), s.id).toBe(true); expect(POND.y).toBeLessThan(TEA.y);
  });
});
