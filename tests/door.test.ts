import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { inSwing } from '../src/interact/doorShut';
import { blindPlaces } from '../src/world/Blinds';
import { makeWorld } from './helpers';

describe('doors', () => {
  it('block while shut and let through once opened', async () => {
    const w = await makeWorld(false);
    w.start(0, 0.3, 6);
    expect(() => w.route([[0, 2]])).toThrow(/stuck/);
    expect(w.player.position.z).toBeGreaterThan(4);
    w.doors.find((d) => d.spec.id === 'slider')!.interact();
    for (let i = 0; i < 120; i++) w.tick(0, false);
    w.route([[0, 2, 0.3]]);
  });

  it('swing back open instead of shutting on someone in the doorway', async () => {
    const w = await makeWorld(true);
    const d = w.doors.find((q) => q.spec.id === 'bedroom')!;
    w.start(-0.24, 3.3, 0.06);
    d.interact();
    for (let i = 0; i < 180; i++) w.tick(0, false);
    expect(d.isOpen).toBe(true);
    expect(d.blocking).toBe(false);
    w.route([[-2, 0.06, 3.3]]);
    d.interact();
    for (let i = 0; i < 180; i++) w.tick(0, false);
    expect(d.blocking).toBe(true);
  });

  it('swing toward the side the layout names', async () => {
    const w = await makeWorld(true);
    for (const d of w.doors.filter((q) => q.spec.type === 'door')) {
      const pivot = d.object.children[0];
      pivot.updateWorldMatrix(true, true);
      const tip = pivot.localToWorld(new THREE.Vector3(pivot.children[0].position.x * 2, 0, 0));
      const out = (tip.x - d.spec.center[0]) * d.spec.swing[0] + (tip.z - d.spec.center[2]) * d.spec.swing[1];
      expect(out, d.spec.id).toBeGreaterThan(d.spec.width * 0.95);
    }
  });

  it('open both leaves of the double door into the glasshouse, square to the wall', async () => {
    const d = (await makeWorld(true)).doors.find((q) => q.id === 'glasshouse')!;
    const tips = d.object.children.map((p) => { p.updateWorldMatrix(true, true); return p.localToWorld(new THREE.Vector3(p.children[0].position.x * 2, 0, 0)); });
    expect(tips).toHaveLength(2);
    [1.65, 3.25].forEach((z, i) => { expect(tips[i].x).toBeCloseTo(-6.8, 1); expect(Math.abs(tips[i].z - z)).toBeLessThan(0.08); });
  });

  it('close both leaves of the double door edge to edge', async () => {
    const d = (await makeWorld(false)).doors.find((q) => q.id === 'glasshouse')!;
    const mid = d.object.children.map((p) => { p.updateWorldMatrix(true, true); return p.localToWorld(p.children[0].position.clone()); });
    expect(mid.map((p) => +p.z.toFixed(2))).toEqual([2.05, 2.85]);
    for (const p of mid) expect(p.x).toBeCloseTo(-6);
  });

  it('do not shut on anybody standing where the leaves pass', async () => {
    const w = await makeWorld(true); const d = w.doors.find((q) => q.id === 'glasshouse')!;
    for (const [x, z, there] of [[-6.5, 1.9, true], [-6.6, 3.0, true], [-7.3, 2.45, false], [-5.2, 1.4, false]] as const) expect(inSwing({ x, y: 0.3, z }, d.spec), `${x} ${z}`).toBe(there);
    expect(inSwing({ x: -6.5, y: 4, z: 1.9 }, d.spec)).toBe(false);
    w.start(-6.6, 0.3, 3.0); d.interact();
    for (let i = 0; i < 180; i++) w.tick(0, false);
    expect(d.isOpen).toBe(true);
    w.route([[-8, 2.45, 0.3]]); d.interact();
    for (let i = 0; i < 180; i++) w.tick(0, false);
    expect(d.blocking).toBe(true);
  });

  it('hide the empty hall behind the double door until the furniture is there', () => {
    const b = blindPlaces().find((p) => Math.abs(p.at.z - 2.45) < 0.01 && p.at.y < 3)!;
    expect(b.at.x).toBeCloseTo(-5.705); expect(b.at.y).toBeCloseTo(2.85); expect(b.size.z).toBeCloseTo(1.7);
  });
});
