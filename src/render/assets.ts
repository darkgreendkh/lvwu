import { breath, type Photos } from './photos';
import { type MonkData, fetchMonk } from '../world/monkData';
import { catLocks, type Locks } from '../world/catLocks';
import * as THREE from 'three';
import { OUTER, SWITCHES, expandHouse } from '../layout/house';
import type { OutdoorAssets, PlantPictures } from '../outdoors/Outdoors';
import { GROUND_COVER, SCENES, lamplit, type SceneId, type SceneSpec } from '../scenes';
import { MIRRORED, ROOMS, insideness, roomAt, type Mirrored, type RoomId } from '../world/rooms';
import { LAMPLIGHT, LAMP_EASE, ON_DOORS, SPILL } from '../world/Circuit';
import { readMaples, type MapleData } from '../world/Maples';
import { merging } from './merge';
import { withTwins } from './twins';
import { loadLight, loadModel } from './decode';
import { openFields } from './unpack';
import { GLOW_PICTURES, ON_HILL, type GlowMaps, type GlowPart } from './glow';
import { stacked, stackedPhotos } from './atlas';
import { DECK, LANDING, Surfaces, familyOf, tint, underCloth, type BakedLight, type Doorway, type LeafLight } from './surfaces';

/** Model files with baked light, and those without: glass, doors, and the plants of the terrace and the glasshouse. */
const GROUPS = ['shell', 'room', 'outside', 'upper', 'suite', 'terrace', 'glasshouse', 'court', 'tea', 'temple'] as const;
const PLAIN = ['glass', 'doors', 'green', 'garden', 'lanterns'] as const;
export type Group = (typeof GROUPS)[number];
/** What stands in the rooms, and all that is built on the hill: brought in while one already walks about outside. */
export const LATER = ['room', 'suite', 'tea', 'temple'] as const;
const isLater = (n: string): n is (typeof LATER)[number] => (LATER as readonly string[]).includes(n);
export type ModelName = Group | (typeof PLAIN)[number];
/** Light on the outside doors, indoors and out, matched by eye to the baked walls beside them. */
const LEAF: Record<string, LeafLight> = {
  entry: { axis: 'z', at: OUTER.z0 + 0.13, out: -1, inner: [0, 0, 0], outer: [0.34, 0.38, 0.44], fire: [0.12, 0.046, 0.013] },
  terrace: { axis: 'z', at: 0.56, out: 1, inner: [0.2, 0.18, 0.15], outer: [0.7, 0.8, 0.95] },
  glasshouse: { axis: 'x', at: OUTER.x0, out: -1, inner: [0.1, 0.1, 0.09], outer: [0.55, 0.6, 0.62] },
};
/** Which room's reflections a door shows; null: it hangs out of doors. */
const DOOR_ROOM: Record<string, RoomId | null> = { bedroom: 'bed', bath: 'bath', study: 'study', terrace: 'landing' };
/** The doors between a room and the landing swing into the room. */
const DOORWAY: Record<string, Doorway> = Object.fromEntries(expandHouse().doors.filter((d) => ['bedroom', 'bath', 'study'].includes(d.id)).map((d) => {
  const shone = (r: RoomId): Doorway['within'] => ({ levels: LAMPLIGHT[r], share: ON_DOORS[r]!, ease: LAMP_EASE[r] });
  return [d.id, { at: [d.center[0], d.center[2], -d.swing[0], -d.swing[1]], within: shone(DOOR_ROOM[d.id]!), without: shone('landing') }];
}));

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
  /** What moves or comes and goes (blender/extras.py), by name; each has materials of its own. */
  extras: Record<string, THREE.Object3D>;
  /** The painted coat of the cat, asleep and awake. */
  coats: { asleep: THREE.Texture; awake: THREE.Texture };
  /** The trees of the court, as they grew. */
  maples: MapleData;
  /** Its long hair. */
  locks: Locks;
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
  /** Adds the light of a group that came in later. */
  bring(group: Group, light: THREE.Texture): void;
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

/** One channel of a picture moves into another's; without `from` it goes dark. */
export function tuck(to: THREE.DataTexture, channel: number, from?: THREE.DataTexture, of = 0): void {
  const into = to.image.data as unknown as Uint16Array; const source = from?.image.data as unknown as Uint16Array | undefined;
  if (source && source.length !== into.length) throw new Error('两张灯光图大小不一样，请重新运行 npm run assets bake');
  for (let i = 0; i < into.length; i += 4) into[i + channel] = source ? source[i + of] : 0;
}

interface LampLight { map: THREE.Texture; spill: THREE.Texture | null; /** Its blue: the lamp in the glasshouse. */ last?: THREE.DataTexture }

/** The lamps' light on one group of meshes, a circuit per channel. The hall has more than a picture holds: its fourth comes in the red of a second one, beside the light from the corridor upstairs and the floor lamp; a third has the lamp over the table and the open fridge. Those go where the first two have room: in the fourth channels, and in the red one that has just been emptied. */
async function loadLamps(group: string, stamps: Record<string, number>, manager: THREE.LoadingManager): Promise<LampLight | null> {
  const stamp = stamps[`lamps-${group}`];
  if (stamp !== stamps[group]) return null;
  const four = group === 'shell' || group === 'room';
  const [rgb, a, b] = await Promise.all(['', ...(four ? ['-a', '-b'] : [])].map((part) => loadLight(`/assets/house/lamps-${group}${part}.exr?${stamp}`, manager))) as [THREE.DataTexture, THREE.DataTexture?, THREE.DataTexture?];
  tuck(rgb, 3, a);
  if (a) { tuck(a, 3, b); tuck(a, 0, b, 1); }
  b?.dispose();
  return { map: asLight(rgb), spill: a ? asLight(a) : null, last: b };
}

/** Lamp light on the outside, once fetched, stays for every other night. */
const glowing = new Map<GlowPart | 'hill', Promise<THREE.Texture[]>>();
/** For the pictures the hill does not have. */
const dark = new THREE.DataTexture(new Uint8Array(4), 1, 1); dark.needsUpdate = true;
async function loadGlow(snowy: boolean, stamps: Record<string, number>, manager?: THREE.LoadingManager): Promise<GlowMaps> {
  const parts: (GlowPart | 'hill')[] = ['outside', 'terrace', 'glasshouse', 'court', 'ground', 'tea', 'temple', 'hill', ...(snowy ? ['snow'] as const : [])];
  const maps = await Promise.all(parts.map((part) => {
    const stamp = stamps[`glow-${part}`];
    if (stamp === undefined || stamp !== stamps[part === 'ground' ? 'outside' : part === 'hill' ? 'tea' : part]) throw new Error(`灯光 glow-${part} 和模型不是同一次生成的，请重新运行 npm run assets bake`);
    let got = glowing.get(part);
    if (!got) {
      glowing.set(part, got = Promise.all(GLOW_PICTURES.map(async (p) => (ON_HILL.has(part) && p !== 'f' && !(part === 'hill' && p === 'c') ? dark : loadLight(`/assets/house/glow-${part}-${p}.exr?${stamp}`, manager)))));
      got.catch(() => glowing.delete(part));
    }
    return got;
  }));
  return Object.fromEntries(parts.map((p, i) => [p, maps[i]]));
}

export async function loadPlants(season: string, photos: Photos): Promise<PlantPictures> {
  const [cardsColor, cardsNormal, farColor, farNormal] = await Promise.all(['cards_color', 'cards_normal', 'far_color', 'far_normal'].map((n) => photos.get(`/assets/plants/${season}/${n}.webp`, (t) => {
    if (n.endsWith('color')) t.colorSpace = THREE.SRGBColorSpace;
    // The models' texture coordinates run top-down.
    if (n.startsWith('cards')) { t.repeat.y = -1; t.offset.y = 1; }
    t.anisotropy = 4;
  })));
  return { cardsColor, cardsNormal, farColor, farNormal };
}

/** Downloads one scene's sky and light, and its season's plants unless `shown` already wears them. `without`: groups whose light comes later.
 *  Rejects when something is missing or was baked for other models. */
export async function loadScene(id: SceneId, stamps: Record<string, number>, surfaces: Surfaces, shown?: SceneAssets | null, manager?: THREE.LoadingManager, without: readonly Group[] = []): Promise<SceneAssets> {
  const spec = SCENES[id];
  if (!spec) throw new Error(`${id} 还没有做好`);
  const base = `/assets/scenes/${id}`;
  const made = await readJson(`${base}/manifest.json`);
  // Models and light must come from the same bake, or the light lands on the wrong surfaces.
  for (const g of [...GROUPS, ...(spec.snow ? ['snow'] : [])]) if (made[g] === undefined || made[g] !== stamps[g]) throw new Error(`${id} 的 ${g} 光照和模型不是同一次生成的，请重新运行 npm run assets bake`);
  const shines = spec.sun.intensity > 0; const groups = GROUPS.filter((g) => !without.includes(g));
  const wanted = [
    loadLight(`/assets/sky/${spec.sky}.hdrz`, manager), loadLight(`${base}/ground.exr?${made.made}`, manager),
    shines ? new THREE.TextureLoader(manager).loadAsync(`${base}/ground_sun.png?${made.made}`) : Promise.resolve(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)),
    loadLight(`${base}/hill.exr?${made.made}`, manager), shines ? new THREE.TextureLoader(manager).loadAsync(`${base}/hill_sun.png?${made.made}`) : Promise.resolve(new THREE.DataTexture(new Uint8Array(4), 1, 1)),
    ...[...groups, ...(spec.snow ? ['snow'] : [])].map((n) => loadLight(`${base}/${n}.exr?${made.made}`, manager)),
  ];
  const wears = shown?.spec.plants === spec.plants ? Promise.resolve(shown.plants) : loadPlants(spec.plants, manager ? surfaces.photos.under(manager) : surfaces.photos);
  const cover = GROUND_COVER[spec.plants];
  const model = spec.snow ? loadModel(`/assets/house/snow.glbz?${stamps.snow}`, manager) : Promise.resolve(null);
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
  const [sky, lakeLight, lakeSun, hillLight, hillSun, ...maps] = textures;
  const groundLight = stacked(lakeLight as THREE.DataTexture, hillLight as THREE.DataTexture); const groundSun = shines ? stackedPhotos(lakeSun, hillSun) : lakeSun;
  textures.splice(1, 4, groundLight, groundSun);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  groundSun.anisotropy = 4;
  groundSun.needsUpdate = true;
  const snow = settled.value; const snowLight = snow ? asLight(maps[groups.length]) : null;
  snow?.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = surfaces.make('snow', { map: snowLight! });
    mesh.castShadow = mesh.receiveShadow = true;
    // Its shadow sinks with it.
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    mesh.customDepthMaterial.onBeforeCompile = underCloth;
  });
  const light = Object.fromEntries(groups.map((g, i) => [g, asLight(maps[i])])) as Record<Group, THREE.Texture>; let gone = false;
  return {
    id, spec, plants, snow, snowLight, glow: shone.value, sky: sky as THREE.DataTexture, groundLight, groundSun,
    light,
    bring: (g, t) => { light[g] = t; if (gone) t.dispose(); else textures.push(t); },
    dispose: (next) => {
      gone = true;
      for (const t of textures) t.dispose();
      // They stay in memory, but not on the graphics card, until the next night.
      if (!next?.glow) for (const maps of Object.values(shone.value ?? {})) for (const t of maps) t.dispose();
      if (next?.plants !== plants) for (const t of Object.values(plants)) t.dispose();
      snow?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    },
  };
}

/** Pieces of the hill that are out of sight from most places, each drawn by itself. */
const APART = ['hill-ways', 'hill-stair', 'hill-tea', 'hill-spring', 'hill-lanterns', 'temple-court', 'temple-gate', 'temple-hall', 'temple-bell', 'temple-house', 'temple-things', 'temple-striker'] as const;
const LAMPLIT = ['shell', 'room', 'upper', 'suite'] as const;

export interface Loaded { assets: Assets; scene: SceneAssets; /** Brings in what stands in the rooms. */ rest(): Promise<Rest> }
/** The rooms' things, dressed but not yet standing in the house, and the materials that came with them. */
export interface Rest { /** The monk of the temple (blender/monk.py). */ monk: MonkData; models: Record<(typeof LATER)[number], THREE.Group>; /** Kettle, pot and cup of the tea house (blender/hill.py). */ things: Record<string, THREE.Object3D>; materials: THREE.MeshStandardMaterial[]; textures: THREE.Texture[]; /** What is inside the fridge (blender/fridge.py), by name: lit by its own lamp, and shown only while its doors are open. */ fridge: Record<string, THREE.Object3D> }

/** Downloads the house, the grounds and one scene, all that is seen from the lake; `rest` then brings in the furniture. Rejects with a readable reason when something is missing.
 *  `apart`: items that stay objects of their own because the player can use them. */
export async function loadAssets(renderer: THREE.WebGLRenderer, apart: ReadonlySet<string>, id: SceneId, onProgress: (done: number, total: number) => void): Promise<Loaded> {
  const manager = new THREE.LoadingManager();
  const missing: string[] = [];
  manager.onProgress = (_u, done, total) => onProgress(done, total);
  manager.onError = (url) => { missing.push(url); };
  const settled = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  // Held open until the materials have asked for their photos too.
  manager.itemStart('setup');

  const manifest = await readJson('/assets/house/manifest.json');
  const names = [...GROUPS, ...PLAIN] as const; const soon = names.filter((n) => !isLater(n));
  const surfaces = new Surfaces(renderer, manager, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const fetchModel = (n: string, from = manager): Promise<THREE.Group> => loadModel(`/assets/house/${n}.glbz?${manifest[n] ?? 0}`, from);
  const fire: Partial<Record<ModelName, THREE.Texture>> = {}; const lamps: Partial<Record<ModelName, LampLight>> = {};
  const loadFire = async (n: 'shell' | 'room', from: THREE.LoadingManager): Promise<void> => { const t = await loadLight(`/assets/house/fire-${n}.exr?${manifest[`fire-${n}`]}`, from); if (manifest[`fire-${n}`] === manifest[n]) fire[n] = asLight(t); };
  const loadLamp = async (n: (typeof LAMPLIT)[number], from: THREE.LoadingManager): Promise<void> => { const t = await loadLamps(n, manifest, from); if (t) lamps[n] = t; };
  /** The hearth's picture and the lamps' of one group. The first has room for one lamp more. */
  const loadGlowing = async (n: 'shell' | 'room', from: THREE.LoadingManager): Promise<void> => {
    await Promise.all([loadFire(n, from), loadLamp(n, from)]);
    const hearth = fire[n]; const lit = lamps[n];
    if (hearth && lit) { tuck(hearth as THREE.DataTexture, 3, lit.last, 2); lit.last = undefined; }
  };
  const [plants, models, scene, maples] = await Promise.all([
    loadModel(`/assets/plants/plants.glbz?${manifest.plants ?? 0}`, manager),
    Promise.all(soon.map((n) => fetchModel(n))),
    loadScene(id, manifest, surfaces, null, manager, LATER),
    new THREE.FileLoader(manager).setResponseType('arraybuffer').loadAsync(`/assets/house/maples.binz?${manifest.maples ?? 0}`).then((b) => openFields(b as ArrayBuffer)).then(readMaples),
    loadGlowing('shell', manager), ...LAMPLIT.filter((g) => g !== 'shell' && !isLater(g)).map((g) => loadLamp(g, manager)),
  ]);

  const blank = new THREE.WebGLCubeRenderTarget(16).texture;
  const result: Assets = {
    surfaces, blank, stamps: manifest, outdoors: { plants, tex: scene.plants },
    models: { ...Object.fromEntries(soon.map((n, i) => [n, models[i]])), ...Object.fromEntries(LATER.map((n) => [n, new THREE.Group()])) } as unknown as Assets['models'],
    reflecting: { hall: [], bed: [], bath: [], study: [], landing: [] },
    lit: { shell: [], room: [], outside: [], upper: [], suite: [], terrace: [], glasshouse: [], court: [], tea: [], temple: [] }, bulbs: [], extras: {}, coats: { asleep: new THREE.Texture(), awake: new THREE.Texture() }, maples, locks: { asleep: new THREE.BufferGeometry(), awake: new THREE.BufferGeometry(), map: new THREE.Texture() },
  };
  /** Gives one model its materials and joins up what stands still. Returns the materials. */
  const wear = function* (n: ModelName, root: THREE.Object3D): Generator<void, THREE.MeshStandardMaterial[]> {
    const cache = new Map<string, THREE.MeshStandardMaterial>(); const tinted = new Set<THREE.BufferGeometry>();
    const group = (GROUPS as readonly string[]).includes(n) ? n as Group : null; const baked = group ? scene.light[group] : null;
    const nodes: THREE.Object3D[] = []; root.traverse((o) => { nodes.push(o); });
    for (const o of nodes) {
      const build = o.userData.build as number | undefined;
      if (group && build !== undefined && build !== manifest[n]) throw new Error(`${n} 的模型和清单不是同一次生成的，请重新运行 npm run assets`);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) continue;
      yield;
      const made = (mesh.material as THREE.Material).name; const family = familyOf(made); const name = family ?? (made === 'paper-glow' && ON_HILL.has(n) ? `${made}@${n}` : made);
      if (family && !tinted.has(mesh.geometry)) { tint(mesh.geometry, made); tinted.add(mesh.geometry); }
      const top = topNode(mesh, root);
      const room: RoomId | null = n === 'lanterns' ? switchRoom(top.name) : n === 'shell' || n === 'room' ? 'hall' : n === 'doors' ? (top.name in DOOR_ROOM ? DOOR_ROOM[top.name] : 'hall') : (top.userData.room as RoomId | undefined) ?? null;
      // Items the player can use light up on their own: one set of materials per item.
      const item = n === 'doors' || apart.has(top.name.replace(/_shade$/, '')) ? top.name : '';
      const key = `${item}/${room}/${name}`;
      let m = cache.get(key);
      if (!m) {
        const light: BakedLight | undefined = baked ? { map: baked, uphill: n === 'tea' || n === 'temple', settles: n === 'court', probe: room ? { texture: blank, min: ROOMS[room].min, max: ROOMS[room].max } : undefined, fire: fire[n],
          lamps: room && lamps[n] ? { map: lamps[n].map, levels: LAMPLIGHT[room], ease: LAMP_EASE[room], spill: lamps[n].spill ? { map: lamps[n].spill, level: SPILL } : undefined } : undefined } : undefined;
        cache.set(key, m = surfaces.make(name, light, n === 'doors' ? LEAF[top.name] ?? (room ? 'indoors' : undefined) : n === 'lanterns' && room ? 'indoors' : undefined, n === 'doors' ? DOORWAY[top.name] : undefined));
        m.userData.room = room;
        if (group) result.lit[group].push(m);
        // The panes in doors look out as well; World switches theirs with the windows'.
        if (room && !(n === 'doors' && name === 'glass')) result.reflecting[room].push(m);
      }
      mesh.material = m;
      const clear = name === 'glass';
      if (n === 'lanterns' && name.startsWith('lamp')) result.bulbs.push(m);
      mesh.castShadow = !clear && name !== 'curtain';
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 5;
    }
    // What stands in the glasshouse is joined up apart from the glasshouse itself: the lake need not mirror it.
    if (n === 'glasshouse') { const things = new THREE.Group(); things.name = 'glasshouse-things'; things.add(...root.children.filter((c) => c.name !== 'glasshouse-body' && !apart.has(c.name))); root.add(things); }
    if (n !== 'doors') yield* merging(root, new Set([...apart, ...[...apart].map((id) => `${id}_shade`), 'vanity_mirror', 'glasshouse-things', 'glasshouse-roof', 'porch-glass', 'glasshouse-winter', ...APART]));
    return [...cache.values()];
  };
  for (const n of soon) atOnce(wear(n, result.models[n]));
  // The ground's photos too, though Outdoors asks for them later: it would be black at first, also in the rooms' reflections.
  surfaces.texture('woods-bed', 'normal', false);
  for (const n of ['grass', 'meadow', 'forest-floor', 'pebbles']) for (const kind of ['color', 'normal'] as const) if ((n !== 'meadow' && n !== 'forest-floor') || kind === 'color') surfaces.texture(n, kind, false);
  for (const kind of ['color', 'normal'] as const) surfaces.texture('bark', kind);
  for (const kind of ['mask', 'normal'] as const) surfaces.texture('ivy', kind, false);
  manager.itemEnd('setup');
  await settled;
  const complain = (): void => { if (missing.length) throw new Error(`这些素材没能加载：${missing.slice(0, 3).join('、')}`); };
  complain();

  const rest = async (): Promise<Rest> => {
    const seen = new Set(surfaces.all); const quiet = new THREE.LoadingManager();
    const photos = surfaces.photos.under(quiet); const coat = (pose: string): Promise<THREE.Texture> => photos.get(`/assets/house/coat-${pose}.webp?${manifest.extras}`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; });
    const fetchLocks = async (): Promise<Locks> => { const [b, map] = await Promise.all([fetch(`/assets/house/cat-locks.binz?${manifest.extras}`).then((r) => { if (!r.ok) throw new Error('这些素材没能加载：cat-locks.binz'); return r.arrayBuffer(); }), photos.get(`/assets/house/cat-hair.webp?${manifest.extras}`, (t) => { t.flipY = false; t.anisotropy = 8; })]); return catLocks(await openFields(b), map); };
    const base = `/assets/scenes/${id}`; const { made } = await readJson(`${base}/manifest.json`);
    const [extras, room, suite, tea, temple, loose, inside, cold, asleep, awake, locks, monk] = await Promise.all([
      fetchModel('extras', quiet), fetchModel('room', quiet), fetchModel('suite', quiet), fetchModel('tea', quiet), fetchModel('temple', quiet), fetchModel('tea-things', quiet), fetchModel('fridge', quiet), loadLight(`/assets/house/fridge.exr?${manifest.fridge}`, quiet), coat('asleep'), coat('awake'), fetchLocks(), fetchMonk(photos),
      loadGlowing('room', quiet), loadLamp('suite', quiet),
      ...LATER.map(async (g) => { scene.bring(g, asLight(await loadLight(`${base}/${g}.exr?${made}`, quiet))); }),
    ]);
    result.coats = { asleep, awake }; result.locks = locks;
    const materials: THREE.MeshStandardMaterial[] = [];
    // Each of these takes a while: not all in one frame.
    materials.push(...await unhurried(wear('room', room)), ...await unhurried(wear('suite', suite)), ...await unhurried(wear('tea', tea)), ...await unhurried(wear('temple', temple)));
    const things = await unhurried(dressExtras(loose, surfaces)); for (const o of Object.values(things)) o.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && !materials.includes(m)) materials.push(m); });
    result.extras = await unhurried(dressExtras(extras, surfaces));
    for (const o of Object.values(result.extras)) o.traverse((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && !materials.includes(m)) materials.push(m); });
    for (const n of IN_HALL) result.extras[n].traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && !result.reflecting.hall.includes(m)) result.reflecting.hall.push(m); });
    const fridge = await unhurried(dressFridge(inside, surfaces, { map: asLight(cold), probe: { texture: blank, min: ROOMS.hall.min, max: ROOMS.hall.max } }, materials, result.reflecting.hall));
    await surfaces.arrived();
    complain();
    const textures = [...surfaces.all].filter((t) => !seen.has(t)); textures.push(asleep, awake, locks.map, cold, monk.skin, monk.relief, monk.eye);
    for (const t of [fire.room, lamps.room?.map, lamps.room?.spill, lamps.suite?.map, ...LATER.map((g) => scene.light[g])]) if (t) textures.push(t);
    return { monk, models: { room, suite, tea, temple }, things, materials, textures, fridge };
  };
  return { assets: result, scene, rest };
}

function atOnce<T>(work: Generator<void, T>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }

/** Does a long piece of work a few milliseconds at a time, between one picture and the next. */
async function unhurried<T>(work: Generator<void, T>): Promise<T> {
  for (;;) {
    await breath();
    for (const t = performance.now(); performance.now() - t < 4;) { const r = work.next(); if (r.done) return r.value; }
  }
}


/** Which of the extras stand in the hall; the others are out of doors. The cat goes where it likes: Household sees to its reflections. */
const IN_HALL = ['kettle', 'cup'];
function* dressExtras(root: THREE.Object3D, surfaces: Surfaces): Generator<void, Record<string, THREE.Object3D>> {
  const all: Record<string, THREE.Object3D> = {};
  for (const node of [...root.children]) {
    node.removeFromParent();
    const cache = new Map<string, THREE.MeshStandardMaterial>(); const indoors = IN_HALL.includes(node.name) || node.name.startsWith('cat');
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // A cat's eyes and whiskers are drawn in ways of their own (src/world/Cat.ts).
      const made = (mesh.material as THREE.Material).name; const family = node.name.startsWith('cat') && (made === 'eye' || made === 'paper') ? null : familyOf(made); const name = family ?? made;
      if (family) tint(mesh.geometry, made);
      let m = cache.get(name);
      if (!m) { cache.set(name, m = surfaces.make(name, undefined, indoors ? 'indoors' : undefined)); if (IN_HALL.includes(node.name)) { m.userData.room = 'hall'; } }
      mesh.material = m; mesh.castShadow = mesh.receiveShadow = true;
    });
    all[node.name] = node;
    yield;
  }
  return all;
}

/** Gives the insides of the fridge their materials: a set of its own for each of its two rooms, whose lamps come on by themselves. */
function* dressFridge(root: THREE.Object3D, surfaces: Surfaces, light: BakedLight, materials: THREE.MeshStandardMaterial[], reflecting: THREE.MeshStandardMaterial[]): Generator<void, Record<string, THREE.Object3D>> {
  const caches: Record<string, Map<string, THREE.MeshStandardMaterial>> = {}; const nodes = [...root.children];
  for (const node of nodes) {
    const cache = caches[node.name.split('-')[0]] ??= new Map<string, THREE.MeshStandardMaterial>();
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const made = (mesh.material as THREE.Material).name; const family = familyOf(made); const name = family ?? made;
      if (family) tint(mesh.geometry, made);
      let m = cache.get(name);
      if (!m) { cache.set(name, m = surfaces.make(name, light)); m.userData.room = 'hall'; materials.push(m); reflecting.push(m); }
      mesh.material = m; mesh.receiveShadow = name !== 'glass';
      if (name === 'glass') mesh.renderOrder = 5;
    });
    yield;
  }
  yield* merging(root, new Set(nodes.map((n) => n.name)));
  return Object.fromEntries([...root.children].map((n) => { n.removeFromParent(); return [n.name, n]; }));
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
  readonly rooms = {} as Partial<Record<Mirrored, THREE.Texture>>;
  private readonly kept = new Map<Mirrored | 'deck', THREE.WebGLRenderTarget>();
  /** Rooms waiting for a new picture, and the one being taken: how many of its six sides are done. */
  private readonly waiting = new Set<Mirrored>();
  private taking: { id: Mirrored; side: number; target: THREE.WebGLCubeRenderTarget; cube: THREE.CubeCamera } | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly assets: Assets) {}

  /** Asks for new pictures of these rooms, to be taken a side at a time so that no single frame has to wait for them. */
  queue(ids: Mirrored[]): void { for (const id of ids) this.waiting.add(id); }

  /** What wears a room's picture all the time. */
  private showing(id: Mirrored): THREE.MeshStandardMaterial[] { return this.assets.reflecting[id]; }

  /** Rooms whose picture is still to come. */
  get overdue(): Mirrored[] { return [...this.waiting, ...(this.taking ? [this.taking.id] : [])]; }

  /** Takes one more side, if any room is waiting. */
  step(): void {
    const { renderer, waiting } = this;
    if (!this.taking) {
      const [id] = waiting;
      if (!id) return;
      waiting.delete(id);
      const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
      const cube = new THREE.CubeCamera(0.05, 900, target);
      cube.position.copy(MIRRORED[id].from);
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
    if (id === 'landing') LANDING.map.value = made.texture;
    // The same kind of picture as before: no surface needs another program for it.
    for (const m of this.showing(id)) m.envMap = made.texture;
    old?.dispose();
    pmrem.dispose();
    target.dispose();
    this.taking = null;
  }

  /** Takes the pictures out of the surfaces, so that no room is photographed with one already in it. Doors have no baked light: the sky stands in for it. Gives the deck's boards. */
  bare(ids: Mirrored[], deck: boolean): THREE.MeshStandardMaterial[] {
    const { assets } = this; const planks = assets.lit.outside.filter((m) => m.name === 'deck');
    for (const id of ids) for (const m of this.showing(id)) { m.envMap = m.lightMap ? assets.blank : null; m.needsUpdate = true; }
    if (deck) for (const m of planks) { m.envMap = null; m.needsUpdate = true; }
    return planks;
  }

  /** Photographs rooms at once from their middle and hands each picture to the surfaces in it; `deck` also does the deck. */
  take(ids: Mirrored[], deck: boolean): void {
    const { renderer } = this;
    for (const id of ids) this.waiting.delete(id);
    this.taking?.target.dispose();
    this.taking = null;
    const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const cube = new THREE.CubeCamera(0.05, 900, target);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    const planks = this.bare(ids, deck);
    const take = (id: Mirrored | 'deck', at: THREE.Vector3): THREE.Texture => {
      cube.position.copy(at);
      withTwins(this.scene, () => cube.update(renderer, this.scene));
      const made = pmrem.fromCubemap(target.texture);
      this.kept.get(id)?.dispose();
      this.kept.set(id, made);
      return made.texture;
    };
    if (ids.includes('landing')) LANDING.on.value = 0;
    for (const id of ids) this.rooms[id] = take(id, MIRRORED[id].from);
    if (ids.includes('landing')) { LANDING.map.value = this.rooms.landing!; LANDING.on.value = 1; }
    const front = deck ? take('deck', DECK.at) : null;
    for (const id of ids) for (const m of this.showing(id)) { m.envMap = this.rooms[id]!; m.needsUpdate = true; }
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
