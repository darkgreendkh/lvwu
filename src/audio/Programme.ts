import { beside, loadPlace, savePlace, type Place, type Song, type Store } from './songs';

/** Whatever makes a song sound. */
export interface Player {
  /** Begins `from` seconds into it, instead of whatever is playing. */
  play(song: Song, from: number): void;
  stop(): void;
  /** Seconds into the song. */
  readonly at: number;
  /** The song is over; it cannot be played; it has gone on a little. */
  onEnd?: () => void; onBad?: () => void; onTime?: () => void;
}
/** Seconds between two notes of how far one has listened. */
const NOTED = 5;

/** What the radio plays: the songs of the user's folder, on from where they stopped, or else its own pieces, another one each time. */
export class Programme {
  on = false;
  private own: Song[] = [];
  private now: Song | null = null;
  private place: Place | null;
  private piece: number;
  private step: 1 | -1 = 1;
  /** Would not play since the radio was switched on. */
  private readonly bad = new Set<string>();
  /** Counts what was asked for: an answer that comes later than the next wish is dropped. */
  private order = 0;
  private noted = 0;

  /** `look`: the folder's songs as they are now, none without a folder. `say`: told what comes on, and what to put before its name. */
  constructor(private readonly player: Player, private readonly look: () => Promise<Song[]>, private readonly made: readonly Song[], private readonly say: (title: string, note: string) => void, private readonly store?: Store) {
    this.place = loadPlace(store);
    this.piece = Math.floor(Math.random() * made.length);
    player.onEnd = () => void this.after(() => this.next(1));
    player.onBad = () => {
      const { now } = this; if (!now) return;
      this.bad.add(now.path);
      void this.after(() => this.next(this.step, `“${brief(now.title)}”放不了，换成：`));
    };
    player.onTime = () => { if (Math.abs(player.at - this.noted) > NOTED) this.keep(); };
  }

  switch(on: boolean): void {
    if (on === this.on) return;
    if (on) { this.on = true; this.bad.clear(); this.step = 1; void this.after(() => this.resume()); return; }
    this.keep(); this.order++; this.on = false; this.now = null; this.player.stop();
  }

  /** The next song, or the one before. */
  turn(step: 1 | -1): void { if (this.on && this.now) { this.order++; this.next(step); } }

  /** Another folder, or none any more; `anew`: what one had listened to was in the old one. */
  async reshelve(anew = false): Promise<void> {
    if (anew) { this.place = null; savePlace(null, this.store); }
    await this.after(() => {
      const still = this.now && (this.isMade(this.now) ? !this.usable().length : this.own.some((s) => s.path === this.now!.path));
      if (!still) this.resume();
    });
  }

  /** Notes how far one has listened. */
  keep(): void {
    if (!this.on || !this.now || this.isMade(this.now)) return;
    this.noted = this.player.at; this.place = { path: this.now.path, at: this.noted }; savePlace(this.place, this.store);
  }

  /** Looks into the folder, then goes on, unless something else has been asked for meanwhile. */
  private async after(then: () => void): Promise<void> {
    const mine = ++this.order; const own = await this.look();
    if (mine !== this.order) return;
    this.own = own;
    if (this.on) then();
  }
  private isMade(song: Song): boolean { return this.made.includes(song); }
  private usable(): Song[] { return this.own.filter((s) => !this.bad.has(s.path)); }

  private resume(): void {
    const songs = this.usable(); const { place } = this;
    if (!songs.length) { this.next(1); return; }
    const same = songs.find((s) => s.path === place?.path);
    this.begin(same ?? beside(songs, place?.path ?? null, 1)!, same ? place!.at : 0);
  }

  private next(step: 1 | -1, note?: string): void {
    this.step = step;
    const songs = this.usable(); const own = this.now && !this.isMade(this.now) ? this.now : null;
    if (songs.length) { if (own) this.begin(beside(songs, own.path, step)!, 0, note); else this.resume(); return; }
    for (let i = 0; i < this.made.length; i++) {
      this.piece = (this.piece + step + this.made.length) % this.made.length;
      const s = this.made[this.piece];
      if (!this.bad.has(s.path)) { this.begin(s, 0, own && this.own.length ? '文件夹里的都放不了，先放：' : note); return; }
    }
    this.now = null; this.player.stop();
  }

  private begin(song: Song, from: number, note = '正在放：'): void {
    this.now = song;
    this.player.play(song, from);
    this.keep();
    this.say(brief(song.title), note);
  }
}

const brief = (title: string): string => (title.length > 40 ? `${title.slice(0, 39)}…` : title);
