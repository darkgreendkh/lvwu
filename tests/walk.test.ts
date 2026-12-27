import { describe, expect, it } from 'vitest';
import { GROUNDS, JETTY, LOOP_LINE, WATER_Y, shoreDistance, shorePoint } from '../src/layout/grounds';
import { POSTS, STONES } from '../src/layout/glasshouse';
import { makeWorld, type Point } from './helpers';

const up = (y: number): Point[] => [[6.55, -0.4, y], [6.55, -4, y + 1.588], [5.05, -4, y + 1.588], [5.05, -0.4, y + 3]];
const down = (y: number): Point[] => [[5.05, -0.4, y], [5.05, -4, y - 1.412], [6.55, -4, y - 1.412], [6.55, -0.4, y - 3]];
const [F1, F2, F3] = [0.3, 3.3, 6.3];
/** From the hall through the arbour, over the stepping stones and back in by the deck. */
const LOOP: Point[] = [[-4.9, 2.45, F1], [-6.9, 2.45, F1], [-10.2, 2.45, F1], [-11, 2.45, 0.18], ...STONES.map(([x, z]): Point => [x, z]), [-5, 6.1, F1], [0, 5.5, F1], [0, 2.6, F1]];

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

  it.each([['walking', false, 1 / 60], ['running', true, 1 / 60], ['at ten pictures a second', true, 0.1]] as const)('goes into the arbour from the grass, the deck and the west, and out again, %s', async (_how, run, dt) => {
    const w = await makeWorld(true); const inside: Point = [-7.6, 2.4, F1];
    for (const from of [[-7.6, 7.2, 0], [-12.6, 2], [-12.4, 3.6], [-4.6, 5]] as Point[]) {
      w.start(from[0], 0.6, from[1]); const mid: Point[] = from[0] > -5 ? [[-6.2, 5.0], [-7.6, 4.9]] : [];
      w.route([...mid, inside], run, dt); w.route([...mid].reverse(), run, dt); w.route([from], run, dt);
    }
    // The slab by the corner of the house lies level with floor and deck.
    w.start(-5.75, F1, 5.0); w.route([[-5.75, 4.4, F1], [-5.75, 5.0]], run, dt);
  });

  it('does not let one walk through its posts, nor through the double door while that is shut', async () => {
    const w = await makeWorld(false);
    for (const { x, z } of POSTS.filter((p) => p.x < -7)) { w.start(x + 0.8, F1, z > 2 ? 4.38 : 0.6); const y = z > 2 ? 4.55 : 0.4; w.start(x + 0.7, F1, y); w.face(x - 1, y); for (let i = 0; i < 30; i++) w.tick(1, false); expect(Math.hypot(w.player.position.x - x, w.player.position.z - z), `${x} ${z}`).toBeGreaterThan(0.25); }
    w.start(-4.9, F1, 2.45); expect(() => w.route([[-7, 2.45]])).toThrow(/stuck/);
    const open = await makeWorld(true); open.start(-4.6, F1, 2.45); open.doors.find((d) => d.id === 'glasshouse')!.interact(); open.route([[-7.2, 2.45, F1]]);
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

describe('crouching and jumping', () => {
  it('creeps through a gap 1.2 m high, and does not stand up in it', async () => {
    const w = await makeWorld(); w.start(-3, F1, 5.6); const { player } = w;
    // A low passage on the deck, toward the west.
    w.physics.addBox({ x: -4.2, y: F1 + 1.7, z: 5.6 }, { x: 0.4, y: 0.5, z: 0.7 });
    w.face(-9, 5.6); for (let i = 0; i < 90; i++) w.tick(1, false); expect(player.position.x).toBeGreaterThan(-3.7);
    expect(player.crouch()).toBe(true); for (let i = 0; i < 60; i++) w.tick(0, false); expect(player.eyeHeight).toBeCloseTo(0.95, 2);
    let fastest = 0; while (player.position.x > -4.2) { const x = player.position.x; w.tick(1, true); fastest = Math.max(fastest, (x - player.position.x) * 60); } expect(fastest).toBeLessThan(0.95);
    expect(player.crouch()).toBe(false); for (let i = 0; i < 60; i++) w.tick(0, false); expect(player.crouching).toBe(true); expect(player.eyeHeight).toBeCloseTo(0.95, 2); expect(player.jump()).toBe(false);
    for (let i = 0; i < 100; i++) w.tick(1, false); expect(player.position.x).toBeLessThan(-4.9); for (let i = 0; i < 90; i++) w.tick(0, false); expect(player.crouching).toBe(false); expect(player.eyeHeight).toBeCloseTo(1.5, 2);
  });

  it('jumps about 35 cm at any frame rate, and lower under something', async () => {
    const w = await makeWorld(); const { player } = w; const jump = (dt: number): { high: number; time: number } => { expect(player.jump()).toBe(true); let high = 0; let time = 0; for (let t = 0; t < 1.2; t += dt) { w.tick(0, false, dt); high = Math.max(high, player.hop); if (player.hop > 0) time += dt; } expect(player.onGround).toBe(true); return { high, time }; };
    w.start(0, F1, 6); for (const dt of [1 / 144, 1 / 60, 1 / 30]) { const j = jump(dt); expect(j.high).toBeGreaterThan(0.33); expect(j.high).toBeLessThan(0.37); expect(Math.abs(j.time - 0.39)).toBeLessThan(0.05); } expect(jump(0.1).high).toBeGreaterThan(0.28);
    w.physics.addBox({ x: 0, y: F1 + 2.35, z: 6 }, { x: 1, y: 0.5, z: 1 }); expect(jump(1 / 60).high).toBeLessThan(0.18);
  });

  it('does not get onto the sofa or over a rail that way', async () => {
    const w = await makeWorld(); const { player } = w;
    w.start(-3.4, F1, 0.9); w.face(-3.4, -3); for (let i = 0; i < 300; i++) { if (i % 40 === 0) player.jump(); w.tick(1, true); expect(player.position.y).toBeLessThan(F1 + 0.06); }
    for (let i = 0; i < 12; i++) { w.start(0, F3, 0.4); const a = i / 12 * Math.PI * 2; player.setAngles(a, 0); for (let t = 0; t < 4; t += 1 / 30) { if (player.onGround) player.jump(); w.tick(1, true, 1 / 30); expect(player.position.y + player.hop).toBeLessThan(F3 + 0.6); } expect(player.position.y).toBeGreaterThan(F3 - 0.05); }
  });

  it('takes its time on stairs', async () => {
    const w = await makeWorld(); w.start(6.55, F1, -0.4); const { player } = w; player.stairs = () => player.position.y > F1 + 0.05 && player.position.y < F1 + 1.5; w.face(6.55, -9); let t = 0; while (player.position.y < F1 + 0.3) w.tick(1, true); const z = player.position.z; while (player.position.y < F1 + 1.3) { w.tick(1, true); t += 1 / 60; }
    expect((z - player.position.z) / t).toBeLessThan(1.65); expect((z - player.position.z) / t).toBeGreaterThan(1.3); expect(player.eyeHeight).toBeLessThan(1.44);
  });
});
