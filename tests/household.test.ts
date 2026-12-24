import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pictureName } from '../src/ui/Photo';
import { Blinds } from '../src/world/Blinds';
import { CURTAINS, Curtain, foldDepth } from '../src/world/Curtains';
import { groundHeight } from '../src/layout/grounds';
import { snowDepth } from '../src/outdoors/terrain';
import { Footprints } from '../src/world/Footprints';
import { Kettle } from '../src/world/Kettle';
import { FIELD_NOTES, NOTES } from '../src/world/notes';

const run = (seconds: number, step: (dt: number) => void): void => { for (let i = 0; i < seconds * 30; i++) step(1 / 30); };

describe('the kettle', () => {
  const kettle = (): Kettle => new Kettle(new THREE.Object3D(), new THREE.Object3D(), new THREE.Vector3(), 0, new THREE.Vector3(0.4, 0, 0));

  it('heats up, whistles, and gives a cup of tea', () => {
    const k = kettle(); let poured = 0; k.onPour = () => { poured++; };
    expect(k.prompt()).toBe('烧一壶水');
    k.interact(); run(10, (dt) => k.update(dt, 1));
    expect(k.hum).toBeGreaterThan(0.3); expect(k.whistle).toBe(0); expect(k.prompt()).toBe('关火');
    run(6, (dt) => k.update(dt, 1));
    expect(k.whistle).toBe(1);
    // Nobody has to listen to it for long.
    run(6, (dt) => k.update(dt, 1));
    expect(k.whistle).toBe(0); expect(k.prompt()).toBe('倒一杯热茶');
    k.interact();
    expect(poured).toBe(1); expect(k.prompt()).toBe('烧一壶水');
  });

  it('can be taken off the heat again', () => {
    const k = kettle(); k.interact(); run(4, (dt) => k.update(dt, 1)); k.interact(); run(1, (dt) => k.update(dt, 1));
    expect(k.hum).toBe(0); expect(k.whistle).toBe(0);
  });
});

describe('the curtains', () => {
  it('keep their length: folds are deep when pushed together, shallow when drawn', () => {
    expect(foldDepth(3, 3, 10)).toBe(0);
    expect(foldDepth(3, 2.6, 10)).toBeLessThan(foldDepth(3, 2, 10));
    expect(foldDepth(3, 0.3, 10)).toBeLessThanOrEqual(0.062);
  });

  it('meet in the middle and keep out the daylight, and come to rest', () => {
    for (const place of CURTAINS) {
      const c = new Curtain(place, new THREE.MeshBasicMaterial());
      expect(c.lets).toBe(1);
      c.interact(); run(5, (dt) => c.update(dt));
      expect(c.t).toBe(1); expect(c.lets).toBeCloseTo(1 - place.dims);
      expect(c.update(1 / 30)).toBe(false);
      const [left, right] = c.object.children.map((o) => { const g = (o as THREE.Mesh).geometry; g.computeBoundingBox(); return g.boundingBox!; });
      expect(left.max.x).toBeGreaterThanOrEqual(right.min.x);
      for (const b of [left, right]) { expect(b.min.y).toBeCloseTo(place.bottom, 1); expect(b.max.y).toBeCloseTo(place.top, 1); for (const v of [b.min.x, b.max.x, b.min.z, b.max.z]) expect(Number.isFinite(v)).toBe(true); }
    }
  });
});

it('blinds go up once and are done with', () => {
  const b = new Blinds();
  expect(b.update(60)).toBe(false);
  b.raise();
  let gone = 0; run(10, (dt) => { if (b.update(dt)) gone++; });
  expect(gone).toBeGreaterThan(0);
});

it('both books have an even spread of written pages', () => {
  for (const book of [NOTES, FIELD_NOTES]) expect(JSON.stringify(book).length).toBeGreaterThan(300);
});

it('pictures get a name one can sort by, fit for a file', () => {
  const name = pictureName('秋天的黄昏', new Date(2026, 0, 5, 7, 3, 9));
  expect(name).toBe('湖边木屋 秋天的黄昏 2026-01-05 07.03.09.png');
  expect(name).not.toMatch(/[\\/:*?"<>|]/);
});

it('footprints lie on the snow, not under it', () => {
  const prints = new Footprints(); const at = new THREE.Matrix4();
  const height = (x: number, z: number): number => groundHeight(x, z) + snowDepth(x, z);
  prints.press({ x: -1.6, y: height(-1.6, 12), z: 12 }, 0, height); prints.mesh.getMatrixAt(0, at);
  const p = new THREE.Vector3().setFromMatrixPosition(at);
  expect(p.y).toBeGreaterThan(height(p.x, p.z)); expect(p.y).toBeLessThan(height(p.x, p.z) + 0.05);
  expect(snowDepth(-6, 12)).toBeGreaterThan(0.05);
});
