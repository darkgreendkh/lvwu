import { DataUtils } from 'three';

/** Takes apart what scripts/pack.py has packed. Runs in the decoding threads and in the tests. */
export async function inflate(packed: ArrayBuffer): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

interface Doc { bufferViews: { byteOffset?: number; byteLength: number }[]; buffers: { byteLength: number }[] }

/** `bytes` of `raw` from `at` on, columns of steps side by side, back into rows `stride` bytes long of numbers `width` bytes wide. */
function fromColumns(raw: Uint8Array, at: number, bytes: number, stride: number, width: number, out: Uint8Array, to: number): void {
  const rows = bytes / stride; const columns = stride / width; const n = rows * columns;
  for (let c = 0; c < columns; c++) {
    let last = 0;
    for (let r = 0; r < rows; r++) {
      const k = at + c * rows + r; let z = 0;
      for (let b = 0; b < width; b++) z |= raw[k + b * n] << (8 * b);
      // Back from steps, small ones of either sign near zero.
      last = (last + ((z >>> 1) ^ -(z & 1))) | 0;
      const p = to + r * stride + c * width;
      for (let b = 0; b < width; b++) out[p + b] = last >> (8 * b);
    }
  }
}

/** A packed model as the plain .glb file it was. */
export async function openModel(packed: ArrayBuffer): Promise<ArrayBuffer> {
  const raw = await inflate(packed); const head = new DataView(raw.buffer);
  if (head.getUint32(0, true) !== 0x314d564c) throw new Error('不是打包过的模型');
  const long = head.getUint32(4, true);
  const { doc, how } = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + long))) as { doc: Doc; how: [width: number, stride: number][] };
  const text = new TextEncoder().encode(JSON.stringify(doc)); const json = (text.length + 3) & ~3; const bin = doc.buffers[0].byteLength;
  const out = new Uint8Array(28 + json + bin).fill(0x20, 20, 20 + json); const v = new DataView(out.buffer);
  [0x46546c67, 2, out.length, json, 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true));
  out.set(text, 20); v.setUint32(20 + json, bin, true); v.setUint32(24 + json, 0x4e4942, true);
  let at = 8 + long;
  doc.bufferViews.forEach(({ byteOffset = 0, byteLength }, i) => { fromColumns(raw, at, byteLength, how[i][1], how[i][0], out, 28 + json + byteOffset); at += byteLength; });
  return out.buffer;
}

/** A packed file of plain numbers (.binz) as it was. */
export async function openFields(packed: ArrayBuffer): Promise<ArrayBuffer> {
  const raw = await inflate(packed); const head = new DataView(raw.buffer);
  if (head.getUint32(0, true) !== 0x3146564c) throw new Error('不是打包过的数据');
  const long = head.getUint32(4, true); const how = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + long))) as [bytes: number, stride: number, width: number][];
  const out = new Uint8Array(raw.length - 8 - long); let at = 0;
  for (const [bytes, stride, width] of how) { fromColumns(raw, 8 + long + at, bytes, stride, width, out, at); at += bytes; }
  return out.buffer;
}

export interface Sky { data: Uint16Array<ArrayBuffer>; width: number; height: number }

/** A packed sky as half-float RGBA, as three's own reader would give it. */
export async function openSky(packed: ArrayBuffer): Promise<Sky> {
  const raw = await inflate(packed); const head = new DataView(raw.buffer);
  if (head.getUint32(0, true) !== 0x3153564c) throw new Error('不是打包过的天空');
  const width = head.getUint32(4, true); const height = head.getUint32(8, true); const n = width * height;
  const d = raw.subarray(12);
  for (let i = 0; i < n; i++) { d[i] += d[n + i]; d[2 * n + i] += d[n + i]; }
  for (let k = 0; k < 4; k++) {
    const start = k * n;
    for (let y = 0; y < height; y++) {
      let i = start + y * width;
      if (y === 0) { for (let x = 1; x < width; x++) d[i + x] += d[i + x - 1]; continue; }
      d[i] += d[i - width];
      let a = d[i++]; let c = d[i - 1 - width];
      for (let x = 1; x < width; x++, i++) {
        const b = d[i - width]; let pa = b - c; let pb = a - c; let pc = pa + pb;
        if (pa < 0) pa = -pa; if (pb < 0) pb = -pb; if (pc < 0) pc = -pc;
        d[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        a = d[i]; c = b;
      }
    }
  }
  // 256 mantissas by 256 exponents: every number there can be.
  const half = new Uint16Array(65536);
  for (let e = 0; e < 256; e++) { const scale = 2 ** (e - 128) / 255; for (let m = 0; m < 256; m++) half[(e << 8) | m] = DataUtils.toHalfFloat(Math.min(m * scale, 65504)); }
  const data = new Uint16Array(n * 4);
  for (let i = 0, o = 0; i < n; i++, o += 4) { const e = d[3 * n + i] << 8; data[o] = half[e | d[i]]; data[o + 1] = half[e | d[n + i]]; data[o + 2] = half[e | d[2 * n + i]]; data[o + 3] = 15360; }
  return { data, width, height };
}
