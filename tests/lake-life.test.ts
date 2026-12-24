import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WATER_Y, groundHeight } from '../src/layout/grounds';
import { DUCK_ROUND, clearOf } from '../src/outdoors/wildlife';
import { MOORED, Rowing, floats } from '../src/world/Boat';

describe('on the lake', () => {
  it('lets the ducks swim round without touching shore, jetty or bottom', () => {
    const round = new THREE.CatmullRomCurve3(DUCK_ROUND.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    for (const p of round.getSpacedPoints(300)) {
      expect(clearOf(p.x, p.z, 1.6), `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
      expect(groundHeight(p.x, p.z)).toBeLessThan(WATER_Y - 0.25);
    }
  });

  it('moors the boat where it floats', () => { expect(floats(MOORED.x, MOORED.z, MOORED.yaw)).toBe(true); });

  it('rows out to the middle and never ashore', () => {
    const b = new Rowing(MOORED.x, MOORED.z, MOORED.yaw);
    for (let i = 0; i < 60 * 20; i++) b.row(1, 1, 1 / 60);
    expect(b.z).toBeGreaterThan(MOORED.z + 8);
    let seed = 7; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let [right, left] = [1, 1];
    for (let i = 0; i < 60 * 400; i++) {
      if (i % 200 === 0) { [right, left] = ([[1, 1], [1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]] as const)[Math.floor(r() * 6)]; }
      b.row(right, left, 1 / 60);
      if (i % 20 === 0) expect(floats(b.x, b.z, b.yaw)).toBe(true);
    }
  });

  it('turns right when only the left oar pulls', () => {
    const b = new Rowing(0, 32, Math.PI); const { yaw } = b;
    for (let i = 0; i < 180; i++) b.row(0, 1, 1 / 60);
    expect(b.yaw).toBeLessThan(yaw);
  });
});
