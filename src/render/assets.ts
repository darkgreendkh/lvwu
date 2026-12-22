import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { OutdoorAssets } from '../outdoors/Outdoors';
import { ROOMS, type RoomId } from '../world/rooms';
import { mergeStatic } from './merge';
import { Surfaces, type BakedLight, type LeafLight } from './surfaces';

/** Model files with baked light, and those without: glass, doors, and the terrace plants under the open sky. */
const GROUPS = ['shell', 'room', 'outside', 'upper', 'suite', 'terrace'] as const;
const PLAIN = ['glass', 'doors', 'green'] as const;
type Group = (typeof GROUPS)[number];
export type ModelName = Group | (typeof PLAIN)[number];
/** Light on the two outside doors, indoors and out, matched by eye to the baked walls beside them. */
const LEAF: Record<string, LeafLight> = {
  entry: { z: -3.87, out: -1, inner: [0, 0, 0], outer: [0.34, 0.38, 0.44] },
  terrace: { z: 0.56, out: 1, inner: [0.2, 0.18, 0.15], outer: [0.7, 0.8, 0.95] },
};
/** Which room's reflections a door shows. */
const DOOR_ROOM: Record<string, RoomId> = { bedroom: 'bed', bath: 'bath', study: 'study', terrace: 'landing' };

export interface Assets {
  surfaces: Surfaces;
  sky: THREE.DataTexture;
  models: Record<ModelName, THREE.Group>;
  /** Materials that reflect a room, to be given its picture by captureRooms. */
  reflecting: Record<RoomId, THREE.MeshStandardMaterial[]>;
  outdoors: OutdoorAssets;
}

/** Downloads everything the finished rooms need. Rejects with a readable reason when something is missing.
 *  `apart`: items that stay objects of their own because the player can use them. */
export async function loadAssets(renderer: THREE.WebGLRenderer, apart: ReadonlySet<string>, onProgress: (done: number, total: number) => void): Promise<Assets> {
  const manager = new THREE.LoadingManager();
  const missing: string[] = [];
  manager.onProgress = (_u, done, total) => onProgress(done, total);
  manager.onError = (url) => { missing.push(url); };
  const settled = new Promise<void>((resolve) => { manager.onLoad = resolve; });
  // Held open until the materials have asked for their photos too.
  manager.itemStart('setup');

  const manifestReply = await fetch('/assets/house/manifest.json');
  if (!manifestReply.ok || !(manifestReply.headers.get('content-type') ?? '').includes('json')) throw new Error('缺少 public/assets/house，请先运行 npm run assets');
  const manifest = await manifestReply.json() as Record<string, number>;
  const gltf = new GLTFLoader(manager);
  const exr = new EXRLoader(manager);
  const names = [...GROUPS, ...PLAIN] as const;
  const textures = new THREE.TextureLoader(manager);
  const picture = async (url: string, color: boolean): Promise<THREE.Texture> => {
    const t = await textures.loadAsync(url);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const [plants, groundLight, groundSun, farColor, farNormal, cardsColor, cardsNormal, sky, models, maps] = await Promise.all([
    gltf.loadAsync('/assets/plants/plants.glb'), exr.loadAsync(`/assets/house/ground.exr?${manifest.ground}`), picture(`/assets/house/ground_sun.png?${manifest.ground}`, false),
    picture('/assets/plants/far_color.webp', true), picture('/assets/plants/far_normal.webp', false), picture('/assets/plants/cards_color.webp', true), picture('/assets/plants/cards_normal.webp', false),
    new HDRLoader(manager).loadAsync('/assets/sky/sky.hdr'),
    Promise.all(names.map((n) => gltf.loadAsync(`/assets/house/${n}.glb?${manifest[n] ?? 0}`))),
    Promise.all(GROUPS.map((n) => exr.loadAsync(`/assets/house/${n}.exr?${manifest[n]}`))),
  ]);
  sky.mapping = THREE.EquirectangularReflectionMapping;

  groundLight.minFilter = groundLight.magFilter = THREE.LinearFilter;
  groundLight.generateMipmaps = false;
  // The models' texture coordinates run top-down.
  for (const t of [cardsColor, cardsNormal]) { t.repeat.y = -1; t.offset.y = 1; }
  const lights = {} as Record<Group, THREE.Texture>;
  GROUPS.forEach((g, i) => {
    // Models and light must come from the same bake, or the light lands on the wrong surfaces.
    models[i].scene.traverse((o) => {
      const b = o.userData.build as number | undefined;
      if (b !== undefined && b !== manifest[g]) throw new Error(`${g} 的模型和光照不是同一次生成的，请重新运行 npm run assets`);
    });
    const map = maps[i];
    // EXR rows run bottom-up, glTF texture coordinates top-down.
    map.repeat.y = -1;
    map.offset.y = 1;
    map.channel = 1;
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    lights[g] = map;
  });

  const surfaces = new Surfaces(manager, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const blank = new THREE.WebGLCubeRenderTarget(16).texture;
  const result: Assets = {
    surfaces, sky, outdoors: { plants: plants.scene, groundLight, groundSun, tex: { cardsColor, cardsNormal, farColor, farNormal } },
    models: Object.fromEntries(names.map((n, i) => [n, models[i].scene])) as unknown as Assets['models'],
    reflecting: { hall: [], bed: [], bath: [], study: [], landing: [] },
  };
  for (const n of names) {
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    const root = result.models[n];
    const baked = (GROUPS as readonly string[]).includes(n) ? lights[n as Group] : null;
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
        const light: BakedLight | undefined = baked ? { map: baked, probe: room ? { texture: blank, min: ROOMS[room].min, max: ROOMS[room].max } : undefined } : undefined;
        cache.set(key, m = surfaces.make(name, light, n === 'doors' ? LEAF[top.name] ?? 'indoors' : undefined));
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
  manager.itemEnd('setup');
  await settled;
  if (missing.length) throw new Error(`这些素材没能加载：${missing.slice(0, 3).join('、')}`);
  return result;
}

function topNode(o: THREE.Object3D, root: THREE.Object3D): THREE.Object3D {
  let node = o;
  while (node.parent && node.parent !== root) node = node.parent;
  return node;
}

/** Photographs every finished room from its middle and hands the picture to the surfaces in it as reflections. */
export function captureRooms(renderer: THREE.WebGLRenderer, scene: THREE.Scene, assets: Assets): Record<RoomId, THREE.Texture> {
  const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.05, 900, target);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const out = {} as Record<RoomId, THREE.Texture>;
  for (const r of Object.values(ROOMS)) {
    cube.position.copy(r.min).add(r.max).multiplyScalar(0.5);
    cube.update(renderer, scene);
    out[r.id] = pmrem.fromCubemap(target.texture).texture;
  }
  // Only now, so no room is photographed with another one already in its surfaces.
  for (const id of Object.keys(out) as RoomId[]) for (const m of assets.reflecting[id]) { m.envMap = out[id]; m.needsUpdate = true; }
  pmrem.dispose();
  target.dispose();
  renderer.toneMapping = tone;
  return out;
}
