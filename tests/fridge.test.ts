import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { expandHouse, rotate } from '../src/layout/house';
import { PhysicsWorld, initPhysics } from '../src/physics/PhysicsWorld';
import { AJAR, Fridge, FridgeDoor, LEAVES } from '../src/world/Fridge';

const place = expandHouse().furniture.find((f) => f.id === 'fridge')!;
const FAR = new THREE.Vector3(0, 0.3, 3);
/** A spot on the floor, from the fridge's middle: `out` before its front, `along` toward its hinge. */
const spot = (out: number, along: number): THREE.Vector3 => { const [dx, dz] = rotate(along, -place.size[2] / 2 - out, place.rotY); return new THREE.Vector3(place.base[0] + dx, place.base[1], place.base[2] + dz); };
const run = (d: FridgeDoor, seconds: number, feet = FAR): number => { let last = 0; for (let i = 0; i < seconds * 60; i++) { const was = d.angle; d.update(1 / 60, feet); last = Math.abs(d.angle - was); } return last; };

beforeAll(async () => { await initPhysics(); });

describe('the fridge', () => {
  const door = (): { d: FridgeDoor; physics: PhysicsWorld; heard: string[] } => { const physics = new PhysicsWorld(); const d = new FridgeDoor(LEAVES[0], place, physics); const heard: string[] = []; d.onMove = (w) => heard.push(w); return { d, physics, heard }; };

  it('opens wide into the room, comes to rest, and shuts again', () => {
    const { d, heard } = door();
    expect(d.prompt()).toBe('打开冰箱');
    d.interact(); run(d, 4);
    expect(d.angle).toBe(AJAR); expect(run(d, 0.1)).toBe(0); expect(d.prompt()).toBe('关上冰箱');
    // Its free end stands out in front of the fridge, on the room's side.
    const tip = d.object.localToWorld(new THREE.Vector3(-0.6, 1, 0)); d.object.updateWorldMatrix(true, false);
    expect(tip.x).toBeLessThan(place.base[0] - place.size[2] / 2);
    d.interact(); run(d, 4);
    expect(d.angle).toBe(0); expect(heard).toEqual(['open', 'close']);
  });

  it('turns back smoothly when one changes one’s mind', () => {
    const { d } = door(); d.interact(); run(d, 0.35); const half = d.angle;
    expect(half).toBeGreaterThan(0.1); expect(half).toBeLessThan(AJAR);
    d.interact(); d.update(1 / 60, FAR); expect(Math.abs(d.angle - half)).toBeLessThan(0.08);
    run(d, 4); expect(d.angle).toBe(0);
  });

  it('never sweeps through whoever stands before it, and goes on once they have gone', () => {
    const { d } = door(); const near = spot(0.55, -0.25);
    d.interact(); run(d, 4, near);
    expect(d.angle).toBeLessThan(AJAR); expect(d.blocking).toBe(true);
    const way = d.inTheWay(near)!; expect(d.angle).toBeLessThanOrEqual(way[0] + 1e-6);
    run(d, 4); expect(d.angle).toBe(AJAR);
    // Nor does it shut on them.
    d.interact(); run(d, 4, near); expect(d.angle).toBeGreaterThanOrEqual(d.inTheWay(near)![1] - 1e-6);
    run(d, 4); expect(d.angle).toBe(0);
  });

  it('has them step back, and follows', () => {
    for (const at of [spot(0.35, -0.05), spot(0.6, 0.1), spot(0.5, -0.4)]) {
      const { d } = door(); const feet = at.clone(); let pushed = 0; d.onPush = (x, z) => { feet.x += x / 60; feet.z += z / 60; pushed++; };
      d.interact(); run(d, 4, feet);
      expect(pushed).toBeGreaterThan(0); expect(d.angle).toBe(AJAR); expect(feet.distanceTo(at)).toBeLessThan(1);
      // Into the room, not into the fridge or the wall beside it.
      expect(feet.x).toBeLessThan(at.x + 0.01);
    }
  });

  it('is solid where it stands open, and nowhere once shut', () => {
    const { d, physics } = door(); const hinge = d.object.position; const from = { x: hinge.x - 0.4, y: 1.4, z: hinge.z - 1 };
    const ahead = (): number | null => physics.castRay(from, { x: 0, y: 0, z: 1 }, 1.6);
    expect(ahead()).toBeNull();
    d.interact(); run(d, 4); physics.step(1 / 60); expect(ahead()).not.toBeNull();
    d.interact(); run(d, 4); physics.step(1 / 60); expect(ahead()).toBeNull();
  });

  it('keeps its rooms dark and unseen until a door is ajar', () => {
    const physics = new PhysicsWorld(); const f = new Fridge(place, physics);
    const node = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const inside = Object.fromEntries(['fridge-inside', 'fridge-door-inside', 'freezer-inside', 'freezer-door-inside'].map((n) => [n, node()]));
    f.fill(() => node(), inside);
    expect(Object.values(inside).some((n) => n.visible)).toBe(false); expect(f.spill).toBe(0);
    f.doors[0].interact(); for (let i = 0; i < 200; i++) f.update(1 / 60, FAR, 1);
    expect(inside['fridge-inside'].visible).toBe(true); expect(inside['freezer-inside'].visible).toBe(false); expect(f.spill).toBe(1);
    // The food can be aimed at as well as the door.
    expect(f.interactables.map((i) => i.prompt())).toEqual(['关上冰箱', '打开冷冻室', '关上冰箱', null]);
  });
});
