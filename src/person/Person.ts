import * as THREE from 'three';
import type { Season } from '../scenes';
import { loadModel } from '../render/decode';
import { wanders, type Air, type Surfaces } from '../render/surfaces';
import { compileAll } from '../render/twins';
import { LampsRound } from '../world/LampsRound';
import { airAt, roomAt, type RoomId } from '../world/rooms';
import { Body, type Doing } from './Body';
import { Clips } from './Clips';
import { Shade } from './Shade';
import type { Ground } from './Gait';
import { barefoot } from '../player/Posture';
import { Weathered } from './Weathered';
import { HEAD_LAYER, wearOf, type Wear, type Who } from './people';
import { Build, JOINTS, joint, type Figure } from './rig';

const DIR = '/assets/person/';
/** Seconds the light takes to go over from one room's to the next's. */
const OVER = 0.6;
/** Up to here a sock is held by its shoe and does not bend with the shin, metres. */
const SHOE = 0.125;

type Rgb = readonly [number, number, number];
interface Look { /** Picture among the person's own, or one of the house's surfaces. */ own?: string; house?: string; /** Metres one round of the picture covers; 0: it is laid out once. */ size?: number; tint?: Rgb; rough: number; bump?: number; /** 0..1: how woolly. */ nap?: number }
const TOPS: Record<Wear, Record<Who, Look>> = {
  warm: { woman: { own: 'jersey', size: 0.0704, tint: [0.84, 0.81, 0.75], rough: 0.92, bump: 0.7, nap: 0.18 }, man: { own: 'jersey', size: 0.0704, tint: [0.40, 0.49, 0.53], rough: 0.92, bump: 0.7, nap: 0.18 } },
  mild: { woman: { own: 'knit', size: 0.216, tint: [0.62, 0.66, 0.56], rough: 0.95, nap: 0.4 }, man: { own: 'knit', size: 0.216, tint: [0.20, 0.27, 0.36], rough: 0.95, nap: 0.4 } },
  cold: { woman: { own: 'cable', size: 0.252, tint: [0.80, 0.72, 0.58], rough: 0.95, nap: 0.5 }, man: { own: 'cable', size: 0.252, tint: [0.16, 0.19, 0.24], rough: 0.95, nap: 0.5 } },
};
const SCARF: Record<Who, Rgb> = { woman: [0.42, 0.16, 0.11], man: [0.62, 0.52, 0.38] };

function lookOf(part: string, who: Who, wear: Wear): Look {
  const top = TOPS[wear][who];
  switch (part) {
    case 'skin': case 'arms': case 'feet': return { own: `${who}-skin`, tint: [0.80, 0.78, 0.77], rough: 0.5 };
    case 'hair': return { own: `${who}-hair`, rough: 0.42 };
    case 'eyes': return { own: 'eye', rough: 0.05 };
    case 'top': return top;
    case 'rib': return { own: 'rib', size: 0.108, tint: top.tint, rough: 0.95, nap: top.nap };
    case 'trousers': return { own: 'denim', size: 0.15, tint: [0.19, 0.25, 0.35], rough: 0.92 };
    case 'scarf': return { house: 'wool', tint: SCARF[who], rough: 0.95, nap: 0.5 };
    case 'canvas': return { own: 'canvas', size: 0.064, rough: 0.9 };
    case 'socks': return { own: 'rib', size: 0.05, rough: 0.95 };
    default: return { rough: 0.55 };
  }
}
/** Which pictures there are to a name. */
const KINDS: Record<string, readonly ('color' | 'normal' | 'arm')[]> = { eye: ['color'], 'woman-skin': ['color', 'normal'], 'man-skin': ['color', 'normal'], 'woman-hair': ['color'], 'man-hair': ['color'] };

/** What it takes to make one ready. */
export interface Stage { surfaces: Surfaces; blank: THREE.Texture; renderer: THREE.WebGLRenderer; camera: THREE.Camera; scene: THREE.Scene }

/** Carries the skin where the figure's joints are. */
class Bones extends THREE.Skeleton {
  figure: Figure | null = null;
  constructor() { super(JOINTS.map(() => new THREE.Bone()), JOINTS.map(() => new THREE.Matrix4())); }
  override update(): void { this.figure?.matrices.forEach((m, i) => m.toArray(this.boneMatrices!, i * 16)); if (this.boneTexture) this.boneTexture.needsUpdate = true; }
}

/** Everything that comes with one person in one set of clothes. */
interface Dressed { who: Who; wear: Wear; meshes: THREE.SkinnedMesh[]; materials: THREE.Material[]; pictures: Set<string>; /** The shoes by themselves, side by side. */ pair: THREE.Group }
/** What comes off with the shoes; of that, what stands about then. */
const SHOD = new Set(['shoes', 'canvas', 'socks']); const SHOES = new Set(['shoes', 'canvas']);

const HEADS = new Set(JOINTS.map((n, i) => (/^(head|neck|neck2|eye[LR]|lid[LR]|tail\d)$/.test(n) ? i : -1)).filter((i) => i >= 0));

/** The triangles of a part shared out: those of the head, and the others. */
function parted(g: THREE.BufferGeometry, isHead: (i: number) => boolean): [head: THREE.BufferGeometry | null, rest: THREE.BufferGeometry | null] {
  const index = g.index!; const lists: [number[], number[]] = [[], []]; for (let t = 0; t < index.count; t += 3) { const c = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]; lists[c.some(isHead) ? 0 : 1].push(...c); }
  return lists.map((list) => { if (!list.length) return null; const out = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g.attributes)) out.setAttribute(n, a); out.setIndex(list); return out; }) as [THREE.BufferGeometry | null, THREE.BufferGeometry | null];
}

/** Gets a sock into its shoe: narrower over the instep, and held by the shoe instead of bending with the shin. */
function tuck(at: THREE.BufferAttribute, joints: THREE.BufferAttribute, weights: THREE.BufferAttribute): void {
  for (let v = 0; v < at.count; v++) {
    const y = at.getY(v); const x = at.getX(v); const z = at.getZ(v); const w = 1 - THREE.MathUtils.smoothstep(y, 0.09, 0.16); if (w === 0) continue; const mid = Math.sign(x) * 0.108;
    at.setX(v, mid + (x - mid) * (1 - 0.36 * w)); at.setY(v, y - 0.022 * w); if (z < 0) at.setZ(v, z * (1 - 0.42 * w)); if (y < SHOE) { joints.setXYZW(v, joint(x < 0 ? 'footL' : 'footR'), 0, 0, 0); weights.setXYZW(v, 1, 0, 0, 0); }
  }
}

/** Leaves out what shoes and socks cover anyhow. */
function shod(g: THREE.BufferGeometry, low: (i: number) => boolean): void { const index = g.index!; const list: number[] = []; for (let t = 0; t < index.count; t += 3) if (!low(index.getX(t))) list.push(index.getX(t), index.getX(t + 1), index.getX(t + 2)); g.setIndex(list); }

/** The one who walks about: one of two people in the clothes of the season. */
export class Person {
  readonly group = new THREE.Group();
  body: Body | null = null;
  readonly lamps = new LampsRound();
  readonly air: Air = { from: { value: null }, to: { value: null }, gone: { value: 1 }, out: { value: 1 }, open: { value: 0.86 }, thin: { value: 1 }, near: { value: 0 }, wet: { value: 0 }, snowed: { value: 0 }, lamps: this.lamps.at };
  readonly weather = new Weathered();
  readonly shade = new Shade();
  readonly skeleton = new Bones();
  private dressed: Dressed | null = null; private clips: Promise<Clips> | null = null; private order = 0;
  private readonly pictures = new Map<string, Promise<THREE.Texture>>(); private readonly loader = new THREE.TextureLoader();
  private room: RoomId = 'hall';

  constructor(private readonly ground: Ground) { this.group.visible = false; this.group.add(this.shade.mesh); }

  get who(): Who | null { return this.dressed?.who ?? null; }
  /** All that is drawn of them, for their shadow. */
  get meshes(): readonly THREE.SkinnedMesh[] { return this.dressed?.meshes ?? []; }

  private picture(name: string, kind: 'color' | 'normal' | 'arm', size: number, stage: Stage, used: Set<string>): Promise<THREE.Texture> {
    const file = kind === 'normal' && name.endsWith('-hair') ? 'hair_normal' : `${name}_${kind}`; const key = `${file}:${size}`; used.add(key); let got = this.pictures.get(key);
    if (!got) {
      got = this.loader.loadAsync(`${DIR}${file}.webp`).then(async (t) => {
        t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (size) t.repeat.setScalar(1 / size); t.anisotropy = 8; if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
        await (t.image as HTMLImageElement).decode?.().catch(() => {}); stage.renderer.initTexture(t); return t;
      });
      got.catch(() => this.pictures.delete(key)); this.pictures.set(key, got);
    }
    return got;
  }

  private async material(part: string, who: Who, wear: Wear, stage: Stage, used: Set<string>): Promise<THREE.MeshStandardMaterial> {
    const look = lookOf(part, who, wear); const m = look.nap ? new THREE.MeshPhysicalMaterial({ sheen: look.nap, sheenRoughness: 0.6, sheenColor: new THREE.Color(...look.tint!).lerp(new THREE.Color(1, 1, 1), 0.3) }) : new THREE.MeshStandardMaterial();
    m.name = `person-${part}`; m.vertexColors = true; m.roughness = look.rough; m.envMap = stage.blank; if (look.tint) m.color.setRGB(...look.tint); m.shadowSide = THREE.DoubleSide;
    const { own, house, size = 0 } = look; const bump = look.bump ?? 1;
    if (house) { m.map = stage.surfaces.texture(house, 'color'); m.normalMap = stage.surfaces.texture(house, 'normal'); m.roughnessMap = m.aoMap = stage.surfaces.texture(house, 'arm'); }
    else if (own) {
      const kinds = KINDS[own] ?? ['color', 'normal', 'arm']; const get = (k: 'color' | 'normal' | 'arm'): Promise<THREE.Texture | null> => (kinds.includes(k) || k === 'normal' && part === 'hair' ? this.picture(own, k, size, stage, used) : Promise.resolve(null));
      const [color, normal, arm] = await Promise.all([get('color'), get('normal'), get('arm')]); m.map = color; m.normalMap = normal; if (arm) m.roughnessMap = m.aoMap = arm;
    }
    if (m.normalMap) m.normalScale.set(bump, -bump); if (part === 'hair') m.alphaToCoverage = true;
    // Cloth is seen from within too: up a sleeve, down a collar, into a shoe.
    if (!['skin', 'arms', 'feet', 'eyes'].includes(part)) m.side = THREE.DoubleSide;
    wanders(m, this.air); weathers(m, this.air, part); if (part === 'hair') strands(m); if (part === 'skin' || part === 'arms' || part === 'feet') flesh(m);
    return m;
  }

  /** Brings in who is wanted, dressed for the season; hands back what puts them there at once. Null when somebody else has been asked for meanwhile. */
  async prepare(who: Who, season: Season, stage: Stage): Promise<(() => void) | null> {
    const wear = wearOf(season); if (this.dressed?.who === who && this.dressed.wear === wear) { this.order++; return () => {}; }
    const mine = ++this.order; const used = new Set<string>(); this.clips ??= Clips.load(`${DIR}motions.bin`).catch((e: unknown) => { this.clips = null; throw e; });
    const [clips, body, clothes] = await Promise.all([this.clips, loadModel(`${DIR}${who}.glbz`), loadModel(`${DIR}${who}-${wear}.glbz`)]);
    const parts: THREE.Mesh[] = []; for (const g of [body, clothes]) g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.name !== 'arms' || wear === 'warm')) parts.push(m); });
    const materials = await Promise.all(parts.map((p) => this.material(p.name, who, wear, stage, used))); const meshes: THREE.SkinnedMesh[] = []; const box = new THREE.Group();
    const hem = hemOf(parts.filter((p) => p.name === 'top' || p.name === 'rib').map((p) => p.geometry)); parts.forEach((p, i) => { if (p.name === 'trousers') beneath(materials[i], hem); if (p.name === 'top') outward(materials[i], hem); });
    parts.forEach((p, i) => {
      const g = p.geometry; for (const [from, to] of [['_joints', 'skinIndex'], ['_weights', 'skinWeight']]) { g.setAttribute(to, g.getAttribute(from)); g.deleteAttribute(from); }
      const joints = g.getAttribute('skinIndex'); const weights = g.getAttribute('skinWeight'); const main = (v: number): number => { let k = 0; for (let n = 1; n < 4; n++) if (weights.getComponent(v, n) > weights.getComponent(v, k)) k = n; return joints.getComponent(v, k); };
      const at = g.getAttribute('position'); if (p.name === 'socks') tuck(at as THREE.BufferAttribute, joints as THREE.BufferAttribute, weights as THREE.BufferAttribute);
      if (p.name === 'skin') shod(g, (v) => at.getY(v) < 0.5); const whole = p.name === 'hair' || p.name === 'eyes'; const test = p.name === 'skin' ? (v: number) => HEADS.has(main(v)) : p.name === 'scarf' ? (v: number) => at.getY(v) > 1.33 : () => whole;
      parted(g, test).forEach((piece, k) => { if (!piece) return; const m = new THREE.SkinnedMesh(piece, materials[i]); m.name = p.name; m.bindMode = THREE.DetachedBindMode; m.bind(this.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; if (k === 0) m.layers.set(HEAD_LAYER); if (p.name === 'hair') m.renderOrder = 1; meshes.push(m); box.add(m); });
    });
    const pair = new THREE.Group(); for (const [i, p] of parts.entries()) if (SHOES.has(p.name)) { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(p.geometry.attributes)) if (!n.startsWith('skin')) g.setAttribute(n, a); g.setIndex(p.geometry.index); const own = await this.material(p.name, who, wear, stage, used); materials.push(own); const m = new THREE.Mesh(g, own); m.name = parts[i].name; m.receiveShadow = true; pair.add(m); } pair.visible = false; box.add(pair);
    box.updateMatrixWorld(true); this.skeleton.computeBoneTexture(); this.air.from.value ??= stage.blank; this.air.to.value ??= stage.blank;
    for (const p of await Promise.all([...used].map((k) => this.pictures.get(k)!))) stage.renderer.initTexture(p);
    await compileAll(stage.renderer, box, stage.camera, stage.scene); await compileAll(stage.renderer, this.shade.mesh, stage.camera, stage.scene);
    const drop = (d: Dressed): void => { d.pair.removeFromParent(); for (const m of d.pair.children) (m as THREE.Mesh).geometry.dispose(); for (const m of d.meshes) { m.removeFromParent(); m.geometry.dispose(); } for (const m of d.materials) m.dispose(); }; const next: Dressed = { who, wear, meshes, materials, pictures: used, pair };
    if (mine !== this.order) { drop(next); return null; }
    return () => {
      const was = this.dressed; this.dressed = next; if (was) drop(was); if (was?.who !== who) { this.body = new Body(new Build(who), clips, this.ground); this.skeleton.figure = this.body.figure; this.onBody?.(this.body); } this.body!.scarf = this.body!.boots = wear === 'cold'; this.group.add(...meshes, pair); this.onDress?.(meshes.filter((m) => m.name !== 'feet'));
      for (const [k, t] of this.pictures) if (!used.has(k)) { this.pictures.delete(k); void t.then((p) => p.dispose()); }
    };
  }
  /** Other clothes, or somebody else altogether. */
  onDress?: (meshes: readonly THREE.SkinnedMesh[]) => void;
  /** A new body has taken over. */
  onBody?: (body: Body) => void;

  /** Moves them on. `light`: the picture of a room; `seen`: how much of them shows, 0..1. */
  update(dt: number, d: Doing, light: (room: RoomId) => THREE.Texture | null, seen: number): void {
    const { body, group, air } = this; if (!body) return;
    body.update(dt, d); body.figure.finish(d.at); group.position.copy(d.at); group.visible = seen > 0.02; const off = d.rest ? barefoot(d.rest, body.boots) : null; for (const m of this.dressed!.meshes) if (SHOD.has(m.name)) m.visible = !off; else if (m.name === 'feet') m.visible = off !== null; const { pair } = this.dressed!; pair.visible = off !== null; if (off) { pair.position.copy(off.at).sub(d.at); pair.rotation.y = off.yaw; }
    air.wet!.value = this.weather.wet; air.snowed!.value = this.weather.snow; air.thin.value = seen; this.shade.follow(body, d.at, seen);
    const at = body.root; const { out, open } = airAt(at); air.out.value = out; air.open.value = open; const here = roomAt(at.x, at.y, at.z);
    // Between rooms the light goes over little by little; one that has a new picture taken gets it at once.
    if (here !== this.room && out < 0.99 && air.gone.value >= 1) { air.from.value = light(this.room) ?? air.from.value; this.room = here; air.gone.value = 0; } else if (out >= 0.99) { this.room = here; air.gone.value = 1; }
    air.gone.value = Math.min(1, air.gone.value + dt / OVER); const now = light(this.room); if (now) { air.to.value = now; if (air.gone.value >= 1) air.from.value = now; }
  }
}

/** Hair is cut from its picture: thin toward the tips, thick enough in the middle. */
function strands(m: THREE.MeshStandardMaterial): void {
  const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (s, r) => { onBeforeCompile.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a = min(1.0, diffuseColor.a * 1.4); if (diffuseColor.a < 0.12) discard;'); };
  m.customProgramCacheKey = () => `${key}-strands`;
}

/** How dark each part gets when it is soaked, how smooth, and how readily snow stays on it. */
const TAKES: Record<string, readonly [dark: number, gloss: number, holds: number]> = { hair: [0.50, 0.16, 1], top: [0.62, 0.10, 1], rib: [0.62, 0.10, 0.8], scarf: [0.60, 0.10, 1], trousers: [0.58, 0.12, 0.25], canvas: [0.55, 0.12, 0], socks: [0.5, 0.1, 0], shoes: [0.15, 0.3, 0], skin: [0.04, 0.24, 0], arms: [0.04, 0.24, 0], feet: [0.04, 0.24, 0] };
/** Rain darkens cloth and hair from the shoulders down; snow lies thinly on what faces up. */
function weathers(m: THREE.MeshStandardMaterial, air: Air, part: string): void {
  const takes = TAKES[part]; if (!takes) return; const [dark, gloss, holds] = takes.map((v) => v.toFixed(3)); const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r); Object.assign(s.uniforms, { rainedOn: air.wet, snowedOn: air.snowed });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWorn; uniform float rainedOn; uniform float snowedOn;
      float specks(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f); float s = 0.0; for (int n = 0; n < 8; n++) { vec3 o = vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1); vec3 w = mix(1.0 - f, f, o); s += w.x * w.y * w.z * fract(sin(dot(i + o, vec3(12.99, 78.23, 37.72))) * 43758.55); } return s; }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_SHEEN\nmaterial.sheenColor *= 1.0 - 0.85 * max(rainedOn, snowedOn * 0.3);\n#endif')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (rainedOn > 0.0) {
        // Shoulders first, the rest later, never quite evenly.
        float soaks = smoothstep(0.0, 0.35, rainedOn * 1.35 - (1.0 - smoothstep(0.55, 1.45, vWorn.y)) * 0.55 + 0.25 * (specks(vWorn * 14.0) - 0.5) * (1.0 - rainedOn));
        diffuseColor.rgb *= 1.0 - ${dark} * soaks; roughnessFactor = max(0.12, roughnessFactor - ${gloss} * soaks);
      }${takes[2] ? `
      if (snowedOn > 0.0) {
        vec3 upright = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix); float lies = smoothstep(0.42, 0.95, upright.y) * ${holds} * snowedOn;
        float grain = specks(vWorn * 260.0) * 0.45 + specks(vWorn * 70.0) * 0.55; float white = smoothstep(1.02 - lies, 1.30 - lies * 0.9, grain + 0.22) * 0.92;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.91), white); roughnessFactor = mix(roughnessFactor, 0.9, white);
      }` : ''}`);
  };
  m.customProgramCacheKey = () => `${key}-weathers-${part}`;
}

/** How far down a top hangs about the hips; sleeves do not count. */
export function hemOf(tops: readonly THREE.BufferGeometry[]): number {
  let low = Infinity; for (const g of tops) { const at = g.getAttribute('position'); for (let v = 0; v < at.count; v++) if (Math.abs(at.getX(v)) < 0.22 && at.getY(v) < 1.2) low = Math.min(low, at.getY(v)); } return low;
}

/** What is worn under a top stays under it: as far as the hem it is drawn this much farther off, so that no thigh that is raised comes through the cloth. */
const UNDER = 0.07;
function beneath(m: THREE.MeshStandardMaterial, hem: number): void {
  const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m); const hangs = { value: hem };
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r); s.uniforms.hangs = hangs;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float hangs;').replace('#include <project_vertex>', `#include <project_vertex>
      mvPosition.xyz *= 1.0 + ${UNDER.toFixed(3)} * smoothstep(hangs - 0.07, hangs, position.y) / max(0.2, length(mvPosition.xyz)); gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => `${key}-beneath`;
}

/** Folded sharply about the hips a top comes through itself: there its inside, which nobody can look at, is not drawn. Sleeves and the edge of the hem keep theirs. */
function outward(m: THREE.MeshStandardMaterial, hem: number): void {
  const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m); const hangs = { value: hem };
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r); s.uniforms.hangs = hangs;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float hangs; varying float vTrunk;').replace('#include <begin_vertex>', '#include <begin_vertex>\n      vTrunk = step(abs(position.x), 0.22) * smoothstep(hangs + 0.01, hangs + 0.03, position.y) * step(position.y, 1.15);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrunk;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n      if (!gl_FrontFacing && vTrunk > 0.5) discard;');
  };
  m.customProgramCacheKey = () => `${key}-outward`;
}

/** Light goes a little way into skin and comes out redder round the edge of a shadow. */
function flesh(m: THREE.MeshStandardMaterial): void {
  const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
      float inward = saturate( ( dot( geometryNormal, directLight.direction ) + 0.35 ) / 1.35 );
      reflectedLight.directDiffuse += max( vec3( 0.0 ), vec3( inward * inward ) - dotNL ) * vec3( 0.9, 0.32, 0.18 ) * directLight.color * BRDF_Lambert( material.diffuseContribution );`));
  };
  m.customProgramCacheKey = () => `${key}-flesh`;
}
