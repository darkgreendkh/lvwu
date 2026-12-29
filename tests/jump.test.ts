import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/config';
import { makeWorld } from './helpers';

const [F1] = [0.3]; const DTS = [1 / 144, 1 / 60, 1 / 30, 0.1];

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
