import * as THREE from 'three';
import { inflate } from '../render/unpack';

/** One of his motions: which pictures of him it is made of, and how fast it carries him on. */
export interface MonkClip { start: number; frames: number; loop: boolean; seconds: number; speed: number }
export type MonkClipName = 'stand' | 'walk' | 'walkb' | 'sweep' | 'greet' | 'greetb' | 'incense' | 'bell' | 'water' | 'sitdown' | 'sit';
interface Meta {
  bones: { name: string; at: [number, number, number] }[]; fps: number; clips: Record<MonkClipName, MonkClip>; props: string[];
  robe: { keep: number; scaleP: number[]; scaleN: number[]; cloth: number; band: number; beads: number };
  arrays: Record<string, [type: string, from: number, count: number]>;
}
/** The old monk as blender/monk.py left him in monk.bin. */
export interface MonkData { meta: Meta; get<T extends ArrayLike<number>>(name: string): T; skin: THREE.Texture; relief: THREE.Texture; eye: THREE.Texture }

const TYPES = { float32: Float32Array, int16: Int16Array, uint16: Uint16Array, int8: Int8Array, uint8: Uint8Array } as const;

export function openMonk(raw: Uint8Array<ArrayBuffer>): Pick<MonkData, 'meta' | 'get'> {
  const long = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true); const meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + long))) as Meta; const base = raw.byteOffset + 4 + long;
  return { meta, get<T>(name: string): T { const [type, from, count] = meta.arrays[name]; return new TYPES[type as keyof typeof TYPES](raw.buffer, base + from, count) as T; } };
}

export async function fetchMonk(manager: THREE.LoadingManager): Promise<MonkData> {
  const at = '/assets/monk/'; const loader = new THREE.TextureLoader(manager);
  const [raw, skin, relief, eye] = await Promise.all([fetch(`${at}monk.bin`).then((r) => { if (!r.ok) throw new Error('这些素材没能加载：monk.bin'); return r.arrayBuffer(); }).then(inflate), ...['skin_color', 'skin_normal', 'eye_color'].map((n) => loader.loadAsync(`${at}${n}.webp`))]);
  for (const t of [skin, eye]) t.colorSpace = THREE.SRGBColorSpace; for (const t of [skin, relief]) t.anisotropy = 8;
  return { ...openMonk(raw), skin, relief, eye };
}
