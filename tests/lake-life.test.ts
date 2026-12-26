import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WATER_Y, groundHeight } from '../src/layout/grounds';
import { DUCK_ROUND, Flock, clearOf } from '../src/outdoors/ducks';
import { MOORED, Rowing, floats } from '../src/world/Boat';

describe('on the lake', () => {
  it('lets the ducks swim round without touching shore, jetty or bottom', () => {
    const round = new THREE.CatmullRomCurve3(DUCK_ROUND.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    for (const p of round.getSpacedPoints(300)) {
      expect(clearOf(p.x, p.z, 1.6), `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
      expect(groundHeight(p.x, p.z)).toBeLessThan(WATER_Y - 0.25);
    }
  });

  it('has the ducks hurry off when a stone falls near them, and calm down again', () => {
    const f = new Flock(() => 0.5); for (let i = 0; i < 120; i++) f.update(1 / 60, i / 60, null, null); const calm = f.hurry; const { x, z } = f.ducks[1];
    f.fright(x + 20, z); for (let i = 0; i < 60; i++) f.update(1 / 60, i / 60, null, null); expect(f.hurry).toBeLessThanOrEqual(calm + 1e-6);
    f.fright(x + 1.5, z); for (let i = 0; i < 60; i++) f.update(1 / 60, i / 60, null, null); expect(f.hurry).toBeGreaterThan(0.6); for (let i = 0; i < 60 * 25; i++) f.update(1 / 60, i / 60, null, null); expect(f.hurry).toBeLessThan(0.1);
  });

  it('has lively ducks: they get about, feed, stay apart and off the shore', () => {
    // Millions of looks: plain comparisons, which only speak up when something is wrong (an expect() for each took over 20 s).
    let seed = 11; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const f = new Flock(r); const far = f.ducks.map(() => 0); let tipped = 0; let flapped = 0; let fast = 0; let turned = 0; let most = 0; const steps = 60 * 600;
    for (let i = 0; i < steps; i++) {
      const before = f.ducks.map((d) => [d.x, d.z]); f.update(1 / 60, i / 60, null, null);
      f.ducks.forEach((d, k) => {
        const moved = Math.hypot(d.x - before[k][0], d.z - before[k][1]); far[k] += moved; most = Math.max(most, moved * 60);
        if (d.pitch < -0.9) tipped++; if (d.spread > 0.8) flapped++; if (d.speed > 0.9) fast++; if (Math.abs(d.turn) > 1.6) turned++;
        for (const key in d) { const v = d[key as keyof typeof d]; if (typeof v === 'number' && !Number.isFinite(v)) expect.fail(`${key} is ${v} at step ${i}`); }
        if (i % 10 === 0 && !(clearOf(d.x, d.z, 0.45) && groundHeight(d.x, d.z) < WATER_Y - 0.2)) expect.fail(`too near the shore: ${d.x.toFixed(1)}, ${d.z.toFixed(1)}`);
      });
      if (i % 10 === 0) for (let a = 0; a < 5; a++) for (let b = 0; b < a; b++) if (!(Math.hypot(f.ducks[a].x - f.ducks[b].x, f.ducks[a].z - f.ducks[b].z) > 0.2)) expect.fail(`ducks ${a} and ${b} swim through each other at step ${i}`);
    }
    const share = (n: number): number => n / (steps * 5);
    for (const m of far) { expect(m).toBeGreaterThan(120); expect(m).toBeLessThan(420); }
    expect(most).toBeLessThan(3);
    expect(share(tipped)).toBeGreaterThan(0.03); expect(share(flapped)).toBeGreaterThan(0.005); expect(share(turned)).toBeGreaterThan(0.01); expect(share(fast)).toBeGreaterThan(0.004); expect(share(fast)).toBeLessThan(0.15);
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
