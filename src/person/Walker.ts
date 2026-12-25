import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { PlayerController } from '../player/PlayerController';
import type { Season } from '../scenes';
import type { RoomId } from '../world/rooms';
import { Footing } from '../world/footing';
import type { Acts } from './Acts';
import type { Doing } from './Body';
import { Follow } from './Follow';
import { Habits } from './Habits';
import { Person, type Stage } from './Person';
import { HEAD_LAYER, type Who } from './people';

const V = (): THREE.Vector3 => new THREE.Vector3();

/** Ties together who walks (PlayerController), their body, and the eye they are seen with. Until the body has come in, everything is as without one. */
export class Walker {
  readonly footing: Footing; readonly person: Person; readonly follow: Follow;
  /** Has the eye somewhere else altogether: for looking at the person (src/tools.ts). */
  spy: ((camera: THREE.PerspectiveCamera) => void) | null = null;
  /** The place under the eye, where that is not the walker's own. */
  readonly from = V();
  /** Toes stir the lake there. */
  onDip?: (at: THREE.Vector3) => void;
  /** What the hands do. */
  acts: Acts | null = null;
  /** Where the head is turned while one looks at somebody from outside who reads. */
  gaze: { yaw: number; pitch: number } | null = null;
  /** Whether something else keeps them from stretching: a camera, a book, a cup. */
  occupied = false;
  /** A foot comes down: right or left, how hard. */
  onStep?: (at: THREE.Vector3, yaw: number, side: 1 | -1, weight: number) => void;
  private readonly doing: Doing = { at: V(), velocity: V(), look: 0, pitch: 0, grounded: true, rise: 0, crouch: 0, eyes: 1.5, own: 1, free: false, stairs: false };
  private readonly feet = V(); private readonly was = V(); private readonly lead = V(); private up = 0; private begun = false;

  constructor(physics: PhysicsWorld, private readonly player: PlayerController, private readonly eyes: THREE.PerspectiveCamera) {
    this.footing = new Footing(physics); this.person = new Person(this.footing); this.follow = new Follow(physics);
    this.person.onBody = (b) => { b.onDip = (at) => this.onDip?.(at); if (this.acts) { this.acts.hands.body = b; b.onArms = () => this.acts!.hands.aim(); } b.gait.onStep = (k, weight) => { const { print } = b.gait.feet[k]; this.onStep?.(print.at, print.yaw, k ? 1 : -1, weight); }; };
  }

  /** Whether there is a body in the world right now. */
  get present(): boolean { return this.ready; }
  get ready(): boolean { return this.person.body !== null; }
  private readonly habits = new Habits();
  /** Waves a hand. */
  wave(): boolean { const { body } = this.person; if (!body) return false; if (!body.busy && !this.acts?.busy) body.play('wave'); return true; }
  /** From behind, or back into the walker's own eyes. Nothing while there is nobody to be seen. */
  toggle(): boolean { if (!this.ready) return false; this.follow.on = !this.follow.on; return true; }
  /** Whether one looks through eyes other than the walker's. */
  get outside(): boolean { return this.spy !== null || this.follow.share > 0; }

  dress(who: Who, season: Season, stage: Stage): Promise<(() => void) | null> { return this.person.prepare(who, season, stage); }

  /** After the controller has moved: lays out the body and puts `camera` where one sees from. */
  update(dt: number, camera: THREE.PerspectiveCamera, light: (room: RoomId) => THREE.Texture | null): void {
    const { player, person, follow, doing: d, eyes, footing } = this; const feet = this.feet.copy(player.position); feet.y += player.hop; const { body } = person;
    if (this.acts) { this.acts.own = this.spy ? 0 : follow.own; this.acts.update(dt); } if (!body) { camera.position.copy(eyes.position); camera.quaternion.copy(eyes.quaternion); this.from.copy(feet); return; }
    // How fast it really goes: not where walls hold it back. A leap to another place is none.
    if (this.begun && dt > 0) { d.velocity.copy(feet).sub(this.was).divideScalar(dt); if (d.velocity.lengthSq() > 144) d.velocity.set(0, 0, 0); } this.was.copy(feet); this.begun = true;
    const here = player.hop === 0 ? footing.raised(feet.x, feet.y, feet.z) : this.up; this.up += (here - this.up) * (1 - Math.exp(-dt / 0.08));
    d.stairs = player.onGround && footing.tread(feet.x, feet.z, feet.y) !== null; d.rise = d.velocity.y; d.velocity.y = 0; d.at.copy(feet); d.at.y += this.up; d.look = eyes.rotation.y; d.pitch = eyes.rotation.x; d.grounded = player.onGround; d.own = follow.own; d.free = follow.on; d.eyes = eyes.position.y - feet.y; d.crouch = player.bend; d.brace = player.crouching ? 0 : player.brace; d.rest = player.rest; player.outside = follow.on; if (d.rest) d.grounded = true; if (this.gaze) { d.look = this.gaze.yaw; d.pitch = Math.min(this.gaze.pitch, -0.42); } d.swing = this.acts?.swing ?? 0;
    // After standing about for a while one stretches; whoever goes on drops their arms.
    const still = player.afoot && !player.crouching && player.onGround && d.velocity.lengthSq() < 0.01; if (!still && body.busy && !d.rest) body.stop(); if (this.habits.update(dt, still && !this.occupied && !this.acts?.busy && !body.busy)) body.play('stretch');
    follow.update(dt, this.lead.copy(eyes.position).setY(eyes.position.y + this.up), eyes.rotation.y, eyes.rotation.x);
    const seen = this.spy ? 1 : follow.share > 0 ? follow.clear : 1; person.update(dt, d, light, seen); this.acts?.carried();
    camera.quaternion.copy(eyes.quaternion); // Looking at one's own feet one leans a little farther than the neck alone bends.
    camera.position.copy(follow.at).addScaledVector(body.peek, follow.own); const bow = 0.13 * follow.own * THREE.MathUtils.smoothstep(-d.pitch, 0.7, 1.4); camera.position.x -= Math.sin(d.look) * bow; camera.position.z -= Math.cos(d.look) * bow; this.spy?.(camera);
    if (this.outside) camera.layers.enable(HEAD_LAYER); else camera.layers.disable(HEAD_LAYER);
    if (this.outside) this.from.copy(camera.position).setY(camera.position.y - (eyes.position.y - feet.y)); else this.from.copy(feet);
  }
}
