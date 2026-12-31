import { describe, expect, it } from 'vitest';
import { groundHeight, shoreDistance, shorePoint } from '../src/layout/grounds';
import { gatePoint } from '../src/layout/porch';
import { hop, makeWorld } from './helpers';

const [F1, F2, F3] = [0.3, 3.3, 6.3];

describe('what a jump does not do', () => {
  it('gets nobody onto tables, chairs, sofas and the like', { timeout: 60_000 }, async () => {
    const w = await makeWorld();
    for (const f of w.house.furniture.filter((q) => q.solid === true && !/^(bed|bed-bench|lounger-[we])$/.test(q.id))) {
      const floor = f.level === 'f3' ? F3 : f.level === 'f2' ? F2 : F1; if (f.size[1] > 1 || Math.abs(f.base[1] - floor) > 0.05) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const from: [number, number, number] = [f.base[0] + dx * (f.size[0] / 2 + 0.55), floor, f.base[2] + dz * (f.size[2] / 2 + 0.55)]; w.start(...from); if (Math.abs(w.player.position.y - floor) > 0.05) continue;
        hop(w, from, [f.base[0], f.base[2]], { time: 1.3 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y, `${f.id} ${dx} ${dz}`).toBeLessThan(floor + 0.06);
      }
    }
  });

  it('keeps everybody on the terrace, out of the lake, on the jetty and off the walls of the gate', async () => {
    const w = await makeWorld(); const { player } = w;
    for (const [x, z] of [[0, 0.4], [-4.9, 1], [3, -4]]) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; hop(w, [x, F3, z], [x + Math.cos(a), z + Math.sin(a)], { run: true, dt: 1 / 30, time: 4 }); expect(player.position.y, `${x} ${z} ${i}`).toBeGreaterThan(F3 - 0.05); }
    for (let i = 0; i < 24; i++) { const [x, z] = shorePoint(i / 24, 3); if (Math.abs(x - 3) < 1.3 && z < 20) continue; hop(w, [x, 1.5, z], shorePoint(i / 24, -6), { run: true, dt: 1 / 30, time: 4 }); expect(shoreDistance(player.position.x, player.position.z), `shore ${i}`).toBeGreaterThan(-0.45); }
    for (const to of [[-20, 18], [20, 18], [3, 60]] as [number, number][]) { hop(w, [3, -0.55, 19], to, { run: true, time: 4 }); expect(player.position.y).toBeGreaterThan(-0.6); }
    const [ax, az] = gatePoint(2, 3); const [bx, bz] = gatePoint(2, -3); hop(w, [ax, 1.2, az], [bx, bz], { run: true, time: 3 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(player.position.y).toBeLessThan(groundHeight(player.position.x, player.position.z) + 0.5);
  }, 30000);
});
