import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { hideNorth, northOf } from '../src/world/north';
import { behindHouse } from '../src/world/rooms';

const block = (w: number, d: number, x: number, z: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d)); m.position.set(x, 0.5, z); m.updateMatrixWorld(true); return m; };

describe('what stands north of the house', () => {
  const swing = block(1.6, 0.6, -4.45, -6.2); const gate = block(1.5, 0.2, -6.6, -13.7); const step = block(1.6, 0.4, -1.3, -7.9); const terrace = block(3, 3, 0, 6); const wall = block(3, 2, 0, -5);
  const all = northOf([swing, gate, step, terrace, wall]);
  const seen = (x: number, z: number, y = 1.6, looking = true, shut = true): boolean[] => { hideNorth(all, new THREE.Vector3(x, y, z), looking, shut); return [swing, gate, step].map((m) => m.visible); };

  it('takes only what lies wholly outside the north wall', () => { expect(all.map((n) => n.mesh)).toEqual([swing, gate, step]); });
  it('is not drawn from the lake', () => { expect(seen(1.2, 13)).toEqual([false, false, false]); });
  it('comes back where one looks past the corner, from upstairs, and for mirrors', () => {
    expect(seen(-14, 6)[1]).toBe(true); expect(seen(-7.4, -15)).toEqual([true, true, true]);
    expect(seen(1.2, 13, 7.7)).toEqual([true, true, true]); expect(seen(1.2, 13, 1.6, false)).toEqual([true, true, true]);
  });
  it('shows the step through the open front door, and nothing through a shut one', () => {
    expect(behindHouse(new THREE.Vector3(-1.1, 1.6, 9), -1.1, -8, 0.4)).toBe(false);
    expect(behindHouse(new THREE.Vector3(-1.1, 1.6, 9), -1.1, -8, 0.4, true)).toBe(true);
  });
  it('still shows what lies beyond the kitchen window', () => { expect(behindHouse(new THREE.Vector3(1.9, 1.6, 10), 1.9, -9, 0.4, true)).toBe(false); });
});
