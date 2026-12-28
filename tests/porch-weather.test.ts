import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { levelsAt, surfaceAt } from '../src/audio/soundscape';
import { FOOTPATH, groundHeight } from '../src/layout/grounds';
import { OUTDOOR_LIGHTS, bulbsOf } from '../src/layout/house';
import { GATE, NORTH_STONES, PORCH, WAY, gatePoint, gateRoofAt, inGate, porchRoofAt, underGate, underPorch } from '../src/layout/porch';
import { Follow } from '../src/person/Follow';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { VIEWS } from '../src/views';
import { GlassRoof } from '../src/weather/GlassRoof';
import { SQUARE, coverRoofs, isOpen } from '../src/weather/shelter';
import { makeWorld } from './helpers';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z); const F = PORCH.floor;
const map = ((): THREE.DataTexture => { const n = 1024; const h = new Float32Array(n * n).fill(-100); coverRoofs(h, n); return new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType); })();

describe('rain before the front door', () => {
  it('falls neither into the porch nor under the gate, but a step beside them', () => {
    expect(SQUARE / 2).toBeLessThan(-GATE.z);
    for (let x = PORCH.x0; x <= PORCH.x1; x += 0.2) for (let z = PORCH.z0; z < PORCH.z1; z += 0.2) expect(isOpen(map, V(x, F, z)), `${x} ${z}`).toBe(false);
    for (const [x, z] of [[0, 0], [0.6, 0.5], [-0.6, -0.5]]) { const [a, b] = gatePoint(x, z); expect(isOpen(map, V(a, GATE.y, b))).toBe(false); expect(isOpen(map, V(a, GATE.y + 3.2, b))).toBe(true); }
    for (const [x, z] of [[0, 1], [0, -1], [1.8, 0], [-1.8, 0]]) { const [a, b] = gatePoint(x, z); expect(isOpen(map, V(a, GATE.y, b)), `${x} ${z}`).toBe(true); }
    for (const [x, y, z] of [[-3, 0, -8.6], [1.2, 0, -6.4], [-6.8, 0, -6.4], [-3, 3.6, -6]]) expect(isOpen(map, V(x, y, z)), `${x} ${y} ${z}`).toBe(true);
  });

  it('runs down the glass before the door to the north', () => {
    const g = new GlassRoof().mesh.geometry; const p = g.getAttribute('position'); const flow = g.getAttribute('flow'); const { split, x1, z0, z1 } = PORCH.roof;
    for (let i = 6; i < 12; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; expect(y - porchRoofAt(z)).toBeCloseTo(0.012, 4); expect([split, x1].some((v) => Math.abs(v - x) < 1e-5)).toBe(true); expect(flow.getY(i)).toBeCloseTo(z > -6 ? 0 : Math.hypot(z1 - z0, 0.46), 4); }
  });

  it('is heard on the roof over one’s head', () => {
    const rain = { rain: 1, snow: 0, fire: 0 }; const over = (p: THREE.Vector3): number => levelsAt(p, [], rain).rainIndoors;
    expect(over(V(-3, F, -6.4))).toBeGreaterThan(0.9); expect(over(V(GATE.x, GATE.y, GATE.z))).toBeCloseTo(0.5); expect(over(V(-3, 0, -9))).toBeLessThan(0.1);
    expect(levelsAt(V(-3, F, -6.4), []).rainIndoors).toBe(0);
  });
});

describe('what the feet meet out there', () => {
  it('is wood in the porch, stone on steps, flags and stepping stones, gravel on the footpath', () => {
    const on = (x: number, z: number, y = groundHeight(x, z)): string => surfaceAt(V(x, y, z)).surface;
    for (const [x, z] of [[-1.1, -5.6], [-4.4, -7.3], [-5.8, -5.2]]) expect(on(x, z, F)).toBe('wood');
    expect(on(-1.1, -7.95, 0.15)).toBe('stone'); expect(on(-6.2, -6.3, 0.15)).toBe('stone');
    for (const [x, z] of WAY.slice(2, -4)) expect(on(x, z), `${x} ${z}`).toBe('stone'); for (const [x, z] of NORTH_STONES) expect(on(x, z, groundHeight(x, z) + 0.025)).toBe('stone');
    for (const [x, z] of FOOTPATH.slice(6, -6)) expect(on(x, z), `${x} ${z}`).toBe('gravel');
    expect(on(-3.5, -14)).not.toBe('stone');
  });
});

describe('the lamps on the way home', () => {
  const lamps = OUTDOOR_LIGHTS.find((g) => g.id === 'porch')!; const at = lamps.fixtures.flatMap((f) => bulbsOf(f, groundHeight));
  it('are eight under one switch, where the design has them', () => {
    expect(at).toHaveLength(8); expect(lamps.switches).toHaveLength(1);
    const near = (x: number, y: number, z: number): boolean => at.some((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 0.05);
    for (const x of [-1.87, -0.33]) expect(near(x, 2.07, OUTER_Z - 0.175)).toBe(true); expect(near(-3.62, 2.56, -6.55)).toBe(true);
    const [gx, gz] = gatePoint(0.78, -0.23); expect(near(gx, GATE.y + 1.72, gz)).toBe(true); expect(near(GATE.x, GATE.y + 2.18, GATE.z)).toBe(true);
    // What hangs, hangs under its roof and above every head.
    for (const p of at.filter((q) => q[1] - groundHeight(q[0], q[2]) > 2)) expect(underPorch(V(...p)) || underGate(V(...p)) || p[1] < 2.7).toBe(true);
  });
});
const OUTER_Z = PORCH.z1;

describe('key 0', () => {
  it('leads outside the gate, looking home through it', () => {
    const v = VIEWS[9]; expect(v.id).toBe('gate'); expect(VIEWS).toHaveLength(10); const [x, z] = inGate(v.feet[0], v.feet[2]); expect(z).toBeLessThan(-1.5); expect(Math.abs(x)).toBeLessThan(0.4);
    const yaw = v.yaw * Math.PI / 180; const [tx, tz] = inGate(v.feet[0] - Math.sin(yaw) * -z, v.feet[2] - Math.cos(yaw) * -z); expect(Math.abs(tx)).toBeLessThan(0.4); expect(tz).toBeGreaterThan(-0.3);
  });
});

describe('the view from behind, out there', () => {
  let physics: PhysicsWorld; beforeAll(async () => { ({ physics } = await makeWorld(true)); });
  it('goes through neither roof', () => {
    const spots: [number, number, number][] = [[-1.1, F, -6.2], [-4.4, F, -7.2], [-5.6, F, -7.2], [-2, 0, -9], [1.3, 0, -7], [-6.9, 0, -5.4], [GATE.x, GATE.y, GATE.z], [gatePoint(0, 1.2)[0], 0.5, gatePoint(0, 1.2)[1]], [gatePoint(0.2, -1.4)[0], 1.1, gatePoint(0.2, -1.4)[1]]];
    const p = V(0, 0, 0);
    for (const [x, y, z] of spots) for (const pitch of [0, 40, -35, -65]) {
      const f = new Follow(physics); f.on = true; const eyes = V(x, y + 1.5, z);
      for (let i = 0; i < 90; i++) {
        for (let k = 0; k < 6; k++) f.update(1 / 60, eyes, (i * 5 + k * 0.8) * Math.PI / 180, pitch * Math.PI / 180);
        let was = [underPorch(eyes), underGate(eyes)];
        for (let k = 1; k <= 100; k++) {
          p.lerpVectors(eyes, f.at, k / 100); const now = [underPorch(p), underGate(p)];
          // By the sides it may go in and out.
          const [, gz] = inGate(p.x, p.z); if (now[0] !== was[0]) expect(p.y, `${x} ${z}, ${pitch}, ${i * 5}`).toBeLessThan(porchRoofAt(p.z) - 0.1); if (now[1] !== was[1]) expect(p.y, `${x} ${z}, ${pitch}, ${i * 5}`).toBeLessThan(gateRoofAt(gz) - 0.03);
          was = now;
        }
      }
    }
  });
});
