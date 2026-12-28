import { describe, expect, it } from 'vitest';
import { STEPS } from '../src/layout/glasshouse';
import { FOOTPATH } from '../src/layout/grounds';
import { NORTH_STONES, PORCH, WAY, gatePoint } from '../src/layout/porch';
import { makeWorld, type Point } from './helpers';

const F1 = PORCH.floor;
/** From the path round the lake along the footpath, through the gate, up to the front door, through the hall and the arbour, and over the stones back to the porch. */
const AROUND: Point[] = [...[...FOOTPATH].reverse().filter((_, i) => i % 6 === 0).map(([x, z]): Point => [x, z]), ...WAY.filter((_, i) => i % 5 === 0).map(([x, z]): Point => [x, z]), [-1.2, -7.0, F1], [-1.1, -5.6, F1], [-1.1, -4.2, F1], [-1.6, -0.6, F1], [-3.4, 2.45, F1], [-4.9, 2.45, F1], [-7.2, 2.3, F1], [-6.62, 0.7, F1], [-6.62, -0.05], ...[...NORTH_STONES].reverse().map(([x, z]): Point => [x, z]), [-6.2, -6.3], [-5.2, -7.0, F1], [-1.2, -7.0, F1]];

describe('walking about before the front door', () => {
  it.each([['walking', false, 1 / 60], ['running', true, 1 / 60], ['at ten pictures a second', true, 0.1]] as const)('goes from the lake by the footpath through the gate and the front door, out by the arbour and over the stones to the porch, and back, %s', async (_how, run, dt) => {
    expect(STEPS.some((s) => s.id === 'glasshouse-step-north')).toBe(true);
    const w = await makeWorld(true); w.start(-9, 1, 16); w.route(AROUND, run, dt); w.route([...AROUND].reverse(), run, dt);
  });

  it.each([[1 / 60], [0.1]])('gets off the porch on every side and up again, and out of every corner about it (%f)', async (dt) => {
    const w = await makeWorld(true); const door: Point = [-1.1, -6, F1];
    // Where there is no step one walks round to the next.
    for (const [x, z, way] of [[-3, -8.9, [[-2, -8.9]]], [-5.4, -8.9, [[-2, -8.9]]], [0.9, -7.5, [[0.9, -8.9], [-1, -8.9]]], [-6.9, -7.5, [[-7, -6.4]]], [-6.9, -5.2, [[-7, -6.4]]], [1.5, -6.2, [[1.2, -8.9], [-1, -8.9]]]] as [number, number, Point[]][]) {
      w.start(x, 0.4, z); w.route([...way, ...(x < -6 ? [[-5.2, -6.9, F1] as Point, [-3, -7, F1] as Point] : [[-1.2, -7.2, F1] as Point]), door], false, dt);
    }
    // Whichever way one runs from here, there is a way back.
    for (const from of [[-2.6, -6.4, F1], [-5.9, -5.5, 0.4], [...gatePoint(1.6, 0.8), 1], [...gatePoint(-1.6, 1.0), 1], [0.95, -5.4, 0.3]] as [number, number, number][]) for (let i = 0; i < 12; i++) {
      w.start(from[0], from[2], from[1]); w.player.setAngles(i / 12 * Math.PI * 2, 0); for (let t = 0; t < 1.6; t += dt) w.tick(1, true, dt);
      const p = w.player.position; expect(p.y, `${from} ${i}`).toBeGreaterThan(-0.4);
      const was = p.clone(); let free = false;
      for (let k = 0; k < 8 && !free; k++) { w.player.setAngles((i / 12 + 0.5 + k / 8) * Math.PI * 2, 0); for (let t = 0; t < 0.8; t += dt) w.tick(1, false, dt); free = Math.hypot(p.x - was.x, p.z - was.z) > 0.8; }
      expect(free, `stuck at ${was.toArray().map((v) => v.toFixed(2))}`).toBe(true);
    }
  });

  it('does not let one jump up through anything there, nor over the walls', async () => {
    const w = await makeWorld(true); const { player } = w;
    const [ax, az] = gatePoint(2, -1.2); const [bx, bz] = gatePoint(2, 3); w.start(ax, 1.2, az); w.face(bx, bz); for (let i = 0; i < 240; i++) { if (i % 40 === 0) player.jump(); w.tick(1, true); }
    const [cx, cz] = gatePoint(2, 0); expect(Math.hypot(player.position.x - ax, player.position.z - az)).toBeLessThan(Math.hypot(cx - ax, cz - az) + 1.6); expect(player.position.y).toBeLessThan(1.1);
    w.start(-0.4, F1, -6.3); w.face(5, -6.3); for (let i = 0; i < 240; i++) { if (i % 40 === 0) player.jump(); w.tick(1, true); } expect(player.position.x).toBeLessThan(PORCH.x1 + 0.1);
  });
});
