import { inflate } from '../render/unpack';
import { FOOT, Pose, TOLD } from './rig';

export interface ClipInfo {
  loop: boolean; seconds: number; frames: number;
  /** Of a gait: how fast the ground goes by, in legs a second; 1 forward, -1 backward; for what share of a round either foot is on the ground. */
  speed: number; ahead: 1 | -1; up: number;
}
/** The gaits: in each the left foot touches the ground at 0 and the right one at a half. */
export const GAITS = ['walk', 'run', 'back', 'crouch'] as const;
export type GaitName = (typeof GAITS)[number];

/** Numbers in a picture of motion: the turns, the hips, the feet. */
const HIPS = TOLD.length * 4; const FEET = HIPS + 3; const WIDE = FEET + 2 * FOOT; const FINE = 8000;

/** What people did in front of cameras, cut to length by scripts/motions.py. */
export class Clips {
  private constructor(private readonly told: Record<string, ClipInfo>, private readonly numbers: Record<string, Float32Array>) {}

  static async open(packed: ArrayBuffer): Promise<Clips> {
    const raw = await inflate(packed); const long = new DataView(raw.buffer).getUint32(0, true); const { joints, clips } = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + long))) as { joints: string[]; clips: Record<string, ClipInfo> };
    if (joints.join() !== TOLD.join()) throw new Error('动作文件和骨架对不上');
    const numbers: Record<string, Float32Array> = {}; let at = 4 + long;
    for (const [name, { frames }] of Object.entries(clips)) {
      const out = new Float32Array(frames * WIDE); const n = frames * WIDE;
      // Each number's run through time, as steps from one picture to the next; first all low bytes, then all high ones.
      for (let c = 0; c < WIDE; c++) { let last = 0; const scale = c < HIPS ? 1 / 32767 : 1 / FINE; for (let f = 0; f < frames; f++) { const k = at + c * frames + f; last = ((last + (raw[k] | (raw[k + n] << 8))) << 16) >> 16; out[f * WIDE + c] = last * scale; } }
      at += 2 * n; numbers[name] = out;
    }
    return new Clips(clips, numbers);
  }

  static async load(url: string): Promise<Clips> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return Clips.open(await r.arrayBuffer()); }

  get names(): string[] { return Object.keys(this.told); }
  info(name: string): ClipInfo { const i = this.told[name]; if (!i) throw new Error(`没有这段动作：${name}`); return i; }

  /** Which pictures are around a moment (0..1 of the whole), and their shares: a smooth curve through four of them. */
  private around(name: string, t: number): { data: Float32Array; at: [number, number, number, number]; w: [number, number, number, number] } {
    const { loop, frames } = this.info(name); const x = loop ? (t - Math.floor(t)) * frames : Math.min(1, Math.max(0, t)) * (frames - 1); const i = Math.min(Math.floor(x), loop ? frames - 1 : Math.max(0, frames - 2)); const u = x - i;
    const pick = (k: number): number => (loop ? (k + frames) % frames : Math.min(frames - 1, Math.max(0, k))) * WIDE; const u2 = u * u; const u3 = u2 * u;
    return { data: this.numbers[name], at: [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)], w: [(-u3 + 2 * u2 - u) / 2, (3 * u3 - 5 * u2 + 2) / 2, (-3 * u3 + 4 * u2 + u) / 2, (u3 - u2) / 2] };
  }

  /** The pose at a moment, 0..1 of the whole. Fingers are not recorded: they stay as they are in `out`. */
  sample(name: string, t: number, out: Pose): Pose {
    const { data, at, w } = this.around(name, t);
    out.turn.forEach((q, j) => {
      const c = j * 4; let x = 0; let y = 0; let z = 0; let s = 0; const o = at[1] + c;
      for (let k = 0; k < 4; k++) { const p = at[k] + c; const same = data[p] * data[o] + data[p + 1] * data[o + 1] + data[p + 2] * data[o + 2] + data[p + 3] * data[o + 3] < 0 ? -w[k] : w[k]; x += data[p] * same; y += data[p + 1] * same; z += data[p + 2] * same; s += data[p + 3] * same; }
      q.set(x, y, z, s).normalize();
    });
    const read = (c: number): number => data[at[0] + c] * w[0] + data[at[1] + c] * w[1] + data[at[2] + c] * w[2] + data[at[3] + c] * w[3];
    out.hips.set(read(HIPS), read(HIPS + 1), read(HIPS + 2)); for (let i = 0; i < 2 * FOOT; i++) out.feet[i] = read(FEET + i); return out;
  }

  /** Only what one foot does at a moment. */
  foot(name: string, t: number, foot: 0 | 1, out: Float64Array): Float64Array {
    const { data, at, w } = this.around(name, t); const o = FEET + foot * FOOT; for (let i = 0; i < FOOT; i++) { const c = o + i; out[i] = data[at[0] + c] * w[0] + data[at[1] + c] * w[1] + data[at[2] + c] * w[2] + data[at[3] + c] * w[3]; } return out;
  }
}
