import * as THREE from 'three';
import { EXPOSURE, SUN, SUNLIGHT } from '../config';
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
import { Outdoors } from '../outdoors/Outdoors';
import { groundCover } from '../outdoors/terrain';
import { captureRoom, type Assets } from '../render/assets';
import { SHADOW_CENTRE } from '../render/shadows';

const HORIZON = 0xdfe9ee;
const SHADOW_HALF = 26;

export interface SitHooks { sit(seat: SeatSpec): void; isSitting(): boolean }

/** 1 deep in the house, 0 outdoors, blending over the last metre and a half before the glass. */
export function insideness(p: THREE.Vector3): number {
  if (p.y > 5.9 || p.y < 0.2) return 0;
  const d = Math.min(p.x + 6, 6 - p.x, p.z + 4, 4 - p.z);
  return THREE.MathUtils.smoothstep(d, -0.4, 1.2);
}

export class World {
  readonly scene = new THREE.Scene();
  readonly interactables: Interactable[] = [];
  readonly doors: Door[];
  /** Everything that would hide the rooms from above. */
  readonly surroundings = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  private readonly toSun = new THREE.Vector3();
  private readonly ambient = new THREE.HemisphereLight(0xe9f0f3, 0xd3c8b8, 2.0);
  private readonly whitebox = new THREE.Group();
  private readonly items: Map<string, THREE.Group>;
  private readonly lamps: Lamp[] = [];
  private glass: THREE.MeshStandardMaterial[] = [];
  private outdoors: Outdoors | null = null;
  private roomReflections: THREE.Texture | null = null;
  /** Eye adaptation: how much brighter than daylight the picture is shown. */
  exposure = 1;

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
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.radius = 2.5;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW_HALF;
    cam.right = cam.top = SHADOW_HALF;
    cam.far = 120;
    this.scene.add(this.sun, this.sun.target, this.ambient);

    this.whitebox.add(buildSolids([...house.solids, ...groundSolids()]));
    this.whitebox.add(buildGround(), buildLake());
    this.scene.add(this.whitebox);
    this.surroundings.add(buildTrees(treeSpots()), buildMountains());
    this.scene.add(this.surroundings);

    const items = this.items = new Map(house.furniture.map((f) => [f.id, buildItem(f)]));
    for (const f of house.furniture) {
      const object = items.get(f.id)!;
      this.scene.add(object);
      if (f.lamp) this.lamps.push(new Lamp(f, object));
    }
    this.interactables.push(...this.lamps);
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

  /** Swaps the whitebox for the finished models. Interactions and collisions stay as they are. */
  dress(assets: Assets, renderer: THREE.WebGLRenderer): void {
    this.whitebox.visible = false;
    this.scene.remove(this.ambient);
    this.scene.background = assets.sky;
    this.scene.environment = assets.sky;
    this.sun.color.setRGB(...SUNLIGHT.color);
    this.sun.intensity = SUNLIGHT.intensity;
    // Rooms still in whitebox: dim the open-sky light they would otherwise get.
    for (const o of this.items.values()) {
      o.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) m.envMapIntensity = 0.18; });
    }
    const { models } = assets;
    const nodes = [...models.room.children];
    for (const node of nodes) {
      const item = this.items.get(node.name);
      if (item) this.replace(item, node);
    }
    for (const l of this.lamps) {
      const shade = nodes.find((n) => n.name === `${l.id}_shade`) as THREE.Mesh | undefined;
      if (!shade) continue;
      l.object.attach(shade);
      l.setShade(shade);
    }
    for (const d of this.doors) d.setLeaves(models.doors.getObjectByName(d.id === 'slider' ? 'slider' : d.id)!);
    this.scene.add(models.shell, models.room, models.outside, models.glass);
    models.glass.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) this.glass.push(m); });
    this.surroundings.clear();
    this.scene.fog = new THREE.FogExp2(new THREE.Color(0.30, 0.41, 0.58), 0.00115);
    this.outdoors = new Outdoors(assets.outdoors, assets.surfaces, this.toSun, this.sun.color.clone().multiplyScalar(this.sun.intensity), this.sun.target.position,
      [models.room, ...this.items.values()]);
    this.surroundings.add(this.outdoors.group);
    this.scene.updateMatrixWorld(true);
    this.update(0, new THREE.Vector3(0, 0.3, 0));
    this.glass.forEach((m) => { m.visible = false; });
    this.roomReflections = captureRoom(renderer, this.scene, assets);
    this.glass.forEach((m) => { m.visible = true; });
  }

  /** The interactive object keeps its identity; only its looks change. */
  private replace(item: THREE.Group, node: THREE.Object3D): void {
    for (const c of [...item.children]) if (!(c as THREE.Light).isLight) item.remove(c);
    item.updateMatrixWorld(true);
    item.attach(node);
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

  update(dt: number, feet: THREE.Vector3, camera: THREE.PerspectiveCamera | null = null): void {
    if (this.roomReflections || !this.whitebox.visible) {
      const inside = insideness(feet);
      // Eyes open a little under the trees too.
      const shade = feet.y < 5 ? groundCover(feet.x, feet.z)[0] : 0;
      const target = THREE.MathUtils.lerp(EXPOSURE.outside * (1 + 0.9 * shade), EXPOSURE.inside, inside);
      this.exposure = dt === 0 ? target : this.exposure * Math.pow(target / this.exposure, 1 - Math.exp(-dt / EXPOSURE.seconds));
      const reflections = inside > 0.5 ? this.roomReflections : null;
      for (const m of this.glass) if (m.envMap !== reflections) { m.envMap = reflections; m.needsUpdate = true; }
    }
    this.outdoors?.update(dt, feet, camera);
    for (const d of this.doors) d.update(dt, feet);
    // The shadow box follows in whole texels, so edges do not crawl.
    const step = (SHADOW_HALF * 2) / 4096 * 64;
    const t = this.sun.target.position.set(Math.round(feet.x / step) * step, Math.round(feet.y / step) * step, Math.round(feet.z / step) * step);
    this.sun.position.copy(t).addScaledVector(this.toSun, 60);
    SHADOW_CENTRE.value.copy(t);
  }
}
