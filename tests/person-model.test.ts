// @ts-expect-error Node's types are not installed; only the tests read files.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import skeleton from '../layout/person.json';
import { openModel } from '../src/render/unpack';
import { hemOf } from '../src/person/Person';
import { BufferAttribute, BufferGeometry } from 'three';

const DIR = 'public/assets/person'; const WHO = ['woman', 'man'] as const; const WEAR = ['warm', 'mild', 'cold'] as const;
interface Gltf { nodes: { name: string; mesh: number }[]; meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[]; accessors: { componentType: number; bufferView: number; count: number }[]; bufferViews: { byteOffset: number; byteLength: number; byteStride?: number }[] }
interface Piece { at: Float32Array; joints: Uint8Array; weights: Uint8Array; index: ArrayLike<number> }

/** name -> its corners, what they hang on, and its triangles. */
async function read(file: string): Promise<Map<string, Piece>> {
  const b = readFileSync(`${DIR}/${file}.glbz`); const raw = await openModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); const head = new DataView(raw); const text = head.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 20, text))) as Gltf; const body = 28 + text; const out = new Map<string, Piece>();
  const cut = (i: number): ArrayBuffer => { const v = g.bufferViews[g.accessors[i].bufferView]; return raw.slice(body + v.byteOffset, body + v.byteOffset + v.byteLength); };
  for (const n of g.nodes) { const p = g.meshes[n.mesh].primitives[0]; out.set(n.name, { at: new Float32Array(cut(p.attributes.POSITION)), joints: new Uint8Array(cut(p.attributes._JOINTS)), weights: new Uint8Array(cut(p.attributes._WEIGHTS)), index: g.accessors[p.indices].componentType === 5123 ? new Uint16Array(cut(p.indices)) : new Uint32Array(cut(p.indices)) }); }
  return out;
}
const spots = function* (p: Piece): Generator<[number, number, number]> { for (let i = 0; i < p.at.length; i += 3) yield [p.at[i], p.at[i + 1], p.at[i + 2]]; };

describe.skipIf(!existsSync(`${DIR}/woman.glbz`))('the two people', () => {
  const { joints, parent, people } = skeleton; const J = (n: string): number => { const i = joints.indexOf(n); expect(i, n).toBeGreaterThanOrEqual(0); return i; };

  it('wear tops that hang below the waist, with a hem that is level all round', async () => {
    for (const who of WHO) for (const wear of WEAR) {
      const m = await read(`${who}-${wear}`); const tops = ['top', 'rib'].filter((n) => m.has(n)).map((n) => new BufferGeometry().setAttribute('position', new BufferAttribute(m.get(n)!.at, 3))); const hem = hemOf(tops); expect(hem, `${who} ${wear}`).toBeGreaterThan(0.66); expect(hem, `${who} ${wear}`).toBeLessThan(0.86);
      // The lowest spot of every eighth of the way round.
      const low = new Array<number>(8).fill(9); for (const n of ['top', 'rib']) for (const [x, y, z] of m.has(n) ? spots(m.get(n)!) : []) if (Math.abs(x) < 0.22 && y < 1.2) { const k = Math.floor((Math.atan2(z, x) / Math.PI + 1) * 4) % 8; low[k] = Math.min(low[k], y); } for (const y of low) expect(y - hem, `${who} ${wear}`).toBeLessThan(0.03);
    }
  });

  it('see from 1.5 m and stand on the floor', async () => {
    for (const who of WHO) {
      expect(people[who].at[J('eyeL')][1], who).toBeCloseTo(1.5, 2); expect(people[who].at[J('eyeR')][1], who).toBeCloseTo(1.5, 2);
      const skin = (await read(who)).get('skin')!; let top = 0; for (const [, y] of spots(skin)) top = Math.max(top, y); expect(top, who).toBeGreaterThan(1.6); expect(top, who).toBeLessThan(1.66);
      for (const wear of WEAR) { let low = 9; for (const p of (await read(`${who}-${wear}`)).values()) for (const [, y] of spots(p)) low = Math.min(low, y); expect(Math.abs(low), `${who} ${wear}`).toBeLessThan(0.003); }
    }
  });

  it('carry no skin where clothes cover them', async () => {
    for (const who of WHO) for (const [name, p] of await read(who)) if (name === 'skin' || name === 'feet') for (const [x, y] of spots(p)) if (y > 0.4 && y < 1.235 && Math.abs(x) < 0.2) throw new Error(`${who}: ${name} at ${x.toFixed(2)}, ${y.toFixed(2)}`);
  });

  it('hang every corner on joints there are, in full', async () => {
    for (const who of WHO) for (const file of [who, ...WEAR.map((w) => `${who}-${w}`)]) for (const [name, p] of await read(file)) {
      expect(p.weights.length, `${file} ${name}`).toBe(p.at.length / 3 * 4); let worst = 0; let far = 0;
      for (let i = 0; i < p.weights.length; i += 4) worst = Math.max(worst, Math.abs(p.weights[i] + p.weights[i + 1] + p.weights[i + 2] + p.weights[i + 3] - 255));
      for (const j of p.joints) far = Math.max(far, j);
      expect(worst, `${file} ${name}`).toBeLessThanOrEqual(2); expect(far).toBeLessThan(joints.length);
    }
  });

  it('are the same on both sides', () => {
    for (const who of WHO) joints.forEach((n, i) => { if (!n.endsWith('L')) return; const a = people[who].at[i]; const b = people[who].at[J(`${n.slice(0, -1)}R`)]; expect(Math.hypot(a[0] + b[0], a[1] - b[1], a[2] - b[2]), `${who} ${n}`).toBeLessThan(0.002); });
    parent.forEach((p, i) => expect(p).toBeLessThan(i));
  });

  it('wear a top that covers the waist of the trousers with room to bend', async () => {
    for (const who of WHO) for (const wear of WEAR) {
      const o = await read(`${who}-${wear}`); let hem = 9; for (const n of ['top', 'rib']) if (o.has(n)) for (const [x, y] of spots(o.get(n)!)) if (Math.abs(x) < 0.1) hem = Math.min(hem, y);
      let waist = 0; for (const [, y] of spots(o.get('trousers')!)) waist = Math.max(waist, y); expect(waist - hem, `${who} ${wear}`).toBeGreaterThan(0.06);
    }
  });

  it('stay light: 70 000 triangles and 8 MB with the clothes of the season', async () => {
    const size = (f: string): number => statSync(`${DIR}/${f}`).size as number; const all = readdirSync(DIR) as string[];
    for (const who of WHO) for (const wear of WEAR) {
      let n = 0; for (const f of [who, `${who}-${wear}`]) for (const [name, p] of await read(f)) if (!(name === 'arms' && wear !== 'warm') && name !== 'feet') n += p.index.length / 3; expect(n, `${who} ${wear}`).toBeLessThan(70000);
      const mine = all.filter((f) => f.startsWith(`${who}.`) || f.startsWith(`${who}-${wear}.`) || f.startsWith(`${who}-skin`) || f.startsWith(`${who}-hair`) || (f.endsWith('.webp') && !WHO.some((w) => f.startsWith(`${w}-`))));
      expect(mine.reduce((s, f) => s + size(f), 0), `${who} ${wear}`).toBeLessThan(8 * 2 ** 20);
    }
  });
});
