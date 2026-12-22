import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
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
});
