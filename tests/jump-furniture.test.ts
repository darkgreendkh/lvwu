import { describe, expect, it } from 'vitest';
import { hop, makeWorld } from './helpers';

const [F2, F3] = [3.3, 6.3]; const DTS = [1 / 144, 1 / 60, 1 / 30, 0.1];

describe('furniture flat enough to stand on', () => {
  it.each([
    ['bed from the side', [-1.9, F2, -3.2], [-3.4, -3.2], F2 + 0.55], ['bed-bench from the room', [-3.75, F2, -1.4], [-3.75, -2.3], F2 + 0.45], ['lounger from its foot', [-1.4, F3, 3.3], [-1.4, 1.9], F3 + 0.4], ['the other lounger from the side', [1.2, F3, 2.1], [0.35, 2.1], F3 + 0.4],
  ] as [string, [number, number, number], [number, number], number][])('%s: one jump up, not by walking, and off again', async (_name, from, to, top) => {
    const w = await makeWorld(); const { player } = w;
    w.start(...from); w.face(...to); for (let i = 0; i < 90; i++) w.tick(1, false); expect(player.position.y).toBeLessThan(from[1] + 0.06);
    for (const dt of DTS) {
      w.start(...from); w.face(...to); for (let t = 0; t < 1.2; t += dt) w.tick(1, false, dt); player.jump(); for (let t = 0; t < 0.6 && !(player.onGround && player.position.y > top - 0.05); t += dt) w.tick(1, false, dt); for (let t = 0; t < 0.6; t += dt) w.tick(0, false, dt);
      expect(player.position.y, `${dt}`).toBeCloseTo(top, 1); expect(player.onGround).toBe(true);
    }
    w.face(from[0], from[2]); for (let i = 0; i < 90; i++) w.tick(1, false); expect(player.position.y).toBeCloseTo(from[1], 1);
  });

  it('leaves the pillows, the blankets and the raised backs alone', async () => {
    const w = await makeWorld(); const { player } = w;
    w.start(-3.4, F2 + 0.6, -3.2); w.face(-3.4, -6); for (let i = 0; i < 150; i++) { player.jump(); w.tick(1, true); } expect(player.position.z).toBeGreaterThan(-3.95 + 0.2);
    w.start(-3.8, F2 + 0.5, -2.3); w.face(0, -2.3); for (let i = 0; i < 20; i++) { w.tick(1, false); if (player.position.y > F2 + 0.4) expect(player.position.x).toBeLessThan(-3.28 - 0.2); }
    w.start(-1.4, F3 + 0.45, 2.2); w.face(-1.4, -3); for (let i = 0; i < 150; i++) { player.jump(); w.tick(1, true); } expect(player.position.z).toBeGreaterThan(1.37 + 0.2);
  });

  it('does not help anybody over the rail of the terrace', async () => {
    const w = await makeWorld();
    for (const x of [-1.4, 0.35]) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; hop(w, [x, F3 + 0.45, 2.2], [x + Math.cos(a), 2.2 + Math.sin(a)], { run: true, dt: 1 / 30, time: 3 }); expect(w.player.position.y, `${x} ${i}`).toBeGreaterThan(F3 - 0.05); }
  });
});
