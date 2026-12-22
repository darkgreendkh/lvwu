import { describe, expect, it } from 'vitest';
import { GROUNDS, JETTY, WATER_Y, shoreDistance, shorePoint } from '../src/layout/grounds';
import { makeWorld, type Point } from './helpers';

const up = (y: number): Point[] => [[5.22, 0, y], [5.22, -3.2, y + 1.588], [4.08, -3.2, y + 1.588], [4.08, 0, y + 3]];
const down = (y: number): Point[] => [[4.08, 0, y], [4.08, -3.2, y - 1.412], [5.22, -3.2, y - 1.412], [5.22, 0, y - 3]];
const [F1, F2, F3] = [0.3, 3.3, 6.3];

describe('walking the whole place', () => {
  it('goes from the lake through every room to the terrace and back out of the front door', async () => {
    const w = await makeWorld();
    w.start(0, 0.1, 10);
    w.route([
      [0, 7, F1], [0, 3, F1], [-3.4, 1.2, F1], [-1, -0.6, F1], [2.35, -0.75, F1], [2.35, -2.6, F1], [2.35, -0.75, F1], [4.3, 0, F1],
      ...up(F1),
      [1.4, 0.06, F2], [1.4, -1.6, F2], [1.4, 0.06, F2], // bathroom
      [0.5, 0.06, F2], [0.5, 1.7, F2], [3.6, 1.7, F2], [0.5, 1.7, F2], [0.5, 0.06, F2], // study
      [-2, 0.06, F2], [-2.5, 3, F2], [-2, 0.06, F2], [4.08, 0.06, F2], // bedroom
      ...up(F2),
      [4.3, 0, F3], [4.3, 1.6, F3], [0, 3.4, F3], [-3, 0, F3], [-3, -1.6, F3], [4.3, 1.6, F3], [4.3, 0, F3],
      ...down(F3), ...down(F2),
      [2.35, -0.3, F1], [-1.1, -0.6, F1], [-1.1, -5, F1], [-1.1, -7],
    ]);
  });

  it('walks all the way round the lake and out along the jetty', async () => {
    const w = await makeWorld();
    w.start(0, 0.1, 10);
    const loop: Point[] = [];
    for (let i = 0; i <= 24; i++) loop.push(shorePoint(-Math.PI / 2 + (i / 24) * Math.PI * 2, GROUNDS.loop.offset));
    w.route([...loop, [3, 12.6], [3, 14.5, JETTY.y], [3, 22.8, JETTY.y]]);
  });

  it('climbs the stairs hugging either side, running, and on slow frames', async () => {
    const w = await makeWorld();
    for (const [a, b] of [[4.98, 4.3], [5.48, 3.83]]) for (const dt of [1 / 60, 0.1]) {
      w.start(a, F1, 0);
      const flights = (y: number, s: number): Point[] => (s > 0
        ? [[a, 0, y], [a, -3.25, y + 1.588], [b, -3.25, y + 1.588], [b, 0, y + 3]]
        : [[b, 0, y], [b, -3.25, y - 1.412], [a, -3.25, y - 1.412], [a, 0, y - 3]]);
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
      expect(Math.abs(w.player.position.x)).toBeLessThan(6);
      expect(Math.abs(w.player.position.z)).toBeLessThan(4);
    }
  });

  it('keeps the player out of the lake, on the jetty and inside the woods', async () => {
    const w = await makeWorld();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const [x, z] = shorePoint(a, 3);
      w.start(x, 1.5, z);
      const [cx, cz] = GROUNDS.lake.center as [number, number];
      w.face(cx, cz);
      const onJetty = Math.abs(x - 3) < 1.3 && z < 20;
      for (let t = 0; t < 4; t += 1 / 60) w.tick(1, true);
      if (!onJetty) expect(shoreDistance(w.player.position.x, w.player.position.z), `shore ${i}`).toBeGreaterThan(-0.4);
      expect(w.player.position.y).toBeGreaterThan(WATER_Y - 0.1);
      w.start(x, 1.5, z);
      w.face(x + (x - cx) * 10, z + (z - cz) * 10);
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
