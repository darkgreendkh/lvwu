import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { glassAt, underGlass } from '../src/layout/glasshouse';
import { WATER_Y, groundHeight } from '../src/layout/grounds';
import { Follow } from '../src/person/Follow';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { insideness } from '../src/world/rooms';
import { makeWorld } from './helpers';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
let physics: PhysicsWorld; let doors: Awaited<ReturnType<typeof makeWorld>>['doors'];
beforeAll(async () => { ({ physics, doors } = await makeWorld(false)); void doors; });

/** Somebody standing there, seen from behind; `look` in degrees. */
function seen(x: number, y: number, z: number, yaw = 0, pitch = 0, world = physics) {
  const f = new Follow(world); const eyes = V(x, y + 1.5, z); let way = yaw * Math.PI / 180; f.on = true;
  const go = (seconds: number, dt = 1 / 60, turn = 0): void => { for (let t = 0; t < seconds - 1e-6; t += dt) { way += turn * dt; f.update(dt, eyes, way, pitch * Math.PI / 180); } };
  return { f, eyes, go };
}

describe('the view from behind', () => {
  it('stands a good two metres behind the right shoulder, looking the same way', () => {
    const { f, eyes, go } = seen(-10, groundHeight(-10, 9), 9); go(2);
    const off = f.at.clone().sub(eyes); expect(off.z).toBeGreaterThan(2.0); expect(off.z).toBeLessThan(2.6); expect(off.x).toBeGreaterThan(0.25); expect(off.x).toBeLessThan(0.6); expect(off.y).toBeGreaterThan(0.05); expect(off.y).toBeLessThan(0.6);
    expect(f.share).toBe(1); f.on = false; go(2); expect(f.share).toBe(0); expect(f.at.distanceTo(eyes)).toBeLessThan(1e-6);
  });

  it('stays under the roof of the arbour with whoever is there, looking out past its posts', () => {
    for (const [x, z] of [[-7.6, 2.4], [-9.4, 2.9]]) for (const pitch of [0, 35, -35, -60]) {
      const { f, go } = seen(x, 0.3, z, 0, pitch); go(1);
      for (let i = 0; i < 72; i++) { go(0.1, 1 / 60, Math.PI / 36 / 0.1); const at = `${x}, ${pitch}, ${i * 5}: ${f.at.toArray().map((v) => v.toFixed(2))}`; if (underGlass({ ...f.at, y: 1 })) expect(f.at.y, at).toBeLessThan(glassAt(f.at.x) - 0.2); }
    }
  });

  it('never looks through the glass roof from the hall or the garden either, the doors open', async () => {
    const { physics: open } = await makeWorld(true); const p = V(0, 0, 0);
    for (const [name, x, y, z] of [['doorway', -5.9, 0.3, 1.95], ['hall', -5.2, 0.3, 2.6], ['west', -11.1, 0.18, 2.45], ['garden', -12.2, groundHeight(-12.2, 1.4), 1.4], ['deck corner', -5.4, 0.3, 4.9], ['north of it', -8, groundHeight(-8, -1), -1]] as const) for (const pitch of [0, -30, -45, -65]) {
      const { f, go } = seen(x, y, z, 0, pitch, open); go(1);
      for (let i = 0; i < 72; i++) {
        go(0.1, 1 / 60, Math.PI / 36 / 0.1); let was = underGlass(f.from);
        // It may go out by the sides, not by the roof.
        for (let k = 1; k <= 200; k++) { p.lerpVectors(f.from, f.at, k / 200); const now = underGlass(p); if (now !== was) expect(underGlass({ ...p, y: 1 }) && p.y > glassAt(p.x) - 0.1, `${name}, ${pitch}, ${i * 5}: through the glass at ${p.toArray().map((v) => v.toFixed(2))}`).toBe(false); was = now; }
      }
    }
  });

  it('never leaves the room by its walls, ceiling or floor', () => {
    // Round and round, looking up and down: in the bathroom, on the stairs, on the landing, in the hut, by the walls of the hall. The doors are shut.
    for (const [name, x, y, z] of [['bath', 1.0, 3.3, -2.2], ['bath by the wall', 2.9, 3.3, -1.31], ['first flight', 6.5, 1.2, -2.2], ['half landing', 5.8, 1.888, -4.1], ['second flight', 5.05, 2.8, -1.8], ['landing', 0.2, 3.3, -0.16], ['study', 6.9, 3.3, 3.4], ['hall', -5.45, 0.3, 3.3], ['front door', -0.8, 0.3, -4.5]] as const) for (const pitch of [-60, -20, 0, 30]) {
      const { f, eyes, go } = seen(x, y, z, 0, pitch); go(1);
      for (let i = 0; i < 72; i++) {
        go(0.1, 1 / 60, Math.PI / 36 / 0.1); expect(insideness(f.at), `${name}, ${pitch}, ${i * 5}: ${f.at.toArray().map((v) => v.toFixed(2))}`).toBeGreaterThan(0.12);
        // Nothing stands between the head and the eye behind it, and that has room to breathe.
        const way = f.at.clone().sub(f.from); const far = way.length(); if (far > 0.02) expect(physics.castRay(f.from, way, far, { throughGuards: true }), `${name}, ${pitch}, ${i * 5}`).toBeNull();
        for (const d of [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)]) expect(physics.castRay(f.at, d, 0.07, { throughGuards: true }), `${name}, ${pitch}, ${i * 5}: too near`).toBeNull();
        expect(f.at.y).toBeGreaterThan(y - 0.9); void eyes;
      }
    }
  });

  it('comes closer at once when a wall is in the way, and goes back slowly', () => {
    const { f, eyes, go } = seen(-3, 3.3, 2.0, 180); go(2); const free = f.at.distanceTo(eyes); eyes.set(-3, 4.8, -3.6); go(1 / 60); expect(insideness(f.at)).toBeGreaterThan(0.2); eyes.set(-3, 4.8, 2.0); go(0.1); expect(f.at.distanceTo(eyes)).toBeLessThan(free - 0.3); go(2); expect(f.at.distanceTo(eyes)).toBeCloseTo(free, 1);
  });

  it('stays above ground and water', () => {
    for (const [x, y, z] of [[3, -0.55, 23], [1.2, groundHeight(1.2, 13), 13], [-24, groundHeight(-24, 12), 12]]) for (const pitch of [0, 40, 80]) for (const yaw of [0, 90, 180, 270]) { const { f, go } = seen(x, y, z, yaw, pitch); go(1.5); expect(f.at.y, `${x} ${z} ${yaw} ${pitch}`).toBeGreaterThan(Math.max(WATER_Y, groundHeight(f.at.x, f.at.z)) + 0.08); }
  });

  it('looks past furniture that is lower than itself, not from inside a cupboard', () => {
    // By the wardrobe, its back to it.
    const { f, go } = seen(-1.9, 3.3, -3.2, 270); go(1); expect(Number.isFinite(f.at.x + f.at.y + f.at.z)).toBe(true); const far = f.at.distanceTo(f.from); expect(physics.castBall(f.from, f.at.clone().sub(f.from), 0.02, far)).toBeCloseTo(far, 3);
  });
});
