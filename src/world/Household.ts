import * as THREE from 'three';
import type { Cue, Sound } from '../audio/Sound';
import type { Interactable } from '../interact/Interactable';
import { groundHeight } from '../layout/grounds';
import { expandHouse, rotate } from '../layout/house';
import { snowDepth } from '../outdoors/terrain';
import { Wildlife } from '../outdoors/wildlife';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { SeatSpec } from '../player/Seat';
import type { Assets, Reflections, Rest as Furnishing } from '../render/assets';
import type { SceneSpec } from '../scenes';
import { Boat } from './Boat';
import { Book, type Rest, restOnShelf, restOnTable } from './Book';
import { pluckBook, pluckBox, tallest } from './Pluck';
import { BOARD_SNOW, Cat, catSpot } from './Cat';
import { type DoorId, onBoards } from './CatWalk';
import { CURTAINS, Curtain } from './Curtains';
import { Footprints } from './Footprints';
import { FRIDGE_SPILL, Fridge } from './Fridge';
import { SPILL } from './Circuit';
import { Kettle } from './Kettle';
import { Radio } from './Radio';
import { Steam } from './Steam';
import { hitbox } from './hitbox';
import { roams } from '../render/surfaces';
import { FIELD_NOTES, NOTES } from './notes';
import { airAt, roomAt, type RoomId } from './rooms';

/** Top of the chimney. */
const FLUE = new THREE.Vector3(-5.5, 8.98, 0.3);
/** What the lamps throw straight onto a drawn curtain; the reflections it is lit by hardly see so small a thing as a lamp. */
const BY_LAMPS = new THREE.Color(0.075, 0.054, 0.03);

/** The snow one walks on out there. */
const snowHeight = (x: number, z: number): number => groundHeight(x, z) + snowDepth(x, z);

export interface Around { /** Whoever looks: how fine things are drawn goes by that. */ eye: THREE.Vector3; /** The walker's own eyes: what lives here minds them. */ who: THREE.Vector3; feet: THREE.Vector3; seen: { ground: boolean; first: boolean }; exposure: number; /** 0..1: how far its lamps light a room. */ lit: (room: RoomId) => number; dark: boolean; fire: number; /** The sliding door stands open. */ ways: Record<DoorId, boolean>; /** Whether the lake may be in sight. */ outside: boolean }

/** Everything that moves, or can be used, without being part of the baked house: what lives here and what one does here. */
export class Household {
  readonly group = new THREE.Group();
  readonly interactables: Interactable[] = [];
  readonly curtains: Curtain[];
  readonly kettle: Kettle;
  readonly radio: Radio;
  readonly fridge: Fridge;
  readonly cat: Cat;
  readonly boat: Boat;
  readonly wildlife: Wildlife;
  readonly prints = new Footprints();
  readonly paws = new Footprints(true);
  /** The one that is being read, if any. */
  readonly books: Book[];
  private readonly smoke = new Steam({ count: 30, up: 5.2, size: [0.13, 1.15], seconds: 11, lean: [2.3, 0.9], thick: 0.45, color: new THREE.Color() });
  private readonly cloths: THREE.MeshStandardMaterial[] = [];
  private spec: SceneSpec | null = null;
  /** Rooms whose reflections are out of date since a curtain has come to rest. */
  readonly changed: RoomId[] = [];
  sound: Pick<Sound, 'play' | 'hold'> | null = null;
  onBoard?: (seat: SeatSpec) => void;
  onAshore?: () => void;
  onRead?: (book: Book) => void;
  /** A door of the fridge wants room. */
  onPush?: (x: number, z: number) => void;

  constructor(private readonly assets: Assets, rest: Pick<Furnishing, 'models' | 'fridge'>, physics: PhysicsWorld) {
    const { surfaces, extras, reflecting } = assets;
    this.books = [new Book(NOTES, { hand: true }, assets.blank), new Book(FIELD_NOTES, { hand: false }, assets.blank)];
    const items = expandHouse().furniture;
    const place = (id: string, x: number, y: number, z: number): { at: THREE.Vector3; turn: number } => {
      const f = items.find((i) => i.id === id)!; const [dx, dz] = rotate(x, z, f.rotY);
      return { at: new THREE.Vector3(f.base[0] + dx, f.base[1] + y, f.base[2] + dz), turn: f.rotY };
    };
    this.curtains = CURTAINS.map((c) => {
      const m = surfaces.make('curtain', undefined, 'indoors'); m.userData.room = c.room;
      // Daylight comes through linen a little warmer.
      m.color.setRGB(0.95, 0.875, 0.75); m.emissiveMap = m.map;
      reflecting[c.room].push(m); this.cloths.push(m);
      const made = new Curtain(c, m);
      made.onMove = () => this.play('cloth', { x: c.meet, y: c.top - 0.4, z: c.z }, 0.9);
      return made;
    });
    const hob = place('counter-e', -0.56, 0.931, -0.14); const cup = place('counter-e', -0.18, 0.903, -0.1); const shelf = place('bookshelf-low', 0.34, 0.9, 0.02);
    this.kettle = new Kettle(extras.kettle, extras.cup, hob.at, hob.turn + 0.5, cup.at);
    extras.cup.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && !this.glaze.includes(m)) { this.glaze.push(m); roams(m, this.mugAir); } });
    this.kettle.onPour = () => this.play('pour', cup.at, 1);
    this.fridge = new Fridge(items.find((i) => i.id === 'fridge')!, physics);
    this.fridge.fill((id) => rest.models.room.children.find((n) => n.name === id), rest.fridge);
    for (const d of this.fridge.doors) d.onPush = (x, z) => this.onPush?.(x, z);
    for (const d of this.fridge.doors) d.onMove = (what) => this.play(what === 'open' ? 'fridgeOpen' : 'fridgeClose', d.middle, d.leaf.id === 'fridge' ? 1 : 0.8);
    this.radio = new Radio(shelf.at, shelf.turn);
    this.cat = new Cat(extras['cat-asleep'], extras['cat-awake'], assets.coats);
    this.cat.onPet = (awake) => { if (awake) this.play('meow', this.cat.group.position, 0.8, this.cat.mind.out); };
    this.cat.mind.onMeow = () => this.play('meow', this.cat.group.position, 0.55, this.cat.mind.out);
    this.cat.onPaw = (at, yaw) => this.paws.lay(at.x, at.y + 0.006, at.z, yaw, onBoards(at.x, at.z) ? () => 0 : snowHeight);
    this.boat = new Boat(extras.boat, extras.oar, extras['boat-cap'], surfaces.make('wicker'));
    this.boat.onStroke = () => this.play('oar', this.boat.seat.position, 0.8);
    this.boat.onBoard = (seat) => this.onBoard?.(seat);
    this.wildlife = new Wildlife(extras.drake, extras.duck);
    this.wildlife.onQuack = (at, loud) => this.play('quack', at, loud, true);
    this.wildlife.onSplash = (at, loud) => this.sound?.play('oar', { at, gain: 0.35 * loud, pitch: 1.7, outdoors: true });
    this.smoke.mesh.position.copy(FLUE);
    const table = place('coffee-table', 0.14, 0.43, -0.03); const wall = place('book-wall', 0.4, 1.25, 0);
    this.reads(this.books[0], hitbox([0.42, 0.12, 0.34], table.at, table.turn + THREE.MathUtils.degToRad(24)), '翻开湖边手记');
    this.reads(this.books[1], hitbox([3.4, 1.5, 0.36], wall.at, wall.turn), '抽一本书看看');
    this.books.forEach((b, i) => { const room = i ? 'study' : 'hall'; for (const m of b.materials) { m.userData.room = room; reflecting[room].push(m); } });
    // The notebook is taken off the coffee table, the other out from among those on the shelves, whichever one looks at.
    const lying = place('coffee-table', 0.14, 0.4, -0.03); const shelves = place('book-wall', 0, 0, 0);
    this.books[0].stays = true; this.books[0].find = (): Rest => restOnTable(lying.at, lying.turn + THREE.MathUtils.degToRad(24), (frame, box) => pluckBox(assets.models.room, frame, box));
    this.books[1].find = (): Rest => restOnShelf(shelves.at, shelves.turn, this.eyes, (frame, ray) => pluckBook(assets.models.suite, frame, ray, -0.12, 2.7));
    this.group.add(...this.curtains.map((c) => c.object), this.kettle.group, this.kettle.mug.group, this.fridge.group, this.radio.object, this.cat.group, this.boat.group, this.boat.tied, this.wildlife.group, this.prints.mesh, this.paws.mesh, this.smoke.mesh, ...this.books.map((b) => b.group));
    this.interactables.push(...this.curtains, this.kettle, this.kettle.mug, ...this.fridge.interactables, this.radio, this.cat, this.boat);
  }

  private reads(book: Book, object: THREE.Object3D, prompt: string): void {
    this.group.add(object);
    book.onTurn = () => this.play('page', undefined, 1);
    this.interactables.push({ object, hands: 2, prompt: () => (this.reading ? null : prompt), interact: () => { book.show(); this.play('page', undefined, 1); this.onRead?.(book); } });
  }

  private eyes = new THREE.PerspectiveCamera();
  /** 0..1: how far a book has come before the eyes; and the lens for it. */
  get held(): number { return Math.max(...this.books.map((b) => b.held)) * (1 - this.outside); }
  lens(usual: number): number { return usual + (Math.min(...this.books.map((b) => b.lens(usual))) - usual) * (1 - this.outside); }
  /** 0..1: how far whoever looks has gone from the walker's own eyes. Then a book stays before the one who reads it. */
  outside = 0;
  readonly reader = new THREE.PerspectiveCamera();
  get foremost(): boolean { return this.books.some((b) => b.foremost); }

  get reading(): Book | null { return this.books.find((b) => b.open) ?? null; }

  private play(cue: Cue, at: THREE.Vector3Like | undefined, gain: number, outdoors = false): void { this.sound?.play(cue, { at, gain, outdoors }); }

  /** Not for the pictures that rooms reflect. */
  get passing(): THREE.Object3D[] { return [this.cat.group, this.kettle.mug.group, this.wildlife.small, this.wildlife.wet, this.wildlife.birds, this.smoke.mesh, this.prints.mesh, this.paws.mesh, ...this.books.map((b) => b.group)]; }
  /** Not for the lake's mirror: too small, or indoors. */
  get unmirrored(): THREE.Object3D[] { return [this.wildlife.small, this.wildlife.wet, this.prints.mesh, this.paws.mesh, this.kettle.group, this.kettle.mug.group, this.cat.group, ...this.books.map((b) => b.group)]; }

  /** What is left of the daylight in a room. */
  daylight(room: RoomId): number { return this.curtains.find((c) => c.room === room)?.lets ?? 1; }
  /** What is left of a room's lamps to whoever stands outside. */
  shows(room: RoomId): number { return 1 - 0.75 * (this.curtains.find((c) => c.room === room)?.t ?? 0); }

  /** Another season, weather or time. */
  enter(spec: SceneSpec, sun: THREE.Color, reflections: Reflections | null): void {
    this.spec = spec;
    this.wildlife.suit(spec, sun);
    const winter = spec.plants === 'winter';
    this.reflections = reflections; this.settleCat(reflections); for (const m of this.glaze) m.envMap = reflections?.rooms[this.mugRoom] ?? this.assets.blank;
    if (winter && this.boat.aboard) this.onAshore?.();
    // Laid up for the winter.
    this.boat.group.visible = !winter; this.boat.tied.visible = !winter && !this.boat.aboard;
    this.prints.clear(); this.paws.clear();
    const az = THREE.MathUtils.degToRad(spec.sun.azimuthDeg); for (const p of [this.prints, this.paws]) p.sunward.set(Math.sin(az), -Math.cos(az));
  }

  private reflections: Reflections | null = null; private mugRoom: RoomId = 'hall'; private readonly mugAir = { out: { value: 0 }, open: { value: 0.86 } }; private readonly glaze: THREE.MeshStandardMaterial[] = [];
  /** The cup goes about with whoever drinks: it is lit by the room it is in, or by the sky. */
  topAt(at: THREE.Vector3): number | null { const { room, suite } = this.assets.models; return tallest(at.y < 3.2 ? room : suite, at, 0.055, 0.2); }
  private lightMug(): void {
    const at = this.kettle.mug.cup.position; const { out, open } = airAt(at); this.mugAir.out.value = out; this.mugAir.open.value = open; const room = roomAt(at.x, at.y, at.z); if (room === this.mugRoom || out > 0.99) return;
    const { reflecting, blank } = this.assets; const was = reflecting[this.mugRoom]; was.splice(0, was.length, ...was.filter((m) => !this.glaze.includes(m))); reflecting[room].push(...this.glaze); this.mugRoom = room;
    for (const m of this.glaze) { m.envMap = this.reflections?.rooms[room] ?? blank; m.userData.room = room; }
  }

  private settleCat(reflections: Reflections | null): void {
    const { spec, cat, assets } = this;
    if (!spec) return;
    cat.snow = spec.snow > 0; cat.sunny = spec.sun.intensity > 0; cat.bright = spec.night ? 0.85 : cat.sunny ? 0.12 : 0.45;
    cat.settle(catSpot({ fire: spec.fire, night: spec.night ?? false, fall: spec.fall !== null, snow: cat.snow }));
    for (const [room, list] of Object.entries(assets.reflecting) as [RoomId, THREE.MeshStandardMaterial[]][]) {
      const kept = list.filter((m) => !cat.materials.includes(m));
      if (room === cat.spot.room) kept.push(...cat.materials);
      list.splice(0, list.length, ...kept);
    }
    for (const m of cat.materials) { m.envMap = reflections?.rooms[cat.spot.room] ?? assets.blank; m.userData.room = cat.spot.room; }
  }

  /** A step taken in the snow, there where the feet are. */
  step(feet: THREE.Vector3Like, yaw: number, side?: 1 | -1): void {
    const ground = groundHeight(feet.x, feet.z); const onGround = Math.abs(feet.y - ground) < 0.12;
    this.prints.press({ x: feet.x, y: onGround ? snowHeight(feet.x, feet.z) : feet.y + BOARD_SNOW, z: feet.z }, yaw, onGround ? snowHeight : () => 0, side);
  }

  /** `camera`: the walker's own eyes, before which books are held. Returns whether the sun's shadows have changed. */
  update(dt: number, camera: THREE.PerspectiveCamera | null, o: Around): boolean {
    const { sound, spec } = this; const hall = o.lit('hall'); let moved = false;
    this.changed.length = 0;
    this.curtains.forEach((c, i) => this.cloths[i].emissive.copy(BY_LAMPS).multiplyScalar(o.lit(c.room)));
    for (const c of this.curtains) {
      if (c.update(dt)) { moved = true; if (c.t === 0 || c.t === 1) this.changed.push(c.room); }
      c.object.visible = c.room === 'hall' ? o.seen.ground : o.seen.first;
    }
    const away = o.eye.distanceTo(this.kettle.object.position);
    this.kettle.update(dt, (o.dark ? 0.25 + 0.75 * hall : 1.15) / o.exposure);
    this.kettle.group.visible = o.seen.ground && away < (o.eye.z > 4 ? 26 : 12); const { mug } = this.kettle; mug.group.visible = mug.held || o.eye.distanceTo(mug.cup.position) < 12; this.lightMug();
    if (this.fridge.update(dt, o.feet, o.exposure)) moved = true;
    SPILL.value.x = this.fridge.spill * FRIDGE_SPILL;
    const upstairs = this.cat.spot.room !== 'hall';
    Object.assign(this.cat.mind.floor.open, o.ways);
    if (this.cat.update(dt, o.who, o.eye, upstairs ? o.seen.first : o.seen.ground)) moved = true;
    this.wildlife.group.visible = o.outside;
    if (this.boat.update(dt)) moved = true;
    const { boat } = this;
    this.wildlife.update(dt, o.who, boat.aboard ? boat.course : null);
    const light = this.wildlife.light.value;
    this.smoke.tint(light.r * 0.5, light.g * 0.52, light.b * 0.55);
    this.smoke.update(dt, o.outside ? o.fire * (spec?.fall ? 0.7 : 1) : 0);
    if (camera) { this.eyes = camera; const { reader, outside } = this; reader.position.copy(camera.position); reader.aspect = camera.aspect; if (!outside || !this.reading) reader.quaternion.copy(camera.quaternion); this.books.forEach((b, i) => { b.update(dt, reader, o.exposure, i ? o.lit('study') : hall, outside); }); }
    if (sound) {
      const { kettle, radio, cat, fridge } = this;
      sound.hold('fridge', fridge.openness, fridge.doors[0].object.position);
      sound.hold('kettle', kettle.hum, kettle.object.position);
      sound.hold('whistle', kettle.whistle, kettle.spout);
      sound.hold('radio', radio.on ? 1 : 0, radio.object.position, radio.take);
      sound.hold('purr', cat.purr, cat.group.position);
    }
    return moved;
  }
}
