import { describe, expect, it } from 'vitest';
import { PLAYER } from '../src/config';
import { groundHeight } from '../src/layout/grounds';
import { makeWorld, type World } from './helpers';

const [F1, F2] = [0.3, 3.3];

describe('squatting', () => {
  const eyes = (w: World): number => w.camera.position.y - w.player.position.y;
  it('goes down and up again at one key, and creeps', async () => {
    const w = await makeWorld(); const { player } = w; w.start(0, F1, 5.8);
    player.crouch(); for (let i = 0; i < 60; i++) w.tick(0, false); expect(player.crouching).toBe(true); expect(eyes(w)).toBeCloseTo(PLAYER.crouchEye, 2); expect(player.position.y).toBeCloseTo(F1, 1); expect(player.onGround).toBe(true);
    for (const run of [false, true]) { w.face(-8, 5.8); for (let i = 0; i < 30; i++) w.tick(1, run); expect(player.horizontalSpeed).toBeCloseTo(PLAYER.crouchSpeed, 1); }
    let low = Infinity; player.crouch(); for (let i = 0; i < 60; i++) { w.tick(0, false); low = Math.min(low, player.position.y); } expect(player.crouching).toBe(false); expect(eyes(w)).toBeCloseTo(PLAYER.eyeHeight, 2); expect(low).toBeGreaterThan(F1 - 0.02); expect(player.position.y).toBeCloseTo(F1, 1);
  });

  it('gets through where one cannot stand, and up only behind it', async () => {
    const w = await makeWorld(); const { player } = w; w.physics.addBox({ x: -3, y: F1 + 1.8, z: 5.8 }, { x: 0.5, y: 0.6, z: 1.6 });
    w.start(-1.6, F1, 5.8); w.face(-9, 5.8); for (let i = 0; i < 90; i++) w.tick(1, false); expect(player.position.x).toBeGreaterThan(-2.5);
    player.crouch(); while (player.position.x > -3) { const x = player.position.x; w.tick(1, false); if (player.position.x > x + 0.01) break; } expect(player.position.x).toBeLessThan(-2.95);
    player.crouch(); for (let i = 0; i < 40; i++) w.tick(0, false); expect(player.crouching).toBe(true); expect(eyes(w)).toBeCloseTo(PLAYER.crouchEye, 2);
    for (let i = 0; i < 120 && player.crouching; i++) w.tick(1, false); expect(player.crouching).toBe(false); expect(player.position.x).toBeLessThan(-3.7); expect(player.position.x).toBeGreaterThan(-4);
  });

  it('ends with the space bar, a seat or a leap to another place, and does not start in the air', async () => {
    const w = await makeWorld(); const { player } = w; const { Vector3 } = await import('three'); w.start(0, F1, 5.8);
    let jumps = 0; player.onJump = () => { jumps++; }; player.crouch(); w.tick(0, false); player.jump(); for (let i = 0; i < 40; i++) w.tick(0, false); expect(player.crouching).toBe(false); expect(jumps).toBe(0);
    player.jump(); for (let i = 0; i < 5; i++) w.tick(0, false); player.crouch(); expect(player.crouching).toBe(false); for (let i = 0; i < 60; i++) w.tick(0, false);
    player.crouch(); w.tick(0, false); player.sit({ id: 'x', position: new Vector3(0, 0.7, 5.8), yaw: 0, standPosition: new Vector3(0, F1, 5.8) }); player.crouch(); expect(player.crouching).toBe(false); for (let i = 0; i < 60; i++) w.tick(0, false); player.standUp(); for (let i = 0; i < 60; i++) w.tick(0, false); expect(eyes(w)).toBeCloseTo(PLAYER.eyeHeight, 2);
    player.crouch(); w.tick(0, false); player.teleport(new Vector3(0, F2, 0)); expect(player.crouching).toBe(false); expect(eyes(w)).toBeCloseTo(PLAYER.eyeHeight, 2);
  });

  it('works on stairs, all over the hill and against walls, and nobody sinks in', async () => {
    const w = await makeWorld(); const { player } = w; let tried = 0;
    const spots: [number, number, number][] = [[6.55, F1 + 1, -2.4], [5.6, F1, -0.2], [-5.4, F1, 2.6]]; for (let i = 0; i < 36; i++) { const [x, z] = [-20 + (i * 7.3) % 30, -14 - (i * 11.7) % 50]; spots.push([x, groundHeight(x, z) + 0.2, z]); }
    for (const [x, y, z] of spots) for (let k = 0; k < 2; k++) {
      w.start(x, y, z); player.setAngles(k * 2.2, 0); for (let i = 0; i < 40; i++) w.tick(1, false); for (let i = 0; i < 10; i++) w.tick(0, false); const p = player.position; const was = p.y;
      // Set down inside a tree or a rock.
      if (!w.physics.hasRoom({ x: p.x, y: p.y + 0.04, z: p.z }, PLAYER.capsuleHalfHeight, PLAYER.capsuleRadius - 0.02)) continue;
      tried++; player.crouch(); for (let i = 0; i < 20; i++) w.tick(0, false); player.crouch(); for (let i = 0; i < 20; i++) w.tick(0, false); expect(player.crouching, `${x} ${z} ${k}`).toBe(false); expect(Math.abs(p.y - was), `${x} ${z} ${k}`).toBeLessThan(0.05);
    }
    expect(tried).toBeGreaterThan(70);
  });
});
