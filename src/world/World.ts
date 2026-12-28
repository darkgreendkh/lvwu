import * as THREE from 'three';
import type { Airs } from '../audio/soundscape';
import { EXPOSURE } from '../config';
import type { Interactable } from '../interact/Interactable';
import { WATER_Y, groundHeight, groundSolids, jettySeat } from '../layout/grounds';
import { OUTER, expandHouse } from '../layout/house';
import { treeSpots } from '../layout/trees';
import type { SeatPlace } from '../layout/types';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SeatSpec } from '../player/Seat';
import { Awning } from './Awning';
import { Blinds } from './Blinds';
import { DOOR_IDS, type DoorId } from './CatWalk';
import { Circuits, LAMP_TUNING } from './Circuit';
import { Door } from './Door';
import { Lamp } from './Lamp';
import { buildColliders } from './colliders';
import { buildGround, buildLake, buildMountains, buildTrees } from './groundsMesh';
import { buildDoorLeaf, buildItem, buildSolids } from './meshes';
import { material } from './palette';
import { castsWithin } from '../outdoors/forest';
import { Outdoors } from '../outdoors/Outdoors';
import { groundCover, snowDepth } from '../outdoors/terrain';
import { BOARD_SNOW } from './Cat';
import { LATER, Reflections, breath, type Assets, type Group, type Rest, type SceneAssets } from '../render/assets';
import { compileAll } from '../render/twins';
import { buildMirror } from '../render/mirror';
import { resting, seatSpec } from './places';
import { MOON_INDOORS, SHADOW_CENTRE } from '../render/shadows';
import type { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EYES_AT, PANE, SKY_LIGHT } from '../render/surfaces';
import { KEEP, SCENES, lamplit, type SceneSpec } from '../scenes';
import { QUALITY, type Quality } from '../settings';
import { Flakes } from '../weather/Flakes';
import { Panes } from '../weather/Panes';
import { GlassRoof } from '../weather/GlassRoof';
import { Swing } from './Swing';
import { Rain } from '../weather/Rain';
import { isOpen, mapShelter, mapUphill } from '../weather/shelter';
import { AWNING, overBoards, underCloth } from '../weather/awning';
import { WEATHER } from '../weather/state';
import { Fire } from './Fire';
import { Halos } from './Halos';
import { Household } from './Household';
import { Border } from './Border';
import { Creeper } from './Creeper';
import { Wisteria } from './Wisteria';
import { GLOW_PARTS, GlowMixer, type GlowPart, type GlowSource } from '../render/glow';
import { setNearLamps } from '../render/warmth';
import type { LampsRound } from './LampsRound';
import { hideNorth, northOf, type Northern } from './north';
import { MIRRORED, ROOMS, awayFromHouse, between, exposureAt, facingShade, farFromHouse, inPorchShade, gapsInSight, insideness, mirrored, roomAt, storeysInSight, type Mirrored, type RoomId } from './rooms';

/** How much stronger than measured the lamps show outside: eyes used to the dark make much of them. */
const OUT_THERE = 1.6;
/** At dusk eyes are far less open than at night, yet lamps already look lit: so much more of them shows. */
const AT_DUSK = 3.2;
/** Light in a room that looks neither bright nor dark, times how wide the eyes are open. */
const EVEN = 2.2;
const HORIZON = 0xdfe9ee;
const SHADOW_HALF = 26;
/** Things smaller than this (radius, metres) are left out from afar, once they look smaller than SPECK (radius over distance; about five pixels across). */
const SMALL = 0.25; const SPECK = 0.0052;
/** The shadow box moves in steps of whole texels, at either map size. */
const SHADOW_STEP = (SHADOW_HALF * 2) / 64;

export interface SitHooks { sit(seat: SeatSpec): void; isSitting(): boolean; /** Where the walker stands, and their eyes. */ feet(): THREE.Vector3; eyes(): THREE.Camera }


export class World {
  readonly scene = new THREE.Scene();
  readonly interactables: Interactable[] = [];
  readonly doors: Door[];
  /** Everything that would hide the rooms from above. */
  readonly surroundings = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
  private readonly toSun = new THREE.Vector3();
  private readonly ambient = new THREE.HemisphereLight(0xe9f0f3, 0xd3c8b8, 2.0);
  private readonly whitebox = new THREE.Group();
  private readonly items: Map<string, THREE.Group>;
  private readonly lamps: Lamp[] = [];
  private glass: THREE.MeshStandardMaterial[] = [];
  private outdoors: Outdoors | null = null;
  private reflections: Reflections | null = null;
  private assets: Assets | null = null;
  private current: SceneAssets | null = null;
  /** Sunlight arriving, for the lake. */
  private readonly sunlight = new THREE.Color();
  readonly circuits: Circuits;
  readonly awning: Awning;
  readonly fire = new Fire();
  /** The bench in the porch. */
  readonly swing: Swing;
  private readonly rain = new Rain();
  private readonly flakes = new Flakes();
  private readonly panes = new Panes();
  private readonly roofWater = new GlassRoof();
  private readonly halos = new Halos();
  /** Hide the rooms until there is something in them. */
  private blinds: Blinds | null = null;
  /** Null with the whitebox. */
  household: Household | null = null;
  private door(id: string): Door { return this.doors.find((d) => d.id === id)!; }
  private openFor(id: DoorId): boolean { const d = this.door(id); return d.isOpen && d.openness > 0.6; }
  /** How far the curtains were drawn when their rooms were last dimmed. */
  private dimmed = '';
  private mixer: GlowMixer | null = null;
  private creeper: Creeper | null = null;
  private wisteria: Wisteria | null = null;
  private border: Border | null = null;
  /** The hearth's glow as last painted on the world outside. */
  private fireShown = -1;
  private storeys: Record<'ground' | 'first' | 'roof', THREE.Object3D[]> = { ground: [], first: [], roof: [] };
  private readonly feet = new THREE.Vector3(); private readonly from = new THREE.Vector3();
  /** Which storeys are being drawn. */
  seen = { ground: true, first: true, roof: true };
  private readonly gaze = new THREE.Vector3();
  /** Meshes of the furniture, and whether they cast shadows right now. */
  private indoors: THREE.Mesh[] = [];
  private casting = true;
  private shown = '';
  private mirror: Reflector | null = null;
  /** The sun's shadow picture is out of date. Whoever draws it clears this. */
  shadowsStale = true;
  /** Eye adaptation: how much brighter than daylight the picture is shown. */
  exposure = 1;
  /** Exposure of everything beyond the walls; the same as `exposure` when one stands out there. */
  view = 1;

  constructor(private readonly physics: PhysicsWorld, hooks: SitHooks) {
    const house = expandHouse();
    buildColliders(physics, house);
    this.scene.background = new THREE.Color(HORIZON);
    this.scene.fog = new THREE.Fog(HORIZON, 90, 420);

    this.aimSun(SCENES['summer-clear']!.sun);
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

    this.whitebox.add(buildSolids([...house.solids, ...groundSolids()], house.handrails));
    this.whitebox.add(buildGround(), buildLake());
    this.scene.add(this.whitebox);
    this.surroundings.add(buildTrees(treeSpots()), buildMountains());
    this.scene.add(this.surroundings);

    this.circuits = new Circuits(house.levels);
    const items = this.items = new Map(house.furniture.map((f) => [f.id, buildItem(f)]));
    for (const f of house.furniture) {
      const object = items.get(f.id)!;
      this.scene.add(object);
      if (f.lamp) this.lamps.push(new Lamp(f, object, this.circuits.get(f.id)));
    }
    this.awning = new Awning(items.get('awning')!);
    this.scene.add(...this.circuits.switches.map((s) => s.object));
    this.interactables.push(...this.lamps, ...this.circuits.switches, this.awning);
    this.doors = house.doors.map((d) => new Door(d, physics, buildDoorLeaf, d.id === 'slider' || d.id === 'glasshouse' || d.id === 'gate'));
    for (const d of this.doors) this.scene.add(d.object);
    this.interactables.push(...this.doors);

    this.swing = new Swing(() => !hooks.isSitting() && !this.taken(this.swing.seat.position, 0.5));
    this.swing.onSit = hooks.sit; this.scene.add(this.swing.object); this.interactables.push(this.swing);
    const end = jettySeat();
    const cushion = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), material('soft')));
    cushion.position.set(end.position[0], end.position[1] - 0.03, end.position[2]);
    cushion.children[0].castShadow = true;
    items.set(end.id, cushion);
    this.scene.add(cushion);
    for (const s of house.seats) this.addSeat(s, items.get(s.id)!, hooks);
    this.addSeat(end, cushion, hooks);
    this.interactables.push(...resting(physics, hooks.feet, hooks.eyes, hooks.sit, (at, near) => !hooks.isSitting() && !this.taken(at, near)));
  }

  /** Ids of whatever the player can use: seats, lamps, switches, the awning, the fridge's doors. */
  usable(): Set<string> {
    const house = expandHouse();
    return new Set([jettySeat().id, ...house.seats.map((s) => s.id), ...house.furniture.filter((f) => f.lamp || f.type === 'awning').map((f) => f.id), ...this.circuits.switches.map((s) => s.id), 'fridge-door', 'freezer-door', 'porch-swing', 'gate-0', 'gate-1']);
  }

  /** Swaps the whitebox for the finished house. Interactions and collisions stay as they are; what stands in the rooms comes with `furnish`. */
  dress(assets: Assets, first: SceneAssets, renderer: THREE.WebGLRenderer): void {
    this.assets = assets;
    this.reflections = new Reflections(renderer, this.scene, assets);
    this.mixer = new GlowMixer(renderer);
    this.whitebox.visible = false;
    this.scene.remove(this.ambient);
    const { models } = assets;
    for (const item of this.items.values()) for (const c of [...item.children]) if (!(c as THREE.Light).isLight) item.remove(c);
    for (const l of this.lamps) l.dress(undefined);
    const nodes = [models.terrace, models.outside, models.upper, models.lanterns, models.glasshouse].flatMap((g) => [...g.children]);
    this.place(nodes);
    this.circuits.wire([...new Set([...Object.values(assets.lit).flat(), ...assets.bulbs])]);
    this.awning.hang(assets.surfaces.make('awning'), assets.surfaces.make('oak'));
    // The panes in the doors mirror the room as the windows beside them do.
    for (const g of [models.glass, models.doors]) g.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && (g === models.glass || m.name === 'glass') && !this.glass.includes(m)) this.glass.push(m); });
    this.swing.attach(models.outside.getObjectByName('porch-swing'));
    // The gate is lit with the house, each leaf by itself.
    this.door('gate').hang(['gate-0', 'gate-1'].map((id) => models.outside.getObjectByName(id)));
    for (const d of this.doors) { d.setLeaves(models.doors.getObjectByName(d.id)); if (['bedroom', 'bath', 'study'].includes(d.id)) d.line(); }
    this.scene.add(...Object.entries(models).filter(([n]) => n !== 'doors').map(([, g]) => g));
    // What stands in the arbour stays: one looks down on them from the bedroom.
    const level = (y: number): THREE.Object3D[] => [...this.items].filter(([id, o]) => Math.floor(o.position.y / 3) === y && !/^(glasshouse|porch)/.test(id)).map(([, o]) => o);
    this.storeys = { ground: [models.room, ...level(0)], first: [models.suite, ...level(1)], roof: [models.terrace, models.green, ...level(2)] };
    this.surroundings.clear();
    this.outdoors = new Outdoors(assets.outdoors, { light: first.groundLight, sun: first.groundSun }, assets.surfaces, this.toSun, this.sunlight, this.sun.target.position,
      () => [models.room, models.suite, models.glasshouse.getObjectByName('glasshouse-things')!, ...this.doors.filter((d) => d.id !== 'slider').map((d) => d.object), ...this.items.values(), ...this.falling(), ...(this.wisteria ? [this.wisteria.fallen] : []), ...(this.household?.unmirrored ?? [])]);
    this.surroundings.add(this.outdoors.group);
    this.creeper = new Creeper(assets.surfaces);
    this.wisteria = new Wisteria(assets.surfaces);
    this.border = new Border(this.outdoors.uniforms);
    this.scene.add(this.creeper.group, this.wisteria.group, this.border.group);
    const clear = (m: THREE.Mesh): boolean => (m.material as THREE.Material).name === 'glass';
    // Windows reach this far into their frames (FRAME in src/layout/house.ts).
    for (const o of models.glass.children) if (o.name !== 'glasshouse-roof' && o.name !== 'porch-glass') this.panes.cover(o, clear, 0.056);
    this.scene.add(this.roofWater.mesh);
    for (const d of this.doors) if (d.id === 'slider') this.panes.cover(d.object, clear, 0);
    this.scene.add(this.fire.flames, this.fire.back, this.fire.object, this.rain.group, this.flakes.group, this.halos.mesh);
    this.interactables.push(this.fire);
    this.scene.updateMatrixWorld(true);
    WEATHER.shelterMap.value = mapShelter(renderer, this.scene, [models.shell, models.outside, models.upper, models.terrace, ...level(2).filter((o) => o !== this.awning.object)]);
    this.survey([this.scene]); this.north = northOf([models.outside, models.glass]).filter((n) => !this.small.some((s) => s.mesh === n.mesh));
    this.blinds = new Blinds();
    this.scene.add(this.blinds.mesh);
    this.enter(first, renderer);
  }

  /** Things to use keep an object each; all the rest already stands merged in the models. */
  private place(nodes: THREE.Object3D[]): void {
    for (const [id, item] of this.items) {
      const node = nodes.find((n) => n.name === id);
      if (!node) continue;
      item.updateMatrixWorld(true);
      item.attach(node);
    }
    for (const l of this.lamps) { const shade = nodes.find((n) => n.name === `${l.id}_shade`); if (shade) l.dress(shade as THREE.Mesh); }
    for (const s of this.circuits.switches) { const node = nodes.find((n) => n.name === s.id); if (node) s.setModel(node); }
  }

  /** Puts everything into the rooms, a little with every picture that is drawn, so that whoever is out walking does not notice. */
  async furnish(rest: Rest, renderer: THREE.WebGLRenderer, camera: THREE.Camera): Promise<void> {
    const { assets, reflections } = this;
    if (!assets || !reflections) return;
    const { models } = assets;
    const wear = (): void => {
      const { spec } = this.current!; const full = spec.night ? Math.PI / KEEP : Math.PI;
      for (const g of LATER) { const map = this.lightFor(g, this.current!); for (const m of assets.lit[g]) { m.lightMap = map; m.lightMapIntensity = full; } }
      for (const m of rest.materials) { const room = m.userData.room as RoomId | null | undefined; if (room) m.envMap = reflections.rooms[room] ?? assets.blank; }
      household.enter(this.current!.spec, this.sunlight, reflections);
      for (const [room, list] of Object.entries(assets.reflecting) as [RoomId, THREE.MeshStandardMaterial[]][]) for (const m of list) m.envMap ??= reflections.rooms[room] ?? assets.blank;
    };
    const household = new Household(assets, rest, this.physics); for (const b of household.books) b.warm(renderer);
    household.group.updateMatrixWorld(true);
    // Everything as it will be drawn, before its programs are made ready: whatever changes one afterwards has the picture stand still.
    for (const l of this.lamps) for (const g of LATER) { const shade = rest.models[g].children.find((n) => n.name === `${l.id}_shade`); if (shade) Lamp.glowing(shade as THREE.Mesh); }
    wear();
    for (const t of rest.textures) {
      // Unpacked in the background; the card would wait for it otherwise.
      if (t.image instanceof HTMLImageElement) await t.image.decode().catch(() => {});
      renderer.initTexture(t); await breath();
    }
    this.circuits.wire(LATER.flatMap((g) => assets.lit[g]));
    // One thing at a time: the driver, given all of them together, lets every picture wait.
    let since = performance.now(); const { programs } = renderer.info;
    for (const g of [...LATER.map((n) => rest.models[n]), household.group]) for (const c of [...g.children]) {
      const known = programs!.length;
      await compileAll(renderer, c, camera, this.scene);
      if (programs!.length > known || performance.now() - since > 4) { await breath(); since = performance.now(); }
    }
    // The season may have changed meanwhile.
    wear();
    for (const g of LATER) {
      const all = [...rest.models[g].children];
      this.place(all);
      for (const c of all) {
        if (c.parent === rest.models[g]) models[g].add(c);
        c.updateMatrixWorld(true);
        // Drawn once wherever one looks: that is when the graphics card takes a thing in.
        const eager: THREE.Object3D[] = [];
        c.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; eager.push(o); } });
        this.shadowsStale = true;
        await breath(); await breath();
        for (const o of eager) o.frustumCulled = true;
      }
    }
    for (const k of ['ground', 'first'] as const) for (const o of this.storeys[k]) o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.castShadow) this.indoors.push(m); });
    if (!this.casting) for (const m of this.indoors) m.castShadow = false;
    const disc = models.suite.getObjectByName('vanity_mirror');
    if (disc) {
      disc.removeFromParent();
      const near = (): boolean => [this.feet, this.from].some((p) => p.y > 3 && p.y < 4 && p.x > ROOMS.bath.min.x - 0.1 && p.x < ROOMS.bath.max.x + 0.1 && p.z < 0.7);
      const mirror = buildMirror(disc, near, () => [this.outdoors!.grass.group, this.outdoors!.water, ...this.falling()]);
      await renderer.compileAsync(mirror, camera, this.scene);
      this.mirror = mirror;
      this.scene.add(mirror);
      this.storeys.first.push(mirror);
    }
    this.setQuality(this.quality);
    this.scene.updateMatrixWorld(true); mapUphill(renderer, this.scene, [models.tea, models.temple]);
    this.survey([models.room, models.suite, models.tea, models.temple, ...this.items.values()]); this.circuits.stale = true;
    this.household = household; this.storeys.ground.push(household.fridge.group);
    household.fridge.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.castShadow) this.indoors.push(m); });
    for (const id of DOOR_IDS) this.door(id).heed = () => household.cat.spot.awake && household.cat.mind.between(id);
    this.scene.add(household.group);
    this.interactables.push(...household.interactables);
    // Once more: the season may have changed while things were being put in place.
    household.enter(this.current!.spec, this.sunlight, reflections);
    this.dimmed = '';
    reflections.queue(Object.keys(ROOMS) as RoomId[]);
    this.shadowsStale = true;
    this.blinds?.raise();
  }

  /** The blinds away and every reflection up to date at once, for pictures. */
  unveil(): void { this.blinds?.dispose(); this.blinds = null; const { overdue } = this.reflections ?? { overdue: [] }; if (overdue.length) this.photograph(overdue, false); }

  /** Notes what may be left out from afar. */
  private survey(roots: THREE.Object3D[]): void {
    const ball = new THREE.Sphere(); const known = new Set([...this.bathroom, ...this.small.map((s) => s.mesh)]);
    for (const root of roots) root.traverse((o) => {
      const m = o as THREE.Mesh; const material = m.material as THREE.Material | undefined;
      if (!m.isMesh || known.has(m) || !material || (m as THREE.InstancedMesh).isInstancedMesh || !(material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      if (material.userData.room === 'bath') { this.bathroom.push(m); return; }
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      ball.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
      if (ball.radius < SMALL) this.small.push({ mesh: m, at: ball.center.clone(), upTo: ball.radius / SPECK });
    });
  }

  /** Porch, path and gate; the small things among them go by distance. */
  private north: Northern[] = [];
  private readonly bathroom: THREE.Mesh[] = [];
  private readonly small: { mesh: THREE.Mesh; at: THREE.Vector3; upTo: number }[] = [];
  private skipped = false;

  /** From outdoors, things of a few pixels and the bathroom at the back are left out: each would cost as much as a tree. */
  private skip(feet: THREE.Vector3, camera: THREE.Camera | null): void {
    const out = camera !== null && !between(feet);
    if (!out && !this.skipped) return;
    this.skipped = out;
    for (const { mesh, at, upTo } of this.small) mesh.visible = !out || at.distanceToSquared(feet) < upTo * upTo;
    // Its only window looks north.
    const lake = out && feet.z > 0;
    for (const m of this.bathroom) m.visible = !lake;
  }

  /** Rain, snowflakes and wet panes: left out of mirrors and of the rooms' reflections. */
  private falling(): THREE.Object3D[] { return [this.rain.group, this.flakes.group, ...(this.blinds ? [this.blinds.mesh] : []), ...(this.outdoors ? [this.outdoors.litter.falling, this.outdoors.fireflies] : []), ...this.panes.meshes, this.roofWater.mesh, ...(this.household?.passing ?? [])]; }

  private aimSun(sun: SceneSpec['sun']): void {
    const az = THREE.MathUtils.degToRad(sun.azimuthDeg);
    const el = THREE.MathUtils.degToRad(sun.elevationDeg);
    this.toSun.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  }

  /** Changes season and weather: sky, sun, baked light, air, what falls. The player stays where they are. */
  enter(next: SceneAssets, renderer: THREE.WebGLRenderer): void {
    const { assets, outdoors } = this;
    if (!assets || !outdoors) return;
    const before = this.current; const { spec } = next;
    this.current = next;
    this.scene.background = this.scene.environment = next.sky;
    this.scene.backgroundIntensity = spec.glow ?? 1;
    this.prepareReflections(next.sky, renderer);
    this.aimSun(spec.sun);
    this.sun.color.setRGB(...spec.sun.color);
    this.sun.intensity = spec.sun.intensity;
    this.sunlight.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    const lit = spec.sun.intensity > 0;
    const haze = new THREE.Color().setRGB(...spec.fog.color);
    // A negative density marks fog that is itself light (src/render/tone.ts).
    this.scene.fog = new THREE.FogExp2(haze, lit ? spec.fog.density : -spec.fog.density);
    const night = spec.night ?? false; const { glow } = next; const mixer = this.mixer!;
    // Out of doors at night, moonlight and lamps are added up beforehand (src/render/glow.ts).
    if (!glow) mixer.release();
    for (const [g, materials] of Object.entries(assets.lit) as [Group, THREE.MeshStandardMaterial[]][]) {
      const map = this.lightFor(g, next);
      for (const m of materials) { m.lightMap = map; m.lightMapIntensity = night ? Math.PI / KEEP : Math.PI; }
    }
    this.dimmed = '';
    this.household?.enter(spec, this.sunlight, this.reflections);
    this.dim();
    outdoors.uniforms.groundLight.value = glow ? mixer.target('ground', next.groundLight) : next.groundLight;
    if (next.snow && next.snowLight && glow) {
      const map = mixer.target('snow', next.snowLight);
      next.snow.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) { m.lightMap = map; m.lightMapIntensity = night ? Math.PI / KEEP : Math.PI; } });
    }
    WEATHER.day.value = night ? 0.012 : 1;
    outdoors.night.show(night && !spec.fall ? next.sky : null, spec.glow ?? 1);
    outdoors.fireflies.visible = night && spec.plants === 'summer' && !spec.fall;
    outdoors.uniforms.groundSun.value = next.groundSun;
    const rains = spec.fall === 'rain'; const snows = spec.fall === 'snow';
    if (before?.snow) this.scene.remove(before.snow);
    if (next.snow) { this.scene.add(next.snow); next.snow.updateMatrixWorld(true); }
    WEATHER.snow.value = spec.snow;
    // Moss lies under the snow.
    const moss = assets.models.garden.getObjectByName('moss'); if (moss) moss.visible = !spec.snow;
    // The tender ones go indoors for the winter, and hardy ones take their pots.
    for (const o of assets.models.garden.children) if (o.name !== 'moss') o.visible = (o.name === 'glasshouse-winter') === (spec.plants === 'winter');
    if (before?.plants !== next.plants) { outdoors.wear(next.plants, spec.plants); this.creeper!.wear(spec.plants); this.wisteria!.wear(spec.plants); this.border!.wear(spec.plants); }
    outdoors.forest.casts = castsWithin(lit ? spec.sun.elevationDeg : 35);
    WEATHER.wet.value = spec.wet;
    WEATHER.rain.value = rains ? spec.drops ?? 1 : 0;
    WEATHER.haze.value.copy(haze);
    WEATHER.mist.value = lit ? 0 : spec.fog.density;
    WEATHER.doors.value = spec.exposure.doors;
    this.fire.set(spec.fire);
    this.circuits.turn(lamplit(spec));
    this.circuits.stale = true;
    this.paintLamps();
    this.awning.settle();

    const feet = this.feet.clone();
    this.update(0, new THREE.Vector3(0, 0.3, 0));
    renderer.shadowMap.needsUpdate = true;
    outdoors.shade(true);
    if (!spec.wet) this.reflections?.dryDeck();
    this.photograph(Object.keys(ROOMS) as RoomId[], spec.wet > 0);
    this.rain.group.visible = rains;
    this.flakes.group.visible = snows;
    outdoors.fireflies.visible = night && spec.plants === 'summer' && !spec.fall;
    this.panes.wears = spec.snow ? 'snow' : rains ? 'rain' : null;
    this.roofWater.update();
    before?.dispose(next);
    this.shadowsStale = true;
    this.update(0, feet);
  }

  /** The baked light of one part, or the picture where moonlight and lamps are added up. */
  private lightFor(g: Group, scene: SceneAssets): THREE.Texture { const own = scene.light[g]; return own && scene.glow && (GLOW_PARTS as readonly string[]).includes(g) ? this.mixer!.target(g as GlowPart, own) : own; }

  /** three turns the sky into reflections in the middle of the first draw that needs them, and loses count of that draw's textures: so let that be a draw of no account. */
  private prepareReflections(sky: THREE.Texture, renderer: THREE.WebGLRenderer): void {
    const scene = new THREE.Scene(); const shape = new THREE.PlaneGeometry(1, 1); const target = new THREE.WebGLRenderTarget(4, 4);
    const materials = [sky, this.assets!.blank].map((envMap) => new THREE.MeshStandardMaterial({ envMap }));
    for (const m of materials) { const speck = new THREE.Mesh(shape, m); speck.position.z = -1; scene.add(speck); }
    renderer.setRenderTarget(target); renderer.render(scene, new THREE.PerspectiveCamera()); renderer.setRenderTarget(null);
    SKY_LIGHT.value = (renderer.properties.get(materials[0]) as { envMap: THREE.Texture }).envMap;
    target.dispose(); shape.dispose(); for (const m of materials) m.dispose();
  }

  /** Lays the lamps' light on the world outside, whenever one of them has changed. By day it would not show. */
  private paintLamps(): void {
    const { current, circuits } = this;
    const fire = Math.round(this.fire.glow * 20) / 20;
    if (!current || !this.mixer || !circuits.stale && fire === this.fireShown) return;
    circuits.stale = false; this.fireShown = fire;
    const night = current.spec.night ?? false; const shows = current.glow !== null; const { household } = this;
    const level = (id: string): number => { const c = circuits.get(id); const [room] = c.rooms; return c.level * (household && (room === 'hall' || room === 'bed') ? household.shows(room) : 1); };
    this.halos.show(night ? 1 : shows ? 0.6 : 0.25, (id) => (id === 'fire' ? fire : level(id)));
    setNearLamps((id) => (shows ? (id === 'fire' ? fire : level(id)) : 0));
    if (!current.glow) return;
    const there = night ? OUT_THERE : OUT_THERE * AT_DUSK;
    const power = (id: string): number => level(id) * LAMP_TUNING[id].power * there;
    this.mixer.paint(current.glow, { outside: current.light.outside, terrace: current.light.terrace, glasshouse: current.light.glasshouse, tea: current.light.tea, temple: current.light.temple, ground: current.groundLight, snow: current.snowLight ?? undefined }, (id: GlowSource) =>
      // Two pairs share a picture.
      (id === 'fire' ? fire * there : id === 'stairs' ? (power('stairs') + power('corridor')) / 2 : id === 'bath' ? Math.max(power('bath'), power('vanity') / 2) : power(id)), night ? KEEP : 1);
  }

  /** Drawn curtains keep daylight out of the room behind them, and lamplight in. */
  private dim(): void {
    const { household, assets, current } = this;
    if (!household || !assets || !current) return;
    const drawn = household.curtains.map((c) => c.t.toFixed(2)).join();
    if (drawn === this.dimmed) return;
    this.dimmed = drawn; this.circuits.stale = true;
    const full = current.spec.night ? Math.PI / KEEP : Math.PI;
    for (const g of ['shell', 'room', 'suite', 'upper'] as const) for (const m of assets.lit[g]) if (m.userData.room) m.lightMapIntensity = full * household.daylight(m.userData.room as RoomId);
  }

  /** Hands the panes the picture of whatever they show to someone at `feet`. */
  private showInPanes(feet: THREE.Vector3): void {
    const what = mirrored(feet); const picture = what && this.reflections?.rooms[what] || null;
    for (const m of this.glass) if (m.envMap !== picture) { m.envMap = picture; m.needsUpdate = true; }
  }

  /** Renews the reflections, without glass and rain in the picture. */
  private photograph(rooms: Mirrored[], deck: boolean): void {
    this.unseen(() => this.reflections?.take(rooms, deck));
  }

  /** Whoever walks about here: seen in mirrors, but never in the pictures rooms are lit by. */
  readonly company: THREE.Object3D[] = [];
  /** The picture of a room that lights what moves about in it. */
  /** Which lamps shine on somebody at `feet`. */
  shineOn(dt: number, lamps: LampsRound, feet: THREE.Vector3Like): void {
    lamps.update(dt, this.chest.set(feet.x, feet.y + 1.2, feet.z), (id) => this.circuits.get(id).level, (a, b) => { const d = this.beam.subVectors(b, a); const far = d.length() - 0.2; return far <= 0 || this.physics.castRay(a, d, far, { throughGuards: true }) === null; });
  }
  private readonly chest = new THREE.Vector3(); private readonly beam = new THREE.Vector3();
  roomLight(room: RoomId): THREE.Texture | null { return this.reflections?.rooms[room] ?? null; }

  /** Runs something without glass, rain and the like in sight. */
  private unseen(run: () => void): void {
    const hidden = [...this.glass, ...this.falling(), ...this.company].filter((o) => o.visible);
    for (const h of hidden) h.visible = false;
    run();
    for (const h of hidden) h.visible = true;
  }

  /** The sun as it stands in the eye: how much it dazzles, from nothing under clouds to full on a clear day. */
  get dazzle(): { to: THREE.Vector3; color: THREE.Color; glare: number } {
    const { spec } = this.current ?? {};
    return { to: this.toSun, color: this.sun.color, glare: !spec || !this.sun.intensity ? 0 : spec.night ? 0.12 : 1 };
  }

  /** Dawn and dusk: eyes are wide open for the little daylight there is, too wide for rooms with lamps on. */
  private get lowSun(): boolean { const { spec } = this.current ?? {}; return !!spec && !spec.night && spec.sun.intensity > 0 && spec.sun.elevationDeg < 18; }

  get sceneAssets(): SceneAssets | null { return this.current; }
  get sceneId(): string | null { return this.current?.id ?? null; }

  /** How hard it rains and how high the fire burns, for the sound. */
  get airs(): Airs {
    const { night = false, fall = null, plants = 'summer' } = this.current?.spec ?? {};
    // They tune up at dusk, while the last birds still sing.
    const late = night ? 1 : this.current?.spec.lamps ? 0.45 : 0;
    const voices = { night, crickets: !fall && (plants === 'summer' || plants === 'autumn') ? late : 0, frogs: plants === 'summer' || plants === 'spring' ? (fall ? 0.6 * late : late) : 0 };
    return { ...voices, dawn: this.current?.spec.fog.low ?? false, rain: WEATHER.rain.value, snow: WEATHER.snow.value, fire: this.fire.burning ? 1 : 0, cloth: underCloth(this.feet) ? 1 : 0 };
  }
  /** Whether snow lies at a spot: winter, and nothing overhead. */
  /** What comes down on somebody there. */
  fallsOn(p: THREE.Vector3Like): 'rain' | 'snow' | null { const fall = this.current?.spec.fall ?? null; return fall && isOpen(WEATHER.shelterMap.value, p) && !underCloth(p) ? fall : null; }
  snowAt(p: THREE.Vector3Like): boolean { return WEATHER.snow.value > 0 && isOpen(WEATHER.shelterMap.value, p) && !(AWNING.state.value.w > 0.6 && overBoards(p)); }

  /** How deep fresh snow lies at a spot of the ground or of the boards, metres. */
  snowLies(x: number, y: number, z: number): number {
    if (!this.snowAt({ x, y, z })) return 0;
    return Math.abs(y - groundHeight(x, z)) < 0.12 ? snowDepth(x, z) : BOARD_SNOW * (y > 2 ? 1 : THREE.MathUtils.smoothstep(z, 4.0, 4.2));
  }

  /** Whether the lake is frozen over there: as far out as it is shallow (src/outdoors/lake.ts paints it). */
  iceAt(x: number, z: number): boolean { return WEATHER.snow.value > 0.5 && WATER_Y - groundHeight(x, z) < 1; }
  /** Something falls into the lake: rings, and ducks that would rather be elsewhere. */
  strike(x: number, z: number, force: number): void { this.outdoors?.strike(x, z, force); if (force > 0.15) this.household?.wildlife.fright(x, z); }

  /** Seconds of wind and water so far. */
  set clock(t: number) { WEATHER.clock.value = t; }

  private quality: Quality = 'high';
  setQuality(q: Quality): void {
    this.quality = q;
    const { shadowMap, lake, mirror, grass, rain } = QUALITY[q];
    this.rain.density = this.flakes.density = rain;
    const { shadow } = this.sun;
    if (shadow.mapSize.x !== shadowMap) {
      shadow.mapSize.set(shadowMap, shadowMap);
      shadow.map?.dispose();
      shadow.map = null;
      // Coarser texels need more clearance, and the same softness in metres.
      shadow.normalBias = 0.018 * (4096 / shadowMap);
      shadow.radius = 2.5 * (shadowMap / 4096);
    }
    this.mirror?.getRenderTarget().setSize(mirror, mirror);
    this.outdoors?.setQuality(lake, grass);
    this.shadowsStale = true;
  }

  private readonly doorShut = (id: string): boolean => this.doors.some((d) => d.id === id && d.shut);

  /** From the corridor and the bathroom the lake shows only through the doors to the south rooms. Drawing it costs a second view. */
  private lakeHidden(feet: THREE.Vector3): boolean {
    if (!between(feet) || feet.y < 3.2 || feet.y > 4.6) return false;
    const room = roomAt(feet.x, feet.y, feet.z);
    return room === 'bath' && this.doorShut('bath') || (room === 'bath' || room === 'landing') && this.doorShut('study') && this.doorShut('bedroom');
  }

  /** Solid dark outlines where a horizontal cut at height `y` passes through walls (for the plan pictures). */
  addSection(y: number): void {
    const ink = new THREE.MeshBasicMaterial({ color: 0x4a4642 });
    for (const s of expandHouse().solids) {
      if (!['wall', 'wall-exterior', 'stone', 'frame', 'rail', 'glasshouse'].includes(s.kind)) continue;
      const base = s.center[1] - s.size[1] / 2;
      // Rails are lower than the cut: draw them at their own top.
      const at = s.kind === 'rail' ? base + s.size[1] : y - 0.02;
      if (s.kind !== 'rail' && (base > y || base + s.size[1] < y)) continue;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.size[0], 0.01, s.size[2]), ink);
      cap.position.set(s.center[0], at, s.center[2]);
      this.scene.add(cap);
    }
  }

  /** Whether the cat has got there first. */
  private taken(at: THREE.Vector3, near: number): boolean { const p = this.household?.cat.group.position; return !!p && Math.abs(p.y - at.y) < 0.4 && Math.hypot(p.x - at.x, p.z - at.z) < near; }

  private addSeat(s: SeatPlace, object: THREE.Object3D, hooks: SitHooks): void {
    const seat = seatSpec(s, expandHouse().furniture.find((f) => f.id === s.id));
    this.interactables.push({ object, hands: 0, prompt: () => (hooks.isSitting() || this.taken(seat.position, 0.5) ? null : '坐一会儿'), interact: () => hooks.sit(seat) });
  }

  /** `feet`: where the walker stands; doors, cat, ducks and the shadows' box go by that. `from`: the place under the camera, which may stand behind them; what is drawn and how bright goes by that. `eyes`: the walker's own. */
  update(dt: number, feet: THREE.Vector3, camera: THREE.PerspectiveCamera | null = null, from: THREE.Vector3 = feet, eyes: THREE.PerspectiveCamera | null = camera): void {
    if (!this.whitebox.visible) {
      const inside = insideness(from);
      // Eyes open a little under the trees too.
      const shade = from.y < 5 ? groundCover(from.x, from.z)[0] : 0;
      const south = camera ? camera.getWorldDirection(this.gaze).z : 1;
      const used = this.current?.spec.exposure ?? { outside: 1, rooms: 1 };
      const { lerp } = THREE.MathUtils; const night = this.current?.spec.night ?? false;
      // On a bright day the green wall there is the darkest thing far and wide. In the dark the front door has a lamp of its own; at dusk that counts only close by.
      const lamp = night ? 1 : this.lowSun ? 0.9 * (1 - THREE.MathUtils.smoothstep(Math.hypot(from.x + 1.1, from.z - OUTER.z0), 3.5, 8)) : 0;
      const dim = camera ? facingShade(from, south, this.gaze.x) * (night ? 0.5 : this.sun.intensity > 0 ? 3.6 : 1.3) * (1 - lamp * this.circuits.get('porch').level) : 0;
      const porch = camera && !night ? 1.1 * inPorchShade(from, south) : 0;
      // Away from the lamps eyes open to the night, most of all under rain clouds.
      const dark = night ? (this.current?.spec.fall ? 1.3 : 0.35) * awayFromHouse(from) : 0;
      const open = EXPOSURE.outside * used.outside * (1 + 0.9 * shade + Math.max(dim, porch) + dark);
      const here = roomAt(from.x, from.y, from.z);
      // From a lamp-lit room the night outside looks darker than to eyes used to it.
      MOON_INDOORS.value = night ? 1 - Math.max(0.92 * this.circuits.lampLit(here), 0.2 + (here === 'hall' ? 0.4 * this.fire.glow : 0)) * inside : 1;
      const window = night ? lerp(1.1, EXPOSURE.night, this.circuits.lampLit(here)) : EXPOSURE.window; const settle = dt === 0 ? 1 : 1 - Math.exp(-dt / EXPOSURE.seconds);
      this.exposure *= (lerp(open, exposureAt(from, south, used.rooms, this.circuits.lampLit(here), night) * this.circuits.eyes(here) * (this.lowSun ? 1 - 0.3 * this.circuits.lampLit(here) : 1) * (night ? 1 : this.household?.daylight(here) ?? 1) ** -0.5, inside) / this.exposure) ** settle;
      this.view *= (lerp(open, open * window, inside) / this.view) ** settle;
      this.halos.open.value = this.exposure; this.halos.within.value = inside;
      EYES_AT.value = night ? 0 : EVEN / this.exposure;
      const inPanes = mirrored(from); const pane = inPanes && MIRRORED[inPanes];
      // Double glazing throws back three and a half times what a single face does; at night, with nothing behind it, the eye makes more of that.
      PANE.paneGloss.value = pane ? (night ? 11 : 3.5) : 0;
      if (pane) { PANE.paneMin.value.copy(pane.min); PANE.paneMax.value.copy(pane.max); PANE.paneFrom.value.copy(pane.from); }
      this.showInPanes(from);
    }
    this.feet.copy(feet); this.from.copy(from);
    // The floor must not go on mirroring a fire that is out.
    const changed = this.circuits.update(dt);
    if (this.fire.update(dt) && !changed.includes('hall')) changed.push('hall');
    // Pictures taken in all directions (no camera) show the whole house.
    const seen = this.seen = camera ? storeysInSight(from, this.doorShut) : { ground: true, first: true, roof: true };
    let moving = this.household?.update(dt, eyes, { eye: camera?.position ?? feet, who: eyes?.position ?? feet, feet, seen, exposure: this.exposure, lit: (room) => this.circuits.lampLit(room), dark: this.current?.spec.night ?? false, fire: this.fire.glow, ways: { slider: this.openFor('slider'), glasshouse: this.openFor('glasshouse') }, outside: !camera || !this.lakeHidden(from) }) ?? false;
    if (this.household) { this.dim(); for (const r of this.household.changed) if (!changed.includes(r)) changed.push(r); }
    this.paintLamps();
    if (this.blinds) {
      this.blinds.shine(this.circuits.lampLit('hall'), this.exposure);
      if (this.blinds.update(dt)) { this.blinds.dispose(); this.blinds = null; }
    }
    if (changed.length) { if (dt === 0) this.photograph(changed, false); else this.reflections?.queue(changed); }
    this.unseen(() => this.reflections?.step());
    // A picture just finished replaces one that is gone from now on.
    if (camera) this.showInPanes(from);
    for (const k of ['ground', 'first', 'roof'] as const) for (const o of this.storeys[k]) o.visible = seen[k];
    // The terrace's lavender and vines have died back.
    if (this.assets && WEATHER.snow.value) this.assets.models.green.visible = false;
    const shown = `${seen.ground}${seen.first}${seen.roof}`;
    const was = this.casting;
    const cast = !camera || !farFromHouse(from);
    if (cast !== this.casting) { this.casting = cast; for (const m of this.indoors) m.castShadow = cast; }
    this.skip(from, camera); hideNorth(this.north, from, !!camera, this.doorShut('entry'));
    this.creeper?.thin(from, this.quality); this.wisteria?.thin(from, this.quality); this.border?.thin(from, this.quality, !!camera, this.doorShut('entry'));
    if (this.outdoors) this.outdoors.water.visible = !camera || !this.lakeHidden(from);
    const resorted = this.outdoors?.update(dt, from, camera, camera ? gapsInSight(from, this.doorShut) : null) ?? false;
    if (this.awning.update(dt, WEATHER.snow.value > 0, this.current?.spec.fall != null)) moving = true;
    if (this.swing.update(dt)) moving = true;
    for (const d of this.doors) { const t = d.openness; d.update(dt, feet); moving ||= d.openness !== t; }
    // The shadow box follows in whole texels, so edges do not crawl.
    const step = SHADOW_STEP;
    const t = this.sun.target.position.set(Math.round(feet.x / step) * step, Math.round(feet.y / step) * step, Math.round(feet.z / step) * step);
    this.sun.position.copy(t).addScaledVector(this.toSun, 60);
    // Plants throw still shadows, so the map only needs drawing when something in it has changed.
    if (resorted || cast !== was || moving || !t.equals(SHADOW_CENTRE.value) || shown !== this.shown) this.shadowsStale = true;
    this.shown = shown;
    SHADOW_CENTRE.value.copy(t);
    this.outdoors?.shade(this.shadowsStale);
  }
}
