import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Plucked } from './Pluck';
import type { Order } from './bookPainter';
import { pagePicture, type Print } from './bookPages';
import type { Page } from './notes';

/** One page, all pages together, a board of the cover, the back: metres. The same book as blender/furniture.py lays on the coffee table. */
export const PAGE = [0.155, 0.225] as const; const THICK = 0.0135; const BOARD = 0.0026; const BACK = THICK + BOARD * 2;
const [W, H] = PAGE; const COVER = [W + 0.0045 - BACK / 2, H + 0.010] as const;
/** Pieces across and along a leaf; seconds it takes to turn, to come from where it lay and to go back. */
const ACROSS = 44; const ALONG = 12; const TURN = 0.95;
/** Held like this the lens is so long, degrees; and the book this far away for it. */
const LENS = 38; const ASIDE = 0.9; const FILLS = 0.86;

/** Seen from further off than this, metres, a book lying about may as well be painted on. */
const NEAR = 5.5;
/** How bright paper is on the table and on the shelves, as a share of that before the eyes. */
const DIM = [0.62, 0.5];

const { smoothstep, smootherstep, lerp, clamp } = THREE.MathUtils;
/** How a book lies in the hands of whoever looks down into it. */
/** Seen from outside: how far below and ahead of the eyes the book is held, and how far it leans back. */
export const APART = { down: 0.29, ahead: 0.27, tip: 0.80 } as const;
/** It leans back by so much already where it is held before one's own eyes. */
const LEANS = 0.20; const TIPPED = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEANS - APART.tip);
/** 0..1 over the part of `t` between `a` and `b`, gently at either end. */
const part = (t: number, a: number, b: number): number => smootherstep(t, a, b);

/** Where it lies when nobody reads it: the way to the pages it opens at, turned up; whether it lies open there or stands shut on a shelf; and how to take the thing itself away meanwhile. */
export interface Rest { at: THREE.Vector3; turn: THREE.Quaternion; shut: boolean; /** Its own width, height and thickness as shares of this book's. */ size: THREE.Vector3; /** Which way it is drawn out first, metres. */ out: THREE.Vector3; taken: Plucked | null }

const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A book taken from where it lies, held before the eyes, and put back: hard covers, two blocks of pages, and a leaf that bends as it is turned. */
export class Book {
  readonly group = new THREE.Group();
  /** Its pages are lit by this room. */
  readonly materials: THREE.MeshStandardMaterial[] = [];
  open = false;
  onTurn?: () => void;
  /** It lies about open, and is to be seen there too. */
  stays = false;
  /** Where to take it from; asked each time, or once if it stays. */
  find?: () => Rest;
  private rest: Rest | null = null;
  /** 0 where it lies, 1 before the eyes. */
  private way = 0;
  private shaped = [-1, -1];
  private spread = 0; private turning = 0; private to: 1 | -1 = 1; private time = 0;
  private send?: (t: THREE.Texture) => void;
  private readonly lean = new THREE.Vector2(); private readonly leaning = new THREE.Vector2();
  private readonly u = { gain: { value: 1 }, own: { value: 0 }, near: { value: 0 }, tip: { value: V(1, 0, 0) } };
  private readonly pictures = new Map<number, THREE.Texture>();
  /** The half that swings when it is opened: board, pages, end paper. */
  private readonly left = new THREE.Group(); private readonly back: THREE.Mesh;
  private readonly pages: Record<'left' | 'right', THREE.Mesh>; private readonly blocks: Record<'left' | 'right', THREE.Mesh>;
  private readonly front: THREE.Mesh; private readonly behind: THREE.Mesh; private readonly cloth: THREE.MeshStandardMaterial;

  constructor(private readonly text: Page[], private readonly print: Print, blank: THREE.Texture) {
    const make = (kind: 'page' | 'leaf' | 'edge' | 'cloth' | 'label', side: THREE.Side = THREE.FrontSide, mirrored = false): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ side, roughness: kind === 'cloth' ? 0.82 : 0.9, envMap: blank }); m.name = `book-${kind}`; this.materials.push(m); this.lit(m, kind, mirrored); return m;
    };
    this.cloth = make('cloth'); this.cloth.map = weave(); this.cloth.bumpMap = this.cloth.map; this.cloth.bumpScale = 0.25;
    const board = (): THREE.Mesh => { const g = new RoundedBoxGeometry(COVER[0], COVER[1], BOARD, 2, 0.0009); return new THREE.Mesh(g, this.cloth); };
    const b1 = board(); b1.position.set(BACK / 2 + COVER[0] / 2, 0, BOARD / 2); const b2 = board(); b2.position.set(-COVER[0] / 2, 0, BOARD / 2);
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(BACK, COVER[1], 10, 1), this.cloth.clone()); const backCloth = this.back.material as THREE.MeshStandardMaterial; backCloth.side = THREE.DoubleSide; this.lit(backCloth, 'cloth', false); this.materials.push(backCloth);
    // A paper label on the front.
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.044).rotateY(Math.PI), make('label')); (label.material as THREE.MeshStandardMaterial).map = labelPicture(text[0].title ?? '', print.hand); label.position.set(-COVER[0] * 0.5, 0.045, -0.0002);
    const edge = make('edge', THREE.DoubleSide);
    this.blocks = { left: new THREE.Mesh(block(), edge), right: new THREE.Mesh(block(), edge) };
    const page = (mirrored: boolean): THREE.Mesh => { const m = make('page', mirrored ? THREE.BackSide : THREE.FrontSide, mirrored); m.map = this.picture(-1); return new THREE.Mesh(sheet(ACROSS, 1), m); };
    this.pages = { left: page(true), right: page(false) };
    const leaf = sheet(ACROSS, ALONG); const f = make('leaf'); const b = make('leaf', THREE.BackSide, true); f.map = b.map = this.picture(-1); this.front = new THREE.Mesh(leaf, f); this.behind = new THREE.Mesh(leaf, b);
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.0045, 0.034, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5e1d18, roughness: 0.6, side: THREE.DoubleSide, envMap: blank })); const rm = ribbon.material as THREE.MeshStandardMaterial; rm.name = 'book-ribbon'; this.lit(rm, 'cloth', false); this.materials.push(rm); { const p = ribbon.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const k = 0.5 - p.getY(i) / 0.034; p.setX(i, p.getX(i) + 0.004 * k * k); p.setZ(i, 0.0014 - 0.002 * k * k); } ribbon.geometry.computeVertexNormals(); } ribbon.position.set(0.004, -H / 2 - 0.016, BOARD);
    this.left.add(b2, label, this.blocks.left, this.pages.left); this.group.add(b1, this.back, this.left, this.blocks.right, this.pages.right, this.front, this.behind, ribbon);
    this.group.visible = false; this.group.traverse((o) => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; });
    this.cover(new THREE.Color(0.30, 0.08, 0.06)); this.lay(); this.shape(0.5, 1);
  }

  /** The colour of its cloth; the threads take a little of it away. */
  private cover(c: THREE.Color): void { this.cloth.color.copy(c); (this.back.material as THREE.MeshStandardMaterial).color.copy(c); }

  /** Lit by the room round it, from whichever side its light comes; but as bright on the whole as one needs it to read, however wide the eyes are open. What the leaf in the air takes away from the pages beneath is worked out from where it stands. */
  private lit(m: THREE.MeshStandardMaterial, kind: string, mirrored: boolean): void {
    const paged = kind === 'page' || kind === 'leaf';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { gain: this.u.gain, ownLight: this.u.own, nearBy: this.u.near, leafTip: this.u.tip });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBook; uniform float nearBy;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>${paged && mirrored ? '\nvMapUv.x = 1.0 - vMapUv.x;' : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vBook = position;
          // Before everything else in the picture once it is held: arms are no longer than that, but shelves may stand nearer (src/render/post.ts knows).
          if (nearBy > 0.5) gl_Position.z = (gl_Position.z + gl_Position.w) * 0.3 - gl_Position.w;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBook; uniform float gain; uniform float ownLight; uniform vec3 leafTip;')
        .replace('#include <color_fragment>', `#include <color_fragment>${kind === 'edge' ? `
          // The edges of many leaves.
          float leafs = fract(sin(floor(vBook.z * 9000.0) * 12.9898) * 43758.5453); float gather = fract(sin(floor(vBook.z * 2300.0) * 78.233) * 43758.5453);
          diffuseColor.rgb = vec3(0.80, 0.735, 0.60) * (0.80 + 0.14 * leafs + 0.10 * gather);` : ''}${kind === 'cloth' ? `
          // Handled for years: rubbed pale along the edges, a little stained, and pressed in along the hinge.
          { vec2 e = vec2(${(COVER[0] / 2).toFixed(4)}, ${(COVER[1] / 2).toFixed(4)}) - abs(vBook.xy); float rim = min(e.x, e.y); vec2 q = vBook.xy * 55.0; float cloud = sin(q.x + 1.7 * sin(q.y * 0.7)) * sin(q.y * 1.1 + 1.3 * sin(q.x * 0.9)); float bits = fract(sin(dot(floor(vBook.xy * 1800.0), vec2(12.9898, 78.233))) * 43758.5453);
          diffuseColor.rgb *= 1.0 + 0.07 * cloud + 0.10 * (bits - 0.5); float worn = (1.0 - smoothstep(0.0, 0.0028, rim)) * smoothstep(0.35, 0.9, bits + 0.25 * cloud);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.4 + 0.03, 0.40 * worn); }` : ''}`)
        .replace('#include <lights_fragment_end>', /* glsl */`
          #ifdef USE_ENVMAP
            const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
            vec3 ahead = getIBLIrradiance(vec3(0.0, 0.0, 1.0)); float usual = max(dot(ahead, LUM), 1e-5); vec3 here = iblIrradiance / usual;
            // Some of its colour is left out: eyes get used to that.
            here = mix(vec3(dot(here, LUM)), here, 0.55); float open_ = 1.0;
            ${kind === 'page' ? `
            float x = abs(vBook.x); float side = ${mirrored ? '-1.0' : '1.0'};
            // Down in the fold little light gets in; more of it is gone the higher the pages opposite.
            open_ *= mix(0.36, 1.0, smoothstep(-0.003, 0.026, x));
            if (leafTip.z > 0.0) { vec2 to = vec2(leafTip.x * side - x, max(leafTip.y - vBook.z, 0.0005)); float seen = 0.5 - 0.5 * to.x / length(to); open_ *= mix(1.0, 0.30 + 0.70 * smoothstep(0.0, 0.85, seen), leafTip.z); }` : ''}
            ${kind === 'leaf' ? `
            float up = clamp(leafTip.x / 0.155 * ${mirrored ? '-1.0' : '1.0'} * 0.5 + 0.5, 0.0, 1.0); open_ *= mix(1.0, mix(0.42, 1.0, smoothstep(0.0, 0.8, up)), leafTip.z) * mix(0.5, 1.0, smoothstep(-0.002, 0.030, abs(vBook.x) + vBook.z * 0.5));
            // Light comes through a single leaf.
            here += 0.22 * getIBLIrradiance(-geometryNormal) / usual * leafTip.z;` : ''}
            here = mix(vec3(1.0), here, 0.85) * open_;
            float full = PI * gain${kind === 'cloth' ? ' * mix(1.0, 0.72, ownLight)' : ''};
            iblIrradiance = here * full; irradiance = vec3(0.0); radiance *= 0.6 * open_ * full / usual;
          #endif
          #include <lights_fragment_end>
          reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0;`);
    };
    m.customProgramCacheKey = () => `book-${kind}-${mirrored}`;
  }

  private picture(n: number): THREE.Texture {
    const key = n >= 0 && n < this.text.length ? n : -1; let t = this.pictures.get(key);
    if (!t) { t = new THREE.CanvasTexture(pagePicture(key < 0 ? null : this.text[key], key, this.print)); this.keep(key, t); }
    return t;
  }

  /** Hands its pictures to the graphics card ahead of time, these and all to come: a page would stick otherwise at the moment it is turned. */
  warm(renderer: THREE.WebGLRenderer): void { this.send = (t) => renderer.initTexture(t); for (const m of this.materials) if (m.map) this.send(m.map); }

  private painter: Worker | null = null; private asked = new Set<number>();
  /** Has a page painted in the background; whoever turns to it sooner has it painted on the spot. */
  private order(n: number): void {
    if (this.asked.has(n)) return; this.asked.add(n);
    if (!this.painter) {
      this.painter = new Worker(new URL('./bookPainter.ts', import.meta.url), { type: 'module' });
      this.painter.onmessage = ({ data }: MessageEvent<{ n: number; picture: ImageBitmap }>) => {
        this.asked.delete(data.n); const at = this.spread * 2; if (this.pictures.has(data.n) || data.n < at - 2 || data.n > at + 3) { data.picture.close(); return; }
        const t = new THREE.Texture(data.picture); t.flipY = false; t.generateMipmaps = true; this.keep(data.n, t); t.addEventListener('dispose', () => data.picture.close());
      };
    }
    this.painter.postMessage({ page: this.text[n], n, hand: this.print.hand } satisfies Order);
  }
  private keep(n: number, t: THREE.Texture): void { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; this.pictures.set(n, t); this.send?.(t); }

  /** Which pages are to be seen. */
  private lay(): void {
    const { spread, turning, to } = this; const at = spread * 2; const moving = turning > 0; const wear = (m: THREE.Mesh, n: number): void => { (m.material as THREE.MeshStandardMaterial).map = this.picture(n); };
    // Under a leaf on its way lie the page before it and the one behind it.
    wear(this.pages.left, moving && to < 0 ? at - 2 : at); wear(this.pages.right, moving && to > 0 ? at + 3 : at + 1);
    if (moving) { wear(this.front, to > 0 ? at + 1 : at - 1); wear(this.behind, to > 0 ? at + 2 : at); }
    this.front.visible = this.behind.visible = moving;
  }

  /** Makes the next pages ready and forgets those far away. */
  private prepare(): void {
    const at = this.spread * 2; for (const n of [at + 2, at + 3, at - 1, at - 2]) if (n >= 0 && n < this.text.length && !this.pictures.has(n)) this.order(n);
    for (const [n, t] of this.pictures) if (n >= 0 && (n < at - 2 || n > at + 3)) { t.dispose(); this.pictures.delete(n); }
  }

  /** Whether it is drawn before everything else. */
  get foremost(): boolean { return this.group.visible && this.u.near.value > 0; }
  show(): void {
    if (this.open) return;
    this.open = true; this.turning = 0; this.lay(); this.prepare();
    if (this.way > 0.02 || !this.find) return;
    if (this.rest && !this.rest.shut) { this.rest.taken?.hide(); return; }
    this.rest = this.find(); this.way = 0; const { taken, shut } = this.rest; if (taken) { taken.hide(); if (shut) this.cover(taken.color); }
  }
  close(): void { this.open = false; }

  /** Turns a leaf forward or back; past the last one the book is shut. */
  turn(way: 1 | -1): void {
    if (!this.open || this.turning > 0 || this.way < 0.9) return;
    const next = this.spread + way; if (next < 0) return;
    if (next * 2 >= this.text.length) { this.close(); return; }
    this.to = way; this.turning = 1e-4; this.onTurn?.(); this.lay();
  }

  /** The mouse tips it a little in the hands. */
  tip(dx: number, dy: number): void { this.leaning.x = clamp(this.leaning.x + dx * 0.0009, -0.20, 0.20); this.leaning.y = clamp(this.leaning.y + dy * 0.0009, -0.14, 0.16); }

  /** 0..1: how far it has come before the eyes; everything else goes out of focus by as much. */
  get held(): number { return part(this.way, 0.25, 0.95); }
  /** The lens for it, degrees, where `usual` is the one in use. */
  lens(usual: number): number { return lerp(usual, Math.min(usual, LENS), this.held); }

  /** `done`: 0..1, how much of the book lies on the left; `open`: 1 lying open, 0 shut. */
  private shape(done: number, open: number): void {
    if (Math.abs(this.shaped[0] - done) + Math.abs(this.shaped[1] - open) < 1e-5) return; this.shaped = [done, open];
    const { blocks, pages } = this; const tl = lerp(0.0012, THICK - 0.0012, done); const shift = (1 - open) * BACK / 2; const squeeze = 1 - shift / W;
    blockAt(blocks.right.geometry, THICK - tl, open, 1); blockAt(blocks.left.geometry, tl, open, -1);
    for (const [side, s] of [['right', 1], ['left', -1]] as const) {
      const p = pages[side].geometry.attributes.position as THREE.BufferAttribute; const t = side === 'right' ? THICK - tl : tl;
      for (let j = 0, k = 0; j < 2; j++) for (let i = 0; i <= ACROSS; i++, k++) { const x = (i / ACROSS) ** 1.5 * W; p.setXYZ(k, s * x, j ? -H / 2 : H / 2, height(x, t, open) + 0.00015); } p.needsUpdate = true; pages[side].geometry.computeVertexNormals();
      blocks[side].position.x = pages[side].position.x = s * shift; blocks[side].scale.x = pages[side].scale.x = squeeze;
    }
    // The left half hangs on the back, the back on the right board.
    const b = (1 - open) * Math.PI / 2; const x = BACK / 2 - BACK * Math.cos(b); const z = BACK * Math.sin(b); this.left.position.set(x, 0, z); this.left.rotation.y = b * 2; blocks.left.position.x += BACK / 2; pages.left.position.x += BACK / 2;
    const p = this.back.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const k = (i % 11) / 10; const out = 0.0028 * Math.sin(Math.PI * k) * (1 - open) + 0.0004; p.setXYZ(i, BACK / 2 - BACK * k * Math.cos(b) - out * Math.sin(b), i < 11 ? COVER[1] / 2 : -COVER[1] / 2, BACK * k * Math.sin(b) - out * Math.cos(b)); } p.needsUpdate = true; this.back.geometry.computeVertexNormals();
  }

  /** Bends the leaf in the air: `k` of the way from right to left. The free corner is drawn up and over first, the rest follows; coming down, air holds the edge back. */
  /** How far a hand (0 left, 1 right) goes along with the page that is being turned, and where on it, as the book has it. */
  leaf(hand: 0 | 1, at: THREE.Vector3): number {
    const t = this.turning; if (t <= 0 || (this.to > 0) !== (hand === 1)) return 0; const { x, y } = this.u.tip.value; at.set(x, -H * 0.30, y + 0.004); return smoothstep(t, 0, 0.12) * (1 - smoothstep(t, 0.60, 0.95));
  }

  private bend(k: number, tl: number): void {
    const p = this.front.geometry.attributes.position as THREE.BufferAttribute; const tr = THICK - tl; const step = W / ACROSS; const slope = (x: number, t: number): number => Math.atan((height(x + 1e-4, t, 1) - height(Math.max(0, x - 1e-4), t, 1)) / (x > 1e-4 ? 2e-4 : 1e-4));
    const rise = Array.from({ length: ACROSS + 1 }, (_, i) => slope(i * step, tr)); const fall = Array.from({ length: ACROSS + 1 }, (_, i) => Math.PI - slope(i * step, tl)); const back = this.to < 0; const tip = this.u.tip.value;
    for (let j = 0; j <= ALONG; j++) {
      const v = j / ALONG; const y = lerp(H / 2, -H / 2, v);
      // The lower corner goes first.
      const own = clamp(k + 0.075 * Math.sin(Math.PI * k) * (v - 0.45) * (back ? -1 : 1) * 2, 0, 1); const root = smoothstep(own, 0.10, 0.92); const mid = Math.sin(Math.PI * own); const gone = back ? 1 - own : own; const lead = (back ? -1 : 1) * mid * (1.25 * (1 - smoothstep(gone, 0.25, 0.80)) - 0.55 * smoothstep(gone, 0.55, 0.95));
      let x = 0; let z = height(0, tr, 1) + 0.0002;
      for (let i = 0; i <= ACROSS; i++) {
        const s = i / ACROSS; const under = height(Math.abs(x), x >= 0 ? tr : tl, 1) + 0.0003; p.setXYZ(j * (ACROSS + 1) + i, x, y, Math.max(z, under));
        if (j === ALONG >> 1 && i === ACROSS) tip.set(x, Math.max(z, under), smoothstep(Math.min(k, 1 - k), 0, 0.10));
        const a = lerp(rise[i], fall[i], root) + lead * s ** 1.25; x += Math.cos(a) * step; z += Math.sin(a) * step;
      }
    }
    p.needsUpdate = true; this.front.geometry.computeVertexNormals();
  }

  update(dt: number, camera: THREE.PerspectiveCamera, exposure: number, lit: number, outside = 0): void {
    const { rest, u, group } = this; this.time += dt;
    const long = rest?.shut ? 1.55 : 1.05; this.way = clamp(this.way + (this.open ? dt : -dt * 1.2) / long, 0, 1);
    group.visible = this.way > 0 || this.open;
    if (!group.visible && this.stays) {
      // It lies there open where one stopped reading; from further off the furniture's own copy will do.
      this.rest ??= this.find!(); const { at, taken } = this.rest; const near = camera.position.distanceTo(at) < NEAR; if (near) taken?.hide(); else taken?.restore();
      group.visible = near && V(0, 0, -1).applyQuaternion(camera.quaternion).dot(V().copy(at).sub(camera.position)) > -0.3;
    } else if (!group.visible && this.rest) { this.rest.taken?.restore(); this.rest = null; if (this.spread * 2 + 2 >= this.text.length) this.spread = 0; }
    if (!group.visible) return;
    const shut = rest?.shut ?? false; const t = this.way; const last = Math.ceil(this.text.length / 2) - 1; let done = this.spread / last;
    if (this.turning > 0) {
      this.turning = Math.min(1, this.turning + dt / TURN); const k = this.to > 0 ? this.turning : 1 - this.turning; const e = smoothstep(this.turning, 0, 1); done += this.to * e / last;
      if (this.turning === 1) { this.turning = 0; this.spread += this.to; this.lay(); this.prepare(); u.tip.value.z = 0; } else this.bend(k, lerp(0.0012, THICK - 0.0012, 0.06 + 0.88 * done));
    }
    // On the table it lies open in the middle.
    const opened = shut ? part(t, 0.52, 1) : 1; const mid = shut ? 0 : 1 - part(t, 0.1, 0.8); this.shape(lerp(0.06 + 0.88 * done, 0.5, mid), opened);

    // Before the eyes: as far away as makes it fill the picture, its head leaning back, never quite still.
    const lens = Math.tan(THREE.MathUtils.degToRad(LENS) / 2); const far = Math.max(COVER[1] / 2 / (lens * FILLS), (W + 0.006) / (lens * ASIDE * camera.aspect)); const { lean, leaning, time } = this; leaning.multiplyScalar(Math.exp(-dt * 0.9)); lean.lerp(leaning, 1 - Math.exp(-dt * 7));
    const held = new THREE.Quaternion().setFromEuler(new THREE.Euler(-LEANS + lean.y + 0.006 * Math.sin(time * 1.1), lean.x + 0.006 * Math.sin(time * 0.7 + 1), 0.004 * Math.sin(time * 0.9))).premultiply(camera.quaternion);
    // Seen from outside, one reads as people do: closer, and lower down.
    const at = V(-(1 - opened) * W / 2, -0.004 + 0.0011 * Math.sin(time * 1.25) - APART.down * outside, -lerp(far, APART.ahead, outside)); if (outside > 0) held.multiply(TIPPED.clone().slerp(new THREE.Quaternion(), 1 - outside)); group.scale.setScalar(1);
    if (t < 1 && rest) {
      const middle = at.clone().applyQuaternion(camera.quaternion).add(camera.position); const go = shut ? part(t, 0.20, 0.86) : part(t, 0, 1); const turn = shut ? part(t, 0.30, 0.90) : part(t, 0.06, 0.96); const out = shut ? part(t, 0, 0.38) : part(t, 0, 0.5);
      const from = rest.at.clone().addScaledVector(rest.out, out); group.position.copy(from).lerp(middle, go); group.position.y += 0.05 * Math.sin(Math.PI * go); group.quaternion.copy(rest.turn).slerp(held, turn); group.scale.copy(rest.size).lerp(V(1, 1, 1), part(t, 0.25, 0.8));
    } else { group.position.copy(at).applyQuaternion(camera.quaternion).add(camera.position); group.quaternion.copy(held); }
    // Out of the row, or off the table, nothing stands before it any more.
    u.near.value = outside === 0 && t > (shut ? 0.30 : 0.04) ? 1 : 0;
    // Paper as bright as paper is in this room, however wide the eyes are open; where it lay it was a little darker.
    u.own.value = part(t, 0, 0.55); u.gain.value = lerp(shut ? DIM[1] : DIM[0], 1, u.own.value) * (0.98 + 0.16 * lit) / exposure;
  }
}

const FLAT = new THREE.Quaternion().setFromAxisAngle(V(1), -Math.PI / 2); const UP = V(0, 1, 0);

/** Lying open at `at`, turned by `turn`; `take` finds the furniture's own copy in a frame that stands where it lies. */
export function restOnTable(at: THREE.Vector3, turn: number, take: (frame: THREE.Matrix4, box: THREE.Box3) => Plucked): Rest {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, turn); const taken = take(new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(at), new THREE.Box3(V(-0.170, -0.0008, -0.125), V(0.170, 0.040, 0.125)));
  return { at: at.clone(), turn: q.multiply(FLAT), shut: false, size: V(1, 1, 1), out: V(0, 0.05, 0), taken };
}

/** Standing among others, its back to the room. The shelves' frame: x along them, y up, backs toward -z. */
export function restOnShelf(at: THREE.Vector3, turn: number, eye: THREE.Camera, take: (frame: THREE.Matrix4, ray: THREE.Ray) => Plucked | null): Rest {
  const frame = new THREE.Matrix4().makeRotationY(turn).setPosition(at); const ray = new THREE.Ray(eye.position.clone(), V(0, 0, -1).applyQuaternion(eye.quaternion)); const taken = take(frame, ray);
  const c = V(); const s = V(BACK, COVER[1], COVER[0]); if (taken) { taken.box.getCenter(c); taken.box.getSize(s); } else { ray.at(0.9, c).applyMatrix4(frame.clone().invert()); c.z = -0.04; }
  const size = V(s.z / COVER[0], s.y / COVER[1], s.x / BACK); const own = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)); const q = new THREE.Quaternion().setFromRotationMatrix(frame.clone().multiply(own));
  const middle = V(BACK / 2 + COVER[0] / 2, 0, BACK / 2).multiply(size).applyQuaternion(q);
  return { at: c.applyMatrix4(frame).sub(middle), turn: q, shut: true, size, out: V(0, 0, -0.19).transformDirection(frame).multiplyScalar(0.19), taken };
}

/** How high the pages rise above the board's outside, `x` metres from the fold: steeply out of it, then in a long low bow. Shut, they lie flat. */
function height(x: number, t: number, open: number): number { const u = x / W; const flat = BOARD + t; const fold = BOARD + 0.0022; const k = 1 - Math.exp(-x / 0.0085); return lerp(flat, fold + (flat - fold) * k + 0.0062 * k * (1 - u) ** 1.4 * (0.35 + 0.65 * Math.min(1, t / 0.006)), open); }

/** Flat sheet W x H, closer together near the fold. */
function sheet(nx: number, ny: number): THREE.BufferGeometry { const g = new THREE.PlaneGeometry(W, H, nx, ny); const uv = g.attributes.uv as THREE.BufferAttribute; if (ny === 1) for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) ** 1.5); (g.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); return g; }

/** The body of a block of pages: head, tail and fore edge, for blockAt to shape. */
function block(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); const n = (ACROSS + 1) * 4 + 4; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g;
}
function blockAt(g: THREE.BufferGeometry, t: number, open: number, s: number): void {
  const p = g.attributes.position as THREE.BufferAttribute; const n = g.attributes.normal as THREE.BufferAttribute; const row = ACROSS + 1;
  for (let e = 0; e < 2; e++) for (let i = 0; i <= ACROSS; i++) { const x = (i / ACROSS) ** 1.5 * W; const y = e ? -H / 2 : H / 2; const a = e * row * 2 + i; p.setXYZ(a, s * x, y, height(x, t, open)); p.setXYZ(a + row, s * x, y, BOARD); n.setXYZ(a, 0, e ? -1 : 1, 0); n.setXYZ(a + row, 0, e ? -1 : 1, 0); }
  const q = row * 4; const top = height(W, t, open); [[H / 2, top], [H / 2, BOARD], [-H / 2, top], [-H / 2, BOARD]].forEach(([y, z], i) => { p.setXYZ(q + i, s * W, y, z); n.setXYZ(q + i, s, 0, 0); }); p.needsUpdate = n.needsUpdate = true;
  if (g.index) return;
  const index: number[] = []; const quad = (a: number, b: number, c: number, d: number, turn: boolean): void => { index.push(...(turn ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); };
  for (let e = 0; e < 2; e++) for (let i = 0; i < ACROSS; i++) { const a = e * row * 2 + i; quad(a, a + 1, a + row, a + row + 1, (e === 0) !== (s > 0)); } quad(q, q + 1, q + 2, q + 3, s < 0); g.setIndex(index);
}

/** Linen: threads over and under each other. */
function weave(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const d = x.createImageData(128, 128); let s = 7; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const warp = Array.from({ length: 32 }, () => 0.8 + 0.2 * r()); const weft = Array.from({ length: 32 }, () => 0.8 + 0.2 * r());
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const a = i >> 2; const b = j >> 2; const over = (a + b) % 2 === 0; const u = ((over ? i : j) % 4 + 0.5) / 4; const v = 255 * (0.62 + 0.38 * Math.sin(Math.PI * u) * (over ? warp[a] : weft[b])) ; d.data.set([v, v, v, 255], (j * 128 + i) * 4); }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 5); t.anisotropy = 4; return t;
}

function labelPicture(title: string, hand: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 528; c.height = 352; const x = c.getContext('2d')!; x.fillStyle = '#e9ddc0'; x.fillRect(0, 0, 528, 352); x.strokeStyle = '#6b4a2e'; x.lineWidth = 5; x.strokeRect(18, 18, 492, 316); x.lineWidth = 1.5; x.strokeRect(28, 28, 472, 296);
  x.fillStyle = '#33291f'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${title.length > 5 ? 66 : 84}px ${hand ? '"KaiTi","STKaiti",serif' : '"SimSun","Songti SC",serif'}`; x.fillText(title, 264, 180); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
