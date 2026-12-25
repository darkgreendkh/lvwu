import { describe, expect, it } from 'vitest';
import { GROUNDS, JETTY, LOOP_LINE, WATER_Y, shoreDistance, shorePoint } from '../src/layout/grounds';
import { STONES } from '../src/layout/glasshouse';
import { makeWorld, type Point } from './helpers';

const up = (y: number): Point[] => [[6.55, -0.4, y], [6.55, -4, y + 1.588], [5.05, -4, y + 1.588], [5.05, -0.4, y + 3]];
const down = (y: number): Point[] => [[5.05, -0.4, y], [5.05, -4, y - 1.412], [6.55, -4, y - 1.412], [6.55, -0.4, y - 3]];
const [F1, F2, F3] = [0.3, 3.3, 6.3];
/** From the hall through the glasshouse, over the stepping stones and back in by the deck. */
const LOOP: Point[] = [[-4.9, 2.45, F1], [-6.9, 2.45, F1], [-10.2, 2.45, F1], [-11, 2.45, 0.19], ...STONES.map(([x, z]): Point => [x, z]), [-5, 6.1, F1], [0, 5.5, F1], [0, 2.6, F1]];

describe('walking the whole place', () => {
  it('goes from the lake through every room to the terrace and back out of the front door', async () => {
    const w = await makeWorld();
    w.start(0, 0.1, 10);
    w.route([
      [0, 7, F1], [0, 3, F1], [-3.4, 1.2, F1], [-1, -0.6, F1], [3.1, -0.9, F1], [3.1, -3.4, F1], [0, -3.5, F1], [3.1, -3.4, F1], [3.1, -0.9, F1], [5.05, -0.2, F1],
      [5.05, -1.2, F1], [5.05, -0.2, F1], // the corner under the stairs
      ...up(F1),
      [1.4, -0.16, F2], [1.4, -2.2, F2], [2.8, -2.2, F2], [1.4, -2.2, F2], [1.4, -0.16, F2], // bathroom
      [0.5, -0.16, F2], [0.5, 1.7, F2], [5.4, 1.7, F2], [0.5, 1.7, F2], [0.5, -0.16, F2], // study
      [-2, -0.16, F2], [-2.5, 3, F2], [-2, -0.16, F2], [6.55, -0.2, F2], // bedroom
      ...up(F2),
      [5.1, 0, F3], [5.1, 1.6, F3], [0, 3.35, F3], [-1.8, 3.35, F3], [-3, 0, F3], [-3, -2.4, F3], [5.1, 1.6, F3], [5.1, 0, F3],
      ...down(F3), ...down(F2),
      [3.1, -0.3, F1], [-1.1, -0.9, F1], [-1.1, -6, F1], [-1.1, -8],
    ]);
  });

  it('walks all the way round the lake and out along the jetty', async () => {
    const w = await makeWorld();
    w.start(0, 0.1, 10);
    // The line starts by the jetty.
    const loop: Point[] = [...LOOP_LINE.filter((_, i) => i % 5 === 0), LOOP_LINE[0]].map(([x, z]) => [x, z]);
    w.route([...loop, [3, 12.6], [3, 14.5, JETTY.y], [3, 22.8, JETTY.y]]);
  });

  it.each([['walking', false, 1 / 60], ['running', true, 1 / 60], ['at ten pictures a second', true, 0.1]] as const)('goes round through the glasshouse and back, %s', async (_how, run, dt) => {
    const w = await makeWorld(true);
    w.start(0, F1, 2.6);
    w.route(LOOP, run, dt);
    w.route([...LOOP].reverse(), run, dt);
  });

  it('lets nobody through the glasshouse doors while they are shut, and anybody while they are closing', async () => {
    const shut = await makeWorld(false);
    shut.start(-4.9, F1, 2.45); expect(() => shut.route([[-7, 2.45]])).toThrow(/stuck/);
    shut.start(-9.6, F1, 2.45); expect(() => shut.route([[-12, 2.45]])).toThrow(/stuck/);
    const w = await makeWorld(true);
    w.start(-4.6, F1, 2.45); w.doors.find((d) => d.id === 'glasshouse')!.interact(); w.route([[-7.2, 2.45, F1]]);
    w.start(-9.2, F1, 2.45); w.doors.find((d) => d.id === 'glasshouse-west')!.interact(); w.route([[-11.8, 2.45]]);
  });

  it('climbs the stairs hugging either side, running, and on slow frames', async () => {
    const w = await makeWorld();
    for (const [a, b] of [[6.13, 5.47], [6.97, 4.63]]) for (const dt of [1 / 60, 0.1]) {
      w.start(a, F1, -0.4);
      const flights = (y: number, s: number): Point[] => (s > 0
        ? [[a, -0.4, y], [a, -4, y + 1.588], [b, -4, y + 1.588], [b, -0.4, y + 3]]
        : [[b, -0.4, y], [b, -4, y - 1.412], [a, -4, y - 1.412], [a, -0.4, y - 3]]);
      const run = dt < 0.05;
      w.route([...flights(F1, 1), ...flights(F2, 1), ...flights(F3, -1), ...flights(F2, -1)], run, dt);
    }
  });
});

describe('edges hold', () => {
  it('keeps a running player on the terrace in every direction', async () => {
    const w = await makeWorld();
    for (let i = 0; i < 24; i++) for (const dt of [1 / 60, 0.1]) {
      w.start(0, F3, 0.4);
      const a = (i / 24) * Math.PI * 2;
      w.player.setAngles(a, 0);
      for (let t = 0; t < 5; t += dt) w.tick(1, true, dt);
      expect(w.player.position.y, `heading ${i}`).toBeGreaterThan(F3 - 0.05);
      expect(Math.abs(w.player.position.x - 0.75)).toBeLessThan(6.75);
      expect(Math.abs(w.player.position.z + 0.5)).toBeLessThan(4.5);
    }
  });

  it('keeps the player out of the lake, on the jetty and inside the woods', async () => {
    const w = await makeWorld();
    for (let i = 0; i < 24; i++) {
      const [x, z] = shorePoint(i / 24, 3);
      w.start(x, 1.5, z);
      w.face(...shorePoint(i / 24, -6));
      const onJetty = Math.abs(x - 3) < 1.3 && z < 20;
      for (let t = 0; t < 4; t += 1 / 60) w.tick(1, true);
      if (!onJetty) expect(shoreDistance(w.player.position.x, w.player.position.z), `shore ${i}`).toBeGreaterThan(-0.4);
      expect(w.player.position.y).toBeGreaterThan(WATER_Y - 0.1);
      w.start(x, 1.5, z);
      w.face(...shorePoint(i / 24, 90));
      for (let t = 0; t < 14; t += 1 / 30) w.tick(1, true, 1 / 30);
      const p = w.player.position;
      expect(Math.hypot(p.x - GROUNDS.play.center[0], p.z - GROUNDS.play.center[1]), `woods ${i}`).toBeLessThan(42.1);
      expect(p.y).toBeGreaterThan(-1);
    }
    for (const [x, z] of [[-20, 18], [20, 18], [3, 60]]) {
      w.start(3, JETTY.y, 19);
      w.face(x, z);
      for (let t = 0; t < 4; t += 1 / 60) w.tick(1, true);
      expect(w.player.position.y).toBeGreaterThan(JETTY.y - 0.05);
    }
  });
});
