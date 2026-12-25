import * as THREE from 'three';
import { JETTY, WATER_Y, rectDistance, shoreDistance } from '../layout/grounds';

/** The round the ducks swim, over deep enough water all the way. */
export const DUCK_ROUND: [number, number][] = [[9, 24.6], [13, 25.6], [15.5, 28.5], [10, 31.5], [3, 30.5], [-3, 35], [-9, 39], [-15, 36], [-15.5, 31], [-9.5, 27], [-4, 25.6], [2.5, 26.4]];
/** Metres per second: under way, looking for food, and when somebody comes too close. */
const PACE = { travel: 0.46, feed: 0.07, hurry: 0.95 };
/** How far to the side of the round they stray at most. */
const STRAY = 1.5;

type Doing = 'swim' | 'tip' | 'dip' | 'preen' | 'flap' | 'shake' | 'look' | 'chase' | 'flee';

export interface Duck {
  readonly drake: boolean;
  x: number; z: number; yaw: number; speed: number;
  /** The body: nose down (negative) or breast up, leaning, height above the water. */
  pitch: number; roll: number; rise: number;
  /** The head: to the side, down (radians), forward (metres). */
  turn: number; reach: number; bob: number;
  /** The wings: how far open, at which angle; the tail to the side. */
  spread: number; beat: number; wag: number;
  /** How much it stirs up the water where it is, 0..1. */
  stir: number;
}
interface Mind { behind: number; aside: number; does: Doing; at: number; long: number; side: number; next: number; paddle: number; other: number; easy: number }

const ease = (from: number, to: number, dt: number, rate: number): number => from + (to - from) * (1 - Math.exp(-dt * rate));
const wrap = (a: number): number => THREE.MathUtils.euclideanModulo(a + Math.PI, Math.PI * 2) - Math.PI;
/** Up, stays, and down again over `long` seconds. */
const swell = (t: number, long: number, edge: number): number => THREE.MathUtils.smoothstep(t, 0, edge) * (1 - THREE.MathUtils.smoothstep(t, long - edge, long));

/** A small flock of mallards. Together they travel round the lake or stop to feed; each for itself keeps its place in the flock, dips, tips up, preens, flaps its wings or goes for a neighbour. */
export class Flock {
  readonly ducks: Duck[] = [];
  onQuack?: (d: Duck, loud: number) => void;
  /** 0..1: how much they are in a hurry to get away. */
  hurry = 0;
  private readonly minds: Mind[] = [];
  private readonly round = new THREE.CatmullRomCurve3(DUCK_ROUND.map(([x, z]) => new THREE.Vector3(x, WATER_Y, z)), true, 'centripetal');
  private readonly long = this.round.getLength();
  /** Along the round: place and how far one may stray there. */
  private readonly lane = this.round.getSpacedPoints(260).slice(0, -1).map((p) => ({ x: p.x, z: p.z, room: Math.min(STRAY, rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], p.x, p.z) - 0.45, -shoreDistance(p.x, p.z) - 0.5) }));
  private swum: number;
  private pace = PACE.feed;
  private feeding = true; private change = 12;
  private quackIn = 6;
  private readonly p = new THREE.Vector3(); private readonly way = new THREE.Vector3();

  constructor(private readonly random: () => number = Math.random) {
    this.swum = 0.985 * this.long;
    for (const [drake, behind, aside] of [[true, 0, 0], [false, 0.9, 0.6], [false, 1.7, -0.5], [true, 2.6, 0.8], [false, 3.3, -0.3]] as [boolean, number, number][]) {
      const m: Mind = { behind, aside, does: 'swim', at: 0, long: 0, side: 1, next: 1 + random() * 6, paddle: random() * 6, other: 0, easy: 1 };
      const { x, z, yaw } = this.place(m); this.minds.push(m);
      this.ducks.push({ drake, x, z, yaw, speed: 0, pitch: 0, roll: 0, rise: 0, turn: 0, reach: 0, bob: 0, spread: 0, beat: 0, wag: 0, stir: 0 });
    }
  }

  /** Where in the flock this one belongs just now. */
  private place(m: Mind): { x: number; z: number; yaw: number } {
    const u = THREE.MathUtils.euclideanModulo((this.swum - m.behind) / this.long, 1); this.round.getPointAt(u, this.p); this.round.getTangentAt(u, this.way);
    return { x: this.p.x + this.way.z * m.aside, z: this.p.z - this.way.x * m.aside, yaw: Math.atan2(-this.way.x, -this.way.z) };
  }

  private start(i: number, does: Doing, long: number, other = 0): void { const m = this.minds[i]; m.does = does; m.at = 0; m.long = long; m.other = other; m.side = this.random() < 0.5 ? -1 : 1; }

  /** Something to do for one that has nothing to do. */
  private pick(i: number): void {
    const r = this.random(); const q = this.random(); const m = this.minds[i];
    m.next = this.feeding ? 1.2 + q * 5 : 3 + q * 8;
    if (this.feeding) {
      if (r < 0.40) this.start(i, 'tip', 2.6 + q * 2.4); else if (r < 0.66) this.start(i, 'dip', 1.1 + q * 1.8); else if (r < 0.80) this.start(i, 'preen', 3 + q * 3.5); else if (r < 0.88) this.start(i, 'flap', 1.9); else if (r < 0.92) this.go(i); else this.start(i, 'look', 1.4 + q * 1.6);
    } else if (r < 0.28) this.start(i, 'dip', 0.9 + q * 0.6); else if (r < 0.62) this.start(i, 'look', 1.2 + q * 1.8); else if (r < 0.71) this.start(i, 'flap', 1.9); else if (r < 0.83) this.go(i);
    else m.aside = (this.random() - 0.5) * 1.9;
  }

  /** One goes for its neighbour, which darts away. */
  private go(i: number): void {
    const { ducks } = this; const d = ducks[i]; let other = -1; let near = 2.2;
    ducks.forEach((o, j) => { const far = Math.hypot(o.x - d.x, o.z - d.z); if (j !== i && far < near && ['swim', 'look'].includes(this.minds[j].does)) { near = far; other = j; } });
    if (other < 0) return;
    this.start(i, 'chase', 1.3 + this.random() * 0.8, other); this.start(other, 'flee', 1.9 + this.random() * 0.6, i);
    this.onQuack?.(d, 0.9); this.quackIn = 5 + this.random() * 12;
  }

  /** Something fell into the water there. */
  fright(x: number, z: number): void { const mid = this.ducks[1]; if (Math.hypot(x - mid.x, z - mid.z) < 6) this.scared = 3; }
  private scared = 0;

  /** `eye`: who is watching; `boat`: where a boat is under way. */
  update(dt: number, time: number, eye: THREE.Vector3Like | null, boat: { x: number; z: number; speed: number } | null): void {
    const { ducks, minds, random } = this;
    const mid = ducks[1]; this.scared = Math.max(0, this.scared - dt); const near = this.scared > 0 || !!eye && Math.hypot(eye.x - mid.x, eye.z - mid.z, eye.y - WATER_Y) < 4.5 || !!boat && Math.abs(boat.speed) > 0.15 && Math.hypot(boat.x - mid.x, boat.z - mid.z) < 6;
    this.hurry = ease(this.hurry, near ? 1 : 0, dt, near ? 2 : 0.3);
    this.change -= dt;
    if (this.change < 0) {
      this.feeding = !this.feeding; this.change = this.feeding ? 13 + random() * 14 : 16 + random() * 20;
      // Feeding they scatter, under way they draw together, never twice in the same order.
      minds.forEach((m, i) => { m.behind = this.feeding ? random() * 5 : i * 0.75 + random() * 0.5; m.aside = (random() - 0.5) * (this.feeding ? 2.6 : 1.6); m.easy = 0.85 + random() * 0.35; });
    }
    this.pace = ease(this.pace, Math.max(this.feeding ? PACE.feed : PACE.travel, PACE.hurry * this.hurry), dt, 0.9);
    this.swum = (this.swum + this.pace * dt) % this.long;
    this.quackIn -= dt * (1 + this.hurry * 5);
    if (this.quackIn < 0) { this.quackIn = 9 + random() * 22; this.onQuack?.(ducks[Math.floor(random() * ducks.length)], 0.5 + 0.5 * this.hurry); }
    ducks.forEach((d, i) => this.live(d, minds[i], i, dt, time));
    // Nobody swims through anybody, nor ashore.
    for (let i = 0; i < ducks.length; i++) for (let j = 0; j < i; j++) {
      const a = ducks[i]; const b = ducks[j]; const dx = a.x - b.x; const dz = a.z - b.z; const far = Math.max(0.01, Math.hypot(dx, dz)); const push = Math.max(0, 0.52 - far) * Math.min(1, dt * 9) * 0.5 / far;
      a.x += dx * push; a.z += dz * push; b.x -= dx * push; b.z -= dz * push;
    }
    for (const d of ducks) this.keep(d);
  }

  private keep(d: Duck): void {
    let best = this.lane[0]; let far = Infinity;
    for (const q of this.lane) { const f = (q.x - d.x) ** 2 + (q.z - d.z) ** 2; if (f < far) { far = f; best = q; } }
    far = Math.sqrt(far);
    if (far > best.room) { d.x = best.x + (d.x - best.x) / far * best.room; d.z = best.z + (d.z - best.z) / far * best.room; }
  }

  private live(d: Duck, m: Mind, i: number, dt: number, time: number): void {
    const { ducks } = this; m.at += dt;
    if (m.does !== 'swim' && (m.at > m.long || this.hurry > 0.35 && !['shake', 'flap', 'flee'].includes(m.does))) {
      const wet = m.does === 'tip' || m.does === 'flap' || m.does === 'dip' && this.random() < 0.4; this.start(i, wet ? 'shake' : 'swim', wet ? 0.9 : 0);
    }
    if (m.does === 'swim') { m.next -= dt; if (m.next < 0 && this.hurry < 0.2) this.pick(i); }
    const { does, at, long, side } = m;

    // Where to, and how fast.
    const home = this.place(m); let dx = home.x - d.x; let dz = home.z - d.z; let far = Math.hypot(dx, dz);
    let wish = this.pace * m.easy + (far - 0.35) * 0.55; let top = 0.85 + 0.35 * this.hurry; let heading = far > 0.3 ? Math.atan2(-dx, -dz) : home.yaw; let agile = 1.7;
    // What lies behind is waited for, not turned back to, unless it is far.
    if (far < 1.6 && Math.abs(wrap(heading - home.yaw)) > 2 && this.pace > 0.2) { heading = home.yaw; wish = this.pace * 0.45; }
    if (this.feeding && far < 0.7) { wish = 0.05 + 0.07 * Math.max(0, Math.sin(time * 0.6 + i * 2.1)); heading = d.yaw + 0.5 * Math.sin(time * 0.31 + i * 1.7); }
    if (does === 'chase' || does === 'flee') {
      const o = ducks[m.other]; dx = o.x - d.x; dz = o.z - d.z; far = Math.hypot(dx, dz); heading = Math.atan2(-dx, -dz); agile = 4.5; top = 1.7;
      if (does === 'chase') wish = far > 0.6 ? 1.35 : 0.5; else { wish = 1.55 * (1 - 0.6 * at / long); heading += Math.PI + side * 0.7; }
    }
    const busy = does === 'tip' || does === 'preen' || does === 'flap' || does === 'dip' && this.feeding;
    if (busy) { wish = does === 'dip' ? 0.08 : 0.02; heading = d.yaw; }
    wish = THREE.MathUtils.clamp(wish, 0, top);
    d.speed = ease(d.speed, wish, dt, wish > d.speed ? 2.2 : 1.3);
    const off = wrap(heading - d.yaw); const rate = agile * Math.min(1, 0.35 + d.speed * 1.5); const swing = THREE.MathUtils.clamp(off * 2.4, -rate, rate);
    d.yaw = wrap(d.yaw + swing * dt);
    // Each stroke of the feet pushes a little.
    m.paddle += dt * (3.5 + 9 * d.speed); const stroke = Math.sin(m.paddle); const go = d.speed * (1 + 0.24 * stroke) * dt;
    d.x -= Math.sin(d.yaw) * go; d.z -= Math.cos(d.yaw) * go;

    // How it holds itself.
    const down = does === 'tip' ? swell(at, long, 0.55) : 0; const under = does === 'dip' ? Math.max(0, Math.sin(at / long * Math.PI * Math.max(1, Math.round(long / 1.1)))) ** 0.6 : 0;
    const back = does === 'preen' ? swell(at, long, 0.6) : 0; const up = does === 'flap' ? swell(at, long, 0.32) : 0; const shake = does === 'shake' ? 1 - at / Math.max(long, 0.1) : 0;
    const rush = does === 'chase' ? 1 : 0;
    d.pitch = -1.22 * down - 0.08 * under + 0.62 * up + 0.05 * THREE.MathUtils.smoothstep(d.speed, 0.6, 1.5) + 0.018 * Math.sin(time * 1.3 + i);
    d.roll = 0.03 * Math.sin(time * 1.1 + i * 2) + 0.022 * stroke * Math.min(1, d.speed * 2) + down * 0.10 * Math.sin(time * 5 + i) - swing * 0.05 + 0.08 * back * side;
    d.rise = 0.005 * Math.sin(time * 1.7 + i * 1.3) - 0.035 * down + 0.045 * up;
    const look = does === 'look' ? side * swell(at, long, 0.25) * 0.95 : 0;
    d.turn = ease(d.turn, back ? side * (2.35 * back + 0.10 * Math.sin(time * 17) * back) : look + THREE.MathUtils.clamp(off, -0.6, 0.6) * 0.55 + 0.16 * Math.sin(time * 0.43 + i * 2.2) + shake * 0.5 * Math.sin(at * 38), dt, shake ? 30 : 9);
    d.reach = ease(d.reach, 1.75 * under + 0.5 * down + back * (0.62 + 0.12 * Math.sin(time * 13)) + 0.75 * rush - 0.15 * up, dt, 11);
    d.bob = 0.011 * Math.sin(m.paddle - 0.8) * Math.min(1, d.speed * 2.2) + 0.03 * rush;
    d.spread = ease(d.spread, up > 0.15 ? 1 : 0, dt, 14); d.beat = 0.25 + 0.85 * Math.sin(at * 38);
    d.wag = 0.45 * Math.sin(time * 30) * Math.max(shake, down * 0.35) + 0.10 * Math.sin(m.paddle * 0.5) * Math.min(1, d.speed * 2);
    d.stir = ease(d.stir, Math.max(down * 0.8, under * 0.7, up, back * 0.3, shake * 0.8, 0.12), dt, 3);
  }
}

/** Whether a place on the lake keeps clear of the shore and the jetty. */
export const clearOf = (x: number, z: number, by: number): boolean => shoreDistance(x, z) < -by && rectDistance([JETTY.x0, JETTY.z0, JETTY.x1, JETTY.z1], x, z) > by * 0.6;
