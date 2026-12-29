import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/config';
import { groundHeight, shoreDistance, shorePoint } from '../src/layout/grounds';
import { PORCH, gatePoint } from '../src/layout/porch';
import { makeWorld } from './helpers';

const [F1, F2, F3] = [0.3, 3.3, 6.3]; const DTS = [1 / 144, 1 / 60, 1 / 30, 0.1];
type World = Awaited<ReturnType<typeof makeWorld>>;
/** Runs or walks from one spot toward another for a while, jumping whenever it can. */
const hop = (w: World, from: [number, number, number], to: [number, number], { run = false, dt = 1 / 60, time = 2.5, first = 0 } = {}): number => {
  w.start(...from); w.face(...to); let high = -Infinity;
  for (let t = 0; t < time; t += dt) { if (t >= first) w.player.jump(); w.tick(1, run, dt); high = Math.max(high, w.player.position.y); }
  return high;
};

describe('jumping', () => {
  it('goes equally high and long at any frame rate', async () => {
    const w = await makeWorld(); const { player } = w;
    for (const dt of DTS) {
      w.start(0, F1, 5.8); let [high, air] = [0, 0]; player.jump();
      for (let t = 0; t < 1.2; t += dt) { w.tick(0, false, dt); high = Math.max(high, player.position.y - F1); if (!player.onGround) air += dt; }
      expect(player.onGround).toBe(true); expect(player.position.y).toBeCloseTo(F1, 1);
      // Between two slow pictures the very top may go unseen.
      expect(high, `${dt}`).toBeLessThan(PLAYER.jumpHeight + 0.03); expect(high, `${dt}`).toBeGreaterThan(PLAYER.jumpHeight - 0.05); expect(Math.abs(air - 0.45), `${dt}`).toBeLessThan(0.11);
    }
  });

  it('happens once for one press, on the ground only, but forgives a press just too early or too late', async () => {
    const w = await makeWorld(); const { player } = w; let jumps = 0; player.onJump = () => { jumps++; };
    w.start(0, F1, 5.8); player.jump(); for (let i = 0; i < 10; i++) w.tick(0, false); player.jump(); for (let i = 0; i < 70; i++) w.tick(0, false); expect(jumps).toBe(1);
    // A moment before landing.
    player.jump(); for (let i = 0; i < 24; i++) w.tick(0, false); expect(player.onGround).toBe(false); player.jump(); for (let i = 0; i < 70; i++) w.tick(0, false); expect(jumps).toBe(3);
    // A moment after running off the edge.
    w.physics.addBox({ x: 3.5, y: 1, z: 5 }, { x: 0.6, y: 0.5, z: 1 }); w.start(3.5, 1.5, 4.5); w.face(3.5, 20); for (let i = 0; i < 120 && player.onGround; i++) w.tick(1, true); expect(player.position.y).toBeGreaterThan(1.3); for (let i = 0; i < 2; i++) w.tick(1, true); player.jump(); w.tick(1, true); expect(jumps).toBe(4); expect(player.onGround).toBe(false);
  });

  it('is not for those who sit', async () => {
    const w = await makeWorld(); w.start(0, F1, 5.8); const seat = w.house.seats[0]; const { Vector3 } = await import('three');
    w.player.sit({ id: seat.id, position: new Vector3(0, 0.7, 5.8), yaw: 0, standPosition: new Vector3(0, F1, 5.8) }); w.player.jump(); for (let i = 0; i < 90; i++) w.tick(0, false); expect(w.player.sitting).toBe(true); expect(w.player.position.y).toBeCloseTo(F1, 1);
  });

  it('stops under a ceiling', async () => {
    const w = await makeWorld(); w.physics.addBox({ x: 0, y: F1 + 2.4, z: 5.8 }, { x: 1, y: 0.5, z: 1 }); w.start(0, F1, 5.8); let high = 0;
    w.player.jump(); for (let i = 0; i < 60; i++) { w.tick(0, false); high = Math.max(high, w.player.position.y - F1); } expect(high).toBeLessThan(0.21); expect(w.player.onGround).toBe(true);
  });
});

describe('getting up in one go', () => {
  /** Boards 30 cm high, away from their steps: from where, and which way. */
  const EDGES: [string, [number, number, number], [number, number]][] = [
    ['porch, west of the step', [-4.2, 0.1, -9.2], [-4.2, -6.9]], ['porch, right by the wall', [-3.2, 0.1, -9.2], [-3.2, -6]],
    ['deck, east of the step', [4.5, 0.1, 9.1], [4.5, 5.5]], ['deck, west of the step', [-3.8, 0.1, 9.1], [-3.8, 5.6]], ['deck from the east', [8.5, 0.1, 6], [4, 6]],
  ];
  it.each(EDGES)('%s: not walking, but jumping, at any frame rate, walking or running', async (_name, from, to) => {
    const w = await makeWorld();
    w.start(...from); w.face(...to); for (let i = 0; i < 180; i++) w.tick(1, true); expect(w.player.position.y).toBeLessThan(0.15);
    for (const dt of DTS) for (const run of [false, true]) { hop(w, from, to, { dt, run, time: 2 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y, `${dt} ${run}`).toBeGreaterThan(F1 - 0.02); }
    // Standing right against it, with one single jump.
    w.start(...from); w.face(...to); for (let i = 0; i < 150; i++) w.tick(1, false); w.player.jump(); for (let i = 0; i < 40; i++) w.tick(1, false); expect(w.player.position.y).toBeGreaterThan(F1 - 0.02);
  });

  it('from the grass onto the upper board over the low step, and up to the tea house', async () => {
    const w = await makeWorld(); hop(w, [-1.1, 0.1, -9.4], [-1.1, -6], { run: true, first: 0.25, time: 0.8 }); expect(w.player.position.y).toBeGreaterThan(F1 - 0.02);
    // Onto the east end of its veranda, 41 cm up.
    const from: [number, number, number] = [13.1, groundHeight(13.1, -35.2) + 0.2, -35.2]; w.start(...from); w.face(9.4, -34.02); for (let i = 0; i < 120; i++) w.tick(1, false); expect(w.player.position.y).toBeLessThan(6.5);
    hop(w, from, [9.4, -34.02], { time: 1.5 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y).toBeCloseTo(6.735, 1);
  });

  it('works on the stairs of the house without getting past them', async () => {
    const w = await makeWorld(); hop(w, [6.55, F1, -0.4], [6.55, -4.1], { time: 4 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y).toBeCloseTo(F1 + 1.588, 1);
  });
});

describe('what a jump does not do', () => {
  it('gets nobody onto the furniture', async () => {
    const w = await makeWorld();
    for (const f of w.house.furniture.filter((q) => q.solid === true)) {
      const floor = f.level === 'f3' ? F3 : f.level === 'f2' ? F2 : F1; if (f.size[1] > 1 || Math.abs(f.base[1] - floor) > 0.05) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const from: [number, number, number] = [f.base[0] + dx * (f.size[0] / 2 + 0.55), floor, f.base[2] + dz * (f.size[2] / 2 + 0.55)]; w.start(...from); if (Math.abs(w.player.position.y - floor) > 0.05) continue;
        hop(w, from, [f.base[0], f.base[2]], { time: 1.3 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y, `${f.id} ${dx} ${dz}`).toBeLessThan(floor + 0.06);
      }
    }
  });

  it('keeps everybody on the terrace, out of the lake, on the jetty and off the walls of the gate', async () => {
    const w = await makeWorld(); const { player } = w;
    for (const [x, z] of [[0, 0.4], [-4.9, 1], [3, -4]]) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; hop(w, [x, F3, z], [x + Math.cos(a), z + Math.sin(a)], { run: true, dt: 1 / 30, time: 4 }); expect(player.position.y, `${x} ${z} ${i}`).toBeGreaterThan(F3 - 0.05); }
    for (let i = 0; i < 24; i++) { const [x, z] = shorePoint(i / 24, 3); if (Math.abs(x - 3) < 1.3 && z < 20) continue; hop(w, [x, 1.5, z], shorePoint(i / 24, -6), { run: true, dt: 1 / 30, time: 4 }); expect(shoreDistance(player.position.x, player.position.z), `shore ${i}`).toBeGreaterThan(-0.45); }
    for (const to of [[-20, 18], [20, 18], [3, 60]] as [number, number][]) { hop(w, [3, -0.55, 19], to, { run: true, time: 4 }); expect(player.position.y).toBeGreaterThan(-0.6); }
    const [ax, az] = gatePoint(2, 3); const [bx, bz] = gatePoint(2, -3); hop(w, [ax, 1.2, az], [bx, bz], { run: true, time: 3 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(player.position.y).toBeLessThan(groundHeight(player.position.x, player.position.z) + 0.5);
    expect(PORCH.floor).toBe(F1);
  }, 30000);
});
