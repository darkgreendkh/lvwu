import * as THREE from 'three';

/** three keeps one program at a time for a material and works out anew which one it needs whenever the same material is drawn onto the canvas and then into a picture
 *  (other colours, other lamps): for the lake's mirror that was twice a frame for everything in sight, and cost more than the drawing. So pictures are drawn with a twin
 *  of each material: a flat copy with a number of its own. (An object that reads through to the original would be simpler, but browsers read those slowly.) */
const twins = new WeakMap<THREE.Material, THREE.Material>();

type Bag = Record<string, unknown>;
/** What this project changes on a material after it was first drawn. Colours and uniforms are shared objects and need no copying. */
const CHANGES = ['version', 'envMap', 'envMapIntensity', 'lightMap', 'lightMapIntensity', 'map', 'normalMap', '_alphaTest', 'opacity', 'transparent', 'side', 'visible', 'emissiveIntensity', 'depthWrite'];

export function twinOf(m: THREE.Material): THREE.Material {
  let t = twins.get(m);
  if (!t) {
    const own = new (m.constructor as new () => THREE.Material)();
    t = Object.assign(own, m, { uuid: own.uuid, _listeners: undefined }) as THREE.Material;
    const twin = t;
    m.addEventListener('dispose', () => { twin.dispose(); twins.delete(m); });
    twins.set(m, t);
  }
  const from = m as unknown as Bag; const to = t as unknown as Bag;
  for (const k of CHANGES) if (to[k] !== from[k]) to[k] = from[k];
  return t;
}

/** Gets every program ready that the scene will want, on the canvas and in pictures, without holding up the page: a first look round a corner would otherwise wait for it. `into`: the scene these things are about to join. */
export async function compileAll(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, into?: THREE.Scene): Promise<void> {
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const canvas = renderer.compileAsync(scene, camera, into);
  let mirrored: Promise<unknown> = Promise.resolve();
  const worn: [THREE.Mesh, THREE.Material][] = [];
  scene.traverse((o) => { const m = (o as THREE.Mesh).material; if (m && !Array.isArray(m)) { worn.push([o as THREE.Mesh, m]); (o as THREE.Mesh).material = twinOf(m); } });
  renderer.setRenderTarget(picture);
  try { mirrored = renderer.compileAsync(scene, camera, into); } finally { renderer.setRenderTarget(null); for (const [o, m] of worn) o.material = m; }
  await Promise.all([canvas, mirrored]);
  picture.dispose();
}

/** Runs `draw` while everything in sight under `root` wears its twin material. */
export function withTwins(root: THREE.Object3D, draw: () => void): void {
  const worn: [THREE.Mesh, THREE.Material][] = [];
  root.traverseVisible((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m || Array.isArray(m)) return;
    worn.push([o as THREE.Mesh, m]);
    (o as THREE.Mesh).material = twinOf(m);
  });
  try { draw(); } finally { for (const [o, m] of worn) o.material = m; }
}
