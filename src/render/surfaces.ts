import { Photos } from './photos';
import * as THREE from 'three';
import materials from '../../layout/materials.json';
import textures from '../../layout/textures.json';
import { WEATHER } from '../weather/state';
import { HALL, TEMPLE } from '../layout/hill';
import { SETTLE_GLSL, SNOW_COLOR, sparkle } from '../weather/snow';
import { AWNING, AWNING_GLSL } from '../weather/awning';
import { bindWet, wetSurface } from '../weather/wet';
import { GLASS_LAMP } from '../world/Circuit';
import { MOON_INDOORS, SHADOW_CENTRE, withDarkRooms } from './shadows';
import { FRIDGE_COLOR, GATE_LAMP, LAMP_COLOR, NEAR_LAMPS, NEAR_LAMPS_GLSL } from './warmth';

interface SurfaceDef {
  tex?: string; color?: number[]; rough?: number; metal?: number; normal?: number;
  /** How much of the sky's light reaches it, where something close by keeps the rest away. */
  sky?: number;
  sheen?: number; translucent?: number; vertexColor?: boolean; glass?: boolean; glow?: number[]; lamp?: number[];
  /** 0..1: how much rain its paint keeps out. */
  sealed?: number;
}
interface TextureDef { size: number | number[]; res?: number }

/** Baked light for one group of meshes, and the reflections of the room it stands in. */
export interface BakedLight {
  map: THREE.Texture;
  /** Built on the hill behind the gate: snow lies on it by reckoning, and eyes get used to the shade under its roofs. */
  uphill?: boolean;
  /** Snow lies on it by reckoning, under the open sky. */
  settles?: boolean;
  probe?: { texture: THREE.Texture; min: THREE.Vector3; max: THREE.Vector3 };
  /** The hearth's glow in the same layout, in the hall only; beside lamps its alpha holds the light from the glasshouse. */
  fire?: THREE.Texture;
  /** Light of the fixed lamps in the same layout, one circuit per channel, and how far each is on. */
  lamps?: { map: THREE.Texture; levels: { value: THREE.Vector4 }; /** Further circuits in a second picture. */ spill?: { map: THREE.Texture; level: { value: THREE.Vector4 } }; /** Eases off where it would burn out: more in rooms the eyes open wide for. */ ease: number };
}

/** The deck's own reflections when it is wet: the house front, trees and sky seen from the middle of it, fitted to the front wall. */
export const DECK = { at: new THREE.Vector3(0, 1.7, 6.4), min: { value: new THREE.Vector3() }, max: { value: new THREE.Vector3() } };

/** Doors have no baked light, only their room's. For those to the outside also what falls on the two faces, told apart by which side of the wall they are: it stands `at` this place along `axis`. */
export interface LeafLight { axis: 'x' | 'z'; at: number; out: 1 | -1; inner: number[]; outer: number[]; /** From the hearth, on the inner face. */ fire?: number[] }

/** What the landing looks like from its middle, for the faces of the bedroom, bathroom and study doors on that side; `on` is 0 until it has been photographed. */
export const LANDING = { map: { value: null as THREE.Texture | null }, on: { value: 0 } };
/** Lamps shining on one side of a door: how brightly each burns, how much of it arrives, how firmly it is eased off. */
interface Shone { levels: { value: THREE.Vector4 }; share: { value: THREE.Vector4 }; ease: number }
/** The middle of such a doorway (x, z), the way out to the landing from there, and the lamps on either side. */
export interface Doorway { at: readonly [x: number, z: number, outX: number, outZ: number]; within: Shone; without: Shone }

const DEFS = materials as Record<string, SurfaceDef>;
const TEX = textures as unknown as Record<string, TextureDef>;
/** The rooms' windows all face the lake (south): fine relief is lit from there. */
const WINDOW = 'normalize(vec3(-0.15, 0.25, 1.0))';

/** Daylight indoors that needs no evening out, in the scene's own units: World keeps it in step with how wide the eyes are open. */
export const EYES_AT = { value: 0.3 };
/** How far dark corners and bright spots of a room are brought together, 0..1. */
const LOCAL = 0.35;

/** Lamps that are always on: same strength as GLOW in blender/lib.py. */
const GLOW = 2.2;

/** The room one looks out of, for its reflection in the windows; `paneGloss` 0 outdoors. */
export const PANE = { paneMin: { value: new THREE.Vector3() }, paneMax: { value: new THREE.Vector3() }, paneFrom: { value: new THREE.Vector3() }, paneGloss: { value: 0 } };

/** Gaps between deck boards every 14.5 cm (BOARD in blender/house.py). Averaged over the pixel, so they fade
 *  into a slightly darker deck with distance where real slits would break up into dots. */
const BOARDS_GLSL = /* glsl */`
float gapsUpTo(float x) { float n = floor(x); return n * 0.045 + min(x - n, 0.045); }
float boards(float z, float up) {
  float x = z / 0.145 + 0.0225;
  float w = max(fwidth(x), 1e-4);
  float gap = (gapsUpTo(x + w * 0.5) - gapsUpTo(x - w * 0.5)) / w;
  float tone = 1.0 + (fract(sin(floor(x) * 91.7) * 437.5) - 0.5) * 0.28 * (1.0 - smoothstep(0.25, 0.8, w));
  return mix(1.0, (1.0 - gap * 0.92) * tone, step(0.9, up));
}`;

/** Loads surface photos and builds the materials named in layout/materials.json. */
export class Surfaces {
  private readonly cache = new Map<string, THREE.Texture>();
  private readonly arriving = new Map<string, Promise<unknown>>();
  readonly photos: Photos;

  constructor(renderer: THREE.WebGLRenderer, manager: THREE.LoadingManager, private readonly anisotropy: number) {
    this.photos = new Photos(renderer, manager);
  }

  /** `flipped`: the mesh has glTF texture coordinates (v downward). */
  texture(name: string, kind: 'color' | 'normal' | 'arm' | 'mask', flipped = true): THREE.Texture {
    const key = `${name}_${kind}_${flipped}`;
    let t = this.cache.get(key);
    if (!t) {
      const url = `/assets/textures/${name}_${kind}.webp`;
      const arrived = new Promise((resolve, reject) => { t = this.photos.load(url, resolve, undefined, () => reject(new Error(`${url} 没能加载`))); });
      // Whoever wants to know asks `ready`; otherwise the loading manager keeps count.
      arrived.catch(() => this.cache.delete(key));
      this.arriving.set(key, arrived);
      t = t!;
      const size = TEX[name].size;
      const [u, v] = Array.isArray(size) ? size : [size, size];
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / u, 1 / v);
      if (flipped) { t.flipY = false; t.offset.y = -1 / v; }
      t.anisotropy = this.anisotropy;
      if (kind === 'color') t.colorSpace = THREE.SRGBColorSpace;
      this.cache.set(key, t);
    }
    return t;
  }

  /** Every photo asked for so far. */
  get all(): Iterable<THREE.Texture> { return this.cache.values(); }
  /** Until everything asked for is here. */
  async arrived(): Promise<void> { await Promise.all(this.arriving.values()); }

  /** Brings in a surface that only some scenes need, for the ground and perhaps for models too. */
  async ready(name: string, models: boolean): Promise<void> {
    const kinds = ['color', 'normal', 'arm'] as const;
    await Promise.all(kinds.flatMap((k) => [...(models ? [true] : []), ...(k === 'arm' ? [] : [false])].map((flipped) => { this.texture(name, k, flipped); return this.arriving.get(`${name}_${k}_${flipped}`); })));
  }

  make(name: string, light?: BakedLight, leaf?: LeafLight | 'indoors', doorway?: Doorway): THREE.MeshStandardMaterial {
    // What follows an @ tells which circuit lights it (src/world/Circuit.ts).
    const [, tex, normal, nap] = name.startsWith('family:') ? name.split(':') : [];
    const family = tex !== undefined;
    const d: SurfaceDef = family ? { tex: tex || undefined, normal: Number(normal), sheen: Number(nap) } : DEFS[name.split('@')[0]];
    if (!d) throw new Error(`no surface "${name}" in layout/materials.json`);
    const color = new THREE.Color(...((d.color ?? [1, 1, 1]) as [number, number, number]));
    const m = d.sheen ? new THREE.MeshPhysicalMaterial({ sheen: d.sheen, sheenRoughness: 0.55, sheenColor: color.clone().lerp(new THREE.Color(1, 1, 1), 0.4) }) : new THREE.MeshStandardMaterial();
    m.name = name;
    // Both sides cast: walls are single skins, and light must not creep in along their inner corners.
    m.shadowSide = THREE.DoubleSide;
    m.color.copy(color);
    m.roughness = d.rough ?? 1;
    m.metalness = d.metal ?? 0;
    m.envMapIntensity = d.sky ?? 1;
    m.vertexColors = d.vertexColor ?? false;
    if (d.glow) { m.emissive.setRGB(...(d.glow as [number, number, number])); m.emissiveIntensity = GLOW; }
    // Paper doors, after dark: the lamps behind them shine through.
    if (name.startsWith('paper-glow@')) { m.emissive.setRGB(0.21, 0.088, 0.022); m.emissiveIntensity = 0; }
    if (d.lamp) { m.emissive.setRGB(...(d.lamp as [number, number, number])); m.emissiveIntensity = 0; }
    if (d.glass) {
      m.transparent = true; m.opacity = 0.07; m.depthWrite = false; m.roughness = 0.03; m.premultipliedAlpha = true;
      m.color.set(0xdfeeea);
      // Keep reflections at full strength however clear the pane is.
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, PANE);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vProbeWorld;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vProbeWorld; uniform vec3 paneMin; uniform vec3 paneMax; uniform vec3 paneFrom; uniform float paneGloss;')
          .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
            'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', `
            vec3 seenAt = reflectVec;
            if (paneGloss > 0.0) {
              // Seen from the room: where the ray meets its walls. Panes stand in the wall itself, so start a little inside.
              vec3 from = clamp(vProbeWorld, paneMin + 0.02, paneMax - 0.02);
              vec3 inv = 1.0 / (reflectVec + step(abs(reflectVec), vec3(1e-5)) * 1e-5);
              vec3 far3 = max((paneMax - from) * inv, (paneMin - from) * inv);
              seenAt = normalize(from + reflectVec * max(0.0, min(min(far3.x, far3.y), far3.z)) - paneFrom);
            }
            vec4 envMapColor = textureLod( envMap, envMapRotation * seenAt, roughnessToMip( roughness ) );`))
          // Two panes with two faces each: together they throw back some three and a half times as much as one.
          .replace('#include <opaque_fragment>',
          'vec3 gloss = reflectedLight.directSpecular + reflectedLight.indirectSpecular * (paneGloss > 0.0 ? paneGloss : 1.0);\n gl_FragColor = vec4(outgoingLight * diffuseColor.a * 0.25 + gloss, clamp(diffuseColor.a + dot(gloss, vec3(0.2)), 0.0, 1.0));');
      };
      return m;
    }
    if (d.tex) {
      m.map = this.texture(d.tex, 'color');
      if (d.lamp) m.emissiveMap = m.map;
      m.normalMap = this.texture(d.tex, 'normal');
      m.normalScale.set(d.normal ?? 1, -(d.normal ?? 1));
      m.roughnessMap = m.aoMap = this.texture(d.tex, 'arm');
    }
    if (d.translucent) m.side = THREE.DoubleSide;
    // The baked light already knows about corners; the photo's own shading only adds the finest cracks.
    if (light) { m.lightMap = light.map; m.lightMapIntensity = Math.PI; m.aoMapIntensity = 0.25; }
    if (light?.probe) m.envMap = light.probe.texture;
    patch(m, light, d.translucent ?? 0, name === 'deck', leaf, name === 'snow', family, doorway, name.startsWith('moss'));
    return m;
  }
}

/** Tints reach a little above 1; they are stored as a share of this. */
const TINT_MAX = 1.5;

/** Surfaces that differ only in colour, gloss and nap are one material, and can be drawn in one go: what tells them apart is written into their corners by `tint`.
 *  Null for those that shine, let light through or have rules of their own. */
export function familyOf(name: string): string | null {
  const d = DEFS[name];
  if (!d || d.glass || d.glow || d.lamp || d.translucent || ['deck', 'snow', 'awning', 'mirror', 'fur', 'paper-glow', 'moss-cushion'].includes(name)) return null;
  return `family:${d.tex ?? ''}:${d.normal ?? 1}:${d.sheen ? 1 : 0}`;
}

/** Writes a surface's colour, roughness, metal, nap and seal into every corner of a mesh, for its family's material. */
export function tint(g: THREE.BufferGeometry, name: string): void {
  const d = DEFS[name]; const n = g.getAttribute('position').count; const [r, gr, b] = d.color ?? [1, 1, 1];
  const own = d.vertexColor ? g.getAttribute('color') : null;
  const colors = new Uint16Array(n * 4); const gloss = new Uint8Array(n * 4);
  const share = (v: number): number => Math.round((Math.min(v, TINT_MAX) / TINT_MAX) * 65535);
  for (let i = 0; i < n; i++) {
    colors.set([share(r * (own?.getX(i) ?? 1)), share(gr * (own?.getY(i) ?? 1)), share(b * (own?.getZ(i) ?? 1)), Math.round((d.rough ?? 1) * 65535)], i * 4);
    gloss.set([Math.round((d.metal ?? 0) * 255), Math.round((d.sheen ?? 0) * 255), Math.round((d.sealed ?? 0) * 255)], i * 4);
  }
  g.setAttribute('tint', new THREE.BufferAttribute(colors, 4, true));
  g.setAttribute('gloss', new THREE.BufferAttribute(gloss, 4, true));
  g.deleteAttribute('color');
  // Without a photo there is nothing to lay out.
  if (!d.tex) g.deleteAttribute('uv');
}

/** Snow under the terrace cloth melts away: it sinks into what it lies on, unevenly, and is gone before it could come out below. */
export function underCloth(s: THREE.WebGLProgramParametersWithUniforms): void {
  s.uniforms.awningArea = AWNING.area;
  s.uniforms.awningState = AWNING.state;
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${AWNING_GLSL}\nvarying float vMelted;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 lies = (modelMatrix * vec4(transformed, 1.0)).xyz;
      float patchy = 0.5 + 0.25 * sin(lies.x * 5.3 + sin(lies.z * 3.1) * 2.0) + 0.25 * sin(lies.z * 6.7 + sin(lies.x * 4.1) * 2.0);
      vMelted = smoothstep(patchy * 0.55, patchy * 0.55 + 0.45, clothDry(lies));
      transformed.y -= 0.16 * vMelted;`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMelted;')
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vMelted > 0.7) discard;');
}

/** The sky as something out of doors is lit by it, for what goes in and out of the house. */
export const SKY_LIGHT = { value: null as THREE.Texture | null };

/** Has something that belongs to a room take the light of the open air instead, as far as `out` (0..1) says; `open`: how much of the sky it sees there. */
export function roams(m: THREE.MeshStandardMaterial, u: { out: { value: number }; open: { value: number } }): void {
  const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r);
    Object.assign(s.uniforms, { skyLight: SKY_LIGHT, outThere: u.out, openSky: u.open, nearLamps: NEAR_LAMPS });
    s.fragmentShader = s.fragmentShader.replace('#include <envmap_common_pars_fragment>', `#include <envmap_common_pars_fragment>\nuniform samplerCube skyLight;\nuniform float outThere;\nuniform float openSky;\n${NEAR_LAMPS_GLSL}`)
      .replace('#include <lights_fragment_end>', /* glsl */`
        #ifdef ENVMAP_TYPE_PMREM
          if (outThere > 0.0) {
            vec3 skyward = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
            vec3 skyRay = transformDirectionByInverseViewMatrix(normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, pow4(material.roughness))), viewMatrix);
            // The lawn would dye white fur green from below; it mostly stands on boards and stone.
            vec3 openLight = textureLod(skyLight, skyward, ENVMAP_MAX_LOD).rgb; float greener = max(0.0, openLight.g - max(openLight.r, openLight.b)); openLight = mix(openLight, vec3(dot(openLight, vec3(0.3, 0.6, 0.1))) * vec3(1.05, 1.0, 0.95), 0.35 + 0.6 * smoothstep(0.0, 0.25, greener / (openLight.g + 1e-4)));
            iblIrradiance = mix(iblIrradiance, PI * openSky * openLight + lampsNear(vProbeWorld, skyward), outThere);
            radiance = mix(radiance, openSky * textureLod(skyLight, skyRay, roughnessToMip(material.roughness)).rgb, outThere);
          }
        #endif
        #include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = () => `${key}-roams`;
}

/** What a thing of the house needs before it can roam: light from the pictures of the rooms, never baked. */
export function housed(m: THREE.MeshStandardMaterial): void { patch(m, undefined, 0, false, 'indoors'); }

/** In the temple's hall gold and bronze mirror the door and the paper beside it, warm walls behind, dark boards overhead; never the open sky. */
const HALL_GLSL = /* glsl */`
vec3 inTheHall(vec3 at, vec3 ray, vec3 seen) {
  if (abs(at.x - ${TEMPLE.x.toFixed(2)}) > 4.95 || at.z > ${(HALL.z + 1.9).toFixed(2)} || at.z < ${(HALL.z - 3.1).toFixed(2)} || at.y < ${TEMPLE.y.toFixed(2)}) return vec3(1.0);
  float door = smoothstep(-0.1, 0.7, ray.z) * (1.0 - smoothstep(0.25, 0.75, ray.y));
  return dot(seen, vec3(0.3, 0.6, 0.1)) / max(seen, vec3(1e-4)) * mix(vec3(0.30, 0.21, 0.12), vec3(2.1, 1.8, 1.4), door);
}`;

/** Baked light replaces sky light; reflections follow the room's walls and fade where it is dark; thin cloth lets sun through. */
function patch(m: THREE.MeshStandardMaterial, light: BakedLight | undefined, translucent: number, boards: boolean, leaf?: LeafLight | 'indoors', sparkles = false, family = false, doorway?: Doorway, moss = false): void {
  const baked = light !== undefined;
  const { probe, fire, lamps } = light ?? {};
  const outdoors = baked && !probe; const uphill = !!light?.uphill; const settles = !!light?.settles;
  const overhead = m.name === 'awning';
  m.onBeforeCompile = (s) => {
    if (sparkles) underCloth(s);
    s.uniforms.shadowCentre = SHADOW_CENTRE;
    s.uniforms.moonIndoors = MOON_INDOORS;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vProbeWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vProbeWorld;\nuniform vec3 shadowCentre;\nuniform float moonIndoors;')
      .replace('#include <lights_fragment_begin>', withDarkRooms('vProbeWorld', !translucent));
    if (baked) {
      f = f.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps
        .replace('irradiance += lightMapIrradiance;', `
${probe ? `
          // Eyes indoors get used to the sky's blue, less so to the warmth of wood and lamps.
          float grey = dot(lightMapIrradiance, vec3(0.3, 0.6, 0.1));
          float blue = smoothstep(-0.25, 0.25, (lightMapIrradiance.b - lightMapIrradiance.r) / max(grey, 1e-5));
          lightMapIrradiance = mix(vec3(grey), lightMapIrradiance, mix(0.8, 0.3, blue));
          // Eyes also get used to each corner of the room by itself: daylight there is evened out a little.
          if (eyesAt > 0.0) lightMapIrradiance *= pow(clamp(eyesAt / max(grey, 1e-6), 0.2, 12.0), ${LOCAL.toFixed(2)});` : ''}
${outdoors ? `
${uphill ? `
          vec3 toGate = vec3(${GATE_LAMP.at.map((v) => v.toFixed(2)).join(', ')}) - vProbeWorld; float gateFar = dot(toGate, toGate);
          if (gateLamp > 0.0 && gateFar < 144.0) lightMapIrradiance += vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * gateLamp * (1.0 - gateFar / 144.0) / (1.0 + gateFar) * (0.22 + 0.95 * max(0.0, dot(inverseTransformDirection(nonPerturbedNormal, viewMatrix), toGate) / sqrt(gateFar + 1e-6)));
          // Under the roofs up there it is dark by day; eyes make up for much of it.
          float roofed = 1.0 - 0.75 * openSky(vProbeWorld + 0.25 * inverseTransformDirection(nonPerturbedNormal, viewMatrix));
          float dusky = dot(lightMapIrradiance, vec3(0.3, 0.6, 0.1));
          lightMapIrradiance = mix(lightMapIrradiance, vec3(dusky), 0.35 * roofed);
          if (eyesAt > 0.0) lightMapIrradiance *= mix(1.0, pow(clamp(1.3 * eyesAt / max(dusky, 1e-6), 1.0, 90.0), 0.55), roofed);` : ''}
          // In the porch it is as in a room: eyes get used to the yellow of the lawn and of the boards, and to the darkest corner.
          float porch = deepInPorch(vProbeWorld);
          if (porch > 0.0) {
            float dull = dot(lightMapIrradiance, vec3(0.3, 0.6, 0.1));
            lightMapIrradiance = mix(lightMapIrradiance, vec3(dull), 0.55 * porch);
            if (eyesAt > 0.0) lightMapIrradiance *= mix(1.0, pow(clamp(eyesAt / max(dull, 1e-6), 1.0, 12.0), 0.42), porch);
          }` : ''}
${fire ? `
          // Right by the flames it would burn out: ease off there.
          vec4 hearth = texture2D(fireMap, vLightMapUv);
          vec3 glow = hearth.rgb * PI * fireLight;
          lightMapIrradiance += glow / (1.0 + 4.0 * dot(glow, vec3(0.3, 0.6, 0.1)));` : ''}
${lamps ? `
          ${lamps.spill ? 'vec4 spilt = texture2D(spillMap, vLightMapUv);' : ''}
          vec3 lampGlow = vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * (dot(texture2D(lampMap, vLightMapUv), lampLevels)${lamps.spill ? ' + dot(spilt.yzw, spillLevel.yzw)' : ''}${lamps.spill && fire ? ' + hearth.a * glassLamp' : ''}) * PI${lamps.spill ? ` + vec3(${FRIDGE_COLOR.map((v) => v.toFixed(2)).join(', ')}) * spilt.x * spillLevel.x * PI` : ''};
          lightMapIrradiance += lampGlow / (1.0 + ${lamps.ease.toFixed(2)} * dot(lampGlow, vec3(0.3, 0.6, 0.1)));` : ''}
${outdoors ? '          lightMapIrradiance *= clothShade(vProbeWorld);' : ''}
          vec3 toWindow = (viewMatrix * vec4(${WINDOW}, 0.0)).xyz;
          float relief = dot(geometryNormal, toWindow) - dot(nonPerturbedNormal, toWindow);
          irradiance += lightMapIrradiance * clamp(1.0 + 0.8 * relief, 0.3, 1.8);`)
        .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
        .replace('radiance += iblRadiance;', `
          float around = dot(lightMapTexel.rgb, vec3(0.3, 0.6, 0.1))${lamps ? ' + lampGlow.g * 0.318' : ''};
          radiance += iblRadiance * mix(0.25, 1.0, smoothstep(0.0, ${probe ? '0.09' : '0.25'}, around))${outdoors ? ' * skyUnderPorch(vProbeWorld, inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix))' : ''}${uphill ? ' * inTheHall(vProbeWorld, inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), iblRadiance)' : ''};`));
    }
    if (fire) {
      s.uniforms.fireMap = { value: fire };
      s.uniforms.fireLight = WEATHER.fire;
      f = f.replace('#include <common>', '#include <common>\nuniform sampler2D fireMap;\nuniform float fireLight;');
    }
    if (lamps) {
      s.uniforms.lampMap = { value: lamps.map };
      s.uniforms.lampLevels = lamps.levels;
      f = f.replace('#include <common>', '#include <common>\nuniform sampler2D lampMap;\nuniform vec4 lampLevels;');
      if (lamps.spill) {
        s.uniforms.spillMap = { value: lamps.spill.map };
        s.uniforms.spillLevel = lamps.spill.level;
        if (fire) { s.uniforms.glassLamp = GLASS_LAMP; f = f.replace('#include <common>', '#include <common>\nuniform float glassLamp;'); }
        f = f.replace('#include <common>', '#include <common>\nuniform sampler2D spillMap;\nuniform vec4 spillLevel;');
      }
    }
    if (probe) {
      s.uniforms.eyesAt = EYES_AT;
      f = f.replace('#include <common>', '#include <common>\nuniform float eyesAt;');
    }
    if (probe || outdoors && boards) {
      s.uniforms.probeMin = probe ? { value: probe.min } : DECK.min;
      s.uniforms.probeMax = probe ? { value: probe.max } : DECK.max;
      s.uniforms.probeAt = { value: probe ? probe.min.clone().add(probe.max).multiplyScalar(0.5) : DECK.at };
      f = f.replace('#include <common>', '#include <common>\nuniform vec3 probeMin;\nuniform vec3 probeMax;\nuniform vec3 probeAt;')
        .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
          'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );', `
          // Where this ray meets the walls, seen from the middle of the room.
          vec3 inv = 1.0 / (reflectVec + step(abs(reflectVec), vec3(1e-5)) * 1e-5);
          vec3 far3 = max((probeMax - vProbeWorld) * inv, (probeMin - vProbeWorld) * inv);
          vec3 inRoom = vProbeWorld + reflectVec * max(0.0, min(min(far3.x, far3.y), far3.z)) - probeAt;
          vec4 envMapColor = textureLod( envMap, envMapRotation * ${probe ? 'normalize(inRoom)' : '(probeMax.x > 1e4 || vProbeWorld.y > 3.0 ? reflectVec : normalize(inRoom))'}, roughnessToMip( roughness ) );`));
    }
    if (leaf) {
      // Same as with the baked light: the forest's green in the window counts for less.
      f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance = mix(vec3(dot(iblIrradiance, vec3(0.3, 0.6, 0.1))) * vec3(1.05, 1.0, 0.92), iblIrradiance, 0.3);');
    }
    if (doorway) {
      const { at, within, without } = doorway;
      s.uniforms.doorway = { value: new THREE.Vector4(...at) };
      s.uniforms.withinLevels = within.levels; s.uniforms.withinShare = within.share; s.uniforms.withoutLevels = without.levels; s.uniforms.withoutShare = without.share;
      s.uniforms.doorEase = { value: new THREE.Vector2(within.ease, without.ease) };
      s.uniforms.landingMap = LANDING.map; s.uniforms.landingOn = LANDING.on;
      f = f.replace('#include <envmap_common_pars_fragment>', '#include <envmap_common_pars_fragment>\nuniform samplerCube landingMap;\nuniform float landingOn;\nuniform vec4 doorway;\nuniform vec4 withinLevels;\nuniform vec4 withinShare;\nuniform vec4 withoutLevels;\nuniform vec4 withoutShare;\nuniform vec2 doorEase;')
        .replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
          #ifdef ENVMAP_TYPE_PMREM
            float beyondDoor = smoothstep(-0.012, 0.012, dot(vProbeWorld.xz - doorway.xy, doorway.zw)); float landingSide = landingOn * beyondDoor;
            vec3 outNormal = envMapRotation * transformNormalByInverseViewMatrix(geometryNormal, viewMatrix);
            vec3 outRay = envMapRotation * transformDirectionByInverseViewMatrix(normalize(mix(reflect(-geometryViewDir, geometryNormal), geometryNormal, pow4(material.roughness))), viewMatrix);
            iblIrradiance = mix(iblIrradiance, PI * envMapIntensity * textureLod(landingMap, outNormal, ENVMAP_MAX_LOD).rgb, landingSide);
            vec3 doorGlow = vec3(${LAMP_COLOR.map((v) => v.toFixed(2)).join(', ')}) * PI * mix(dot(withinLevels, withinShare), dot(withoutLevels, withoutShare), beyondDoor);
            iblIrradiance = max(0.08 * iblIrradiance, iblIrradiance + doorGlow / (1.0 + mix(doorEase.x, doorEase.y, beyondDoor) * max(0.0, dot(doorGlow, vec3(0.3, 0.6, 0.1)))));
            radiance = mix(radiance, envMapIntensity * textureLod(landingMap, outRay, roughnessToMip(material.roughness)).rgb, landingSide);
          #endif`);
    }
    if (leaf && leaf !== 'indoors') {
      s.uniforms.leafSide = { value: new THREE.Vector3(leaf.axis === 'x' ? leaf.out : 0, leaf.axis === 'z' ? leaf.out : 0, leaf.at * leaf.out) };
      s.uniforms.leafInner = { value: new THREE.Vector3(...leaf.inner) };
      s.uniforms.leafOuter = { value: new THREE.Vector3(...leaf.outer) };
      s.uniforms.doorLight = WEATHER.doors;
      s.uniforms.leafFire = { value: new THREE.Vector3(...leaf.fire ?? [0, 0, 0]) };
      s.uniforms.fireLight = WEATHER.fire;
      // The leaf is thinner than the shadow map can tell: keep the sun off its inner face by hand.
      f = f.replace('#include <common>', '#include <common>\nuniform vec3 leafSide;\nuniform vec3 leafInner;\nuniform vec3 leafOuter;\nuniform float doorLight;\nuniform vec3 leafFire;\nuniform float fireLight;')
        .replace('* (1.0 - beyond);', '* (1.0 - beyond) * step(leafSide.z, dot(vProbeWorld.xz, leafSide.xy));')
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nfloat outer = step(leafSide.z, dot(vProbeWorld.xz, leafSide.xy));\niblIrradiance += doorLight * mix(leafInner, leafOuter, outer) + leafFire * fireLight * (1.0 - outer) + lampsNear(vProbeWorld) * outer;');
    }
    if (leaf !== 'indoors' && !baked) {
      // Things out of doors without baked light still catch some from the lamps round about.
      s.uniforms.nearLamps = NEAR_LAMPS;
      f = f.replace('#include <common>', `#include <common>\n${NEAR_LAMPS_GLSL}`);
      if (!leaf) f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance += lampsNear(vProbeWorld);');
    }
    if (translucent && leaf === 'indoors') {
      // Light from behind: the window by day, the lamps for whoever stands outside at night.
      f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\niblIrradiance += ${translucent.toFixed(2)} * getIBLIrradiance(-geometryNormal);`);
    }
    if (overhead) {
      // Seen from below: the sky glows through the cloth, and it hangs over grey boards, not over the meadow's green.
      f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        iblIrradiance = mix(vec3(dot(iblIrradiance, vec3(0.3, 0.6, 0.1))), iblIrradiance, 0.25) + ${translucent.toFixed(2)} * getIBLIrradiance(-geometryNormal);`);
    }
    if (translucent) {
      f = f.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
        reflectedLight.directDiffuse += saturate( - dot( geometryNormal, directLight.direction ) ) * directLight.color * BRDF_Lambert( material.diffuseContribution ) * ${translucent.toFixed(2)};`));
    }
    if (boards) {
      f = f.replace('#include <common>', `#include <common>\n${BOARDS_GLSL}`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ndiffuseColor.rgb *= boards(vProbeWorld.z, inverseTransformDirection(nonPerturbedNormal, viewMatrix).y);');
    }
    if (outdoors) { s.uniforms.eyesAt = EYES_AT; f = f.replace('#include <common>', '#include <common>\nuniform float eyesAt;'); bindWet(s); f = wetSurface(f, 'vProbeWorld', boards, family ? 'vGloss.z' : moss ? '0.5' : '0.0', moss); }
    if (uphill) {
      s.uniforms.snow = WEATHER.snow; s.uniforms.gateLamp = GATE_LAMP.power; f = f.replace('#include <common>', `#include <common>\nuniform float gateLamp;\n${HALL_GLSL}`);
      // Snow on roofs, walls, steps and stones; the monk keeps the way up and across the court swept.
      f = f.replace('void main() {', `${SETTLE_GLSL}\nvoid main() {`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (snow > 0.5) {
          vec3 lying = inverseTransformDirection(nonPerturbedNormal, viewMatrix); float lumps = 0.65 * texture2D(patches, vProbeWorld.xz / 2.3).b + 0.35 * texture2D(patches, vProbeWorld.zx / 0.61).b;
          float low = 1.0 - step(${(TEMPLE.y + 1.6).toFixed(2)}, vProbeWorld.y) * step(vProbeWorld.z, ${(TEMPLE.front - 0.5).toFixed(2)});
          float swept = low * (1.0 - smoothstep(0.75, 1.35, abs(vProbeWorld.x - ${TEMPLE.x.toFixed(2)}) + 0.9 * (lumps - 0.5)));
          float trodden = step(${(TEMPLE.front + 0.5).toFixed(2)}, vProbeWorld.z) * step(vProbeWorld.z, -13.0) * 0.55;
          float white = settle(lying.y - 0.9 * swept - trodden * smoothstep(0.9, 1.0, lying.y) * 0.75, lumps) * openSky(vProbeWorld + vec3(0.0, 0.10, 0.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, white * 0.96); roughnessFactor = mix(roughnessFactor, 0.85, white); metalnessFactor *= 1.0 - white; normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * white));
        }`);
    }
    if (settles) {
      s.uniforms.snow = WEATHER.snow;
      // Snow on the court: trodden down along the slabs to the gate, and beaten thin on the rings by whoever goes round the tree.
      f = f.replace('void main() {', `${SETTLE_GLSL}\nvoid main() {`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (snow > 0.5) {
          vec3 lying = inverseTransformDirection(nonPerturbedNormal, viewMatrix); float lumps = 0.65 * texture2D(patches, vProbeWorld.xz / 2.3).b + 0.35 * texture2D(patches, vProbeWorld.zx / 0.61).b;
          float low = 1.0 - smoothstep(0.12, 0.2, vProbeWorld.y); float way = low * (1.0 - smoothstep(0.35, 0.85, abs(vProbeWorld.x + 1.4 + 0.092 * max(0.0, -14.0 - vProbeWorld.z) * max(0.0, -14.0 - vProbeWorld.z)) + 0.7 * (lumps - 0.5)));
          float white = settle(lying.y - 0.75 * way - 0.10 * low * smoothstep(0.9, 1.0, lying.y), lumps);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, white * 0.96); roughnessFactor = mix(roughnessFactor, 0.85, white); metalnessFactor *= 1.0 - white; normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * white));
        }`);
    }
    // After the rain's own changes, so that these come first in the shader.
    if (family) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint;\nattribute vec4 gloss;\nvarying vec4 vTint;\nvarying vec3 vGloss;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvTint = vec4(tint.rgb * ${TINT_MAX.toFixed(2)}, tint.a);\nvGloss = gloss.xyz;`);
      f = f.replace('#include <common>', '#include <common>\nvarying vec4 vTint;\nvarying vec3 vGloss;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint.rgb;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vTint.a;')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vGloss.x;')
        .replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.sheenColor = sheenColor;', 'material.sheenColor = mix(vTint.rgb, vec3(1.0), 0.4) * vGloss.y;'));
    }
    s.fragmentShader = sparkles ? sparkle(f, 'vProbeWorld', '1.0') : f;
  };
  m.customProgramCacheKey = () => `surface-${baked}-${uphill}-${settles}-${!!probe}-${!!fire}-${lamps?.ease ?? 0}-${!!lamps?.spill}-${translucent}-${boards}-${overhead}-${leaf ? (leaf === 'indoors' ? 1 : 2) : 0}-${sparkles}-${family}-${!!doorway}-${moss}`;
}
