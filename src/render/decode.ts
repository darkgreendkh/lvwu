import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Job, Reply } from './decode.worker';

/** Light maps and skies take half a second each to unpack: several at a time, off the main thread. */
const WORKERS = 4;
type Done = Exclude<Reply, { error: string }>;
type Picture = Extract<Reply, { width: number }>;
interface Worker_ { worker: Worker; busy: number }
const pool: Worker_[] = [];
const waiting = new Map<number, { resolve: (r: Done) => void; reject: (e: Error) => void }>();
let last = 0;

function next(): Worker_ {
  if (pool.length < WORKERS) {
    const w: Worker_ = { worker: new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
    w.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      w.busy--;
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) job?.reject(new Error(data.error)); else job?.resolve(data);
    };
    // The worker itself did not start: nothing it was given will come back.
    w.worker.onerror = () => { for (const job of waiting.values()) job.reject(new Error('解码线程没能启动')); waiting.clear(); };
    pool.push(w);
    return w;
  }
  return pool.reduce((a, b) => (b.busy < a.busy ? b : a));
}

async function decode<T, D extends Done>(url: string, manager: THREE.LoadingManager | undefined, use: (d: D) => T | Promise<T>): Promise<T> {
  manager?.itemStart(url);
  try {
    const id = ++last;
    return await use(await new Promise<Done>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      const w = next();
      w.busy++;
      w.worker.postMessage({ id, url } satisfies Job);
    }) as D);
  } catch (err) {
    manager?.itemError(url);
    throw err;
  } finally {
    manager?.itemEnd(url);
  }
}

/** A packed model (.glbz, scripts/pack.py). */
export function loadModel(url: string, manager?: THREE.LoadingManager): Promise<THREE.Group> {
  return decode(url, manager, async ({ file }: Extract<Reply, { file: ArrayBuffer }>) => (await new GLTFLoader().parseAsync(file, '')).scene);
}

/** An .exr or .hdrz picture as a half-float texture, set up as three's own loaders do. */
export function loadLight(url: string, manager?: THREE.LoadingManager): Promise<THREE.DataTexture> {
  return decode(url, manager, (p: Picture) => {
    const t = new THREE.DataTexture(p.data, p.width, p.height, p.format as THREE.PixelFormat, p.type as THREE.TextureDataType);
    t.colorSpace = THREE.LinearSRGBColorSpace;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.flipY = url.includes('.hdrz');
    t.needsUpdate = true;
    return t;
  });
}
