import { beforeAll, describe, expect, it } from 'vitest';
import { groundHeight } from '../src/layout/grounds';
import { expandHouse } from '../src/layout/house';
import { Footing } from '../src/world/footing';
import { makeWorld } from './helpers';

let ground: Footing;
beforeAll(async () => { const { physics } = await makeWorld(); ground = new Footing(physics); });

describe('what feet stand on', () => {
  it('knows floors, boards, rugs and bare ground', () => {
    expect(ground.height(-1, 5.5, 0.3)).toBeCloseTo(0.3, 3); expect(ground.height(3, 20, -0.55)).toBeCloseTo(-0.55, 3); expect(ground.height(0.5, 0.2, 0.3)).toBeCloseTo(0.3, 3);
    expect(ground.height(-3.3, 1.0, 0.3)).toBeCloseTo(0.32, 3); expect(ground.height(2.8, -0.16, 3.3)).toBeCloseTo(3.312, 3);
    for (const [x, z] of [[1.2, 12], [-15, 15], [-24, 12], [20, 21]]) expect(ground.height(x, z, groundHeight(x, z)), `${x}, ${z}`).toBeCloseTo(groundHeight(x, z), 6);
  });

  it('finds nothing off an edge, under furniture or in a wall', () => {
    // Beyond the end of the jetty, off the roof; the sofa; the wall behind the bed.
    expect(ground.height(3, 24.2, -0.55)).toBeNull(); expect(ground.height(0, 5.2, 6.3)).toBeNull(); expect(ground.height(-3.4, -1.45, 0.3)).toBeNull(); expect(ground.height(-3.4, -4.95, 3.3)).toBeNull();
  });

  it('steps down from the deck and up again', () => {
    const { solids } = expandHouse(); void solids; const y = groundHeight(-6.2, 6); expect(ground.height(-6.2, 6, 0.3)).toBeCloseTo(y, 3); expect(ground.height(-5, 6, y)).toBeCloseTo(0.3, 3);
  });

  it('has a flat tread under every foot on the stairs, on the storey one is on', () => {
    // Up the first flight along -z, back along +z; the ramp one walks on goes through the edges of the treads.
    for (const [lower, y0] of [['f1', 0.3], ['f2', 3.3]] as const) {
      const rise = 3 / 17; const at = (x: number, z: number, near: number) => ground.tread(x, z, near);
      for (let i = 1; i < 9; i++) { const z = -0.95 - (i - 0.5) * 0.3; const t = at(6.5, z, y0 + i * rise)!; expect(t, `${lower} ${i}`).not.toBeNull(); expect(t.y).toBeCloseTo(y0 + i * rise, 5); expect(t.up).toBe(-1); expect(t.z1 - t.z0).toBeCloseTo(0.3, 5); expect(ground.height(6.5, z, y0 + i * rise - 0.2)).toBeCloseTo(t.y, 5); }
      for (let i = 1; i < 8; i++) { const z = -3.35 + (i - 0.5) * 0.3; const t = at(5.0, z, y0 + (9 + i) * rise)!; expect(t.y).toBeCloseTo(y0 + (9 + i) * rise, 5); expect(t.up).toBe(1); }
      expect(at(6.5, -4.2, y0 + 9 * rise)).toBeNull(); expect(ground.height(6.5, -4.2, y0 + 9 * rise)).toBeCloseTo(y0 + 9 * rise, 3);
    }
    // Two treads ahead count, the flight overhead does not.
    expect(ground.tread(6.5, -1.1 - 0.6, 0.3 + 3 / 17)!.y).toBeCloseTo(0.3 + 3 * 3 / 17, 5); expect(ground.tread(6.5, 0.5, 0.3)).toBeNull(); expect(ground.tread(5.0, -1.2, 0.3)).toBeNull();
  });

  it('has shoes go some way down into snow', () => {
    ground.snow = () => 0.07; expect(ground.height(-1, 5.5, 0.3)).toBeGreaterThan(0.32); expect(ground.height(-1, 5.5, 0.3)).toBeLessThan(0.35); ground.snow = null;
  });
});
