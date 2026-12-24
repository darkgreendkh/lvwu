import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { openModel, openSky } from './unpack';

export interface Job { id: number; url: string }
/** A picture, or a model as a plain .glb. */
export type Reply = { id: number; error: string } | { id: number; file: ArrayBuffer } | { id: number; data: Uint16Array<ArrayBuffer>; width: number; height: number; format: number; type: number };

/** HalfFloatType. */
const HALF = 1016;
const port = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(r: Reply, move?: Transferable[]): void };
port.onmessage = async ({ data: { id, url } }) => {
  try {
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    const file = await reply.arrayBuffer();
    if (url.includes('.glbz')) { const glb = await openModel(file); port.postMessage({ id, file: glb }, [glb]); return; }
    const p = (url.includes('.hdrz') ? { ...await openSky(file), type: HALF } : new EXRLoader().parse(file)) as unknown as { data: Uint16Array<ArrayBuffer>; width: number; height: number; format?: number; type: number };
    // 1023: RGBAFormat, what a sky leaves unsaid.
    port.postMessage({ id, data: p.data, width: p.width, height: p.height, format: p.format ?? 1023, type: p.type }, [p.data.buffer]);
  } catch (err) {
    port.postMessage({ id, error: String(err) });
  }
};
