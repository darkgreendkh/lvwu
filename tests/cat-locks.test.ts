// @ts-expect-error Node's types are not installed; only this test reads files.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BONES } from '../src/world/CatBody';
import { openFields } from '../src/render/unpack';
import { catLocks } from '../src/world/catLocks';

const file = readFileSync('public/assets/house/cat-locks.binz');
const locks = catLocks(await openFields(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer), new THREE.Texture());

describe("the cat's long hair", () => {
  it('stays about the cat, both asleep and awake', () => {
    for (const g of [locks.asleep, locks.awake]) {
      expect(g.index!.count / 18).toBeGreaterThan(5000); g.computeBoundingBox(); const { min, max } = g.boundingBox!;
      for (const v of [...min.toArray(), ...max.toArray()]) { expect(Number.isFinite(v)).toBe(true); expect(Math.abs(v)).toBeLessThan(0.75); }
      expect(min.y).toBeGreaterThan(-0.02); expect(max.y).toBeLessThan(0.45);
    }
  });

  it('hangs on bones that exist, by its whole weight', () => {
    const { skinIndex, skinWeight } = locks.awake.attributes;
    for (let i = 0; i < skinIndex.count; i += 8) {
      let sum = 0; for (let c = 0; c < 4; c++) { expect(skinIndex.getComponent(i, c)).toBeLessThan(BONES); sum += skinWeight.getComponent(i, c); }
      expect(sum).toBeCloseTo(1, 1);
    }
  });
});
