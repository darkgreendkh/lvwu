import { describe, expect, it } from 'vitest';
import { Weathered } from '../src/person/Weathered';

const run = (w: Weathered, seconds: number, falls: 'rain' | 'snow' | null, dt = 1 / 30): void => { for (let t = 0; t < seconds; t += dt) w.update(dt, falls); };
describe('out in the weather', () => {
  it('gets wet in the rain little by little, and dry again under a roof', () => {
    const w = new Weathered(); run(w, 5, 'rain'); expect(w.wet).toBeGreaterThan(0.02); expect(w.wet).toBeLessThan(0.3); run(w, 120, 'rain'); expect(w.wet).toBeGreaterThan(0.9); expect(w.wet).toBeLessThanOrEqual(1);
    run(w, 10, null); expect(w.wet).toBeGreaterThan(0.6); run(w, 200, null); expect(w.wet).toBeLessThan(0.02);
  });
  it('is snowed on, thinly; indoors that melts and leaves a little damp', () => {
    const w = new Weathered(); run(w, 8, 'snow'); expect(w.snow).toBeLessThan(0.4); run(w, 120, 'snow'); expect(w.snow).toBeGreaterThan(0.9); expect(w.wet).toBeLessThan(0.05); run(w, 40, null); expect(w.snow).toBe(0); expect(w.wet).toBeGreaterThan(0.05); expect(w.wet).toBeLessThan(0.4); run(w, 200, null); expect(w.wet).toBeLessThan(0.02);
  });
  it('is the same at ten pictures a second, and starts afresh in another scene', () => {
    const a = new Weathered(); const b = new Weathered(); run(a, 30, 'rain', 1 / 60); run(b, 30, 'rain', 0.1); expect(Math.abs(a.wet - b.wet)).toBeLessThan(0.02); a.reset(); expect(a.wet).toBe(0); expect(a.snow).toBe(0);
  });
});
