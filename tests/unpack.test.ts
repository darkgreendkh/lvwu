import { DataUtils } from 'three';
import { describe, expect, it } from 'vitest';
import { openModel, openSky } from '../src/render/unpack';

const deflate = async (parts: Uint8Array<ArrayBuffer>[]): Promise<ArrayBuffer> => new Response(new Blob(parts).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
const head = (word: string, ...numbers: number[]): Uint8Array<ArrayBuffer> => { const b = new Uint8Array(4 + numbers.length * 4); b.set(new TextEncoder().encode(word)); numbers.forEach((n, i) => new DataView(b.buffer).setUint32(4 + i * 4, n, true)); return b; };

// The other half is scripts/pack.py; what it packs is opened in tests/models.test.ts.
describe('packed files', () => {
  it('give back a model byte for byte', async () => {
    // Two rows of three 16-bit numbers, going up, down and round the end.
    const rows = [[1, 700, 65535], [5, 650, 2]]; const steps: number[] = [];
    for (let c = 0; c < 3; c++) { let last = 0; for (const r of rows) { const d = ((r[c] - last) << 16) >> 16; steps.push(((d << 1) ^ (d >> 15)) & 0xffff); last = r[c]; } }
    const doc = { bufferViews: [{ byteLength: 12 }], buffers: [{ byteLength: 12 }], note: '木屋' };
    const text = new TextEncoder().encode(JSON.stringify({ doc, how: [[2, 6]] }));
    const glb = await openModel(await deflate([head('LVM1', text.length), text, Uint8Array.from(steps.map((s) => s & 255)), Uint8Array.from(steps.map((s) => s >> 8))]));
    const v = new DataView(glb); const long = v.getUint32(12, true);
    expect(v.getUint32(0, true)).toBe(0x46546c67); expect(v.getUint32(8, true)).toBe(glb.byteLength); expect(long % 4).toBe(0);
    expect(JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, long)))).toEqual(doc);
    expect([...new Uint16Array(glb.slice(28 + long))]).toEqual(rows.flat());
  });

  it('give back a sky', async () => {
    const w = 5; const h = 4; const pixels = Array.from({ length: w * h }, (_, i) => [(i * 37) % 256, (i * i * 11) % 256, 255 - i * 9, 126 + (i % 5)]);
    const at = (x: number, y: number, k: number): number => (x < 0 || y < 0 ? 0 : pixels[y * w + x][k]);
    const off = Array.from({ length: 4 }, (_, k) => pixels.map((p, i) => { const x = i % w; const y = Math.floor(i / w); const a = at(x - 1, y, k); const b = at(x, y - 1, k); const c = at(x - 1, y - 1, k); const [pa, pb, pc] = [a, b, c].map((v) => Math.abs(a + b - c - v)); return (p[k] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; }));
    const planes = [off[0].map((v, i) => v - off[1][i]), off[1], off[2].map((v, i) => v - off[1][i]), off[3]].map((p) => Uint8Array.from(p));
    const sky = await openSky(await deflate([head('LVS1', w, h), ...planes]));
    expect([sky.width, sky.height]).toEqual([w, h]);
    pixels.forEach(([r, , , e], i) => { expect(sky.data[i * 4]).toBe(DataUtils.toHalfFloat((r * 2 ** (e - 128)) / 255)); expect(sky.data[i * 4 + 3]).toBe(15360); });
  });

  it('are recognised', async () => {
    await expect(openModel(await deflate([head('????', 0)]))).rejects.toThrow();
    await expect(openSky(await deflate([head('LVM1', 0, 0)]))).rejects.toThrow();
  });
});
