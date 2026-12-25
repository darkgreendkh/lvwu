import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { APART, Book, PAGE } from '../src/world/Book';
import { pluckBook, pluckBox } from '../src/world/Pluck';

/** A row of books as the furniture has them: one mesh of covers, one of pages. Spines at z -0.1. */
function shelf(): { root: THREE.Group; index: THREE.BufferAttribute; at: number[] } {
  const covers: THREE.BufferGeometry[] = []; const pages: THREE.BufferGeometry[] = []; const at: number[] = [];
  const paint = (g: THREE.BufferGeometry, r: number): THREE.BufferGeometry => { const n = g.attributes.position.count; g.setAttribute('tint', new THREE.BufferAttribute(new Uint16Array(n * 3).fill(Math.round(r * 65535)), 3, true)); return g; };
  for (let i = 0; i < 6; i++) {
    const x = -0.15 + i * 0.05; at.push(x); const box = (w: number, h: number, d: number, dx: number, dz: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x + dx, 1.3, dz);
    covers.push(paint(box(0.0025, 0.24, 0.15, -0.014, -0.025), 0.1 + i * 0.1), paint(box(0.0025, 0.24, 0.15, 0.014, -0.025), 0.1 + i * 0.1), paint(box(0.0305, 0.24, 0.0025, 0, -0.1), 0.1 + i * 0.1)); pages.push(paint(box(0.024, 0.232, 0.14, 0, -0.025), 0.9));
  }
  const root = new THREE.Group(); const cover = new THREE.Mesh(mergeGeometries(covers)); root.add(cover, new THREE.Mesh(mergeGeometries(pages))); return { root, index: cover.geometry.index!, at };
}

describe('taking a book', () => {
  it('takes the one that is looked at off the shelf, whole, and puts it back as it was', () => {
    const { root, index, at } = shelf(); const before = [...index.array]; const frame = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(3, 0.2, 1); root.applyMatrix4(frame);
    for (const [i, x] of at.entries()) {
      const eye = new THREE.Vector3(x, 1.4, -1).applyMatrix4(frame); const spine = new THREE.Vector3(x, 1.3, -0.12).applyMatrix4(frame);
      const book = pluckBook(root, frame, new THREE.Ray(eye, spine.sub(eye).normalize()), -0.12, 2)!; expect(book).not.toBeNull();
      const mid = book.box.getCenter(new THREE.Vector3()); const size = book.box.getSize(new THREE.Vector3()); expect(mid.x).toBeCloseTo(x, 3); expect(size.y).toBeCloseTo(0.24, 3); expect(size.z).toBeCloseTo(0.15, 2); expect(book.color.r).toBeCloseTo((0.1 + i * 0.1) * 1.5, 2);
      book.hide(); book.hide(); let gone = 0; for (let t = 0; t < index.count; t += 3) if (index.getX(t) === index.getX(t + 1)) gone++; expect(gone).toBe(36);
      book.restore(); expect([...index.array]).toEqual(before);
    }
  });

  it('takes nothing but what lies in the box', () => {
    const { root } = shelf(); const one = pluckBox(root, new THREE.Matrix4().setPosition(-0.15, 1.3, 0), new THREE.Box3(new THREE.Vector3(-0.02, -0.2, -0.2), new THREE.Vector3(0.02, 0.2, 0.2)));
    expect(one.box.max.x - one.box.min.x).toBeCloseTo(0.0305, 3);
    expect(pluckBox(root, new THREE.Matrix4().setPosition(0, 5, 0), new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1))).box.isEmpty()).toBe(true);
  });
});

describe('turning a page', () => {
  it('has the hand go with the edge of the leaf, over the open book', () => {
    // Books paint their pages on a canvas, which there is none of here: only what bends the leaf.
    const book = Object.assign(Object.create(Book.prototype), { turning: 0.4, to: 1, u: { tip: { value: new THREE.Vector3() } }, front: new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 40, 40)) }) as { bend(k: number, left: number): void; leaf(hand: 0 | 1, at: THREE.Vector3): number };
    const at = new THREE.Vector3();
    for (const k of [0.2, 0.5, 0.8]) { book.bend(k, 0.004); expect(book.leaf(1, at)).toBe(1); expect(Math.abs(at.x)).toBeLessThan(PAGE[0] + 0.01); expect(Math.abs(at.y)).toBeLessThan(PAGE[1] / 2); expect(at.z).toBeGreaterThan(0); expect(at.z).toBeLessThan(PAGE[0] + 0.02); }
    expect(at.x).toBeLessThan(0); expect(book.leaf(0, at)).toBe(0);
  });
});

describe('reading, seen from outside', () => {
  it('leaves the face free, the pages turned to the eyes, at the distance one reads from', () => {
    const { down, ahead, tip } = APART; const top = -down + PAGE[1] / 2 * Math.cos(tip); expect(top).toBeLessThan(-0.12);
    // Straight on to the pages, give or take ten degrees; elbows at the sides, not stretched out.
    expect(Math.abs(Math.atan2(down, ahead) - tip)).toBeLessThan(0.18); expect(Math.hypot(down, ahead)).toBeGreaterThan(0.33); expect(Math.hypot(down, ahead)).toBeLessThan(0.48);
  });
});
