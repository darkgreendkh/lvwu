import * as THREE from 'three';
import { type Motion, POSES, type Pose, type PoseName, blendPose, copyPose } from './CatBody';
import { CatWalk, DOORWAY, type Spot, isOut } from './CatWalk';

export interface Haunt { at: Spot; turn: number; does: PoseName[]; /** How gladly it goes there: by day, with a fire burning. */ likes: [number, number] }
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
/** Where it waits for somebody to open the door: within and without. */
const WAITS: Haunt[] = [{ at: [0.35, 3.42], turn: Math.PI, does: ['sit'], likes: [0, 0] }, { at: [0.35, 4.42], turn: 0, does: ['sit'], likes: [0, 0] }];
const STROLL = 0.48; const TROT = 1.0;
const wrap = (a: number): number => THREE.MathUtils.euclideanModulo(a + Math.PI, Math.PI * 2) - Math.PI;
const heading = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

/** What the cat does by day: strolls from one favourite place to the next, indoors and out, sits, lies down, washes, sniffs, stretches when it gets up, and comes to see who is there. */
export class CatMind {
  readonly at = new THREE.Vector2(); yaw = 0;
  readonly pose: Pose = copyPose(POSES.sit);
  readonly motion: Motion = { phase: 0, period: 0.6, going: 0, speed: 0, turn: 0, look: 0, nod: 0, time: 0, wash: 0, under: [0, 0, 0, 0] };
  /** What it is up to: the pose it wants to be in, for how much longer; walking while there is a way to go. */
  doing: PoseName = 'sit';
  left = 8;
  way: Spot[] = [];
  private here = 0; private speedy = false; private glance = 0; private until = 0; private washing = false; private washLeft = 0;
  private petted = 0; private greeted = 0; private toUser = false; private waited = 0; private face = 0; private fire = false;
  /** How gladly it goes out: 1 on a fine day, less in snow, not at all in the rain. */
  private outing = 1; private begging = false;
  /** Wants to say something. */
  onMeow?: () => void;

  constructor(readonly floor = new CatWalk(), private readonly random: () => number = Math.random) { this.settle(false); }

  /** Another scene: it sits in the light by the big window, or lies by the fire. */
  settle(fire: boolean, outing = 1): void {
    this.fire = fire; this.outing = outing; this.begging = false; this.here = fire ? 2 : 0; const h = HAUNTS[this.here]; this.at.set(...h.at); this.yaw = this.face = h.turn; this.way = []; this.doing = fire ? 'lie' : 'sit'; this.left = 9 + this.random() * 8;
    Object.assign(this.pose, copyPose(POSES[this.doing])); Object.assign(this.motion, { phase: 0, going: 0, speed: 0, turn: 0, look: 0, nod: 0, wash: 0 }); this.petted = 0; this.washLeft = 0; this.toUser = false; this.greeted = 40;
  }

  /** Stroked: it stays and enjoys it. */
  pet(seconds: number): void { this.petted = seconds; this.way = []; this.washLeft = 0; if (this.doing === 'sniff' || this.doing === 'stretch') this.doing = 'stand'; this.left = Math.max(this.left, seconds + 2); }
  get out(): boolean { return isOut(this.at.y); }
  /** In the doorway: the door must not shut now. */
  get between(): boolean { return Math.abs(this.at.y - DOORWAY.z) < 0.4 && Math.abs(this.at.x) < DOORWAY.half + 0.2; }
  get resting(): boolean { return !this.way.length && this.motion.going < 0.05 && (this.doing === 'sit' || this.doing === 'lie'); }
  /** Down for good, no longer on its way there. */
  get settled(): boolean { return this.resting && Math.abs(this.motion.turn) < 0.02 && Math.abs(this.pose.hipY - POSES[this.doing].hipY) < 0.003 && Math.abs(this.pose.hipUp - POSES[this.doing].hipUp) < 0.03; }

  /** `eye`: where the visitor stands on the plan, and how high above the cat its eyes are; null if on another floor. */
  update(dt: number, eye: { x: number; z: number; up: number } | null): void {
    const { motion: m, at, random } = this; m.time += dt; this.petted = Math.max(0, this.petted - dt); this.greeted -= dt;
    const dx = eye ? eye.x - at.x : 0; const dz = eye ? eye.z - at.y : 0; const far = eye ? Math.hypot(dx, dz) : Infinity; const toward = wrap(heading(dx, dz) - this.yaw);
    // Somebody is about to step on it.
    if (far < 0.34 && !this.petted && !this.way.length) this.leave(eye!, 1.6);
    if (this.way.length) this.walk(dt, far, toward); else this.rest(dt, eye);
    const walking = this.way.length > 0;

    // Getting from one pose into the next takes a moment, up from the floor longer than down.
    const want = walking ? POSES.walk : POSES[this.doing]; const rate = walking ? 4.2 : this.doing === 'lie' ? 2.1 : 2.7; blendPose(this.pose, want, 1 - Math.exp(-dt * rate), 1 - Math.exp(-dt * rate * 0.6));
    if (this.petted && this.doing !== 'lie') { for (let i = 0; i < 6; i++) this.pose.tailUp[i] += ((this.doing === 'sit' ? this.pose.tailUp[i] : POSES.walk.tailUp[i]) - this.pose.tailUp[i]) * Math.min(1, dt * 2); }

    // Eyes on whoever is near, else on this and that.
    if (m.time > this.until) { this.glance = (random() - 0.5) * (walking ? 0.5 : 1.7); this.until = m.time + 1.4 + random() * 5; }
    let look = this.glance; let nod = 0; const heed = far < (this.petted ? 3 : 2.8) && Math.abs(toward) < 1.9 && !this.washLeft && this.doing !== 'sniff';
    if (heed) { look = THREE.MathUtils.clamp(toward, -1.15, 1.15) * (walking ? 0.5 : 1); nod = THREE.MathUtils.clamp(Math.atan2(eye!.up - 0.3, Math.max(0.4, far)), 0, 0.72) * (walking ? 0.4 : 1); }
    if (walking) look += THREE.MathUtils.clamp(m.turn * 0.25, -0.4, 0.4);
    if (this.doing === 'sniff' && !walking) { look = 0.35 * Math.sin(m.time * 0.9); nod = 0.06 * Math.sin(m.time * 7) * Math.max(0, Math.sin(m.time * 1.1)); }
    if (this.petted) { look += 0.12 * Math.sin(m.time * 1.7); nod = nod * 0.6 + 0.18 + 0.10 * Math.sin(m.time * 1.3); }
    const k = 1 - Math.exp(-dt * 4.5); m.look += (look - m.look) * k; m.nod += (nod - m.nod) * k;
    // Only once it really sits.
    const seated = this.doing === 'sit' && Math.abs(this.pose.hipY - POSES.sit.hipY) < 0.01; m.wash += ((this.washLeft > 0 && seated ? 1 : 0) - m.wash) * (1 - Math.exp(-dt * 3.5));
  }

  private rest(dt: number, eye: { x: number; z: number } | null): void {
    const { motion: m } = this; this.left -= dt;
    // The door it has been waiting at has opened.
    if (this.begging && this.floor.open) this.left = Math.min(this.left, 0.8);
    // Turns on the spot until it faces the way it wants, before it sits down.
    const off = wrap(this.face - this.yaw); const upright = this.pose.hipY > 0.17; const turn = upright && Math.abs(off) > 0.05 ? THREE.MathUtils.clamp(off * 2.6, -1.9, 1.9) : 0;
    this.step(dt, 0, turn);
    if (this.washLeft > 0) this.washLeft -= dt; else if (this.washing && this.doing === 'sit' && this.left > 4 && !this.petted && m.time > this.waited) { this.washLeft = Math.min(this.left - 1.5, 4 + this.random() * 5); this.washing = false; }
    if (this.left > 0 || this.petted) return;
    if (this.doing === 'lie') { this.doing = this.random() < 0.7 ? 'stretch' : 'stand'; this.left = this.doing === 'stretch' ? 2.4 : 1; this.washLeft = 0; return; }
    this.washLeft = 0; this.next(eye);
  }

  /** Where to next. */
  private next(eye: { x: number; z: number } | null): void {
    const { random } = this;
    if (eye && this.greeted < 0 && random() < 0.55) {
      const dx = this.at.x - eye.x; const dz = this.at.y - eye.z; const far = Math.hypot(dx, dz);
      if (far > 1.6) { const to: Spot = [eye.x + dx / far * 0.85, eye.z + dz / far * 0.85]; if (this.floor.free(to) && this.go(to)) { this.toUser = true; this.greeted = 50 + random() * 60; return; } }
    }
    const { open } = this.floor; const { out, begging } = this; this.toUser = false; this.begging = false;
    // The other side of a shut door is always the better one.
    if (!open && this.outing && !begging && random() < 0.3 && this.go(WAITS[out ? 1 : 0].at)) { this.here = -1; this.begging = true; return; }
    const weights = HAUNTS.map((h, i) => {
      const there = isOut(h.at[1]); if (i === this.here || there !== out && (!open || !this.outing) || begging && open && there === out) return 0;
      return h.likes[this.fire ? 1 : 0] * (there ? this.outing : 1) / (1 + Math.hypot(h.at[0] - this.at.x, h.at[1] - this.at.y) / 9);
    }); let r = random() * weights.reduce((a, b) => a + b, 0); let i = 0; while (r > weights[i] && i < weights.length - 1) r -= weights[i++];
    if (this.go(HAUNTS[i].at)) this.here = i; else this.left = 3;
  }

  private go(to: Spot): boolean {
    if (isOut(to[1]) && !this.outing) return false;
    const way = this.floor.way([this.at.x, this.at.y], to); if (!way || way.length < 2) return false;
    this.way = way.slice(1); this.speedy = this.random() < 0.16; this.washLeft = 0; this.doing = 'stand'; return true;
  }

  /** Out from under somebody's feet. */
  private leave(from: { x: number; z: number }, by: number): void {
    const away = Math.atan2(this.at.y - from.z, this.at.x - from.x);
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 2, -2]) { const to: Spot = [this.at.x + Math.cos(away + a) * by, this.at.y + Math.sin(away + a) * by]; if (this.floor.free(to) && this.floor.clear([this.at.x, this.at.y], to) && this.go(to)) { this.here = -1; this.toUser = this.begging = false; this.speedy = true; return; } }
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
    if (!this.floor.open && !this.between && isOut(way[way.length - 1][1]) !== this.out && Math.abs(at.y - DOORWAY.z) < 0.75) { this.here = -1; this.toUser = false; this.begging = true; this.arrive(far, toward); this.step(dt, 0, 0); return; }
    // Up on its feet first.
    const up = THREE.MathUtils.smoothstep(this.pose.hipY, 0.13, 0.19); let pace = (this.speedy && left > 0.6 ? TROT : STROLL) * up * Math.max(0, 1 - Math.abs(off) / 1.25); if (last) pace = Math.min(pace, 0.10 + left * 1.5);
    this.step(dt, pace, THREE.MathUtils.clamp(off * 3.4, -2.3, 2.3) * up);
  }

  private arrive(far: number, toward: number): void {
    const { random } = this; this.way = []; this.face = this.yaw; this.waited = this.motion.time + 3 + random() * 4; this.washing = random() < 0.45;
    if (this.toUser) { this.doing = 'sit'; this.left = 7 + random() * 7; this.washing = false; if (far < 2) { this.face = this.yaw + toward; this.onMeow?.(); } this.toUser = false; return; }
    if (this.begging && far < 7) this.onMeow?.();
    const h = this.begging ? WAITS[this.out ? 1 : 0] : HAUNTS[this.here]; if (!h) { this.doing = random() < 0.6 ? 'sit' : 'stand'; this.left = 4 + random() * 6; return; }
    this.face = h.turn; this.doing = h.does[Math.floor(random() * h.does.length)];
    this.left = this.doing === 'lie' ? 22 + random() * 30 : this.doing === 'sit' ? 10 + random() * 16 : this.doing === 'sniff' ? 3 + random() * 4 : 1.5 + random() * 2.5;
  }

  /** Moves it on; feet and speed belong together. */
  private step(dt: number, pace: number, turn: number): void {
    const { motion: m, at } = this; m.speed += (pace - m.speed) * (1 - Math.exp(-dt * 5)); m.turn += (turn - m.turn) * (1 - Math.exp(-dt * 9)); if (m.speed < 0.004) m.speed = 0;
    this.yaw = wrap(this.yaw + m.turn * dt); at.x -= Math.sin(this.yaw) * m.speed * dt; at.y -= Math.cos(this.yaw) * m.speed * dt;
    const busy = Math.max(m.speed / 0.22, Math.abs(m.turn) / 0.8); m.going += (Math.min(1, busy) - m.going) * (1 - Math.exp(-dt * 8)); if (m.going < 0.01 && !busy) m.going = 0;
    m.period = THREE.MathUtils.clamp(0.80 - 0.42 * m.speed, 0.40, 0.72); m.phase = (m.phase + (m.going > 0.02 ? dt / m.period : 0)) % 1;
  }
}
