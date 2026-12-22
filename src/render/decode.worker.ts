import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

export interface Job { id: number; url: string }
export type Reply = { id: number; error: string } | { id: number; data: Uint16Array<ArrayBuffer>; width: number; height: number; format: number; type: number };

const port = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(r: Reply, move?: Transferable[]): void };
port.onmessage = async ({ data: { id, url } }) => {
  try {
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    const file = await reply.arrayBuffer();
    const p = (url.includes('.hdr') ? new HDRLoader().parse(file) : new EXRLoader().parse(file)) as unknown as { data: Uint16Array<ArrayBuffer>; width: number; height: number; format?: number; type: number };
    // 1023: RGBAFormat, what the HDR reader leaves unsaid.
    port.postMessage({ id, data: p.data, width: p.width, height: p.height, format: p.format ?? 1023, type: p.type }, [p.data.buffer]);
  } catch (err) {
    port.postMessage({ id, error: String(err) });
  }
};
