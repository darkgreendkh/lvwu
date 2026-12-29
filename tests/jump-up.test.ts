import { describe, expect, it } from 'vitest';
import { groundHeight } from '../src/layout/grounds';
import { hop, makeWorld } from './helpers';

const [F1] = [0.3]; const DTS = [1 / 144, 1 / 60, 1 / 30, 0.1];

describe('getting up in one go', () => {
  /** Boards 30 cm high, away from their steps: from where, and which way. */
  const EDGES: [string, [number, number, number], [number, number]][] = [
    ['porch, west of the step', [-4.2, 0.1, -9.2], [-4.2, -6.9]], ['porch, right by the wall', [-3.2, 0.1, -9.2], [-3.2, -6]],
    ['deck, east of the step', [4.5, 0.1, 9.1], [4.5, 5.5]], ['deck, west of the step', [-3.8, 0.1, 9.1], [-3.8, 5.6]], ['deck from the east', [8.5, 0.1, 6], [4, 6]],
  ];
  it.each(EDGES)('%s: not walking, but jumping, at any frame rate, walking or running', async (_name, from, to) => {
    const w = await makeWorld();
    w.start(...from); w.face(...to); for (let i = 0; i < 180; i++) w.tick(1, true); expect(w.player.position.y).toBeLessThan(0.15);
    for (const dt of DTS) for (const run of [false, true]) { hop(w, from, to, { dt, run, time: 2 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y, `${dt} ${run}`).toBeGreaterThan(F1 - 0.02); }
    // Standing right against it, with one single jump.
    w.start(...from); w.face(...to); for (let i = 0; i < 150; i++) w.tick(1, false); w.player.jump(); for (let i = 0; i < 40; i++) w.tick(1, false); expect(w.player.position.y).toBeGreaterThan(F1 - 0.02);
  });

  it('from the grass onto the upper board over the low step, and up to the tea house', async () => {
    const w = await makeWorld(); hop(w, [-1.1, 0.1, -9.4], [-1.1, -6], { run: true, first: 0.25, time: 0.8 }); expect(w.player.position.y).toBeGreaterThan(F1 - 0.02);
    // Onto the east end of its veranda, 41 cm up.
    const from: [number, number, number] = [13.1, groundHeight(13.1, -35.2) + 0.2, -35.2]; w.start(...from); w.face(9.4, -34.02); for (let i = 0; i < 120; i++) w.tick(1, false); expect(w.player.position.y).toBeLessThan(6.5);
    hop(w, from, [9.4, -34.02], { time: 1.5 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y).toBeCloseTo(6.735, 1);
  });

  it('works on the stairs of the house without getting past them', async () => {
    const w = await makeWorld(); hop(w, [6.55, F1, -0.4], [6.55, -4.1], { time: 4 }); for (let i = 0; i < 40; i++) w.tick(0, false); expect(w.player.position.y).toBeCloseTo(F1 + 1.588, 1);
  });
});
