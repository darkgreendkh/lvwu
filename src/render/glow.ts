import * as THREE from 'three';
import { FIRE_COLOR, LAMP_COLOR } from './warmth';
import { KEEP } from '../scenes';

/** What the lamps throw on everything out of doors, six pictures of up to three lamps each, as blender/fixtures.py GLOW_PASSES bakes them. */
export const GLOW = [['living', 'dining-pendant', 'kitchen'], ['bedroom', 'study', 'stairs'], ['porch', 'garden', 'roof'], ['entry', 'bath', 'fire'], ['floor-lamp', 'bed-lamp', 'desk-lamp'], ['glasshouse', 'tea', 'temple']] as const;
export const GLOW_PICTURES = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
export type GlowSource = (typeof GLOW)[number][number];
export const GLOW_PARTS = ['outside', 'terrace', 'glasshouse', 'court', 'ground', 'snow', 'tea', 'temple'] as const;
export type GlowPart = (typeof GLOW_PARTS)[number];
/** The hill's own lamps are all in the last picture; those of the house do not reach it, but for those of court and gate, which light the ground at its foot. */
export const ON_HILL: ReadonlySet<string> = new Set(['tea', 'temple', 'hill']);
/** By part, the six pictures. Snow is only there in winter. `hill`: the ground behind the gate, the other half of the ground's picture. */
export type GlowMaps = Partial<Record<GlowPart | 'hill', THREE.Texture[]>>;

/** Lamp light close to its lamp would burn out for eyes used to the dark. */
const EASE = 1.4;

/** How strongly the lamps of one picture burn, a channel each. The hearth is left out: it has a colour of its own. */
export const powerOf = (ids: readonly string[], level: (id: string) => number): [number, number, number] =>
  [0, 1, 2].map((i) => (ids[i] === undefined || ids[i] === 'fire' ? 0 : level(ids[i]))) as [number, number, number];

interface Painted { target: THREE.WebGLRenderTarget; width: number; height: number }

/** At night the light on the house, the terrace, the glasshouse, the ground and the snow is moonlight plus whichever lamps burn. Adding that up in every pixel of every frame
 *  would cost six more pictures there; so it is added up here, once, whenever a lamp changes, and the surfaces go on reading a single picture. */
export class GlowMixer {
  private readonly painted = new Map<GlowPart, Painted>();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: THREE.ShaderMaterial;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { base: { value: null }, glow: { value: [] }, power: { value: GLOW.map(() => new THREE.Vector3()) }, fire: { value: 0 }, scale: { value: new THREE.Vector2(1, 1) }, share: { value: new THREE.Vector2(1, 0) }, lampColor: { value: new THREE.Vector3(...LAMP_COLOR) }, fireColor: { value: new THREE.Vector3(...FIRE_COLOR) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D base; uniform sampler2D glow[${GLOW.length}]; uniform vec3 power[${GLOW.length}]; uniform float fire; uniform vec2 scale; uniform vec2 share; uniform vec3 lampColor; uniform vec3 fireColor; varying vec2 vUv;
        void main() {
          vec3 d = texture2D(glow[3], vUv).rgb;
          float lamps = dot(texture2D(glow[0], vUv).rgb, power[0]) + dot(texture2D(glow[1], vUv).rgb, power[1]) + dot(texture2D(glow[2], vUv).rgb, power[2]) + dot(d, power[3]) + dot(texture2D(glow[4], vUv).rgb, power[4]) + dot(texture2D(glow[5], vUv).rgb, power[5]);
          vec3 warm = lampColor * max(lamps, 0.0) + fireColor * max(d.b, 0.0) * fire;
          warm /= 1.0 + ${EASE.toFixed(1)} * dot(warm, vec3(0.3, 0.6, 0.1));
          gl_FragColor = vec4((texture2D(base, vec2(vUv.x, vUv.y * share.x + share.y)).rgb * scale.x + warm) * scale.y, 1.0);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** The picture a part's surfaces read at night, laid out like `base`. */
  target(part: GlowPart, base: THREE.Texture): THREE.Texture {
    const { width, height } = base.image as { width: number; height: number };
    let p = this.painted.get(part);
    if (!p || p.width !== width || p.height !== height) {
      p?.target.dispose();
      const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      this.painted.set(part, p = { target, width, height });
    }
    const t = p.target.texture;
    t.repeat.copy(base.repeat); t.offset.copy(base.offset); t.channel = base.channel;
    return t;
  }

  /** Paints every part anew. `level`: how strongly each lamp burns. `base` holds the scene's own light, `keep` times as strong as it is (KEEP at night, 1 at dusk). */
  paint(maps: GlowMaps, base: Partial<Record<GlowPart, THREE.Texture>>, level: (id: GlowSource) => number, keep = KEEP): void {
    const { renderer, material: { uniforms: u } } = this;
    GLOW.forEach((ids, i) => (u.power.value as THREE.Vector3[])[i].fromArray(powerOf(ids, (id) => level(id as GlowSource))));
    u.fire.value = level('fire');
    const before = renderer.getRenderTarget();
    for (const part of GLOW_PARTS) {
      const from = base[part]; const glow = maps[part]; const to = this.painted.get(part)?.target;
      if (!from || !glow || !to) continue;
      u.base.value = from;
      // Light maps keep the scale they were stored in; the ground's light is read as it is.
      (u.scale.value as THREE.Vector2).set(1 / keep, part === 'ground' ? 1 : keep);
      const halves = part === 'ground' && maps.hill ? [glow, maps.hill] : [glow]; const tall = to.height / halves.length;
      halves.forEach((pictures, i) => {
        u.glow.value = pictures; (u.share.value as THREE.Vector2).set(1 / halves.length, i / halves.length);
        to.viewport.set(0, i * tall, to.width, tall); to.scissor.set(0, i * tall, to.width, tall); to.scissorTest = true;
        renderer.setRenderTarget(to);
        renderer.render(this.scene, this.camera);
      });
    }
    renderer.setRenderTarget(before);
  }

  /** Nothing of this is needed by day. */
  release(): void { for (const p of this.painted.values()) p.target.dispose(); this.painted.clear(); }
}
