// @ts-expect-error Node's types are not installed; only this test reads files.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openModel } from '../src/render/unpack';
import { SCENES } from '../src/scenes';

const DIR = 'public/assets/house';
interface Node { name: string; extras?: { build?: number } }
interface Gltf { nodes: Node[] }

/** Every model as a plain .glb. */
const files = new Map<string, DataView>();
for (const f of existsSync(DIR) ? readdirSync(DIR) as string[] : []) if (f.endsWith('.glbz')) { const b = readFileSync(`${DIR}/${f}`); files.set(f.slice(0, -5), new DataView(await openModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer))); }
function readModel(name: string): Gltf {
  const b = files.get(name)!;
  return JSON.parse(new TextDecoder().decode(new Uint8Array(b.buffer, 20, b.getUint32(12, true)))) as Gltf;
}

// Apart from the other tests of the models: while the house is being rebuilt, the scenes that have not been lit again yet fail here and nowhere else.
describe.skipIf(!existsSync(`${DIR}/manifest.json`))('baked light', () => {
  it('come from the same bake as their light', () => {
    const manifest = JSON.parse(readFileSync(`${DIR}/manifest.json`, 'utf8')) as Record<string, number>;
    for (const name of ['shell', 'room', 'outside', 'upper', 'suite', 'terrace', 'glasshouse', 'tea', 'temple']) {
      for (const n of readModel(name).nodes) if (n.extras?.build !== undefined) expect(n.extras.build, n.name).toBe(manifest[name]);
    }
    for (const name of ['shell', 'room']) { expect(manifest[`fire-${name}`]).toBe(manifest[name]); expect(existsSync(`${DIR}/fire-${name}.exr`)).toBe(true); }
    for (const name of ['shell', 'room', 'upper', 'suite']) { expect(manifest[`lamps-${name}`], `lamps-${name}`).toBe(manifest[name]); expect(existsSync(`${DIR}/lamps-${name}.exr`)).toBe(true); }
    for (const name of ['shell', 'room']) for (const p of 'ab') expect(existsSync(`${DIR}/lamps-${name}-${p}.exr`)).toBe(true);
    for (const name of ['outside', 'terrace', 'glasshouse', 'ground', 'snow']) { expect(manifest[`glow-${name}`], `glow-${name}`).toBe(manifest[name === 'ground' ? 'outside' : name]); for (const p of 'abcdef') expect(existsSync(`${DIR}/glow-${name}-${p}.exr`)).toBe(true); }
    for (const name of ['tea', 'temple', 'hill']) { expect(manifest[`glow-${name}`], `glow-${name}`).toBe(manifest[name === 'hill' ? 'tea' : name]); expect(existsSync(`${DIR}/glow-${name}-f.exr`), `glow-${name}`).toBe(true); }
    for (const [id, spec] of Object.entries(SCENES)) {
      const dir = `public/assets/scenes/${id}`;
      const lit = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8')) as Record<string, number>;
      for (const name of ['shell', 'room', 'outside', 'upper', 'suite', 'terrace', 'glasshouse', 'tea', 'temple']) { expect(lit[name], `${id} ${name}`).toBe(manifest[name]); expect(existsSync(`${dir}/${name}.exr`)).toBe(true); }
      expect(existsSync(`${dir}/ground.exr`)).toBe(true);
      expect(existsSync(`${dir}/ground_sun.png`)).toBe(spec.sun.intensity > 0);
      expect(existsSync(`${dir}/hill.exr`)).toBe(true); expect(existsSync(`${dir}/hill_sun.png`)).toBe(spec.sun.intensity > 0);
      expect(existsSync(`public/assets/sky/${spec.sky}.hdrz`)).toBe(true);
      for (const p of ['cards_color', 'cards_normal', 'far_color', 'far_normal']) expect(existsSync(`public/assets/plants/${spec.plants}/${p}.webp`), `${spec.plants} ${p}`).toBe(true);
      expect(existsSync(`${dir}/snow.exr`)).toBe(spec.snow > 0);
      if (spec.snow) expect(lit.snow, `${id} snow`).toBe(manifest.snow);
    }
  });
});
