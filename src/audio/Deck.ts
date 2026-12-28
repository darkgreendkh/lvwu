import type { Player } from './Programme';
import type { Song } from './songs';
import { glide, rampTo } from './ramp';

/** Seconds of quiet before a song: while the wheel still turns, none is fetched. */
const PAUSE = 0.5;
/** As loud as the radio's own pieces and everything else that lasts. */
const RMS = 0.1;
/** Up to this many seconds, and bytes, a song is measured whole beforehand; what is longer is levelled as it plays. */
const SHORT = 600; const SMALL = 160e6;
/** Enough to tell how loud a song is, at a sixth of the memory. */
const RATE = 8000;
const gainFor = (rms: number, peak = 0): number => Math.min(RMS / Math.max(rms, 1e-4), peak > 0 ? 0.9 / peak : 8, 8);

/** One song on the deck. */
interface Reel { el: HTMLAudioElement; src: MediaElementAudioSourceNode; gain: GainNode; meter: AnalyserNode | null; url: string | null; ready: boolean }

/** Plays the radio's songs from the disk bit by bit, whatever their length, all about as loud. */
export class Deck implements Player {
  onEnd?: () => void; onBad?: () => void; onTime?: () => void;
  private ctx: AudioContext | null = null;
  private to!: AudioNode;
  private reel: Reel | null = null;
  private from = 0;
  private order = 0;
  private resting = false;
  /** Gains already reckoned, by song, size and date. */
  private readonly known = new Map<string, number>();

  /** Where its sound goes. */
  join(ctx: AudioContext, to: AudioNode): void { this.ctx = ctx; this.to = to; }

  get at(): number { return this.reel?.ready ? this.reel.el.currentTime : this.from; }

  play(song: Song, from: number): void {
    const mine = ++this.order;
    this.drop(0.12); this.from = from;
    setTimeout(() => void this.load(song, from, mine).catch((err: unknown) => { if (mine !== this.order) return; console.warn(`${song.path} could not be played:`, err); this.drop(0); this.onBad?.(); }), PAUSE * 1000);
  }

  stop(): void { this.order++; this.from = this.at; this.drop(1.2); }

  /** Nobody listens while the page is hidden. */
  rest(resting: boolean): void { this.resting = resting; this.run(); }

  private async load(song: Song, from: number, mine: number): Promise<void> {
    while (!this.ctx) { await new Promise((r) => setTimeout(r, 100)); if (mine !== this.order) return; }
    if (mine !== this.order) return;
    const { ctx } = this; const file = await song.open();
    if (mine !== this.order) return;
    const el = new Audio(); const url = typeof file === 'string' ? null : URL.createObjectURL(file);
    const reel: Reel = this.reel = { el, url, src: new MediaElementAudioSourceNode(ctx, { mediaElement: el }), gain: new GainNode(ctx, { gain: 0 }), meter: null, ready: false };
    reel.src.connect(reel.gain).connect(this.to);
    await new Promise<void>((ok, no) => { el.onloadedmetadata = () => ok(); el.onerror = () => no(el.error); el.preload = 'auto'; el.src = url ?? file as string; });
    if (mine !== this.order) return;
    el.onerror = () => { if (mine === this.order) { this.drop(0); this.onBad?.(); } };
    el.onended = () => { if (mine === this.order) this.onEnd?.(); };
    const key = typeof file === 'string' ? song.path : `${song.path} ${file.size} ${file.lastModified}`;
    let gain = this.known.get(key);
    if (gain === undefined && el.duration <= SHORT && (typeof file === 'string' || file.size <= SMALL)) {
      gain = await measure(file).catch(() => undefined);
      if (gain !== undefined) this.known.set(key, gain);
      if (mine !== this.order) return;
    }
    if (gain === undefined) this.follow(reel, ctx);
    // Stopped in its very last seconds: from the beginning.
    if (from > 0 && from < el.duration - 3) el.currentTime = from;
    reel.ready = true;
    el.ontimeupdate = () => { if (mine === this.order && !el.paused) this.onTime?.(); };
    rampTo(reel.gain.gain, gain ?? gainFor(0.15), 0.25, ctx.currentTime);
    this.run();
  }

  /** Listens to a long one as it goes and slowly turns it up or down. */
  private follow(reel: Reel, ctx: AudioContext): void {
    const meter = reel.meter = new AnalyserNode(ctx, { fftSize: 4096 }); reel.src.connect(meter);
    const wave = new Float32Array(meter.fftSize); let mean = 0.15 ** 2; let n = 8;
    reel.el.addEventListener('timeupdate', () => {
      meter.getFloatTimeDomainData(wave);
      let sum = 0; for (const v of wave) sum += v * v;
      sum /= wave.length;
      // Silence says nothing about the song. About a minute of listening counts.
      if (sum < 1e-5 || reel.el.paused) return;
      n = Math.min(n + 1, 240); mean += (sum - mean) / n;
      glide(reel.gain.gain, gainFor(Math.sqrt(mean)), ctx.currentTime, 1.5);
    });
  }

  private run(): void {
    const { reel } = this;
    if (!reel?.ready) return;
    if (this.resting) reel.el.pause();
    else if (!reel.el.ended) reel.el.play().catch((err: unknown) => { if (reel === this.reel && !(err instanceof DOMException && err.name === 'AbortError')) console.warn('The radio may not play yet:', err); });
  }

  /** Takes the song off, faded out over `seconds`, and lets go of its file. */
  private drop(seconds: number): void {
    const { reel, ctx } = this;
    if (!reel || !ctx) return;
    this.reel = null;
    reel.el.onended = reel.el.onerror = null;
    if (seconds > 0) rampTo(reel.gain.gain, 0, seconds, ctx.currentTime);
    setTimeout(() => {
      reel.el.pause(); reel.el.removeAttribute('src'); reel.el.load();
      reel.src.disconnect(); reel.gain.disconnect();
      if (reel.url) URL.revokeObjectURL(reel.url);
    }, seconds * 1000 + 30);
  }
}

/** How much louder or softer a whole song must be. */
async function measure(file: Blob | string): Promise<number> {
  const bytes = typeof file === 'string' ? await (await fetch(file)).arrayBuffer() : await file.arrayBuffer();
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes);
  let sum = 0; let peak = 0; let n = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i]); sum += v * v; if (v > peak) peak = v; n++; } }
  return gainFor(Math.sqrt(sum / Math.max(1, n)), peak);
}
