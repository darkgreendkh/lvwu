import { describe, expect, it } from 'vitest';
import { Pace, isWeak } from '../src/render/pace';

/** Runs `n` frames on a machine whose frame takes `ms(share)`. */
const run = (p: Pace, n: number, ms: (share: number) => number): number => { let changes = 0; for (let i = 0; i < n; i++) if (p.frame(ms(p.share))) changes++; return changes; };

describe('pace', () => {
  it('leaves a smooth picture alone', () => { const p = new Pace(); expect(run(p, 3000, () => 16.7)).toBe(0); expect(p.share).toBe(1); });
  it('gives up sharpness while the graphics card is too slow, and settles', () => {
    const p = new Pace();
    // Time goes with the number of pixels; vsync rounds it up.
    run(p, 1200, (s) => (24 * s * s > 16.7 ? 24 * s * s + 6 : 16.7));
    expect(p.share).toBeLessThan(0.9);
    expect(24 * p.share * p.share).toBeLessThan(16.7);
  });
  it('takes it back when the load is gone', () => { const p = new Pace(); run(p, 200, (s) => 30 * s); expect(p.share).toBeLessThan(1); run(p, 6000, () => 16.7); expect(p.share).toBe(1); });
  it('does not blur a picture that is slow for another reason', () => { const p = new Pace(); run(p, 1000, () => 30); expect(p.share).toBe(1); });
  it('tries the sharper picture ever more rarely when it keeps being too much', () => {
    const p = new Pace(); const slow = (s: number): number => (s > 0.95 ? 30 : 16.7);
    run(p, 600, slow);
    expect(run(p, 20000, slow)).toBeLessThan(14);
  });
  it('knows slow graphics cards by name', () => {
    expect(isWeak('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(isWeak('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(isWeak('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028E0) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isWeak('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
  });
  it('ignores breaks', () => { const p = new Pace(); run(p, 59, () => 16.7); expect(p.frame(5000)).toBe(false); expect(run(p, 100, () => 16.7)).toBe(0); });
});
