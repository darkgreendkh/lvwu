import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OUTER } from '../layout/house';
import type { OutdoorAssets, PlantPictures } from '../outdoors/Outdoors';
import { GROUND_COVER, SCENES, type SceneId, type SceneSpec } from '../scenes';
import { ROOMS, type RoomId } from '../world/rooms';
import { LAMPLIGHT, LAMP_EASE, SPILL } from '../world/Circuit';
import { mergeStatic } from './merge';
import { loadLight } from './decode';
import { DECK, Surfaces, underCloth, type BakedLight, type LeafLight } from './surfaces';

/** Model files with baked light, and those without: glass, doors, and the terrace plants under the open sky. */
const GROUPS = ['shell', 'room', 'outside', 'upper', 'suite', 'terrace'] as const;
const PLAIN = ['glass', 'doors', 'green'] as const;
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

/** The lamps' light on one group of meshes, a circuit per channel. The hall has one more than a picture holds: it comes in the red of a second one, beside the light from the corridor upstairs. */
async function loadLamps(group: string, stamps: Record<string, number>, manager: THREE.LoadingManager): Promise<LampLight | null> {
  const stamp = stamps[`lamps-${group}`];
  if (stamp !== stamps[group]) return null;
  const four = group === 'shell' || group === 'room';
  const [rgb, a] = await Promise.all([loadLight(`/assets/house/lamps-${group}.exr?${stamp}`, manager), four ? loadLight(`/assets/house/lamps-${group}-a.exr?${stamp}`, manager) : null]);
  const into = rgb.image.data as unknown as Uint16Array; const from = a?.image.data as unknown as Uint16Array | undefined;
  for (let i = 3; i < into.length; i += 4) into[i] = from ? from[i - 3] : 0;
  return { map: asLight(rgb), spill: a ? asLight(a) : null };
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
  const [got, [dressed, settled, covered]] = await Promise.all([Promise.allSettled(wanted), Promise.allSettled([wears, model, cover ? surfaces.ready(cover, spec.snow > 0) : null])]);
  const failed = [...got, dressed, settled, covered].find((r) => r.status === 'rejected');
  const textures = got.flatMap((r) => (r.status === 'fulfilled' ? [r.value as THREE.Texture] : []));
  if (failed || dressed.status === 'rejected' || settled.status === 'rejected') {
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
  const snow = settled.value?.scene ?? null;
  snow?.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = surfaces.make('snow', { map: asLight(maps[GROUPS.length]) });
    mesh.castShadow = mesh.receiveShadow = true;
    // Its shadow sinks with it.
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    mesh.customDepthMaterial.onBeforeCompile = underCloth;
  });
  return {
    id, spec, plants, snow, sky: sky as THREE.DataTexture, groundLight, groundSun,
    light: Object.fromEntries(GROUPS.map((g, i) => [g, asLight(maps[i])])) as Record<Group, THREE.Texture>,
    dispose: (next) => {
      for (const t of textures) t.dispose();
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
    lit: { shell: [], room: [], outside: [], upper: [], suite: [], terrace: [] },
  };
  for (const n of names) {
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    const root = result.models[n];
    const baked = (GROUPS as readonly string[]).includes(n) ? scene.light[n as Group] : null;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      const top = topNode(mesh, root);
      const room: RoomId | null = n === 'shell' || n === 'room' ? 'hall' : n === 'doors' ? DOOR_ROOM[top.name] ?? 'hall' : (top.userData.room as RoomId | undefined) ?? null;
      // Items the player can use light up on their own: one set of materials per item.
      const item = n === 'doors' || apart.has(top.name.replace(/_shade$/, '')) ? top.name : '';
      const key = `${item}/${room}/${name}`;
      let m = cache.get(key);
      if (!m) {
        const light: BakedLight | undefined = baked ? { map: baked, probe: room ? { texture: blank, min: ROOMS[room].min, max: ROOMS[room].max } : undefined, fire: fire[n],
          lamps: room && lamps[n] ? { map: lamps[n].map, levels: LAMPLIGHT[room], ease: LAMP_EASE[room], spill: lamps[n].spill ? { map: lamps[n].spill, level: SPILL } : undefined } : undefined } : undefined;
        cache.set(key, m = surfaces.make(name, light, n === 'doors' ? LEAF[top.name] ?? 'indoors' : undefined));
        if (baked) result.lit[n as Group].push(m);
        // A slider's panes look out on the lake too; World switches theirs.
        if (room && !(n === 'doors' && name === 'glass')) result.reflecting[room].push(m);
      }
      mesh.material = m;
      const clear = name === 'glass';
      mesh.castShadow = !clear && name !== 'curtain';
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 5;
    });
    if (n !== 'doors') mergeStatic(root, new Set([...apart, ...[...apart].map((id) => `${id}_shade`), 'vanity_mirror']));
  }
  // The ground's photos too, though Outdoors asks for them later: it would be black at first, also in the rooms' reflections.
  for (const n of ['grass', 'meadow', 'forest-floor', 'pebbles']) for (const kind of ['color', 'normal'] as const) if (n !== 'meadow' || kind === 'color') surfaces.texture(n, kind, false);
  for (const kind of ['color', 'normal'] as const) surfaces.texture('bark', kind);
  manager.itemEnd('setup');
  await settled;
  if (missing.length) throw new Error(`这些素材没能加载：${missing.slice(0, 3).join('、')}`);
  return { assets: result, scene };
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

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly assets: Assets) {}

  /** Photographs rooms from their middle and hands each picture to the surfaces in it; `deck` also does the deck. */
  take(ids: RoomId[], deck: boolean): void {
    const { renderer, assets } = this;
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
      cube.update(renderer, this.scene);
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
