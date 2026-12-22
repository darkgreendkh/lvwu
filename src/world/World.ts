import * as THREE from 'three';
import { SUN } from '../config';
import type { Interactable } from '../interact/Interactable';
import { groundSolids, jettySeat } from '../layout/grounds';
import { expandHouse } from '../layout/house';
import { treeSpots } from '../layout/trees';
import type { SeatPlace } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SeatSpec } from '../player/Seat';
import { Door } from './Door';
import { Lamp } from './Lamp';
import { buildColliders } from './colliders';
import { buildGround, buildLake, buildMountains, buildTrees } from './groundsMesh';
import { buildDoorLeaf, buildItem, buildSolids } from './meshes';
import { material } from './palette';

const HORIZON = 0xdfe9ee;
const SHADOW_HALF = 26;

export interface SitHooks { sit(seat: SeatSpec): void; isSitting(): boolean }

export class World {
  readonly scene = new THREE.Scene();
  readonly interactables: Interactable[] = [];
  readonly doors: Door[];
  /** Everything that would hide the rooms from above. */
  readonly surroundings = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  private readonly toSun = new THREE.Vector3();

  constructor(physics: PhysicsWorld, hooks: SitHooks) {
    const house = expandHouse();
    buildColliders(physics, house);
    this.scene.background = new THREE.Color(HORIZON);
    this.scene.fog = new THREE.Fog(HORIZON, 90, 420);

    const az = THREE.MathUtils.degToRad(SUN.azimuthDeg);
    const el = THREE.MathUtils.degToRad(SUN.elevationDeg);
    this.toSun.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW_HALF;
    cam.right = cam.top = SHADOW_HALF;
    cam.far = 120;
    this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xe9f0f3, 0xd3c8b8, 2.0));

    this.scene.add(buildSolids([...house.solids, ...groundSolids()]), buildGround(), buildLake());
    this.surroundings.add(buildTrees(treeSpots()), buildMountains());
    this.scene.add(this.surroundings);

    const items = new Map(house.furniture.map((f) => [f.id, buildItem(f)]));
    for (const f of house.furniture) {
      const object = items.get(f.id)!;
      this.scene.add(object);
      if (f.lamp) this.interactables.push(new Lamp(f, object));
    }
    this.doors = house.doors.map((d) => new Door(d, physics, buildDoorLeaf, d.id === 'slider'));
    for (const d of this.doors) this.scene.add(d.object);
    this.interactables.push(...this.doors);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), material('soft'));
    const end = jettySeat();
    cushion.position.set(end.position[0], end.position[1] - 0.03, end.position[2]);
    cushion.castShadow = true;
    this.scene.add(cushion);
    for (const s of house.seats) this.addSeat(s, items.get(s.id)!, hooks);
    this.addSeat(end, cushion, hooks);
  }

  /** Solid dark outlines where a horizontal cut at height `y` passes through walls (for the plan pictures). */
  addSection(y: number): void {
    const ink = new THREE.MeshBasicMaterial({ color: 0x4a4642 });
    for (const s of expandHouse().solids) {
      if (!['wall', 'wall-exterior', 'stone', 'frame', 'rail'].includes(s.kind)) continue;
      const base = s.center[1] - s.size[1] / 2;
      // Rails are lower than the cut: draw them at their own top.
      const at = s.kind === 'rail' ? base + s.size[1] : y - 0.02;
      if (s.kind !== 'rail' && (base > y || base + s.size[1] < y)) continue;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.size[0], 0.01, s.size[2]), ink);
      cap.position.set(s.center[0], at, s.center[2]);
      this.scene.add(cap);
    }
  }

  private addSeat(s: SeatPlace, object: THREE.Object3D, hooks: SitHooks): void {
    const seat: SeatSpec = {
      id: s.id, position: new THREE.Vector3(...s.position), yaw: s.yaw,
      standPosition: new THREE.Vector3(...s.stand), eyeOffset: s.eyeOffset,
    };
    this.interactables.push({ object, prompt: () => (hooks.isSitting() ? null : '坐一会儿'), interact: () => hooks.sit(seat) });
  }

  update(dt: number, feet: THREE.Vector3): void {
    for (const d of this.doors) d.update(dt, feet);
    // The shadow box follows in whole texels, so edges do not crawl.
    const step = (SHADOW_HALF * 2) / 4096 * 64;
    const t = this.sun.target.position.set(Math.round(feet.x / step) * step, Math.round(feet.y / step) * step, Math.round(feet.z / step) * step);
    this.sun.position.copy(t).addScaledVector(this.toSun, 60);
  }
}
