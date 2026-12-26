import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Something under way on the water: where its breast parts it, where it is heading, how fast (m/s) and how fast it turns (radians a second); `strong` is the slope of its waves. */
export interface Mover { x: number; z: number; yaw: number; speed: number; swing: number; strong: number }

/** Below this speed water makes no wake at all: no wave travels that slowly. */
export const LEAST = 0.23;
/** How far apart the waves straight behind it are, metres: they keep up with it, and only waves of one length do. */
export const apart = (speed: number): number => (2 * Math.PI * speed * speed) / 9.81;
/** Radians of the pattern that are painted, along and to one side; it fits every speed, only larger or smaller. */
const ALONG = 110; const ASIDE = 45;
/** Rings at a time on each piece of water, and for how many seconds they run. */
const RINGS = 64; export const RUNS = 4;

const at = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** The slope of the waves behind something that moves steadily: all waves that keep up with it, added together. They make the row of short curved crests to both sides that everybody knows from ducks. x: along, y: aside. */
class Pattern {
  readonly target = new THREE.WebGLRenderTarget(768, 256, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
  private done = false;
  draw(renderer: THREE.WebGLRenderer): void {
    if (this.done) return;
    this.done = true;
    const quad = new FullScreenQuad(new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, vertexShader: at,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * vec2(${ALONG.toFixed(1)}, ${ASIDE.toFixed(1)}); vec2 sum = vec2(0.0); const float step_ = 2.3 / 480.0;
          for (int i = 0; i < 480; i++) {
            float a = -1.15 + (float(i) + 0.5) * step_; vec2 way = vec2(cos(a), sin(a)); float k = 1.0 / (way.x * way.x); float rim = max(0.0, (abs(a) - 0.95) / 0.2);
            // A body as broad as this one raises no waves much shorter than itself.
            sum += way * cos(k * dot(p, way)) * k * sqrt(k) * exp(-k * k * 0.125) * (1.0 - rim * rim) * step_;
          }
          gl_FragColor = vec4(sum, 0.0, 1.0);
        }`,
    }));
    renderer.setRenderTarget(this.target); quad.render(renderer); quad.material.dispose(); quad.dispose();
  }
}

/** One square piece of the lake with all that ducks, or the boat, do to it, as slopes (east, south) seen from above. The lake reads it (src/outdoors/lake.ts). */
class Patch {
  /** Its middle, one divided by its size, and whether anything is going on. */
  readonly where = { value: new THREE.Vector4(0, 0, 1, 0) };
  readonly target: THREE.WebGLRenderTarget;
  movers: Mover[] = [];
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly scene = new THREE.Scene(); private readonly camera = new THREE.Camera();
  private readonly place: THREE.InstancedBufferAttribute; private readonly own: THREE.InstancedBufferAttribute;
  private readonly rings = Array.from({ length: RINGS }, () => ({ x: 0, z: 0, born: -1e3, force: 0 })); private next = 0;

  constructor(private readonly size: number, private readonly dots: number, private readonly most: number, /** How long a wake is seen, metres. */ private readonly longest: number, pattern: THREE.Texture) {
    this.target = new THREE.WebGLRenderTarget(dots, dots, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8 });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array((most + RINGS) * 4), 4); this.own = new THREE.InstancedBufferAttribute(new Float32Array((most + RINGS) * 4), 4);
    for (const [k, a] of [['place', this.place], ['own', this.own]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      uniforms: { pattern: { value: pattern }, where: this.where },
      // place: x, z, heading, radians a metre (0: a ring). own: slope, bend a metre, length in metres; of a ring slope, age.
      vertexShader: /* glsl */`
        attribute vec4 place; attribute vec4 own; uniform vec4 where; varying vec2 vAt; varying vec4 vOwn; varying float vK; varying vec2 vAhead;
        void main() {
          vOwn = own; vK = place.w; vAhead = vec2(-sin(place.z), -cos(place.z)); vec2 right = vec2(-vAhead.y, vAhead.x);
          if (place.w > 0.0) vAt = vec2(position.x * own.z, position.y * (0.44 * own.z + 0.12 + 0.6 * abs(own.y) * own.z * own.z));
          else vAt = vec2(position.x * 2.0 - 1.0, position.y) * (0.16 + 0.44 * own.y);
          vec2 world = place.xy - vAhead * vAt.x + right * vAt.y;
          gl_Position = vec4((world - where.xy) * where.z * 2.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D pattern; varying vec2 vAt; varying vec4 vOwn; varying float vK; varying vec2 vAhead;
        void main() {
          vec2 right = vec2(-vAhead.y, vAhead.x); vec2 s;
          if (vK > 0.0) {
            // The waves were left along the way it came, which bends when it turns.
            float back = vAt.x; float turned = vOwn.y * back; float aside = vAt.y + 0.5 * turned * back; vec2 p = vec2(back, abs(aside)) * vK;
            s = texture2D(pattern, p / vec2(${ALONG.toFixed(1)}, ${ASIDE.toFixed(1)})).xy; s.y *= sign(aside);
            s *= vOwn.x * smoothstep(0.5, 5.0, p.x) * exp(-back * 1.5 / vOwn.z) * (1.0 - smoothstep(0.55, 1.0, back / vOwn.z)) * (1.0 - smoothstep(0.8, 1.0, p.y / ${ASIDE.toFixed(1)}));
            s = vec2(s.x + turned * s.y, s.y - turned * s.x);
          } else {
            // Rings: few and close together at first, wider apart the longer they run; the water calms down from the middle.
            float age = vOwn.y; float r = length(vAt); float front = 0.05 + 0.40 * age - 0.02 * age * age; float behind = front - r; if (behind < -0.02) discard;
            float x = max(behind, 0.0); float gap = 0.050 + 0.026 * age; float turn = 6.2832 * x / (gap * (1.0 + 0.4 * x / front));
            float size = smoothstep(-0.02, gap * 0.4, behind) * exp(-x * 2.6 / (0.10 + 0.40 * front)) * smoothstep(0.0, 0.03, r) * smoothstep(0.0, 0.05, age) * pow(1.0 - age / ${RUNS.toFixed(1)}, 1.5) / (1.0 + 2.2 * front);
            s = vAt / max(r, 1e-4) * sin(turn) * size * vOwn.x;
          }
          gl_FragColor = vec4(-vAhead * s.x + right * s.y, 0.0, 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }

  ring(x: number, z: number, time: number, force: number): void { Object.assign(this.rings[this.next++ % RINGS], { x, z, born: time, force }); }

  draw(renderer: THREE.WebGLRenderer, time: number): void {
    const { place, own, where, size, dots } = this; let n = 0; let [mx, mz, many] = [0, 0, 0];
    for (const m of this.movers) {
      mx += m.x; mz += m.z; many++;
      if (m.strong <= 0.002 || n >= this.most) continue;
      const speed = Math.max(m.speed, LEAST); const k = 9.81 / speed ** 2; const long = Math.min(this.longest, ALONG / k, 0.5 + speed * 4);
      place.setXYZW(n, m.x, m.z, m.yaw, k); own.setXYZW(n++, m.strong, THREE.MathUtils.clamp(m.swing / speed, -0.9, 0.9) / Math.max(1, long * 0.8), long, 0);
    }
    for (const r of this.rings) { const age = time - r.born; if (age < 0 || age >= RUNS) continue; place.setXYZW(n, r.x, r.z, 0, 0); own.setXYZW(n++, r.force, age, 0, 0); }
    where.value.w = n ? 1 : 0;
    if (!n) return;
    // Moved on by whole dots only, or the waves would tremble.
    if (many) { const dot = size / dots; where.value.set(Math.round(mx / many / dot) * dot, Math.round(mz / many / dot) * dot, 1 / size, 1); }
    this.mesh.geometry.instanceCount = n; place.needsUpdate = own.needsUpdate = true;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(this.scene, this.camera);
  }
}

/** Waves behind the ducks and the boat, and the rings where a duck puts its head in, kicks or shakes itself. They bend what the lake mirrors; nothing is painted on the water. */
export class Wakes {
  private readonly pattern = new Pattern();
  readonly ducks = new Patch(18, 1024, 5, 4.2, this.pattern.target.texture);
  readonly boat = new Patch(17, 512, 1, 6.6, this.pattern.target.texture);
  private drawn = NaN;

  draw(renderer: THREE.WebGLRenderer, time: number): void {
    if (time === this.drawn) return;
    this.drawn = time;
    const before = renderer.getRenderTarget(); const { autoClear } = renderer; const colour = renderer.getClearColor(new THREE.Color()); const alpha = renderer.getClearAlpha(); renderer.autoClear = false; renderer.setClearColor(0, 0);
    this.pattern.draw(renderer); this.ducks.draw(renderer, time); this.boat.draw(renderer, time);
    renderer.setRenderTarget(before); renderer.autoClear = autoClear; renderer.setClearColor(colour, alpha);
  }

  get uniforms(): Record<string, THREE.IUniform> { return { duckWaves: { value: this.ducks.target.texture }, duckWhere: this.ducks.where, boatWaves: { value: this.boat.target.texture }, boatWhere: this.boat.where }; }
}

/** All the wakes there are: the animals and the boat tell it, the lake shows it. */
export const WAKES = new Wakes();

export const WAKES_GLSL = /* glsl */`
uniform sampler2D duckWaves; uniform sampler2D boatWaves; uniform vec4 duckWhere; uniform vec4 boatWhere;
vec2 waked(sampler2D waves, vec4 where, vec2 p) {
  vec2 q = (p - where.xy) * where.z; vec2 rim = 1.0 - smoothstep(0.44, 0.5, abs(q));
  return texture2D(waves, q + 0.5).xy * rim.x * rim.y * where.w;
}`;
