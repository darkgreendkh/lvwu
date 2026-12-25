import type { RoomId } from '../world/rooms';

/** How a room answers: seconds until its echo has died away, how much of it one hears, and the pitch above which its walls swallow it. */
export interface Echo { seconds: number; wet: number; bright: number; /** Metres to the walls around, for the first few distinct reflections. */ walls: number[] }

/** Wood and cloth answer softly; the bathroom's tiles ring; books and the bed swallow nearly everything. */
export const ECHOES: Record<RoomId | 'glasshouse', Echo> = {
  hall: { seconds: 0.62, wet: 0.2, bright: 3600, walls: [2.7, 3.9, 4.6, 6.3] },
  landing: { seconds: 0.7, wet: 0.24, bright: 3200, walls: [1.1, 2.7, 3.4, 5.2] },
  bed: { seconds: 0.36, wet: 0.13, bright: 2400, walls: [2.4, 2.7, 3.6] },
  study: { seconds: 0.4, wet: 0.13, bright: 2600, walls: [1.8, 2.7, 3.3] },
  bath: { seconds: 1.05, wet: 0.38, bright: 6500, walls: [1.2, 1.7, 2.7, 3.1] },
  // Stone and glass all round, broken up by leaves.
  glasshouse: { seconds: 0.5, wet: 0.24, bright: 6200, walls: [2.1, 2.3, 3.4, 4.6] },
};

/** The room's answer to a single clap, for the left and the right ear: a few distinct reflections, then a tail that dies away and grows duller. Loudness 1 in all. */
export function clap(rate: number, { seconds, bright, walls }: Echo, random: () => number = seeded(7)): [Float32Array, Float32Array] {
  const n = Math.ceil(rate * seconds * 1.1);
  const ear = (side: number): Float32Array => {
    const out = new Float32Array(n);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // Down by 60 dB after `seconds`; high notes go first.
      const pass = 1 - Math.exp((-2 * Math.PI * bright * Math.exp(-1.6 * t / seconds)) / rate);
      low += pass * ((random() * 2 - 1) - low);
      out[i] = low * Math.exp((-6.9 * t) / seconds) * Math.min(1, t / 0.012);
    }
    let sum = 0;
    for (const v of out) sum += v * v;
    const tail = 0.75 / Math.sqrt(sum);
    for (let i = 0; i < n; i++) out[i] *= tail;
    walls.forEach((m, k) => { const i = Math.round(((2 * m) / 343 + side * 0.0004 * (k % 2 ? 1 : -1)) * rate); if (i >= 0 && i < n) out[i] += 0.4 / (k + 1.4); });
    return out;
  };
  return [ear(-1), ear(1)];
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
