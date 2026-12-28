import * as THREE from 'three';
import { ECHOES, clap } from './echo';
import { Deck } from './Deck';
import { glide, rampTo } from './ramp';
import { roomAt } from '../world/rooms';
import type { Song } from './songs';
import { HEARTH, type Levels, type Surface } from './soundscape';

const POOLS = {
  wood: ['steps/wood-1', 'steps/wood-2', 'steps/wood-3', 'steps/wood-4'],
  stone: ['steps/stone-1', 'steps/stone-2', 'steps/stone-3', 'steps/stone-4'],
  gravel: ['steps/gravel-1', 'steps/gravel-2', 'steps/gravel-3', 'steps/gravel-4'],
  grass: ['steps/grass-1', 'steps/grass-2', 'steps/grass-3', 'steps/grass-4'],
  earth: ['steps/earth-1', 'steps/earth-2', 'steps/earth-3', 'steps/earth-4'],
  snow: ['steps/snow-1', 'steps/snow-2', 'steps/snow-3', 'steps/snow-4'],
  doorOpen: ['sfx/door-open-1', 'sfx/door-open-2'],
  doorClose: ['sfx/door-close'],
  slide: ['sfx/glass-door'],
  switch: ['sfx/switch-1', 'sfx/switch-2'],
  chair: ['sfx/chair'],
  cloth: ['sfx/cloth-1', 'sfx/cloth-2'],
  cushion: ['sfx/pillow'],
  match: ['sfx/light-2'],
  woodBird: ['birds/bird-1', 'birds/bird-2', 'birds/bird-3', 'birds/bird-4'],
  sparrow: ['birds/sparrow-1', 'birds/sparrow-2', 'birds/sparrow-3'],
  cricket: ['wildlife/cricket-1', 'wildlife/cricket-2', 'wildlife/cricket-3'],
  frog: ['wildlife/frog-1', 'wildlife/frog-2', 'wildlife/frog-3'],
  quack: ['made/quack-1', 'made/quack-2', 'made/quack-3'],
  oar: ['made/oar-1', 'made/oar-2', 'made/oar-3'],
  rope: ['made/rope-1', 'made/rope-2'],
  bell: ['made/bell'],
  sweep: ['made/sweep-1', 'made/sweep-2'],
  page: ['made/page-1', 'made/page-2'],
  meow: ['made/meow'],
  knob: ['made/knob'],
  pour: ['made/pour'],
  shutter: ['made/shutter'],
  fridgeOpen: ['made/fridge-open'],
  fridgeClose: ['made/fridge-close'],
} satisfies Record<string, string[]>;
export type Cue = keyof typeof POOLS;

/** Only what the weather and the hearth make: the lake is still, and the user wants no wind. */
const LOOPS = { rain: 'ambience/rain-open', rainIndoors: 'ambience/rain-greenhouse', fire: 'ambience/fireplace' } as const;
/** Heard inside the house itself, not through its walls. */
const INDOORS: ReadonlySet<keyof typeof LOOPS> = new Set(['rainIndoors', 'fire']);
/** Every file is brought to the same loudness first, then to these. */
const LOOP_GAIN: Record<keyof typeof LOOPS, number> = { rain: 0.62, rainIndoors: 0.34, fire: 0.5 };
const CUE_GAIN: Record<Cue, number> = {
  wood: 0.3, stone: 0.24, gravel: 0.32, grass: 0.26, earth: 0.3, snow: 0.34,
  doorOpen: 0.32, doorClose: 0.5, slide: 0.4, switch: 0.26, chair: 0.22, cloth: 0.2, cushion: 0.3, match: 0.35, woodBird: 0.3, sparrow: 0.2, cricket: 0.1, frog: 0.16,
  quack: 0.3, oar: 0.26, rope: 0.14, bell: 0.55, sweep: 0.12, page: 0.2, meow: 0.26, knob: 0.2, pour: 0.3, shutter: 0.25, fridgeOpen: 0.34, fridgeClose: 0.42,
};
/** What sounds from one spot for as long as something goes on. Fetched the first time it is wanted. */
const HELD = {
  kettle: { files: ['made/kettle'], gain: 0.3 }, whistle: { files: ['made/whistle'], gain: 0.12 }, purr: { files: ['made/purr'], gain: 0.4 },
  fridge: { files: ['made/fridge-hum'], gain: 0.07 },
  /** What it plays comes from `deck`. */ radio: { files: [], gain: 0.55 },
} as const;
export type Held = keyof typeof HELD;
/** The radio's own pieces. */
export const PIECES: readonly Song[] = ([['lakeside', '湖边'], ['after-rain', '雨后'], ['by-the-fire', '炉火边']] as const).map(([id, title]) => ({ path: `made/radio-${id}`, title, open: async () => url(`made/radio-${id}`) }));
const LOOP_RMS = 0.1;
const CUE_PEAK = 0.8;
const MASTER = 0.9;
const PAUSED = 0.35;
/** Seconds between bird calls. */
const CALLS: [number, number] = [2.2, 8];
const OPEN_AIR = 18000;
const MUFFLED = 700;

const url = (name: string): string => `${import.meta.env.BASE_URL}audio/${name}.${name.startsWith('made/') ? 'mp3' : 'm4a'}`;

/**
 * All sound of the place. Silent until `unlock()` (browsers want a click first), and silent for good about any file
 * that will not load. Outdoor sounds share one filter that closes as the player goes indoors.
 */
export class Sound {
  /** Plays what the radio plays. */
  readonly deck = new Deck();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private outside!: BiquadFilterNode;
  /** Whatever sounds inside the house also goes in here, and comes back from the walls of the room one stands in. */
  private walls!: GainNode;
  private readonly rooms = new Map<keyof typeof ECHOES, GainNode>();
  private readonly loops = new Map<keyof typeof LOOPS, GainNode>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly files = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly lastPick = new Map<Cue, number>();
  private paused = true;
  private hidden = false;
  private volume: number;
  private nextCall = 0;
  private birds = 0;
  private singers = 1;
  private crickets = 0;
  private frogs = 0;
  private suspend: ReturnType<typeof setTimeout> | undefined;
  private readonly ear = new THREE.Vector3();

  constructor(volume = 1) {
    this.volume = volume;
    for (const name of [...Object.values(LOOPS), ...Object.values(POOLS).flat()]) this.files.set(name, fetchBytes(url(name)));
    document.addEventListener('visibilitychange', () => this.hide(document.visibilityState === 'hidden'));
  }

  /** Call from a click or key press. */
  unlock(): void {
    if (this.ctx) { if (!this.hidden) void this.ctx.resume().catch(() => {}); return; }
    let ctx: AudioContext;
    try { ctx = new AudioContext(); } catch (err) { console.warn('Audio unavailable:', err); return; }
    this.ctx = ctx;
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -8, knee: 8, ratio: 8, attack: 0.005, release: 0.3 });
    const rumble = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 40, Q: 0.7 });
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(rumble).connect(limiter).connect(ctx.destination);
    this.outside = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN_AIR, Q: 0.3 });
    this.outside.connect(this.master);
    this.walls = new GainNode(ctx);
    for (const [id, echo] of Object.entries(ECHOES) as [keyof typeof ECHOES, (typeof ECHOES)[keyof typeof ECHOES]][]) {
      const buffer = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(ctx.sampleRate * echo.seconds * 1.1), sampleRate: ctx.sampleRate });
      clap(ctx.sampleRate, echo).forEach((side, i) => buffer.copyToChannel(side as Float32Array<ArrayBuffer>, i));
      const heard = new GainNode(ctx, { gain: 0 });
      this.walls.connect(new ConvolverNode(ctx, { buffer, disableNormalization: true })).connect(heard).connect(this.master);
      this.rooms.set(id, heard);
    }
    for (const key of Object.keys(LOOPS) as (keyof typeof LOOPS)[]) {
      const gain = new GainNode(ctx, { gain: 0 });
      if (key === 'fire') {
        // From where the hearth is; how loud it is there, `levelsAt` has already reckoned.
        const hearth = new PannerNode(ctx, { panningModel: 'HRTF', rolloffFactor: 0, positionX: HEARTH.x, positionY: HEARTH.y, positionZ: HEARTH.z });
        gain.connect(hearth); hearth.connect(this.master); hearth.connect(this.walls);
      } else gain.connect(INDOORS.has(key) ? this.master : this.outside);
      this.loops.set(key, gain);
    }
    this.nextCall = ctx.currentTime + 3;
    void this.decode(ctx);
    this.level(2.5);
  }

  private async decode(ctx: AudioContext): Promise<void> {
    await Promise.all([...this.files].map(async ([name, file]) => {
      const bytes = await file;
      if (!bytes) return;
      try {
        const buffer = await ctx.decodeAudioData(bytes);
        const key = (Object.keys(LOOPS) as (keyof typeof LOOPS)[]).find((k) => LOOPS[k] === name);
        even(buffer, key !== undefined);
        this.buffers.set(name, buffer);
        if (key) {
          const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
          src.connect(this.loops.get(key)!);
          src.start(0, Math.random() * buffer.duration);
        }
      } catch (err) { console.warn(`Sound ${name} could not be read:`, err); }
    }));
    this.files.clear();
  }

  setVolume(v: number): void { this.volume = v; this.level(0.1); }
  setPaused(paused: boolean): void { this.paused = paused; this.level(0.8); }

  private hide(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    clearTimeout(this.suspend);
    if (hidden) this.suspend = setTimeout(() => { this.deck.rest(true); void this.ctx?.suspend().catch(() => {}); }, 1200);
    else { void this.ctx.resume().catch(() => {}); this.deck.rest(false); }
    this.level(1);
  }

  private level(seconds: number): void {
    if (!this.ctx) return;
    // The slider follows the ear: half way sounds half as loud.
    rampTo(this.master.gain, this.hidden ? 0 : MASTER * this.volume ** 2 * (this.paused ? PAUSED : 1), seconds, this.ctx.currentTime);
  }

  /** Follows the player. `camera` is where the ears are; `room`: whose walls answer, none out of doors. */
  update(levels: Levels, camera: THREE.Camera, room: keyof typeof ECHOES | null = null): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    for (const [key, gain] of this.loops) glide(gain.gain, LOOP_GAIN[key] * levels[key], now, 0.25);
    glide(this.outside.frequency, MUFFLED * (OPEN_AIR / MUFFLED) ** THREE.MathUtils.clamp((levels.outside - 0.1) / 0.9, 0, 1), now, 0.25);
    for (const [id, heard] of this.rooms) glide(heard.gain, id === room ? ECHOES[id].wet : 0, now, 0.18);
    for (const h of this.held.values()) {
      // Walls and floors in between take most of it, the high notes above all.
      const apart = Math.abs(h.at.y - camera.position.y) > 2.2 || room !== null && roomAt(h.at.x, h.at.y, h.at.z) !== room; const out = room === null;
      glide(h.tone.frequency, out ? 500 : apart ? 900 : OPEN_AIR, now, 0.3);
      h.panner.refDistance = out ? 0.35 : apart ? 0.7 : 1.4;
    }
    this.birds = levels.birds;
    this.singers = levels.singers;
    this.crickets = levels.crickets; this.frogs = levels.frogs;
    const e = camera.matrixWorld.elements;
    this.ear.setFromMatrixPosition(camera.matrixWorld);
    const l = ctx.listener;
    l.positionX.value = e[12]; l.positionY.value = e[13]; l.positionZ.value = e[14];
    l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10];
    l.upX.value = e[4]; l.upY.value = e[5]; l.upZ.value = e[6];
    if (this.paused || now < this.nextCall) return;
    this.nextCall = now + (CALLS[0] + Math.random() * (CALLS[1] - CALLS[0])) * Math.max(0.4, 1 + 2 * (1 - this.singers));
    this.call();
  }

  /** One bird somewhere in the trees around; at night a cricket in the grass or a frog by the lake, if there are any. */
  private call(): void {
    const { crickets, frogs } = this;
    if (Math.random() * (crickets + frogs + this.birds) < crickets + frogs) {
      const frog = Math.random() * (crickets + frogs) < frogs; const a = Math.random() * Math.PI * 2; const r = 6 + Math.random() * 16;
      // The lake lies to the south.
      const at = frog ? new THREE.Vector3(this.ear.x + (Math.random() - 0.5) * 24, 0, Math.max(this.ear.z + 4, 18 + Math.random() * 8)) : new THREE.Vector3(this.ear.x + Math.cos(a) * r, 0, this.ear.z + Math.sin(a) * r);
      this.play(frog ? 'frog' : 'cricket', { at, gain: (frog ? frogs : crickets) * (0.5 + Math.random() * 0.5), outdoors: true });
      return;
    }
    if (this.birds === 0) return;
    const a = Math.random() * Math.PI * 2; const r = 9 + Math.random() * 22;
    const at = new THREE.Vector3(this.ear.x + Math.cos(a) * r, this.ear.y + 3 + Math.random() * 6, this.ear.z + Math.sin(a) * r);
    this.play(Math.random() < 0.7 * this.singers ? 'woodBird' : 'sparrow', { at, gain: this.birds * (0.6 + Math.random() * 0.4), outdoors: true });
  }

  step(surface: Surface, soft: boolean, weight: number): void {
    this.play(surface, { gain: weight * (soft ? 0.45 : 1), dull: soft ? 1400 : undefined });
  }

  play(cue: Cue, o: { at?: THREE.Vector3Like; gain?: number; dull?: number; outdoors?: boolean; /** Played faster and higher, or slower. */ pitch?: number } = {}): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running' || this.hidden) return;
    const pool = POOLS[cue];
    // Never the same take twice running.
    let i = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && i === this.lastPick.get(cue)) i = (i + 1) % pool.length;
    this.lastPick.set(cue, i);
    const buffer = this.buffers.get(pool[i]);
    if (!buffer) return;
    const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: (0.95 + Math.random() * 0.1) * (o.pitch ?? 1) });
    const gain = new GainNode(ctx, { gain: CUE_GAIN[cue] * (o.gain ?? 1) * (0.88 + Math.random() * 0.24) });
    const chain: AudioNode[] = [src, gain];
    if (o.dull) chain.push(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: o.dull }));
    if (o.at) {
      // Air takes the high notes first.
      const far = this.ear.distanceTo(o.at as THREE.Vector3);
      if (far > 8) chain.push(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN_AIR / (1 + far / 22), Q: 0.3 }));
    }
    if (o.at) chain.push(new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: o.outdoors ? 12 : 1.5, rolloffFactor: 1, positionX: o.at.x, positionY: o.at.y, positionZ: o.at.z }));
    chain.push(o.outdoors ? this.outside : this.master);
    chain.reduce((a, b) => a.connect(b));
    const last = chain[chain.length - 2];
    if (!o.outdoors) last.connect(this.walls);
    src.onended = () => last.disconnect();
    src.start();
  }

  private readonly held = new Map<Held, { at: THREE.Vector3; level: number; gain: GainNode; tone: BiquadFilterNode; panner: PannerNode; take: number; src: AudioBufferSourceNode | null }>();
  private readonly fetching = new Map<string, Promise<AudioBuffer | null>>();

  /** Keeps something sounding at a spot, as loud as `level`; 0 lets it fade away. `take`: which of its recordings comes first; they follow one another. */
  hold(what: Held, level: number, at?: THREE.Vector3Like, take = 0): void {
    const { ctx } = this; const { gain: usual, files } = HELD[what];
    if (!ctx) return;
    let h = this.held.get(what);
    if (!h) {
      if (level <= 0 || !at) return;
      const gain = new GainNode(ctx, { gain: 0 }); const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: OPEN_AIR, Q: 0.3 });
      const panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.4, rolloffFactor: 1 });
      let from: AudioNode = gain;
      // The radio's own small loudspeaker.
      if (what === 'radio') { this.deck.join(ctx, gain); for (const f of [{ type: 'highpass', frequency: 170 }, { type: 'lowpass', frequency: 5200 }, { type: 'peaking', frequency: 1100, gain: 3, Q: 0.8 }] as const) from = from.connect(new BiquadFilterNode(ctx, f)); }
      from.connect(tone).connect(panner); panner.connect(this.master); panner.connect(this.walls);
      this.held.set(what, h = { at: new THREE.Vector3(), level: 0, gain, tone, panner, take, src: null });
    }
    if (at) { h.at.copy(at); h.panner.positionX.value = at.x; h.panner.positionY.value = at.y; h.panner.positionZ.value = at.z; }
    if (level > 0 && h.level <= 0) { h.take = take; if (files.length) void this.follow(what); }
    h.level = level;
    if (level <= 0) { const { src } = h; h.src = null; if (src) { src.onended = null; try { src.stop(ctx.currentTime + 1.2); } catch { /* never started */ } } }
    glide(h.gain.gain, usual * level, ctx.currentTime, level > 0 ? 0.25 : 0.2);
  }

  /** Plays the next recording of something held, and the one after it when that has ended. */
  private async follow(what: Held): Promise<void> {
    const { ctx } = this; const h = this.held.get(what); const { files } = HELD[what];
    if (!ctx || !h) return;
    const name = files[h.take % files.length]; const take = h.take;
    if (!this.fetching.has(name)) this.fetching.set(name, fetchBytes(url(name)).then((b) => (b ? ctx.decodeAudioData(b) : null)).then((b) => { if (b) even(b, true); return b; }).catch(() => null));
    const buffer = await this.fetching.get(name)!;
    if (!buffer || h.level <= 0 || h.src || h.take !== take) return;
    const src = h.src = new AudioBufferSourceNode(ctx, { buffer, loop: files.length === 1 });
    src.connect(h.gain);
    src.onended = () => { if (h.src !== src) return; h.src = null; h.take++; if (h.level > 0) void this.follow(what); };
    // A little pause between two pieces.
    src.start(ctx.currentTime + (files.length > 1 ? 0.6 : 0));
  }

  /** What is loaded and how loud it is, for the debug page. */
  info(): { state: string; loaded: number; master: number; cutoff: number; loops: Record<string, number> } {
    return {
      state: this.ctx?.state ?? 'locked', loaded: this.buffers.size, master: this.ctx ? this.master.gain.value : 0, cutoff: this.ctx ? this.outside.frequency.value : 0,
      loops: Object.fromEntries([...this.loops].map(([k, g]) => [k, g.gain.value])),
    };
  }
}

/** Scales a recording to a common loudness: loops by their average, single sounds by their peak. */
function even(buffer: AudioBuffer, loop: boolean): void {
  let peak = 0; let sum = 0; let n = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) for (const v of buffer.getChannelData(c)) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; }
  if (peak === 0) return;
  const k = loop ? Math.min(LOOP_RMS / Math.sqrt(sum / n), 1 / peak) : CUE_PEAK / peak;
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; }
}

async function fetchBytes(file: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(file);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } catch (err) { console.warn(`Sound ${file} could not be loaded:`, err); return null; }
}
