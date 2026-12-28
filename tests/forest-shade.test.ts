import { describe, expect, it } from 'vitest';
import { castsWithin, shadeReaches } from '../src/outdoors/forest';

describe('trees that throw a live shadow', () => {
  const west = { x: -1, y: 0 }; const casts = castsWithin(12);
  it('are all those close by', () => { for (const [x, z] of [[20, 0], [-20, 0], [0, 25], [0, -25]]) expect(shadeReaches(x, z, casts, west)).toBe(true); });
  it('are the farther ones only toward the sun', () => {
    expect(casts).toBeGreaterThan(60);
    expect(shadeReaches(-60, 0, casts, west)).toBe(true); expect(shadeReaches(-50, 28, casts, west)).toBe(true);
    expect(shadeReaches(60, 0, casts, west)).toBe(false); expect(shadeReaches(-20, 50, casts, west)).toBe(false); expect(shadeReaches(-casts, 0, casts, west)).toBe(false);
  });
});
