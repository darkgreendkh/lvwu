import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { OutdoorAssets } from '../outdoors/Outdoors';
import { Surfaces, type BakedLight } from './surfaces';

const GROUPS = ['shell', 'room', 'outside'] as const;
type Group = (typeof GROUPS)[number];
const ROOM = { min: new THREE.Vector3(-5.75, 0.3, -3.75), max: new THREE.Vector3(5.75, 3.02, 3.75) };

export interface Assets {
  surfaces: Surfaces;
  sky: THREE.DataTexture;
  models: Record<Group | 'glass' | 'doors', THREE.Group>;
  lights: Record<Group, BakedLight>;
  outdoors: OutdoorAssets;
}

/** Downloads everything the finished rooms need. Rejects with a readable reason when something is missing. */
export async function loadAssets(renderer: THREE.WebGLRenderer, onProgress: (done: number, total: number) => void): Promise<Assets> {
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
  const names = [...GROUPS, 'glass', 'doors'] as const;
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
  const lights = {} as Assets['lights'];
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
    lights[g] = { map };
  });

  const surfaces = new Surfaces(manager, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const target = new THREE.WebGLCubeRenderTarget(16);
  for (const g of ['shell', 'room'] as const) lights[g].probe = { texture: target.texture, ...ROOM };
  const result: Assets = { surfaces, sky, lights, outdoors: { plants: plants.scene, groundLight, groundSun, tex: { cardsColor, cardsNormal, farColor, farNormal } }, models: Object.fromEntries(names.map((n, i) => [n, models[i].scene])) as unknown as Assets['models'] };
  for (const n of names) {
    const cache = new Map<string, THREE.MeshStandardMaterial>();
    result.models[n].traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      // Items the player can use light up on their own: one set of materials per item.
      const item = n === 'room' || n === 'doors' ? topName(mesh, result.models[n]) : '';
      const key = `${item}/${name}`;
      if (!cache.has(key)) cache.set(key, surfaces.make(name, lights[n as Group]));
      const m = cache.get(key)!;
      mesh.material = m;
      const clear = name === 'glass';
      mesh.castShadow = !clear && name !== 'curtain';
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 5;
    });
  }
  manager.itemEnd('setup');
  await settled;
  if (missing.length) throw new Error(`这些素材没能加载：${missing.slice(0, 3).join('、')}`);
  return result;
}

function topName(o: THREE.Object3D, root: THREE.Object3D): string {
  let node = o;
  while (node.parent && node.parent !== root) node = node.parent;
  return node.name;
}

/** Photographs the finished room from its middle and hands the picture to every surface in it as reflections. */
export function captureRoom(renderer: THREE.WebGLRenderer, scene: THREE.Scene, assets: Assets): THREE.Texture {
  const target = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.05, 900, target);
  cube.position.copy(ROOM.min).add(ROOM.max).multiplyScalar(0.5);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  cube.update(renderer, scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromCubemap(target.texture).texture;
  pmrem.dispose();
  target.dispose();
  renderer.toneMapping = tone;
  for (const n of ['shell', 'room', 'doors'] as const) {
    assets.models[n].traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial && (n !== 'doors' || m.name !== 'glass')) { m.envMap = texture; m.needsUpdate = true; }
    });
  }
  return texture;
}
