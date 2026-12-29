import { PLAYER } from '../src/config';
import * as THREE from 'three';
import { expandHouse } from '../src/layout/house';
import { PhysicsWorld, initPhysics } from '../src/physics/PhysicsWorld';
import { PlayerController } from '../src/player/PlayerController';
import { Door } from '../src/world/Door';
import { buildColliders } from '../src/world/colliders';

export type Point = [x: number, z: number, y?: number];

export async function makeWorld(doorsOpen = true) {
  await initPhysics();
  const physics = new PhysicsWorld();
  const house = expandHouse();
  buildColliders(physics, house);
  const doors = house.doors.map((d) => new Door(d, physics, () => new THREE.Object3D(), doorsOpen));
  const camera = new THREE.PerspectiveCamera(); const player = new PlayerController(camera);
  const start = (x: number, y: number, z: number): void => {
    player.attach(physics, { position: new THREE.Vector3(x, y, z), yaw: 0 });
    for (let i = 0; i < 20; i++) tick(0, false);
  };
  const tick = (forward: number, run: boolean, dt = 1 / 60): void => {
    player.update(dt, { forward, right: 0, run }, { dx: 0, dy: 0 }, true);
    for (const d of doors) d.update(dt, player.position);
    physics.step(dt);
  };
  const face = (x: number, z: number): void =>
    player.setAngles(Math.atan2(-(x - player.position.x), -(z - player.position.z)), 0);
  /** Walks straight at each point in turn; throws where it gets stuck or ends at the wrong height. */
  const route = (points: Point[], run = false, dt = 1 / 60): void => {
    for (const [x, z, y] of points) {
      const limit = Math.hypot(x - player.position.x, z - player.position.z) / PLAYER.walkSpeed + 3;
      let t = 0;
      while (Math.hypot(x - player.position.x, z - player.position.z) > 0.18) {
        face(x, z);
        // Whoever runs slows down before a turn.
        tick(1, run && Math.hypot(x - player.position.x, z - player.position.z) > 1.1, dt);
        t += dt;
        const p = player.position;
        if (t > limit) throw new Error(`stuck at ${p.toArray().map((v) => v.toFixed(2))} on the way to ${x}, ${z}`);
      }
      if (y !== undefined && Math.abs(player.position.y - y) > 0.12) throw new Error(`at ${x}, ${z}: y ${player.position.y.toFixed(2)}, wanted ${y}`);
    }
  };
  return { physics, house, doors, camera, player, start, tick, face, route };
}

export type World = Awaited<ReturnType<typeof makeWorld>>;
/** Runs or walks from one spot toward another for a while, jumping whenever it can. */
export const hop = (w: World, from: [number, number, number], to: [number, number], { run = false, dt = 1 / 60, time = 2.5, first = 0 } = {}): number => {
  w.start(...from); w.face(...to); let high = -Infinity;
  for (let t = 0; t < time; t += dt) { if (t >= first) w.player.jump(); w.tick(1, run, dt); high = Math.max(high, w.player.position.y); }
  return high;
};
