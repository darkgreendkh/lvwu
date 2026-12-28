import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GATE, SWING, gateDoor, gatePoint } from '../src/layout/porch';
import { inSwing } from '../src/interact/doorShut';
import { Swing, sway } from '../src/world/Swing';
import { makeWorld } from './helpers';

describe('the bench on ropes', () => {
  it('sways a few times when somebody sits down, a few centimetres, and hangs still within ten seconds', () => {
    let turns = 0; let most = 0; let last = 0;
    for (let t = 0; t < 12; t += 0.01) { const v = sway(t); most = Math.max(most, Math.abs(v)); if (v * last < 0) turns++; if (v) last = v; expect(Math.abs(sway(t + 0.01) - v)).toBeLessThan(0.0012); if (t > 9) expect(v).toBe(0); }
    expect(most).toBeGreaterThan(0.015); expect(most).toBeLessThan(0.03); expect(turns).toBeGreaterThanOrEqual(4);
  });

  it('takes along whoever sits on it, creaks three times, and is quiet when nobody has touched it', () => {
    const s = new Swing(); const node = new THREE.Object3D(); s.attach(node); const heard: number[] = []; s.onCreak = (g) => { heard.push(g); };
    const home = s.seat.position.clone(); expect(s.update(1 / 60)).toBe(false); expect(node.rotation.x).toBe(0);
    s.push(); let far = 0; let moved = 0; let t = 0; while (s.update(1 / 60) && t < 20) { t += 1 / 60; far = Math.max(far, s.seat.position.distanceTo(home)); if (Math.abs(node.rotation.x) > 1e-4) moved++; }
    expect(t).toBeLessThan(10); expect(far).toBeLessThan(0.03); expect(moved).toBeGreaterThan(200); expect(heard).toHaveLength(3); expect(heard[2]).toBeLessThan(heard[0]);
    expect(s.seat.position.distanceTo(home)).toBeLessThan(1e-6); expect(node.rotation.x).toBeCloseTo(0);
    // The bench and the seat swing the same way: forward is north.
    s.push(); s.update(0.6); const low = new THREE.Vector3(0, -1, 0).applyEuler(node.rotation); expect(Math.sign(low.z)).toBe(Math.sign(s.seat.position.z - SWING.z)); expect(low.z).toBeLessThan(0);
  });

  it.each([1 / 60, 0.1])('lets one get up in mid-swing, or before one has quite sat down, onto the boards (%f)', async (dt) => {
    for (const after of [0.4, 1.2, 3.2]) {
      const w = await makeWorld(true); const s = new Swing(); const { player } = w; s.onSit = (seat) => player.sit(seat); player.onSitChange = ({ sitting }) => { if (sitting) s.push(); };
      w.start(-3.2, 0.3, -7.2); s.interact(); let t = 0; for (; t < after; t += dt) { w.tick(0, false, dt); s.update(dt); }
      for (; t < after + 6; t += dt) { w.tick(1, false, dt); s.update(dt); if (!player.sitting) break; }
      expect(player.sitting, `after ${after}`).toBe(false); expect(player.position.y).toBeCloseTo(0.3, 1);
      w.route([[-1.1, -6, 0.3]], false, dt);
    }
  });
});

describe('the gate', () => {
  it('stands open at the angles of the design', async () => {
    const d = (await makeWorld(true)).doors.find((q) => q.id === 'gate')!;
    const tips = d.object.children.map((p) => { p.updateWorldMatrix(true, true); return p.localToWorld(new THREE.Vector3(p.children[0].position.x * 2, 0, 0)); });
    [[-0.69 + 0.69 * Math.cos(74 * Math.PI / 180), 0.02 + 0.69 * Math.sin(74 * Math.PI / 180)], [0.69 - 0.69 * Math.cos(52 * Math.PI / 180), 0.02 + 0.69 * Math.sin(52 * Math.PI / 180)]].forEach(([x, z], i) => { const [wx, wz] = gatePoint(x, z); expect(Math.hypot(tips[i].x - wx, tips[i].z - wz), `${i}`).toBeLessThan(0.02); });
  });

  it('keeps one out while shut, lets one through once open, from either side', async () => {
    const w = await makeWorld(true); const d = w.doors.find((q) => q.id === 'gate')!; const out = gatePoint(0, -1.3); const home = gatePoint(0, 1.7);
    w.start(out[0], GATE.y + 0.3, out[1]); w.route([home]); w.route([out]);
    d.interact(); for (let i = 0; i < 90; i++) w.tick(0, false); expect(d.blocking).toBe(true); expect(() => w.route([home])).toThrow(/stuck/);
    d.interact(); for (let i = 0; i < 90; i++) w.tick(0, false); w.route([out, home]);
  });

  it('does not shut on anybody in it, nor on one standing where its leaves pass', async () => {
    for (const [x, z] of [[0, 0], [-0.3, 0.45], [0.35, 0.8]]) {
      const w = await makeWorld(true); const d = w.doors.find((q) => q.id === 'gate')!; const at = gatePoint(x, z); w.start(at[0], GATE.y + 0.2, at[1]); const was = w.player.position.clone();
      d.interact(); for (let i = 0; i < 180; i++) w.tick(0, false); expect(d.isOpen, `${x} ${z}`).toBe(true); expect(Math.hypot(w.player.position.x - was.x, w.player.position.z - was.z)).toBeLessThan(0.05);
    }
    const far = gatePoint(0, -1.6); expect(inSwing({ x: far[0], y: GATE.y, z: far[1] }, gateDoor())).toBe(false);
  });
});
