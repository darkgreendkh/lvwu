import * as THREE from 'three';
import { type Motion, POSES, type Pose, type PoseName, copyPose, still } from './CatBody';
import { Course, isDown } from './CatMoves';
import { BERTH, CatWalk, DOORS, DOOR_IDS, type DoorId, type Spot, type Zone, doorOn, offDoor, zoneOf } from './CatWalk';

export interface Haunt { at: Spot; turn: number; does: PoseName[]; /** How gladly it goes there: by day, with a fire burning, and while rain or snow falls, if that makes a difference. */ likes: [day: number, fire: number, wet?: number] }
/** Where it likes to be, and which way it then looks. */
export const HAUNTS: Haunt[] = [
  { at: [-1.55, 3.0], turn: Math.PI - 0.25, does: ['sit', 'sit', 'lie'], likes: [4, 1] },
  { at: [1.1, 3.0], turn: Math.PI + 0.3, does: ['sit', 'sit', 'lie'], likes: [3, 1] },
  { at: [-4.62, 0.98], turn: 1.2, does: ['lie', 'sit', 'lie'], likes: [1.5, 6] },
  { at: [-2.3, 1.75], turn: 2.2, does: ['lie', 'sit'], likes: [2, 3] },
  { at: [-0.3, -0.9], turn: 0.4, does: ['sniff', 'sit'], likes: [1.5, 1.5] },
  { at: [0.0, -3.1], turn: -1.3, does: ['sniff', 'sit'], likes: [1.5, 1.5] },
  { at: [2.7, -0.7], turn: 2.6, does: ['sniff', 'sit'], likes: [1.2, 1] },
  { at: [-3.4, -2.6], turn: 0.2, does: ['sniff', 'stand'], likes: [1, 1] },
  { at: [2.1, 1.7], turn: -1.5, does: ['sit', 'sniff'], likes: [1, 0.8] },
  { at: [-1.3, -3.4], turn: -0.6, does: ['sit', 'stand'], likes: [1, 1] },
  // Behind the glass of the double door, when it snows.
  { at: [-5.3, 2.6], turn: Math.PI / 2, does: ['sit', 'sit', 'lie'], likes: [0.8, 0.5, 4] },
  // In the arbour: in the sun, looking west, and between the pots toward the lake, where the rain can be watched.
  { at: [-7.2, 2.95], turn: 2.3, does: ['lie', 'sit', 'lie'], likes: [3, 1.5, 2] },
  { at: [-9.9, 2.75], turn: Math.PI / 2, does: ['sit', 'sit', 'lie'], likes: [1.5, 1, 6] },
  { at: [-7.72, 3.95], turn: Math.PI, does: ['sit', 'lie', 'sit'], likes: [2, 1.2, 6] },
  // Out of doors: in the sun on the deck, on its step, about the grass, by the path, and on the jetty, where the ducks can be watched.
  { at: [-3.1, 6.3], turn: Math.PI - 0.3, does: ['lie', 'sit', 'lie'], likes: [3, 1.5] },
  { at: [3.7, 5.4], turn: Math.PI + 0.5, does: ['lie', 'sit'], likes: [2.5, 1.5] },
  { at: [0.9, 7.1], turn: Math.PI + 0.1, does: ['sit', 'sit', 'stand'], likes: [2.5, 1.5] },
  { at: [-6.7, 8.8], turn: 2.2, does: ['sniff', 'sit'], likes: [1.6, 0.6] },
  { at: [6.8, 9.6], turn: -2.4, does: ['sniff', 'stand'], likes: [1.6, 0.6] },
  { at: [-2.5, 10.8], turn: Math.PI + 0.4, does: ['lie', 'sit', 'sniff'], likes: [2, 0.6] },
  { at: [2.4, 11.9], turn: Math.PI - 0.2, does: ['sit', 'sniff'], likes: [1.6, 0.8] },
  { at: [-5.6, 13.7], turn: 2.6, does: ['sniff', 'sit'], likes: [1.3, 0.5] },
  { at: [3.0, 17.7], turn: Math.PI - 0.35, does: ['sit', 'sit', 'lie'], likes: [2.6, 0.8] },
];
/** Where it waits for somebody to open a door: on the side of the hall, and beyond. The leaves of the double door swing past it. */
const wait = (at: Spot, turn: number): Haunt => ({ at, turn, does: ['sit'], likes: [0, 0] });
const WAITS: Record<DoorId, [hall: Haunt, beyond: Haunt]> = {
  slider: [wait([0.35, 3.42], Math.PI), wait([0.35, 4.42], 0)],
  glasshouse: [wait([-5.42, 2.45], Math.PI / 2), wait([-6.45, 2.45], -Math.PI / 2)],
};
const STROLL = 0.48; const TROT = 1.0;
const wrap = (a: number): number => THREE.MathUtils.euclideanModulo(a + Math.PI, Math.PI * 2) - Math.PI;
const heading = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

/** What the cat does by day: strolls from one favourite place to the next, indoors and out, sits, lies down, dozes off, washes, sniffs, stretches when it gets up, and comes to see who is there. */
export class CatMind {
  readonly at = new THREE.Vector2(); yaw = 0;
  readonly pose: Pose = copyPose(POSES.sit);
  readonly motion: Motion = still();
  private readonly course = new Course(this.pose, this.motion.shift);
  /** What it is up to: the pose it wants to be in, for how much longer; walking while there is a way to go. */
  doing: PoseName = 'sit';
  left = 8;
  way: Spot[] = [];
  private here = 0; private speedy = false; private glance = 0; private peek = 0; private until = 0; private washing = false; private washLeft = 0;
  /** How fast the head is turning and nodding; where it is wanted; where each ear is wanted, and until when. */
  private readonly spin = [0, 0]; private wantLook = 0; private wantNod = 0; private readonly ears = [{ to: 0, until: 0, next: 2 }, { to: 0, until: 0, next: 4 }]; private flicks = 0; private flickNext = 3; private sinkAt = 0; private proud = false;
  private petted = 0; private greeted = 0; private toUser = false; private waited = 0; private face = 0; private fire = false;
  /** How gladly it goes out: 1 on a fine day, less in snow, not at all in the rain. */
  private outing = 1; /** Whether it goes into the arbour: not while it snows. */ private porch = true; /** The door it is waiting at. */ private begging: DoorId | null = null;
  /** Wants to say something. */
  onMeow?: () => void;

  constructor(readonly floor = new CatWalk(), private readonly random: () => number = Math.random) { this.settle(false); }

  /** Another scene: it sits in the light by the big window, or lies by the fire. */
  settle(fire: boolean, outing = 1, porch = true): void {
    this.fire = fire; this.outing = outing; this.porch = porch; this.begging = null; this.here = fire ? 2 : 0; const h = HAUNTS[this.here]; this.at.set(...h.at); this.yaw = this.face = h.turn; this.way = []; this.doing = fire ? 'lie' : 'sit'; this.left = 9 + this.random() * 8;
    this.course.jump(this.doing); Object.assign(this.motion, { phase: 0, going: 0, speed: 0, turn: 0, look: 0, nod: 0, tilt: 0, wash: 0, flick: 0, perk: 0 }); this.motion.ears.fill(0); this.spin.fill(0); this.petted = 0; this.washLeft = 0; this.toUser = false; this.greeted = 40; this.sinkAt = this.motion.time + 7 + this.random() * 8;
  }

  /** Stroked: it stays and enjoys it. */
  pet(seconds: number): void { this.petted = seconds; this.way = []; this.washLeft = 0; if (this.doing === 'sniff' || this.doing === 'stretch') this.doing = 'stand'; if (this.doing === 'doze') this.doing = 'loaf'; this.left = Math.max(this.left, seconds + 2); }
  get zone(): Zone { return zoneOf(this.at.x, this.at.y); }
  get out(): boolean { return this.zone === 'garden'; }
  /** In the doorway itself. */
  private within(door: DoorId): boolean { const [across, aside] = offDoor(door, this.at.x, this.at.y); return across < 0.4 && aside < DOORS[door].half + 0.2; }
  /** In the doorway, or where the leaves pass: the door must not shut now. */
  between(door: DoorId): boolean {
    const [across, aside] = offDoor(door, this.at.x, this.at.y);
    return this.within(door) || door === 'glasshouse' && this.zone !== 'hall' && across < 0.125 + DOORS[door].half + BERTH && aside < DOORS[door].half + BERTH;
  }
  get resting(): boolean { return !this.way.length && this.motion.going < 0.05 && isDown(this.doing); }
  /** 0..1: how far its eyes have closed for comfort. */
  get drowsy(): number { return this.way.length ? 0 : this.doing === 'doze' ? 1 : this.petted ? 0.8 : this.doing === 'loaf' ? 0.55 : this.doing === 'lie' ? 0.25 : 0; }
  /** Down for good, no longer on its way there. */
  get settled(): boolean { return this.resting && Math.abs(this.motion.turn) < 0.02 && this.course.done; }

  /** `eye`: where the visitor stands on the plan, and how high above the cat its eyes are; null if on another floor. */
  update(dt: number, eye: { x: number; z: number; up: number } | null): void {
    const { motion: m, at, random } = this; m.time += dt; this.petted = Math.max(0, this.petted - dt); this.greeted -= dt;
    const dx = eye ? eye.x - at.x : 0; const dz = eye ? eye.z - at.y : 0; const far = eye ? Math.hypot(dx, dz) : Infinity; const toward = wrap(heading(dx, dz) - this.yaw);
    // Somebody is about to step on it.
    if (far < 0.34 && !this.petted && !this.way.length) this.leave(eye!, 1.6);
    if (this.way.length) this.walk(dt, far, toward); else this.rest(dt, eye);
    const walking = this.way.length > 0;

    this.course.take(walking ? 'walk' : this.doing); this.course.update(dt);
    // Tail up for whoever it goes to see or is stroked by, and sometimes just so.
    const standing = !isDown(this.doing) || walking; m.perk += ((standing && this.doing !== 'sniff' && (this.petted || this.toUser || walking && this.proud) || this.doing === 'stretch' ? 1 : 0) - m.perk) * (1 - Math.exp(-dt * 2.6));

    // Eyes on whoever is near, else on this and that. A cat looks somewhere, then keeps its head still.
    if (m.time > this.until) { this.glance = (random() - 0.5) * (walking ? 0.6 : 1.9); this.peek = (random() - 0.35) * 0.3; this.until = m.time + 1.1 + random() * 4.5; }
    let look = this.glance; let nod = this.peek; let quick = 11; const near = far < (this.petted ? 3 : 2.8) && Math.abs(toward) < 1.9; const heed = near && !this.washLeft && this.doing !== 'sniff' && this.doing !== 'doze';
    if (heed) { look = THREE.MathUtils.clamp(toward, -1.15, 1.15) * (walking ? 0.5 : 1); nod = THREE.MathUtils.clamp(Math.atan2(eye!.up - 0.3, Math.max(0.4, far)), 0, 0.72) * (walking ? 0.4 : 1); }
    if (walking) { look += THREE.MathUtils.clamp(m.turn * 0.25, -0.4, 0.4); quick = 7; }
    // Small changes are left be, so that it does not follow like a machine.
    if (Math.abs(look - this.wantLook) > (heed ? 0.10 : 0.02)) this.wantLook = look; if (Math.abs(nod - this.wantNod) > (heed ? 0.06 : 0.01)) this.wantNod = nod;
    look = this.wantLook; nod = this.wantNod; let tilt = 0;
    if (this.doing === 'doze') { look = 0; nod = 0.02 * Math.sin(m.time * 1.05); quick = 2.5; }
    if (this.doing === 'sniff' && !walking) { look = 0.35 * Math.sin(m.time * 0.9); nod = 0.05 * Math.sin(m.time * 9) * Math.max(0, Math.sin(m.time * 1.1)); }
    // Stroked, it pushes its head up against the hand, now with one cheek, now with the other.
    if (this.petted) { const rub = Math.sin(m.time * 1.9); look += 0.16 * rub; tilt = 0.24 * rub; nod = nod * 0.55 + 0.20 + 0.10 * Math.sin(m.time * 3.8 + 0.6); quick = 6; }
    const [turning, nodding] = this.spin; const part = Math.min(dt, 0.05); this.spin[0] += (quick * quick * (look - m.look) - 2 * quick * turning) * part; this.spin[1] += (quick * quick * (nod - m.nod) - 2 * quick * nodding) * part; m.look += this.spin[0] * part; m.nod += this.spin[1] * part; m.tilt += (tilt - m.tilt) * (1 - Math.exp(-dt * 4));

    // Each ear listens for itself.
    this.ears.forEach((e, i) => {
      if (m.time > e.next) { const twitch = random() < 0.45; e.to = twitch ? 1.1 : 0.35 + random() * 0.6; e.until = m.time + (twitch ? 0.09 : 0.5 + random() * 1.6); e.next = e.until + (twitch && random() < 0.4 ? 0.12 : (this.doing === 'doze' ? 3.5 : 1.2) + random() * 6); }
      m.ears[i] += ((m.time < e.until ? e.to : 0) - m.ears[i]) * (1 - Math.exp(-dt * 26)); m.ears[2 + i] += ((this.petted ? 0.42 : this.doing === 'doze' ? 0.18 : 0) - m.ears[2 + i]) * (1 - Math.exp(-dt * 5));
    });
    // And the end of its tail has moods of its own.
    if (m.time > this.flickNext) { this.flicks = random() < 0.35 ? 0.9 : 0.35 + random() * 0.3; this.flickNext = m.time + (this.begging ? 1 : 2.5) + random() * 9; } else this.flicks *= Math.exp(-dt * 0.55);
    m.flick += ((this.resting ? this.flicks * (this.doing === 'doze' ? 0.3 : 1) : 0) - m.flick) * (1 - Math.exp(-dt * 4));

    // Only once it really sits.
    const seated = this.doing === 'sit' && this.course.done; m.wash += ((this.washLeft > 0 && seated ? 1 : 0) - m.wash) * (1 - Math.exp(-dt * 3.5));
  }

  private rest(dt: number, eye: { x: number; z: number } | null): void {
    const { motion: m } = this; this.left -= dt;
    // The door it has been waiting at has opened.
    if (this.begging && this.floor.open[this.begging]) this.left = Math.min(this.left, 0.8);
    // Turns on the spot until it faces the way it wants, before it sits down.
    const off = wrap(this.face - this.yaw); const upright = this.pose.hipY > 0.17; const turn = upright && Math.abs(off) > 0.05 ? THREE.MathUtils.clamp(off * 2.6, -1.9, 1.9) : 0;
    this.step(dt, 0, turn);
    if (this.washLeft > 0) this.washLeft -= dt; else if (this.washing && this.doing === 'sit' && this.left > 4 && !this.petted && m.time > this.waited) { this.washLeft = Math.min(this.left - 1.5, 4 + this.random() * 5); this.washing = false; }
    // Lying, it folds its paws in after a while; later its head sinks and its eyes fall shut, until somebody comes near.
    if (m.time > this.sinkAt && !this.petted) {
      const near = eye && Math.hypot(eye.x - this.at.x, eye.z - this.at.y) < 1.5;
      if (this.doing === 'lie' && this.left > 7) this.doing = 'loaf'; else if (this.doing === 'loaf' && this.left > 7 && !near) this.doing = 'doze'; else if (this.doing === 'doze' && near) this.doing = 'loaf';
      this.sinkAt = m.time + (near ? 3 : 5) + this.random() * 6;
    }
    if (this.left > 0 || this.petted) return;
    if (this.doing === 'doze') { this.doing = 'loaf'; this.left = 2.8; this.sinkAt = m.time + 9; return; }
    if (this.doing === 'lie' || this.doing === 'loaf') { this.doing = this.random() < 0.7 ? 'stretch' : 'stand'; this.left = this.doing === 'stretch' ? 2.9 : 1.2; this.washLeft = 0; return; }
    this.washLeft = 0; this.next(eye);
  }

  /** Where to next. */
  private next(eye: { x: number; z: number } | null): void {
    const { random } = this;
    if (eye && this.greeted < 0 && random() < 0.55) {
      const dx = this.at.x - eye.x; const dz = this.at.y - eye.z; const far = Math.hypot(dx, dz);
      if (far > 1.6) { const to: Spot = [eye.x + dx / far * 0.85, eye.z + dz / far * 0.85]; if (this.floor.free(to) && this.go(to)) { this.toUser = true; this.greeted = 50 + random() * 60; return; } }
    }
    const { open } = this.floor; const { zone, begging } = this; this.toUser = false; this.begging = null;
    // The other side of a shut door is always the better one.
    const shut = DOOR_IDS.filter((d) => !open[d] && (zone !== 'hall' || (d === 'slider' ? this.outing : this.porch)));
    if (shut.length && !begging && random() < 0.3) { const d = shut[shut.length > 1 && random() < 0.5 ? 1 : 0]; if (this.go(WAITS[d][this.beyond ? 1 : 0].at)) { this.here = -1; this.begging = d; return; } }
    const weights = HAUNTS.map((h, i) => {
      const there = zoneOf(...h.at); const outside = there === 'garden'; const like = (!this.outing && h.likes[2]) || h.likes[this.fire ? 1 : 0];
      const through = (zone === 'hall') !== (there === 'hall');
      if (i === this.here || !this.goes(there) || through && !open.glasshouse && !(open.slider && this.outing) || begging && open[begging] && !through) return 0;
      return like * (outside ? this.outing : 1) / (1 + Math.hypot(h.at[0] - this.at.x, h.at[1] - this.at.y) / 9);
    }); let r = random() * weights.reduce((a, b) => a + b, 0); let i = 0; while (r > weights[i] && i < weights.length - 1) r -= weights[i++];
    if (this.go(HAUNTS[i].at)) this.here = i; else this.left = 3;
  }

  /** On the far side of the doors, seen from the hall. */
  private get beyond(): boolean { return this.zone !== 'hall'; }
  /** Whether it sets foot there in this weather. */
  private goes(zone: Zone): boolean { return zone === 'garden' ? this.outing > 0 : zone === 'hall' || this.porch; }

  private go(to: Spot): boolean {
    if (!this.goes(zoneOf(...to))) return false;
    const way = this.floor.way([this.at.x, this.at.y], to, !this.outing); if (!way || way.length < 2) return false;
    this.way = way.slice(1); this.speedy = this.random() < 0.16; this.proud = this.random() < 0.4; this.washLeft = 0; this.doing = 'stand'; return true;
  }

  /** Out from under somebody's feet. */
  private leave(from: { x: number; z: number }, by: number): void {
    const away = Math.atan2(this.at.y - from.z, this.at.x - from.x);
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 2, -2]) { const to: Spot = [this.at.x + Math.cos(away + a) * by, this.at.y + Math.sin(away + a) * by]; if (this.floor.free(to) && this.floor.clear([this.at.x, this.at.y], to) && this.go(to)) { this.here = -1; this.toUser = false; this.begging = null; this.speedy = true; return; } }
  }

  private walk(dt: number, far: number, toward: number): void {
    const { at, way } = this;
    // Looks at a point a little ahead on its way, so that corners become curves.
    while (way.length > 1 && Math.hypot(way[0][0] - at.x, way[0][1] - at.y) < 0.22) way.shift();
    const [x, z] = way[0]; const dx = x - at.x; const dz = z - at.y; const left = Math.hypot(dx, dz); const last = way.length === 1; const off = wrap(heading(dx, dz) - this.yaw);
    if (last && left < 0.07) { this.arrive(far, toward); this.step(dt, 0, 0); return; }
    // Somebody in its way: it stops and waits, then goes another way.
    if (far < 0.55 && Math.abs(toward) < 1.0 && !(this.toUser && left > 0.5)) { this.waited += dt; this.step(dt, 0, 0); if (this.waited > 1.6 || this.toUser) { this.waited = 0; this.arrive(far, toward); } return; }
    this.waited = 0;
    // The door has been shut in its face.
    const ahead = doorOn([[at.x, at.y], ...way]); const [across, aside] = ahead ? offDoor(ahead, at.x, at.y) : [9, 9];
    const shut = ahead && !this.floor.open[ahead] && !this.within(ahead) && across < (ahead === 'glasshouse' && this.beyond ? 1.25 : 0.75) && aside < DOORS[ahead].half + 0.6 ? ahead : null;
    if (shut) { this.here = -1; this.toUser = false; this.begging = shut; this.arrive(far, toward); this.step(dt, 0, 0); return; }
    // Up on its feet first.
    const up = THREE.MathUtils.smoothstep(this.pose.hipY, 0.13, 0.19); let pace = (this.speedy && left > 0.6 ? TROT : STROLL) * up * Math.max(0, 1 - Math.abs(off) / 1.25); if (last) pace = Math.min(pace, 0.10 + left * 1.5);
    this.step(dt, pace, THREE.MathUtils.clamp(off * 3.4, -2.3, 2.3) * up);
  }

  private arrive(far: number, toward: number): void {
    const { random } = this; this.sinkAt = this.motion.time + 7 + random() * 7; this.way = []; this.face = this.yaw; this.waited = this.motion.time + 3 + random() * 4; this.washing = random() < 0.45;
    if (this.toUser) { this.doing = 'sit'; this.left = 7 + random() * 7; this.washing = false; if (far < 2) { this.face = this.yaw + toward; this.onMeow?.(); } this.toUser = false; return; }
    if (this.begging && far < 7) this.onMeow?.();
    const h = this.begging ? WAITS[this.begging][this.beyond ? 1 : 0] : HAUNTS[this.here]; if (!h) { this.doing = random() < 0.6 ? 'sit' : 'stand'; this.left = 4 + random() * 6; return; }
    this.face = h.turn; this.doing = h.does[Math.floor(random() * h.does.length)];
    this.left = this.doing === 'lie' ? 26 + random() * 34 : this.doing === 'sit' ? 10 + random() * 16 : this.doing === 'sniff' ? 3 + random() * 4 : 1.5 + random() * 2.5;
  }

  /** Moves it on; feet and speed belong together. */
  private step(dt: number, pace: number, turn: number): void {
    const { motion: m, at } = this; m.speed += (pace - m.speed) * (1 - Math.exp(-dt * 5)); m.turn += (turn - m.turn) * (1 - Math.exp(-dt * 9)); if (m.speed < 0.004) m.speed = 0;
    this.yaw = wrap(this.yaw + m.turn * dt); at.x -= Math.sin(this.yaw) * m.speed * dt; at.y -= Math.cos(this.yaw) * m.speed * dt;
    const busy = Math.max(m.speed / 0.22, Math.abs(m.turn) / 0.8); m.going += (Math.min(1, busy) - m.going) * (1 - Math.exp(-dt * 8)); if (m.going < 0.01 && !busy) m.going = 0;
    m.period = THREE.MathUtils.clamp(0.86 - 0.46 * m.speed, 0.40, 0.74); m.phase = (m.phase + (m.going > 0.02 ? dt / m.period : 0)) % 1;
  }
}
