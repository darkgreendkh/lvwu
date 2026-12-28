// @ts-expect-error Node's types are not installed; only this test reads files.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GLASSHOUSE, POSTS, glassAt, underGlass } from '../src/layout/glasshouse';
import { OUTER, SWITCHES, expandHouse, rotate } from '../src/layout/house';
import { PORCH } from '../src/layout/porch';
import { openModel } from '../src/render/unpack';
import { SCENES, lamplit } from '../src/scenes';

const DIR = 'public/assets/house';
interface Node { name: string; mesh?: number; translation?: number[]; extras?: { build?: number } }
interface Gltf { nodes: Node[]; meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[]; accessors: { min?: number[]; max?: number[]; componentType: number; bufferView: number; byteOffset?: number; count: number }[]; bufferViews: { byteOffset?: number }[] }

/** Every model as a plain .glb. */
const files = new Map<string, DataView>();
for (const f of existsSync(DIR) ? readdirSync(DIR) as string[] : []) if (f.endsWith('.glbz')) { const b = readFileSync(`${DIR}/${f}`); files.set(f.slice(0, -5), new DataView(await openModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer))); }
function readModel(name: string): Gltf {
  const b = files.get(name)!;
  return JSON.parse(new TextDecoder().decode(new Uint8Array(b.buffer, 20, b.getUint32(12, true)))) as Gltf;
}

/** Extents in the item's own frame. */
function extents(g: Gltf, n: Node): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const p of g.meshes[n.mesh!].primitives) {
    const a = g.accessors[p.attributes.POSITION];
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], a.min![i]); max[i] = Math.max(max[i], a.max![i]); }
  }
  return { min, max };
}

// The generated models are optional in a fresh copy; the game then shows the whitebox.
describe.skipIf(!existsSync(`${DIR}/manifest.json`))('generated models', () => {
  const items = new Map(expandHouse().furniture.map((f) => [f.id, f]));
  // Small overhangs are fine: cushions, handles, table settings.
  const SLACK = 0.06;
  /** Soft things may hang over more: the plant's leaves, the throw on the sofa arm. */
  const SOFT: Record<string, number> = { 'bookshelf-low': 0.2, sofa: 0.1, bed: 0.1, 'planter-w': 0.1, 'deck-pot-w': 0.55, 'deck-pot-e': 0.55, 'plant-living': 0.6, 'book-wall': 0.12 };

  it('stand where the layout says and stay inside the boxes the player bumps into', () => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const g of ['room', 'suite', 'terrace', 'outside', 'glasshouse'].map(readModel)) for (const n of g.nodes) {
      const f = items.get(n.name);
      if (!f || n.mesh === undefined) continue;
      seen.add(n.name);
      n.translation!.forEach((v, i) => { if (Math.abs(v - f.base[i]) > 0.005) out.push(`${n.name} moved on axis ${i}`); });
      if (f.solid !== true) continue;
      const e = extents(g, n);
      for (const i of [0, 2]) {
        const over = Math.max(-e.min[i], e.max[i]) - f.size[i] / 2;
        if (over > (SOFT[n.name] ?? SLACK)) out.push(`${n.name} sticks out ${over.toFixed(3)} m on axis ${i}`);
      }
    }
    expect(out).toEqual([]);
    expect([...items.keys()].filter((id) => !seen.has(id)), 'still whitebox').toEqual([]);
  });

  it('know where on the light picture each part lies', () => {
    // Kept in 16 bits only when within the picture; anything else means another set of coordinates took its place.
    const out: string[] = [];
    for (const m of ['shell', 'room', 'suite', 'upper', 'terrace', 'outside', 'glasshouse']) {
      const g = readModel(m);
      for (const n of g.nodes) if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) { const i = p.attributes.TEXCOORD_1; if (i !== undefined && g.accessors[i].componentType !== 5123) out.push(`${m}: ${n.name}`); if (p.attributes.TEXCOORD_2 !== undefined) out.push(`${m}: ${n.name} has a layer too many`); }
    }
    expect(out).toEqual([]);
  });

  it('light walls, floors and ceilings from their own stretch of the picture, not from a single dot', () => {
    const KINDS = { 5121: [Uint8Array, 1], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] } as const;
    for (const m of ['shell', 'room', 'suite', 'upper']) {
      const file = files.get(m)!; const g = readModel(m); const body = 28 + file.getUint32(12, true); let whole = 0; let flat = 0;
      const read = (i: number, wide: number): ArrayLike<number> => { const a = g.accessors[i]; const v = g.bufferViews[a.bufferView]; const [Kind, size] = KINDS[a.componentType as keyof typeof KINDS]; const at = body + (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return new Kind((file.buffer as ArrayBuffer).slice(at, at + a.count * wide * size)); };
      for (const mesh of g.meshes) for (const p of mesh.primitives) {
        if (p.attributes.TEXCOORD_1 === undefined) continue;
        const at = read(p.attributes.POSITION, 3); const uv = read(p.attributes.TEXCOORD_1, 2); const index = read(p.indices, 1);
        for (let k = 0; k < index.length; k += 3) {
          const [a, b, c] = [index[k], index[k + 1], index[k + 2]]; const side = (q: number): number[] => [0, 1, 2].map((j) => at[q * 3 + j] - at[a * 3 + j]); const [e, h] = [side(b), side(c)];
          const area = Math.hypot(e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]) / 2; if (area < 0.02) continue;
          const lit = Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[b * 2 + 1] - uv[a * 2 + 1]) * (uv[c * 2] - uv[a * 2])) / 2 / 65535 ** 2;
          whole += area; if (lit / area < 2e-5) flat += area;
        }
      }
      expect(flat / whole, m).toBeLessThan(0.03);
    }
  });

  it('keep the layers of an open book apart, or they flicker through each other as one walks by', () => {
    for (const [m, name] of [['suite', 'desk'], ['room', 'coffee-table']]) {
      const file = files.get(m)!; const g = readModel(m); const body = 28 + file.getUint32(12, true); const STEP = 0.004;
      const start = (i: number): number => { const a = g.accessors[i]; return body + (g.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0); };
      // The highest surface of paper and of coloured things (cover, print) over every spot of a fine grid.
      const tops = new Map<string, number[]>();
      for (const p of g.meshes[g.nodes.find((n) => n.name === name)!.mesh!].primitives) {
        const at = new Float32Array(file.buffer.slice(start(p.attributes.POSITION), start(p.attributes.POSITION) + g.accessors[p.attributes.POSITION].count * 12));
        const { count, componentType } = g.accessors[p.indices]; const wide = componentType === 5125; const from = start(p.indices);
        const corner = (k: number): number[] => { const q = (wide ? file.getUint32(from + k * 4, true) : file.getUint16(from + k * 2, true)) * 3; return [at[q], at[q + 1], at[q + 2]]; };
        const mine = new Map<string, number>();
        for (let k = 0; k < count; k += 3) {
          const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)]; const whole = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
          if (whole < 1e-9) continue; // seen from below, or on edge
          for (let i = Math.ceil(Math.min(a[0], b[0], c[0]) / STEP); i * STEP <= Math.max(a[0], b[0], c[0]); i++) for (let j = Math.ceil(Math.min(a[2], b[2], c[2]) / STEP); j * STEP <= Math.max(a[2], b[2], c[2]); j++) {
            const [x, z] = [i * STEP, j * STEP];
            const v = ((z - a[2]) * (c[0] - a[0]) - (x - a[0]) * (c[2] - a[2])) / whole; const w = ((b[2] - a[2]) * (x - a[0]) - (b[0] - a[0]) * (z - a[2])) / whole;
            if (v < 0 || w < 0 || v + w > 1) continue;
            const spot = `${i} ${j}`; mine.set(spot, Math.max(mine.get(spot) ?? -Infinity, a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1])));
          }
        }
        for (const [spot, y] of mine) tops.set(spot, [...(tops.get(spot) ?? []), y]);
      }
      let covered = 0; let close = 0;
      for (const ys of tops.values()) if (ys.length > 1) { ys.sort((x, y) => y - x); covered++; if (ys[0] - ys[1] < 0.0003) close++; }
      expect(covered, name).toBeGreaterThan(500);
      expect(close / covered, name).toBeLessThan(0.002);
    }
  });

  it('give every lamp a shade that can light up', () => {
    const names = ['room', 'suite', 'terrace'].flatMap((m) => readModel(m).nodes.map((n) => n.name));
    for (const f of items.values()) if (f.lamp) expect(names).toContain(`${f.id}_shade`);
  });

  /** Corners of every triangle of a node, in the world. */
  const triangles = (model: string, name: string): number[][][] => {
    const file = files.get(model)!; const g = readModel(model); const body = 28 + file.getUint32(12, true); const n = g.nodes.find((o) => o.name === name)!; const move = n.translation ?? [0, 0, 0];
    const start = (i: number): number => { const a = g.accessors[i]; return body + (g.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0); };
    return g.meshes[n.mesh!].primitives.flatMap((p) => {
      const { count, componentType } = g.accessors[p.indices]; const from = start(p.indices); const at = start(p.attributes.POSITION);
      const corner = (k: number): number[] => { const q = componentType === 5125 ? file.getUint32(from + k * 4, true) : file.getUint16(from + k * 2, true); return [0, 1, 2].map((i) => file.getFloat32(at + (q * 3 + i) * 4, true) + move[i]); };
      return Array.from({ length: count / 3 }, (_, k) => [corner(k * 3), corner(k * 3 + 1), corner(k * 3 + 2)]);
    });
  };

  it('lay the glass of the arbour where the layout says, with nothing standing between its posts', () => {
    const { roof } = GLASSHOUSE; const corners = triangles('glass', 'glasshouse-roof').flat(); expect(corners.length).toBeGreaterThan(0);
    for (const [x, y, z] of corners) { expect(Math.abs(y - glassAt(x))).toBeLessThan(0.012); expect(x).toBeGreaterThan(roof.x0 - 0.01); expect(x).toBeLessThan(roof.x1 + 0.01); expect(z).toBeGreaterThan(roof.z0 - 0.01); expect(z).toBeLessThan(roof.z1 + 0.01); }
    expect(readModel('glass').nodes.some((n) => n.name === 'glasshouse-glass')).toBe(false);
    // From the knee to above the head: posts and what is on them only.
    for (const [x, y, z] of triangles('glasshouse', 'glasshouse-body').flat()) if (y > 0.4 && y < 2.3) expect(POSTS.some((p) => Math.abs(p.x - x) < 0.5 && Math.abs(p.z - z) < 0.07), `${x} ${y} ${z}`).toBe(true);
  });

  it('cover the whole glass roof with snow, and none of the floor beneath it', () => {
    const { roof } = GLASSHOUSE; const all = triangles('snow', readModel('snow').nodes.find((n) => n.mesh !== undefined)!.name).flat(); const lying = all.filter(([x, y, z]) => underGlass({ x, y: 2, z }) && y > 2.9 && y < 5); // Not what lies on the rim of the terrace, high above its edge.
    // Every square of half a metre has some.
    for (let x = roof.x0 + 0.25; x < roof.x1 - 0.2; x += 0.5) for (let z = roof.z0 + 0.25; z < roof.z1; z += 0.5) expect(lying.some((p) => Math.abs(p[0] - x) < 0.3 && Math.abs(p[2] - z) < 0.3), `${x} ${z}`).toBe(true);
    for (const [x, y] of lying) { expect(y).toBeLessThan(glassAt(x) + 0.32); expect(y).toBeGreaterThan(glassAt(x) - 0.3); }
    expect(all.filter(([x, y, z]) => y < 2.6 && x > GLASSHOUSE.x0 + 0.3 && x < GLASSHOUSE.x1 - 0.1 && z > GLASSHOUSE.z0 + 0.3 && z < GLASSHOUSE.z1 - 0.3).length, 'under the glass').toBe(0);
  });

  it('light the frame of every window upstairs with the lamps of its own room', () => {
    const named = (model: string, node: string): string[] => { const g = readModel(model) as unknown as { nodes: Node[]; materials: { name: string }[]; meshes: { primitives: { material: number }[] }[] }; return g.meshes[g.nodes.find((n) => n.name === node)!.mesh!].primitives.map((p) => g.materials[p.material].name.split('@')[0]); };
    for (const room of ['bed', 'bath', 'study', 'landing']) expect(named('upper', `fixed-${room}`), room).toContain('frame');
  });

  it('have a leaf for every door', () => {
    const names = readModel('doors').nodes.map((n) => n.name);
    for (const d of expandHouse().doors) if (d.id !== 'gate') expect(names).toContain(d.id);
    // These move with the light that was baked on them: the gate and the swing.
    for (const id of ['gate-0', 'gate-1', 'porch-swing']) expect(readModel('outside').nodes.map((n) => n.name)).toContain(id);
  });

  it('have every wall switch where the layout puts it', () => {
    const nodes = ['room', 'upper', 'lanterns'].flatMap((m) => readModel(m).nodes);
    const { levels } = expandHouse();
    for (const s of SWITCHES) {
      const at = nodes.find((n) => n.name === s.id)?.translation ?? [];
      [s.at[0], levels[s.level] + s.y, s.at[1]].forEach((v, i) => expect(at[i], `${s.id} axis ${i}`).toBeCloseTo(v, 2));
    }
  });

  it('take at most 130 MB to download with any one scene', () => {
    // Where Git LFS has not fetched a file there is a note in its place that says how big it is.
    const size = (path: string): number => { const n = statSync(path).size as number; return n > 200 ? n : Number(/^version https:\/\/git-lfs[^]*\nsize (\d+)/.exec(readFileSync(path, 'utf8'))?.[1] ?? n); };
    const weigh = (dir: string, wanted: (file: string) => boolean = () => true): number =>
      (readdirSync(dir) as string[]).filter((f) => !statSync(`${dir}/${f}`).isDirectory() && wanted(f)).reduce((sum, f) => sum + size(`${dir}/${f}`), 0);
    const steps = weigh('public/audio') + (readdirSync('public/audio') as string[]).filter((d) => statSync(`public/audio/${d}`).isDirectory()).reduce((sum, d) => sum + weigh(`public/audio/${d}`), 0);
    // Made along with the rest, asked for by no surface.
    const UNUSED = new Set(['forest-floor_arm.webp', 'forest-floor_normal.webp', 'grass_arm.webp', 'meadow_arm.webp', 'meadow_normal.webp', 'pebbles_arm.webp']);
    for (const [id, spec] of Object.entries(SCENES)) {
      const bytes = steps + weigh(DIR, (f) => (!!spec.snow || !/^(snow|glow-snow)/.test(f)) && (lamplit(spec) || !f.startsWith('glow-'))) + weigh(`public/assets/scenes/${id}`) + weigh('public/assets/plants') + weigh(`public/assets/plants/${spec.plants}`)
        + weigh('public/assets/sky', (f) => f === `${spec.sky}.hdrz`) + weigh('public/assets/textures', (f) => !UNUSED.has(f) && (!!spec.snow || !f.startsWith('snow_')) && (spec.plants === 'autumn' || !f.startsWith('leaf-litter_')));
      expect(bytes / 1e6, id).toBeLessThan(130);
    }
  });

  it('have a fridge whose doors and their insides turn about the same hinges', () => {
    const room = readModel('room').nodes; const inside = readModel('fridge').nodes; const at = (list: typeof room, name: string): number[] => { const n = list.find((o) => o.name === name); expect(n, name).toBeDefined(); return n!.translation!; };
    const body = items.get('fridge')!; const [dx, dz] = rotate(body.size[0] / 2 - 0.012, -body.size[2] / 2 + 0.004, body.rotY);
    for (const id of ['fridge', 'freezer']) {
      const hinge = [body.base[0] + dx, body.base[1], body.base[2] + dz];
      for (const where of [at(room, `${id}-door`), at(inside, `${id}-door-inside`)]) where.forEach((v, i) => expect(v, `${id} ${i}`).toBeCloseTo(hinge[i], 3));
      at(inside, `${id}-inside`).forEach((v, i) => expect(v).toBeCloseTo(body.base[i], 3));
    }
    const manifest = JSON.parse(readFileSync(`${DIR}/manifest.json`, 'utf8')) as Record<string, number>;
    for (const n of inside) if (n.extras?.build !== undefined) expect(n.extras.build, n.name).toBe(manifest.fridge);
    expect(existsSync(`${DIR}/fridge.exr`)).toBe(true);
  });

  it('keep the plants of the arbour under its beams, but for the pot in the porch, with hardy ones for the winter', () => {
    const { nodes, ...g } = readModel('garden'); const { roof } = GLASSHOUSE;
    for (const name of ['glasshouse-plants', 'glasshouse-winter']) {
      const n = nodes.find((o) => o.name === name); expect(n, name).toBeDefined(); const grown = extents({ nodes, ...g }, n!);
      expect(grown.min[0]).toBeGreaterThan(roof.x0); expect(grown.max[0]).toBeLessThan(PORCH.x0 + 0.8); expect(grown.min[2]).toBeGreaterThan(OUTER.z0 - 1.05); expect(grown.max[2]).toBeLessThan(roof.z1); expect(grown.max[1]).toBeLessThan(2.95);
    }
    expect(nodes.some((o) => /basket|hanging/.test(o.name))).toBe(false);
  });

  it('keep snow out of the house', () => {
    const b = files.get('snow')!; const g = readModel('snow') as Gltf & { bufferViews: { byteOffset?: number; byteStride?: number }[]; accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[] };
    const start = 20 + b.getUint32(12, true) + 8;
    let n = 0; const inside: string[] = [];
    for (const node of g.nodes) if (node.mesh !== undefined) for (const p of g.meshes[node.mesh].primitives) {
      const a = g.accessors[p.attributes.POSITION]; const v = g.bufferViews[a.bufferView];
      expect(a.componentType).toBe(5126);
      for (let i = 0; i < a.count; i++) {
        const at = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (v.byteStride ?? 12);
        const [x, y, z] = [0, 4, 8].map((o) => b.getFloat32(at + o, true)).map((c, k) => c + (node.translation?.[k] ?? 0));
        n++;
        if (x > OUTER.x0 + 0.2 && x < OUTER.x1 - 0.2 && z > OUTER.z0 + 0.2 && z < OUTER.z1 - 0.2 && y > 0 && y < 5.9) inside.push(`${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`);
      }
    }
    expect(n).toBeGreaterThan(10000);
    expect(inside.slice(0, 5)).toEqual([]);
  });
});
