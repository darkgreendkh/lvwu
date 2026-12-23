import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OUTER, SWITCHES } from '../layout/house';
import type { OutdoorAssets, PlantPictures } from '../outdoors/Outdoors';
import { GROUND_COVER, SCENES, lamplit, type SceneId, type SceneSpec } from '../scenes';
import { ROOMS, insideness, roomAt, type RoomId } from '../world/rooms';
import { LAMPLIGHT, LAMP_EASE, SPILL } from '../world/Circuit';
import { mergeStatic } from './merge';
import { withTwins } from './twins';
import { loadLight } from './decode';
import { GLOW_PICTURES, type GlowMaps, type GlowPart } from './glow';
import { DECK, Surfaces, familyOf, tint, underCloth, type BakedLight, type LeafLight } from './surfaces';

/** Model files with baked light, and those without: glass, doors, and the terrace plants under the open sky. */
const GROUPS = ['shell', 'room', 'outside', 'upper', 'suite', 'terrace'] as const;
const PLAIN = ['glass', 'doors', 'green', 'lanterns'] as const;
export type Group = (typeof GROUPS)[number];
export type ModelName = Group | (typeof PLAIN)[number];
/** Light on the two outside doors, indoors and out, matched by eye to the baked walls beside them. */
const LEAF: Record<string, LeafLight> = {
  entry: { z: OUTER.z0 + 0.13, out: -1, inner: [0, 0, 0], outer: [0.34, 0.38, 0.44], fire: [0.12, 0.046, 0.013] },
  terrace: { z: 0.56, out: 1, inner: [0.2, 0.18, 0.15], outer: [0.7, 0.8, 0.95] },
};
/** Which room's reflections a door shows. */
const DOOR_ROOM: Record<string, RoomId> = { bedroom: 'bed', bath: 'bath', study: 'study', terrace: 'landing' };

export interface Assets {
  surfaces: Surfaces;
  models: Record<ModelName, THREE.Group>;
  /** Materials that reflect a room, to be given its picture by captureRooms. */
  reflecting: Record<RoomId, THREE.MeshStandardMaterial[]>;
  /** Stands in for a room's reflections until they have been taken. */
  blank: THREE.Texture;
  /** Materials lit by each group's baked light, which changes with the scene. */
  lit: Record<Group, THREE.MeshStandardMaterial[]>;
  /** The glass of the lamps out of doors. */
  bulbs: THREE.MeshStandardMaterial[];
  outdoors: OutdoorAssets;
  /** Which build of the models this is; every scene's light must belong to the same one. */
  stamps: Record<string, number>;
}

/** What belongs to one season and weather. */
export interface SceneAssets {
  id: SceneId;
  spec: SceneSpec;
  sky: THREE.DataTexture;
  light: Record<Group, THREE.Texture>;
  groundLight: THREE.Texture;
  groundSun: THREE.Texture;
  plants: PlantPictures;
  /** At night: what the lamps throw on everything outside. */
  glow: GlowMaps | null;
  snowLight: THREE.Texture | null;
  /** Settled snow, with its own light. */
  snow: THREE.Object3D | null;
  /** Frees everything but what `next` goes on using. */
  dispose(next?: SceneAssets | null): void;
}

async function readJson(url: string): Promise<Record<string, number>> {
  const reply = await fetch(url, { cache: 'no-cache' });
  if (!reply.ok || !(reply.headers.get('content-type') ?? '').includes('json')) throw new Error(`缺少 ${url}，请先运行 npm run assets`);
  return await reply.json() as Record<string, number>;
}

/** Baked light: same layout for every scene, on the models' second set of texture coordinates. */
function asLight(t: THREE.Texture): THREE.Texture {
  // EXR rows run bottom-up, glTF texture coordinates top-down.
  t.repeat.y = -1;
  t.offset.y = 1;
  t.channel = 1;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

interface LampLight { map: THREE.Texture; spill: THREE.Texture | null }

/** The lamps' light on one group of meshes, a circuit per channel. The hall has more than a picture holds: its fourth comes in the red of a second one, beside the light from the corridor upstairs and the floor lamp, and the lamp over the table in a third; those are moved into the free fourth channels. */
async function loadLamps(group: string, stamps: Record<string, number>, manager: THREE.LoadingManager): Promise<LampLight | null> {
  const stamp = stamps[`lamps-${group}`];
  if (stamp !== stamps[group]) return null;
  const four = group === 'shell' || group === 'room';
  const [rgb, a, b] = await Promise.all(['', ...(four ? ['-a', '-b'] : [])].map((part) => loadLight(`/assets/house/lamps-${group}${part}.exr?${stamp}`, manager))) as [THREE.DataTexture, THREE.DataTexture?, THREE.DataTexture?];
  // The red of one picture becomes the fourth channel of another.
  const tuck = (to: THREE.DataTexture, from?: THREE.DataTexture): void => {
    const into = to.image.data as unknown as Uint16Array; const red = from?.image.data as unknown as Uint16Array | undefined;
    for (let i = 3; i < into.length; i += 4) into[i] = red ? red[i - 3] : 0;
  };
  tuck(rgb, a);
  if (a) tuck(a, b);
  b?.dispose();
  return { map: asLight(rgb), spill: a ? asLight(a) : null };
}

/** Lamp light on the outside, once fetched, stays for every other night. */
const glowing = new Map<GlowPart, Promise<THREE.Texture[]>>();
async function loadGlow(snowy: boolean, stamps: Record<string, number>, manager?: THREE.LoadingManager): Promise<GlowMaps> {
  const parts: GlowPart[] = ['outside', 'terrace', 'ground', ...(snowy ? ['snow'] as const : [])];
  const maps = await Promise.all(parts.map((part) => {
    const stamp = stamps[`glow-${part}`];
    if (stamp === undefined || stamp !== stamps[part === 'ground' ? 'outside' : part]) throw new Error(`灯光 glow-${part} 和模型不是同一次生成的，请重新运行 npm run assets bake`);
    let got = glowing.get(part);
    if (!got) {
      glowing.set(part, got = Promise.all(GLOW_PICTURES.map((p) => loadLight(`/assets/house/glow-${part}-${p}.exr?${stamp}`, manager))));
      got.catch(() => glowing.delete(part));
    }
    return got;
  }));
  return Object.fromEntries(parts.map((p, i) => [p, maps[i]]));
}

export async function loadPlants(season: string, manager?: THREE.LoadingManager): Promise<PlantPictures> {
  const loader = new THREE.TextureLoader(manager);
  const [cardsColor, cardsNormal, farColor, farNormal] = await Promise.all(['cards_color', 'cards_normal', 'far_color', 'far_normal'].map(async (n) => {
    const t = await loader.loadAsync(`/assets/plants/${season}/${n}.webp`);
    if (n.endsWith('color')) t.colorSpace = THREE.SRGBColorSpace;
    // The models' texture coordinates run top-down.
    if (n.startsWith('cards')) { t.repeat.y = -1; t.offset.y = 1; }
    t.anisotropy = 4;
    return t;
  }));
  return { cardsColor, cardsNormal, farColor, farNormal };
}

/** Downloads one scene's sky and light, and its season's plants unless `shown` already wears them.
 *  Rejects when something is missing or was baked for other models. */
export async function loadScene(id: SceneId, stamps: Record<string, number>, surfaces: Surfaces, shown?: SceneAssets | null, manager?: THREE.LoadingManager): Promise<SceneAssets> {
  const spec = SCENES[id];
  if (!spec) throw new Error(`${id} 还没有做好`);
  const base = `/assets/scenes/${id}`;
  const made = await readJson(`${base}/manifest.json`);
  // Models and light must come from the same bake, or the light lands on the wrong surfaces.
  for (const g of [...GROUPS, ...(spec.snow ? ['snow'] : [])]) if (made[g] === undefined || made[g] !== stamps[g]) throw new Error(`${id} 的 ${g} 光照和模型不是同一次生成的，请重新运行 npm run assets bake`);
  const shines = spec.sun.intensity > 0;
  const wanted = [
    loadLight(`/assets/sky/${spec.sky}.hdr`, manager), loadLight(`${base}/ground.exr?${made.made}`, manager),
    shines ? new THREE.TextureLoader(manager).loadAsync(`${base}/ground_sun.png?${made.made}`) : Promise.resolve(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)),
    ...[...GROUPS, ...(spec.snow ? ['snow'] : [])].map((n) => loadLight(`${base}/${n}.exr?${made.made}`, manager)),
  ];
  const wears = shown?.spec.plants === spec.plants ? Promise.resolve(shown.plants) : loadPlants(spec.plants, manager);
  const cover = GROUND_COVER[spec.plants];
  const model = spec.snow ? new GLTFLoader(manager).loadAsync(`/assets/house/snow.glb?${stamps.snow}`) : Promise.resolve(null);
  const lamps = lamplit(spec) ? loadGlow(spec.snow > 0, stamps, manager) : Promise.resolve(null);
  const [got, [dressed, settled, covered, shone]] = await Promise.all([Promise.allSettled(wanted), Promise.allSettled([wears, model, cover ? surfaces.ready(cover, spec.snow > 0) : null, lamps])]);
  const failed = [...got, dressed, settled, covered, shone].find((r) => r.status === 'rejected');
  const textures = got.flatMap((r) => (r.status === 'fulfilled' ? [r.value as THREE.Texture] : []));
  if (failed || dressed.status === 'rejected' || settled.status === 'rejected' || shone.status === 'rejected') {
    for (const t of textures) t.dispose();
    if (dressed.status === 'fulfilled' && dressed.value !== shown?.plants) for (const t of Object.values(dressed.value)) t.dispose();
    throw (failed as PromiseRejectedResult).reason as Error;
  }
  const plants = dressed.value;
  const [sky, groundLight, groundSun, ...maps] = textures;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  groundLight.minFilter = groundLight.magFilter = THREE.LinearFilter;
  groundLight.generateMipmaps = false;
  groundSun.anisotropy = 4;
  groundSun.needsUpdate = true;
  const snow = settled.value?.scene ?? null; const snowLight = snow ? asLight(maps[GROUPS.length]) : null;
  snow?.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = surfaces.make('snow', { map: snowLight! });
    mesh.castShadow = mesh.receiveShadow = true;
    // Its shadow sinks with it.
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    mesh.customDepthMaterial.onBeforeCompile = underCloth;
  });
  return {
    id, spec, plants, snow, snowLight, glow: shone.value, sky: sky as THREE.DataTexture, groundLight, groundSun,
    light: Object.fromEntries(GROUPS.map((g, i) => [g, asLight(maps[i])])) as Record<Group, THREE.Texture>,
    dispose: (next) => {
      for (const t of textures) t.dispose();
      // They stay in memory, but not on the graphics card, until the next night.
      if (!next?.glow) for (const maps of Object.values(shone.value ?? {})) for (const t of maps) t.dispose();
      if (next?.plants !== plants) for (const t of Object.values(plants)) t.dispose();
      snow?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    },
  };
}

/** Downloads everything the finished rooms need. Rejects with a readable reason when something is missing.
 *  `apart`: items that stay objects of their own because the player can use them. */
export async function loadAssets(renderer: THREE.WebGLRenderer, apart: ReadonlySet<string>, id: SceneId, onProgress: (done: number, total: number) => void): Promise<{ assets: Assets; scene: SceneAssets }> {
  const manager = new THREE.LoadingManager();
  const missing: string[] = [];
  manager.onProgress = (_u, done, total) => onProgress(done, total);
  manager.onError = (url) => { missing.push(url); };
  const settled = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  // Held open until the materials have asked for their photos too.
  manager.itemStart('setup');

  const manifest = await readJson('/assets/house/manifest.json');
  const gltf = new GLTFLoader(manager);
  const names = [...GROUPS, ...PLAIN] as const;
  const surfaces = new Surfaces(manager, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const LAMPLIT = ['shell', 'room', 'upper', 'suite'] as const;
  const [plants, models, scene, fireShell, fireRoom, lampMaps] = await Promise.all([
    gltf.loadAsync('/assets/plants/plants.glb'),
    Promise.all(names.map((n) => gltf.loadAsync(`/assets/house/${n}.glb?${manifest[n] ?? 0}`))),
    loadScene(id, manifest, surfaces, null, manager),
    loadLight(`/assets/house/fire-shell.exr?${manifest['fire-shell']}`, manager), loadLight(`/assets/house/fire-room.exr?${manifest['fire-room']}`, manager),
    Promise.all(LAMPLIT.map((g) => loadLamps(g, manifest, manager))),
  ]);
  GROUPS.forEach((g, i) => {
    models[i].scene.traverse((o) => {
      const b = o.userData.build as number | undefined;
      if (b !== undefined && b !== manifest[g]) throw new Error(`${g} 的模型和清单不是同一次生成的，请重新运行 npm run assets`);
    });
  });
  const fire: Partial<Record<ModelName, THREE.Texture>> = {};
  if (manifest['fire-shell'] === manifest.shell) fire.shell = asLight(fireShell);
  if (manifest['fire-room'] === manifest.room) fire.room = asLight(fireRoom);

  const lamps: Partial<Record<ModelName, LampLight>> = {};
  LAMPLIT.forEach((g, i) => { const t = lampMaps[i]; if (t) lamps[g] = t; });

  const blank = new THREE.WebGLCubeRenderTarget(16).texture;
  const result: Assets = {
    surfaces, blank, stamps: manifest, outdoors: { plants: plants.scene, tex: scene.plants },
    models: Object.fromEntries(names.map((n, i) => [n, models[i].scene])) as unknown as Assets['models'],
    reflecting: { hall: [], bed: [], bath: [], study: [], landing: [] },
    lit: { shell: [], room: [], outside: [], upper: [], suite: [], terrace: [] }, bulbs: [],
  };
  for (const n of names) {
    const cache = new Map<string, THREE.MeshStandardMaterial>(); const tinted = new Set<THREE.BufferGeometry>();
    const root = result.models[n];
    const baked = (GROUPS as readonly string[]).includes(n) ? scene.light[n as Group] : null;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const made = (mesh.material as THREE.Material).name; const family = familyOf(made); const name = family ?? made;
      if (family && !tinted.has(mesh.geometry)) { tint(mesh.geometry, made); tinted.add(mesh.geometry); }
      const top = topNode(mesh, root);
      const room: RoomId | null = n === 'lanterns' ? switchRoom(top.name) : n === 'shell' || n === 'room' ? 'hall' : n === 'doors' ? DOOR_ROOM[top.name] ?? 'hall' : (top.userData.room as RoomId | undefined) ?? null;
      // Items the player can use light up on their own: one set of materials per item.
      const item = n === 'doors' || apart.has(top.name.replace(/_shade$/, '')) ? top.name : '';
      const key = `${item}/${room}/${name}`;
      let m = cache.get(key);
      if (!m) {
        const light: BakedLight | undefined = baked ? { map: baked, probe: room ? { texture: blank, min: ROOMS[room].min, max: ROOMS[room].max } : undefined, fire: fire[n],
          lamps: room && lamps[n] ? { map: lamps[n].map, levels: LAMPLIGHT[room], ease: LAMP_EASE[room], spill: lamps[n].spill ? { map: lamps[n].spill, level: SPILL } : undefined } : undefined } : undefined;
        cache.set(key, m = surfaces.make(name, light, n === 'doors' ? LEAF[top.name] ?? 'indoors' : n === 'lanterns' && room ? 'indoors' : undefined));
        m.userData.room = room;
        if (baked) result.lit[n as Group].push(m);
        // A slider's panes look out on the lake too; World switches theirs.
        if (room && !(n === 'doors' && name === 'glass')) result.reflecting[room].push(m);
      }
      mesh.material = m;
      const clear = name === 'glass';
      if (n === 'lanterns' && name.startsWith('lamp')) result.bulbs.push(m);
      mesh.castShadow = !clear && name !== 'curtain';
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 5;
    });
    if (n !== 'doors') mergeStatic(root, new Set([...apart, ...[...apart].map((id) => `${id}_shade`), 'vanity_mirror']));
  }
  // The ground's photos too, though Outdoors asks for them later: it would be black at first, also in the rooms' reflections.
  surfaces.texture('woods-bed', 'normal', false);
  for (const n of ['grass', 'meadow', 'forest-floor', 'pebbles']) for (const kind of ['color', 'normal'] as const) if ((n !== 'meadow' && n !== 'forest-floor') || kind === 'color') surfaces.texture(n, kind, false);
  for (const kind of ['color', 'normal'] as const) surfaces.texture('bark', kind);
  manager.itemEnd('setup');
  await settled;
  if (missing.length) throw new Error(`这些素材没能加载：${missing.slice(0, 3).join('、')}`);
  return { assets: result, scene };
}

/** The room a switch of the outdoor lamps hangs in; null for those outside, and for the lamps. */
function switchRoom(name: string): RoomId | null {
  const s = SWITCHES.find((w) => w.id === name);
  if (!s) return null;
  const at = new THREE.Vector3(s.at[0] + s.face[0] * 0.5, { f1: 0.3, f2: 3.3, f3: 6.3 }[s.level], s.at[1] + s.face[1] * 0.5);
  return insideness(at) > 0.4 ? roomAt(at.x, at.y, at.z) : null;
}

function topNode(o: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  let node = o;
  while (node.parent && node.parent !== root) node = node.parent;
  return node;
}

/** Reflections of every finished room, and of the wet deck. */
export class Reflections {
  readonly rooms = {} as Record<RoomId, THREE.Texture>;
  private readonly kept = new Map<RoomId | 'deck', THREE.WebGLRenderTarget>();
  /** Rooms waiting for a new picture, and the one being taken: how many of its six sides are done. */
  private readonly waiting = new Set<RoomId>();
  private taking: { id: RoomId; side: number; target: THREE.WebGLCubeRenderTarget; cube: THREE.CubeCamera } | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly assets: Assets) {}

  /** Asks for new pictures of these rooms, to be taken a side at a time so that no single frame has to wait for them. */
  queue(ids: RoomId[]): void { for (const id of ids) this.waiting.add(id); }

  /** Takes one more side, if any room is waiting. */
  step(): void {
    const { renderer, waiting } = this;
    if (!this.taking) {
      const [id] = waiting;
      if (!id) return;
      waiting.delete(id);
      const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
      const cube = new THREE.CubeCamera(0.05, 900, target);
      cube.position.addVectors(ROOMS[id].min, ROOMS[id].max).multiplyScalar(0.5);
      cube.coordinateSystem = renderer.coordinateSystem;
      cube.updateCoordinateSystem();
      cube.updateMatrixWorld();
      this.taking = { id, side: 0, target, cube };
    }
    const { id, target, cube } = this.taking;
    if (this.taking.side < 6) {
      renderer.setRenderTarget(target, this.taking.side);
      withTwins(this.scene, () => renderer.render(this.scene, cube.children[this.taking!.side] as THREE.PerspectiveCamera));
      renderer.setRenderTarget(null);
      this.taking.side++;
      return;
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const made = pmrem.fromCubemap(target.texture);
    const old = this.kept.get(id);
    this.kept.set(id, made);
    this.rooms[id] = made.texture;
    // The same kind of picture as before: no surface needs another program for it.
    for (const m of this.assets.reflecting[id]) m.envMap = made.texture;
    old?.dispose();
    pmrem.dispose();
    target.dispose();
    this.taking = null;
  }

  /** Photographs rooms at once from their middle and hands each picture to the surfaces in it; `deck` also does the deck. */
  take(ids: RoomId[], deck: boolean): void {
    const { renderer, assets } = this;
    for (const id of ids) this.waiting.delete(id);
    this.taking?.target.dispose();
    this.taking = null;
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cube = new THREE.CubeCamera(0.05, 900, target);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    const planks = assets.lit.outside.filter((m) => m.name === 'deck');
    // So no room is photographed with a picture already in its surfaces. Doors have no baked light: the sky stands in for it.
    for (const id of ids) for (const m of assets.reflecting[id]) { m.envMap = m.lightMap ? assets.blank : null; m.needsUpdate = true; }
    if (deck) for (const m of planks) { m.envMap = null; m.needsUpdate = true; }
    const take = (id: RoomId | 'deck', at: THREE.Vector3): THREE.Texture => {
      cube.position.copy(at);
      withTwins(this.scene, () => cube.update(renderer, this.scene));
      const made = pmrem.fromCubemap(target.texture);
      this.kept.get(id)?.dispose();
      this.kept.set(id, made);
      return made.texture;
    };
    for (const id of ids) this.rooms[id] = take(id, ROOMS[id].min.clone().add(ROOMS[id].max).multiplyScalar(0.5));
    const front = deck ? take('deck', DECK.at) : null;
    for (const id of ids) for (const m of assets.reflecting[id]) { m.envMap = this.rooms[id]; m.needsUpdate = true; }
    if (front) {
      for (const m of planks) { m.envMap = front; m.needsUpdate = true; }
      DECK.min.value.set(-26, -1, 4);
      DECK.max.value.set(26, 22, 40);
    }
    pmrem.dispose();
    target.dispose();
    renderer.toneMapping = tone;
  }

  /** Dry boards are dull: the sky alone will do, from however far. */
  dryDeck(): void {
    for (const m of this.assets.lit.outside) if (m.name === 'deck') { m.envMap = null; m.needsUpdate = true; }
    DECK.min.value.setScalar(-1e6);
    DECK.max.value.setScalar(1e6);
  }
}
