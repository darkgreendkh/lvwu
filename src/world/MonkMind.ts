import { HILL, TEMPLE } from '../layout/hill';
import type { MonkClip, MonkClipName } from './monkData';
import { MonkWalk, type Place, templeFloor } from './MonkWalk';

const T = HILL.temple; const { PI } = Math;
/** Yaw 0 looks north. */
export type Errand = 'sweep' | 'incense' | 'bell' | 'water' | 'sit' | 'gaze';
/** In this moment of the motion the sticks stand in the burner; the log is let go; it meets the bell. */
export const PLACED = 5.3; export const STRIKE = 2.4;
/** Where things of his are kept: the broom leans on the west wall, pail and ladle stand by the vegetables, his stool before the hall. */
export const BROOM_AT: Place = [-15.35, -81.2]; export const STOOL = { court: [-10.1, -86.75] as Place, eave: [-9.3, -89.55] as Place };
export const WATER_AT: Place = [2.5, -88.98];
const SWEEPS: Place[] = [[-9.2, -81.0], [-10.4, -83.0], [-8.2, -82.9], [-7.4, -79.9], [-10.6, -80.6]];
const GAZES: [Place, number][] = [[[-9.6, -76.9], PI], [[-2.6, -77.4], PI - 0.25], [[-11.3, -82.0], -PI / 2 + 0.6], [[-0.2, -87.4], 0.4]];
const EAVES: [Place, number][] = [[[-2.4, -89.3], PI], [[-6, -89.4], PI], [[-8.0, -89.3], PI + 0.3]];
/** Seated, his hips are this far behind where his feet stand. */
export const BEHIND = 0.42;

export interface Season { rain: boolean; night: boolean; winter: boolean }
export interface Mood { clip: MonkClipName; at: number; share: number }
const wrap = (a: number): number => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
const ease = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

interface Task { do: 'go' | 'turn' | 'play' | 'take' | 'put' | 'down' | 'rest' | 'up'; to?: Place; yaw?: number; clip?: MonkClipName; seconds?: number }

/** What the old monk does all day long, never leaving the temple: sweeps, waters his greens, offers incense, sounds the bell, sits before the hall; and greets whoever comes near. */
export class MonkMind {
  readonly at: [number, number] = [-8.6, -79.6]; yaw = PI; readonly floor = new MonkWalk();
  season: Season = { rain: false, night: false, winter: false };
  errand: Errand = 'gaze'; tasks: Task[] = [];
  /** Motions shown now, and how much of each. */
  readonly moods: Mood[] = [{ clip: 'stand', at: 0, share: 1 }];
  /** The broom in his hand, 0..1. */
  broom = 0; private carrying = false;
  /** Where his head is turned: at one who is near. */
  readonly look = { yaw: 0, pitch: 0 }; blink = 0; seated = false; stool: Place = STOOL.court;
  private clock = 0; private speed = 0; private spin = 0; private greeted = -1e9; private now = 0; private greeting: Task[] | null = null; private blinks = 3; private last: Errand | null = null; private rung = -1e9; private lit = -1e9; private strokes = 0; private stood = 0;
  onStroke?: () => void; onPlaced?: () => void; onPull?: () => void;

  constructor(private readonly clips: Record<MonkClipName, MonkClip>, private readonly random: () => number = Math.random) {}

  /** Somewhere to begin with, when a scene begins. */
  enter(season: Season): void {
    this.season = season; this.tasks = []; this.greeting = null; this.seated = false; this.carrying = false; this.broom = 0; this.speed = 0; this.greeted = -1e9; this.stool = season.rain ? STOOL.eave : STOOL.court; this.moods.splice(0, this.moods.length, { clip: 'stand', at: 0, share: 1 });
    if (!season.rain && !season.night) { this.begin('sweep'); [this.at[0], this.at[1]] = SWEEPS[0]; this.tasks = this.tasks.slice(this.tasks.findIndex((t) => t.do === 'play')); this.carrying = true; this.broom = 1; this.yaw = this.tasks[0].yaw ?? 0; } else { this.begin('sit'); [this.at[0], this.at[1]] = [this.stool[0], this.stool[1] + BEHIND]; this.yaw = PI; this.tasks = this.tasks.slice(this.tasks.findIndex((t) => t.do === 'rest')); this.seated = true; this.moods[0] = { clip: 'sit', at: 0, share: 1 }; }
  }

  /** What he might do next: not the same again, the bell seldom. */
  private choose(): Errand {
    const { rain, night, winter } = this.season; const likes: [Errand, number][] = [['sweep', rain || night ? 0 : 4], ['water', rain || night || winter ? 0 : 2], ['incense', rain || this.now - this.lit < 240 ? 0 : 2], ['bell', rain || this.now - this.rung < 330 ? 0 : 1.6], ['sit', 2.4], ['gaze', rain ? 3 : 1.2]];
    for (const l of likes) if (l[0] === this.last) l[1] = l[0] === 'gaze' && rain ? 1 : 0; let r = this.random() * likes.reduce((s, l) => s + l[1], 0); for (const [e, w] of likes) { r -= w; if (r < 0) return e; } return 'gaze';
  }

  begin(errand: Errand): void {
    this.errand = this.last = errand; const t = this.tasks = [] as Task[]; const any = <A>(list: A[]): A => list[Math.floor(this.random() * list.length)];
    if (errand === 'sweep') {
      t.push({ do: 'go', to: BROOM_AT }, { do: 'turn', yaw: PI / 2 }, { do: 'take' }); const first = Math.floor(this.random() * SWEEPS.length); const heap = T.heap;
      // From round about toward the heap.
      for (let i = 0; i < 4; i++) { const to = SWEEPS[(first + i) % SWEEPS.length]; const yaw = Math.atan2(-(heap[0] - to[0]), -(heap[1] - to[1])); t.push({ do: 'go', to }, { do: 'turn', yaw }, { do: 'play', clip: 'sweep', seconds: 2.8 * (4 + Math.floor(this.random() * 3)), yaw }); }
      t.push({ do: 'go', to: BROOM_AT }, { do: 'turn', yaw: PI / 2 }, { do: 'put' });
    } else if (errand === 'incense') t.push({ do: 'go', to: [TEMPLE.x, T.burnerZ + 1.05] }, { do: 'turn', yaw: 0 }, { do: 'go', to: [TEMPLE.x, T.burnerZ + 0.64], yaw: 0 }, { do: 'play', clip: 'incense', yaw: 0 });
    else if (errand === 'bell') { t.push({ do: 'go', to: [T.bell[0] + 2.15, T.bell[1]] }, { do: 'turn', yaw: PI / 2 }); for (let i = 0; i < 3; i++) t.push({ do: 'play', clip: 'bell', yaw: PI / 2 }, { do: 'play', clip: 'stand', seconds: 4 }); }
    else if (errand === 'water') t.push({ do: 'go', to: WATER_AT }, { do: 'turn', yaw: 0 }, { do: 'play', clip: 'water', seconds: 5.2 * 5, yaw: 0 });
    else if (errand === 'sit') { const at: Place = [this.stool[0], this.stool[1] + BEHIND]; t.push({ do: 'go', to: at }, { do: 'turn', yaw: PI }, { do: 'down' }, { do: 'rest', seconds: 55 + 60 * this.random() }, { do: 'up' }); }
    else for (let i = 0; i < 2; i++) { const [to, yaw] = any(this.season.rain ? EAVES : GAZES); t.push({ do: 'go', to }, { do: 'turn', yaw }, { do: 'play', clip: 'stand', seconds: 9 + 10 * this.random() }); }
  }

  /** `who`: where one stands, in the temple or not. */
  update(dt: number, who: readonly [x: number, y: number, z: number]): void {
    this.now += dt; const dx = who[0] - this.at[0]; const dz = who[2] - this.at[1]; const far = Math.hypot(dx, dz); const here = far < 12 && Math.abs(who[1] - this.height) < 1.5; const toWho = Math.atan2(-dx, -dz);
    if (this.greeting) { if (!this.greeting.length) this.greeting = null; }
    else if (here && far < 3.6 && this.now - this.greeted > 100 && this.mayStop()) { this.greeted = this.now; this.clock = 0; this.greeting = this.seated ? [{ do: 'rest', seconds: 5 }] : [{ do: 'turn', yaw: toWho }, { do: 'play', clip: this.carrying ? 'greetb' : 'greet' }, { do: 'play', clip: 'stand', seconds: 2.5 }]; }
    const list = this.greeting ?? this.tasks; if (!list.length) { this.begin(this.choose()); this.clock = 0; return; }
    const t = list[0]; this.clock += dt; const done = (): void => { (this.greeting ?? this.tasks).shift(); this.clock = 0; this.strokes = 0; };
    const idle: MonkClipName = this.carrying ? 'walkb' : 'stand'; let want: MonkClipName = this.seated ? 'sit' : idle; let hurry = 1; let restart = false;
    if (t.do === 'go') {
      const gap = this.ahead(t, dx, dz, far, here); want = this.carrying ? 'walkb' : 'walk'; if (this.walk(dt, t, gap)) done(); hurry = this.speed / this.clips.walk.speed; if (hurry < 0.05 && !this.carrying) want = 'stand';
    } else {
      this.speed = 0;
      if (t.do === 'turn') { hurry = Math.min(1, Math.abs(this.spin) * 0.55); if (!this.carrying) want = Math.abs(wrap(t.yaw! - this.yaw)) > 0.5 ? 'walk' : 'stand'; if (this.turn(dt, t.yaw!)) done(); }
      else if (t.do === 'take' || t.do === 'put') { this.carrying = t.do === 'take' ? this.clock > 0.25 : this.clock < 1.0; hurry = 0; this.broom = t.do === 'take' ? ease(this.clock / 1.1) : 1 - ease(this.clock / 1.1); want = t.do === 'take' ? 'walkb' : 'stand'; if (this.clock > 1.4) { this.carrying = t.do === 'take'; done(); } }
      else if (t.do === 'down' || t.do === 'up') { this.seated = true; const c = this.clips.sitdown; want = 'sitdown'; const m = this.mood('sitdown'); m.at = t.do === 'down' ? Math.min(this.clock, c.seconds) : Math.max(0, c.seconds - this.clock); hurry = 0; if (this.clock > c.seconds) { this.seated = t.do === 'down'; done(); } }
      else if (t.do === 'rest') { want = 'sit'; if (this.clock > t.seconds!) done(); }
      else {
        want = t.clip!; const c = this.clips[want]; restart = this.clock <= dt; const before = this.clock - dt; const cue = (at: number): boolean => before < at && this.clock >= at;
        if (t.yaw !== undefined) this.turn(dt, t.yaw); if (want === 'stand' && this.greeting) this.turn(dt, toWho); if (want === 'stand' && this.carrying) { want = 'walkb'; hurry = 0; }
        if (want === 'incense' && cue(PLACED)) { this.lit = this.now; this.onPlaced?.(); } if (want === 'bell' && cue(STRIKE - 1.6)) { this.rung = this.now; this.onPull?.(); }
        if (want === 'sweep') { const n = Math.floor(this.clock / 2.8 + 0.72); if (n > this.strokes) { this.strokes = n; this.onStroke?.(); } }
        if (this.clock > (t.seconds ?? c.seconds)) done();
      }
    }
    this.blend(dt, want, hurry, restart); this.stand(dt, here && far < 6.5, toWho, who[1] + 1.55, far); if (this.season.rain) this.stool = STOOL.eave;
  }

  /** Not in the middle of a prayer, or with the log in his hands. */
  private mayStop(): boolean { const t = this.tasks[0]; if (!t) return false; return this.seated ? t.do === 'rest' : t.do === 'go' || t.do === 'turn' || (t.do === 'play' && (t.clip === 'sweep' || t.clip === 'stand')); }

  private mood(clip: MonkClipName): Mood { let m = this.moods.find((q) => q.clip === clip); if (!m) { m = { clip, at: 0, share: 0 }; this.moods.push(m); } return m; }
  private blend(dt: number, want: MonkClipName, hurry: number, restart: boolean): void {
    const now = this.mood(want); if (restart && !this.clips[want].loop) now.at = 0; const k = 1 - Math.exp(-dt / 0.2); const step = dt / 0.55;
    for (const m of this.moods) { const loop = m.clip === 'walk' || m.clip === 'walkb'; if (m.clip !== 'sitdown') m.at += dt * (loop ? hurry : 1); if (m === now) m.share = Math.min(1, m.share + Math.max(step, k * (1 - m.share))); }
    let rest = 0; for (const m of this.moods) if (m !== now) rest += m.share; const left = 1 - now.share; for (const m of this.moods) if (m !== now) m.share = rest > 0 ? m.share * left / rest : 0;
    for (let i = this.moods.length - 1; i >= 0; i--) if (this.moods[i].share < 1e-3 && this.moods[i] !== now) this.moods.splice(i, 1);
  }

  /** How far he can go on before he would run into somebody. */
  private ahead(t: Task, dx: number, dz: number, far: number, here: boolean): number { if (!here || !t.to) return 9; const f = -Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz; return f > 0 && far < 2.2 && f / far > 0.55 ? far - 0.95 : 9; }
  private path: Place[] = []; private goal: Place | null = null;
  private walk(dt: number, t: Task, gap: number): boolean {
    if (this.goal !== t.to) { this.goal = t.to!; this.path = this.floor.way([this.at[0], this.at[1]], t.to!); this.stood = 0; } if (!this.path.length) { this.goal = null; return true; }
    const [x, z] = this.path[0]; const dx = x - this.at[0]; const dz = z - this.at[1]; const d = Math.hypot(dx, dz); const last = this.path.length === 1; const pace = this.clips.walk.speed; const off = d > 0.05 ? wrap((t.yaw ?? Math.atan2(-dx, -dz)) - this.yaw) : 0; this.turn(dt, this.yaw + off);
    // Slower round corners, and to a stop at the end.
    const top = Math.abs(off) > 1.2 ? 0 : pace * Math.max(0.25, 1 - Math.abs(off) * 0.7); const most = Math.min(top, last ? Math.max(0.12, Math.sqrt(0.7 * d)) : top, gap < 0.6 ? Math.max(0, gap) : top); this.speed += Math.max(-1.2 * dt, Math.min(0.7 * dt, most - this.speed));
    // Somebody stands in the way for good: something else, then; the broom back first.
    if (gap < 0.1) { this.stood += dt; if (this.stood > 20) { this.goal = null; this.speed = 0; this.stood = 0; if (!this.greeting) this.tasks = [t, { do: 'play', clip: 'stand', seconds: 4 }, ...(this.carrying ? [{ do: 'go', to: BROOM_AT }, { do: 'turn', yaw: PI / 2 }, { do: 'put' }] as Task[] : [])]; return true; } }
    const go = Math.min(d, this.speed * dt); if (d > 1e-6) { this.at[0] += dx / d * go; this.at[1] += dz / d * go; } if (d - go < (last ? 0.012 : 0.12)) { this.path.shift(); if (!this.path.length) { this.goal = null; this.speed = 0; return true; } } return false;
  }
  private turn(dt: number, to: number): boolean { const off = wrap(to - this.yaw); const want = Math.max(-1.5, Math.min(1.5, off * 2.6)); this.spin += Math.max(-4 * dt, Math.min(4 * dt, want - this.spin)); this.yaw = wrap(this.yaw + (Math.abs(this.spin * dt) > Math.abs(off) ? off : this.spin * dt)); return Math.abs(off) < 0.03; }

  private stand(dt: number, sees: boolean, toWho: number, eyes: number, far: number): void {
    const busy = this.moods.some((m) => ['incense', 'bell', 'greet', 'greetb'].includes(m.clip) && m.share > 0.5); const off = wrap(toWho - this.yaw); const at = sees && !busy && Math.abs(off) < 1.9; const k = 1 - Math.exp(-dt / 0.45);
    this.look.yaw += ((at ? Math.max(-0.95, Math.min(0.95, off)) : 0) - this.look.yaw) * k; this.look.pitch += ((at ? Math.max(-0.35, Math.min(0.4, Math.atan2(eyes - this.height - (this.seated ? 1.1 : 1.5), Math.max(far, 0.6)) + 0.08)) : 0) - this.look.pitch) * k;
    this.blinks -= dt; if (this.blinks < -0.16) this.blinks = 2.2 + 4 * this.random(); this.blink = this.blinks < 0 ? Math.sin(PI * Math.min(1, -this.blinks / 0.16)) : 0;
  }
  get height(): number { return templeFloor(this.at[0], this.at[1]); }
}
