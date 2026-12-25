import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PhysicsWorld, initPhysics } from '../src/physics/PhysicsWorld';
import { Cat, catSpot } from '../src/world/Cat';
import { World } from '../src/world/World';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
beforeAll(async () => { await initPhysics(); });

/** Seen from behind, whoever walks and whoever looks are two places. What lives here minds the one, the picture the other. */
describe('with the eye behind the walker', () => {
  const made = (): { world: World; go: (feet: THREE.Vector3, from: THREE.Vector3, seconds?: number) => void } => {
    const world = new World(new PhysicsWorld(), { sit: () => {}, isSitting: () => false, feet: () => new THREE.Vector3(), eyes: () => new THREE.PerspectiveCamera() }); const camera = new THREE.PerspectiveCamera(65, 1.6, 0.05, 100); const eyes = new THREE.PerspectiveCamera();
    return { world, go: (feet, from, seconds = 2) => { camera.position.copy(from).setY(from.y + 1.6); eyes.position.copy(feet).setY(feet.y + 1.5); for (let i = 0; i < seconds * 60; i++) world.update(1 / 60, feet, camera, from, eyes); } };
  };

  it('a door heeds the walker, not the eye', () => {
    const { world, go } = made(); const door = world.doors.find((d) => d.id === 'entry')!; const sill = door.threshold.clone(); const away = V(sill.x, sill.y, sill.z + 2.6);
    door.interact(); go(away, away); expect(door.openness).toBe(1); door.interact(); go(sill, away); expect(door.openness).toBeGreaterThan(0.5);
    const other = made(); const same = other.world.doors.find((d) => d.id === 'entry')!; same.interact(); other.go(away, away); same.interact(); other.go(away, sill); expect(same.openness).toBe(0);
  });

  it('storeys are drawn for the eye', () => {
    const { world, go } = made(); const roof = world.scene; void roof;
    go(V(0.2, 3.3, -0.16), V(0.2, 3.3, -0.16), 0.1); const up = world.seen; go(V(0.2, 3.3, -0.16), V(5, 1.2, -2.2), 0.1); expect(world.seen).not.toEqual(up); expect(world.seen.ground).toBe(true);
    go(V(5, 1.2, -2.2), V(0.2, 3.3, -0.16), 0.1); expect(world.seen).toEqual(up);
  });

  it('the shadow box stays about the walker', () => {
    const { world, go } = made(); go(V(0, 0.3, 6), V(-9, 0.3, 6), 0.1); const sun = world.scene.children.find((c) => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight; expect(Math.abs(sun.target.position.x)).toBeLessThan(1);
  });

  it('nobody but the walker draws the cat out', () => {
    const cat = (): Cat => { const c = new Cat(new THREE.Object3D(), new THREE.Object3D(), { asleep: new THREE.Texture(), awake: new THREE.Texture() }); c.settle(catSpot({ fire: false, night: false, fall: false, snow: false })); return c; };
    const run = (who: THREE.Vector3, eye: THREE.Vector3): Cat => { const c = cat(); for (let i = 0; i < 240; i++) c.update(1 / 60, who, eye, true); return c; };
    // Out of sight when the eye is far off, wherever the walker is.
    expect(run(V(-1.5, 1.8, 1.5), V(-1.5, 1.8, 40)).group.visible).toBe(false); expect(run(V(-1.5, 1.8, 40), V(-1.5, 1.8, 1.5)).group.visible).toBe(true);
  });
});
