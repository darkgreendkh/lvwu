import { describe, expect, it } from 'vitest';
import { along, lineDistance } from '../src/layout/grounds';

describe('how far away a line is', () => {
  it('is found without looking at every piece, and is still the nearest of all', () => {
    const line = along([[0, 0], [8, 3], [12, -6], [30, -4], [31, 14], [4, 22]], 24); let s = 3; const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647) * 90 - 30;
    for (let k = 0; k < 800; k++) {
      const [x, z] = [r(), r()]; let least = Infinity;
      for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1]; const dx = line[i][0] - ax; const dz = line[i][1] - az; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); least = Math.min(least, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
      expect(lineDistance(line, x, z)).toBeCloseTo(least, 9);
    }
  });
});
