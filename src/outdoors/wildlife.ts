import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glasshouseDistance } from '../layout/glasshouse';
import { WATER_Y, groundHeight } from '../layout/grounds';
import { undergrowth } from '../layout/undergrowth';
import type { SceneSpec } from '../scenes';
import { WEATHER } from '../weather/state';
import { Flock } from './ducks';

const seeded = (seed: number) => { let s = seed; return (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const LIT = /* glsl */`uniform vec3 light;`;
const END = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Animals out of doors, each only when and where it would be about. */
export class Wildlife {
  readonly group = new THREE.Group();
  /** Too small, or under water: left out of the lake's mirror and the rooms' reflections. */
  readonly small = new THREE.Group();
  readonly light = { value: new THREE.Color() };
  private readonly mallards = new Flock();
  /** Drakes and ducks, each kind drawn in one go. */
  private readonly bodies: { mesh: THREE.InstancedMesh; pose: THREE.InstancedBufferAttribute; wings: THREE.InstancedBufferAttribute; who: number[] }[] = [];
  readonly wakes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly birds: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly flock = { from: new THREE.Vector3(), way: new THREE.Vector3(), left: 0, wait: 16 };
  private readonly butterflies: THREE.InstancedMesh; private readonly dragonflies: THREE.InstancedMesh; private readonly fish: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shoals: { at: THREE.Vector3; flee: number; away: THREE.Vector2 }[] = [];
  private about = { ducks: false, birds: false };
  onQuack?: (at: THREE.Vector3, loud: number) => void;

  constructor(drake: THREE.Object3D, duck: THREE.Object3D) {
    const { ducks } = this.mallards;
    for (const [node, kind] of [[drake, true], [duck, false]] as const) this.bodies.push(this.makeDucks(node, ducks.flatMap((d, i) => (d.drake === kind ? [i] : []))));
    this.group.add(...this.bodies.map((b) => b.mesh));
    this.mallards.onQuack = (d, loud) => this.onQuack?.(new THREE.Vector3(d.x, WATER_Y, d.z), loud);
    this.wakes = this.makeWakes(); this.birds = this.makeBirds();
    this.butterflies = this.makeButterflies(); this.dragonflies = this.makeDragonflies(); this.fish = this.makeFish();
    this.small.add(this.butterflies, this.dragonflies, this.fish);
    this.group.add(this.wakes, this.birds, this.small);
  }

  /** Several of one kind; head, wings and tail move in the shader. */
  private makeDucks(node: THREE.Object3D, who: number[]): { mesh: THREE.InstancedMesh; pose: THREE.InstancedBufferAttribute; wings: THREE.InstancedBufferAttribute; who: number[] } {
    const parts: THREE.Mesh[] = []; node.traverse((c) => { if ((c as THREE.Mesh).isMesh) parts.push(c as THREE.Mesh); });
    const g = mergeGeometries(parts.map((p) => p.geometry))!; const base = parts[0].material as THREE.MeshStandardMaterial; const m = base.clone(); m.name = base.name; m.userData = { ...base.userData };
    const { onBeforeCompile } = base; const key = base.customProgramCacheKey.call(base);
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 pose; attribute vec3 wings;
          vec2 spin(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }
          // Neck and head: down first, then to the side. \`w\`: how much of the turn has reached here.
          vec3 nodding(vec3 p, float w) { p.zy = spin(p.zy, pose.y * w); p.xz = spin(p.xz, -pose.x * w); return p; }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          const vec3 throat = vec3(0.0, 0.088, -0.118);
          float neck = smoothstep(0.085, 0.165, position.y) * smoothstep(-0.055, -0.105, position.z);
          // The open wings lie apart from the body in the model, so they are known by that.
          float wing = step(0.115, abs(position.x)); float side = sign(position.x); neck *= 1.0 - wing;
          if (wing > 0.5) objectNormal.xy = spin(objectNormal.xy, side * wings.y);
          objectNormal = nodding(objectNormal, neck);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (wing > 0.5) {
            vec3 root = vec3(side * 0.055, 0.085, -0.03); vec3 out_ = position - vec3(side * 0.120, 0.085, -0.03);
            // The hand follows the arm.
            float far = abs(out_.x); out_.y += far * sin(wings.y) - far * far * 0.9 * cos(wings.y * 1.3); out_.x *= cos(wings.y * 0.85);
            transformed = root + out_ * wings.x;
          }
          transformed = throat + nodding(transformed - throat, neck) + vec3(0.0, 0.0, -pose.z) * neck;
          transformed.x += wings.z * max(0.0, position.z - 0.10) * (1.0 - wing);`)
        // Its place in the world is its own, not the flock's.
        .replace('vProbeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vProbeWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    };
    m.customProgramCacheKey = () => `${key}-ducks`;
    const pose = new THREE.InstancedBufferAttribute(new Float32Array(who.length * 4), 4); const wings = new THREE.InstancedBufferAttribute(new Float32Array(who.length * 3), 3);
    pose.setUsage(THREE.DynamicDrawUsage); wings.setUsage(THREE.DynamicDrawUsage); g.setAttribute('pose', pose); g.setAttribute('wings', wings);
    const mesh = new THREE.InstancedMesh(g, m, who.length); mesh.frustumCulled = false; mesh.receiveShadow = true;
    return { mesh, pose, wings, who };
  }

  /** After the ducks' wakes come the rings they stir up, then the boat's wake. */
  private makeWakes(): THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.42);
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { haze: WEATHER.haze, light: this.light, time: WEATHER.clock },
      vertexShader: 'varying vec2 vUv; varying float vStrong; void main() { vUv = uv; vStrong = instanceMatrix[1].y; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position.x, 0.0, position.z, 1.0); }',
      fragmentShader: /* glsl */`
        ${LIT} uniform float time; varying vec2 vUv; varying float vStrong;
        void main() {
          if (vStrong < 0.0) {
            // Rings running outward.
            float r = length(vUv - 0.5) * 2.0; if (r > 1.0) discard;
            float ring = pow(0.5 + 0.5 * sin(r * 30.0 - time * 7.0), 4.0) - 0.35 * pow(0.5 + 0.5 * sin(r * 30.0 - time * 7.0 + 1.6), 4.0);
            gl_FragColor = vec4(light * 0.8, max(0.0, ring) * smoothstep(0.10, 0.25, r) * pow(1.0 - r, 1.4) * 0.42 * min(1.0, -vStrong));${END}
            return;
          }
          // Two arms spread from the breast, a few ripples across between them.
          float back = 1.0 - vUv.y; float side = abs(vUv.x - 0.5) * 2.0; float arm = back * 0.86 + 0.06;
          float line = exp(-pow((side - arm) / (0.035 + 0.05 * back), 2.0)); float dark = exp(-pow((side - arm + 0.10) / (0.04 + 0.05 * back), 2.0));
          float across = (0.5 + 0.5 * sin(back * 46.0 + side * 6.0)) * step(side, arm) * 0.22;
          float a = (line * 0.5 + across * 0.35) * smoothstep(0.0, 0.05, back) * pow(1.0 - back, 1.3) * clamp(vStrong, 0.0, 1.0);
          gl_FragColor = vec4(light * 0.8, a * 0.55 * (1.0 - 0.6 * dark));${END}
        }`,
    }), this.mallards.ducks.length * 2 + 1);
    m.frustumCulled = false; m.renderOrder = 3;
    return m;
  }

  private makeBirds(): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
    // Body, two inner and two outer wings; `wing` = how far out along the wing a corner lies.
    const pos = [0, 0, -0.30, -0.045, 0, 0.02, 0.045, 0, 0.02, -0.045, 0, 0.02, 0, 0, 0.32, 0.045, 0, 0.02]; const wing = [0, 0, 0, 0, 0, 0];
    for (const s of [-1, 1]) {
      const a = [s * 0.03, 0, -0.09]; const b = [s * 0.03, 0, 0.09]; const c = [s * 0.32, 0, -0.12]; const d = [s * 0.32, 0, 0.05]; const e = [s * 0.68, 0, 0.06];
      for (const tri of [[a, b, c], [c, b, d], [c, d, e]]) for (const v of tri) { pos.push(...v); wing.push(Math.abs(v[0])); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    const r = seeded(31); const n = 11; const place: number[] = [];
    // A loose wedge.
    for (let i = 0; i < n; i++) { const k = Math.ceil(i / 2); const s = i % 2 ? 1 : -1; place.push(s * k * 1.5 + (r() - 0.5) * 0.9, (r() - 0.5) * 0.8, k * 1.35 + (r() - 0.5) * 0.9, r()); }
    g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(place), 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { time: { value: 0 }, haze: WEATHER.haze, light: this.light },
      vertexShader: /* glsl */`
        attribute float wing; attribute vec4 place; uniform float time;
        void main() {
          vec3 p = position; float t = time * (7.5 + place.w) + place.w * 40.0;
          // A few beats, then a glide.
          float beats = smoothstep(-0.2, 0.3, sin(time * 0.7 + place.w * 9.0)); float a = (sin(t) * 0.75 * beats + 0.12) + (wing > 0.4 ? sin(t - 0.9) * 0.35 * beats : 0.0);
          p.y += wing * sin(a); p.x *= mix(1.0, cos(a), step(0.05, wing));
          p += place.xyz + vec3(sin(time * 0.6 + place.w * 20.0) * 0.3, sin(time * 0.9 + place.w * 30.0) * 0.25, 0.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `${LIT} uniform vec3 haze; void main() { gl_FragColor = vec4(mix(vec3(0.035, 0.033, 0.032) * light, light * 0.4, 0.06), 1.0);${END} }`,
    }));
    m.frustumCulled = false; m.visible = false;
    return m;
  }

  private makeButterflies(): THREE.InstancedMesh {
    const r = seeded(77); const flowers = undergrowth().filter((p) => /flower/.test(p.kind) && Math.hypot(p.x, p.z - 9) < 24 && glasshouseDistance(p.x, p.z) > 2.2);
    const picks = Array.from({ length: Math.min(12, flowers.length) }, () => flowers[Math.floor(r() * flowers.length)]);
    const g = new THREE.BufferGeometry(); const pos: number[] = []; const wing: number[] = [];
    for (const s of [-1, 1]) for (const [a, b, c] of [[[0, -0.006], [0.030, -0.020], [0.026, 0.004]], [[0, -0.006], [0.026, 0.004], [0, 0.006]], [[0, 0.002], [0.023, 0.006], [0.015, 0.022]], [[0, 0.002], [0.015, 0.022], [0, 0.012]]]) for (const v of [a, b, c]) { pos.push(s * v[0], 0, v[1]); wing.push(s * v[0]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    const COLORS = [[0.85, 0.80, 0.62], [0.88, 0.86, 0.80], [0.80, 0.36, 0.06], [0.30, 0.42, 0.72]];
    const tint = picks.flatMap(() => COLORS[Math.floor(r() * COLORS.length)]);
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3));
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { time: WEATHER.clock, light: this.light },
      vertexShader: /* glsl */`
        attribute float wing; attribute vec3 tint; uniform float time; varying vec3 vTint; varying vec2 vAt;
        vec3 way(float t, float own) {
          // Fluttering from flower to flower, never straight.
          return vec3(sin(t * 0.31 + own) * 1.5 + sin(t * 0.83 + own * 2.0) * 0.5 + sin(t * 2.3 + own) * 0.10, 0.62 + 0.30 * sin(t * 0.53 + own * 3.0) + 0.07 * sin(t * 4.1 + own), cos(t * 0.27 + own * 1.7) * 1.5 + sin(t * 0.71 + own * 5.0) * 0.5);
        }
        void main() {
          float own = instanceMatrix[0][0]; vec3 at = way(time, own); vec3 to = way(time + 0.08, own) - at; float a = atan(-to.x, -to.z);
          float rest = smoothstep(0.55, 0.9, sin(time * 0.19 + own * 7.0)); float flap = mix(0.25 + 1.0 * sin(time * 26.0 + own * 9.0), 1.15 + 0.2 * sin(time * 2.0), rest);
          vec3 p = vec3(wing * cos(flap), abs(wing) * sin(flap), position.z);
          p = vec3(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
          vTint = tint; vAt = vec2(abs(wing), position.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(instanceMatrix[3].xyz + at + p, 1.0);
        }`,
      fragmentShader: `${LIT} varying vec3 vTint; varying vec2 vAt; void main() { float rim = smoothstep(0.018, 0.027, vAt.x); gl_FragColor = vec4(mix(vTint, vTint * 0.12, rim * 0.8 + 0.2 * step(vAt.x, 0.0015)) * light, 1.0);${END} }`,
    }), picks.length);
    const e = new THREE.Matrix4();
    picks.forEach((p, i) => { e.makeTranslation(p.x, groundHeight(p.x, p.z), p.z); e.elements[0] = r() * 60; m.setMatrixAt(i, e); });
    m.frustumCulled = false;
    return m;
  }

  private makeDragonflies(): THREE.InstancedMesh {
    const g = new THREE.BufferGeometry(); const pos: number[] = []; const wing: number[] = []; const w = 0.0024;
    const quad = (a: number[], b: number[], c: number[], d: number[], k: number): void => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); wing.push(k * v[0]); } };
    quad([-w, 0, -0.012], [w, 0, -0.012], [w * 0.6, 0, 0.045], [-w * 0.6, 0, 0.045], 0); quad([0, -w, -0.012], [0, w, -0.012], [0, w * 0.6, 0.045], [0, -w * 0.6, 0.045], 0);
    for (const s of [-1, 1]) for (const z of [-0.006, 0.004]) quad([0, 0.002, z - 0.003], [s * 0.036, 0.002, z - 0.008], [s * 0.037, 0.002, z], [0, 0.002, z + 0.004], 1);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    const spots = [[5.2, 17.2], [1.2, 17.6], [-6.5, 18.6], [-11.4, 20.6], [9.8, 17.8], [16.4, 20.6]];
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, uniforms: { time: WEATHER.clock, light: this.light },
      vertexShader: /* glsl */`
        attribute float wing; uniform float time; varying float vWing;
        float h(float n) { return fract(sin(n * 127.1) * 43758.5); }
        vec3 stop(float k, float own) { return vec3((h(k + own) - 0.5) * 3.4, 0.22 + 0.5 * h(k * 1.7 + own), (h(k * 2.3 + own) - 0.5) * 2.2); }
        void main() {
          // Hangs in the air, darts off, hangs again.
          float own = instanceMatrix[0][0]; float t = time * 0.42 + own; float k = floor(t); float go = smoothstep(0.72, 1.0, fract(t));
          vec3 a = stop(k, own); vec3 b = stop(k + 1.0, own); vec3 at = mix(a, b, go) + vec3(0.0, 0.012 * sin(time * 9.0 + own), 0.0); vec3 way = b - a; float r = atan(-way.x, -way.z);
          vec3 p = position; p.y += abs(wing) * 0.45 * sin(time * 130.0 + own);
          p = vec3(p.x * cos(r) + p.z * sin(r), p.y, -p.x * sin(r) + p.z * cos(r)); vWing = abs(wing);
          gl_Position = projectionMatrix * viewMatrix * vec4(instanceMatrix[3].xyz + at + p, 1.0);
        }`,
      fragmentShader: `${LIT} varying float vWing; void main() { gl_FragColor = vWing > 0.0001 ? vec4(light * 0.5, 0.28) : vec4(vec3(0.04, 0.20, 0.34) * light, 1.0);${END} }`,
    }), spots.length);
    const e = new THREE.Matrix4();
    spots.forEach(([x, z], i) => { e.makeTranslation(x, WATER_Y, z); e.elements[0] = i * 3.7 + 1; m.setMatrixAt(i, e); });
    m.frustumCulled = false; m.renderOrder = 3;
    return m;
  }

  private makeFish(): THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    // Seen from above: a spindle with a tail, a metre long before it is scaled.
    const rows = [[-0.5, 0], [-0.42, 0.05], [-0.25, 0.09], [0, 0.085], [0.22, 0.045], [0.36, 0.016], [0.5, 0.085]]; const pos: number[] = []; const index: number[] = [];
    rows.forEach(([z, w], i) => { pos.push(-w, 0, z, 0, w * 0.9, z, w, 0, z); if (i) { const a = (i - 1) * 3; const b = i * 3; for (const k of [0, 1]) index.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
    const spots: [number, number][] = [[6.3, 18.6], [0.4, 18.9], [-8.6, 21.6], [18.4, 25.8]]; const each = 9; const n = spots.length * each; const r = seeded(5);
    g.setAttribute('own', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r()), 4));
    g.setAttribute('shoal', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => Math.floor(i / each)), 1));
    const places = { value: spots.map(([x, z]) => new THREE.Vector4(x, z, groundHeight(x, z), 0)) }; const flights = { value: spots.map(() => new THREE.Vector4()) };
    spots.forEach(([x, z]) => this.shoals.push({ at: new THREE.Vector3(x, WATER_Y, z), flee: 0, away: new THREE.Vector2() }));
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { time: WEATHER.clock, light: this.light, places, flights },
      vertexShader: /* glsl */`
        attribute vec4 own; attribute float shoal; uniform float time; uniform vec4 places[${spots.length}]; uniform vec4 flights[${spots.length}]; varying float vUp; varying float vDeep;
        vec2 way(float t) { float a = t * (0.16 + 0.05 * own.x) + own.y * 1.4; float r = 0.55 + 0.75 * own.z + 0.2 * sin(t * 0.37 + own.w * 6.0); return vec2(cos(a), sin(a) * 0.7) * r + vec2(sin(t * 0.11 + shoal * 2.0), cos(t * 0.09 + shoal)) * 0.6; }
        void main() {
          vec4 place = places[int(shoal + 0.5)]; vec4 flight = flights[int(shoal + 0.5)];
          vec2 at = way(time); vec2 to = (way(time + 0.1) - at) * 10.0 + flight.xy * flight.z * 2.0; at += flight.xy * flight.w * (0.7 + 0.6 * own.x);
          float a = atan(-to.x, -to.y); float size = 0.085 + 0.075 * own.w * own.w; float quick = 5.0 + flight.z * 22.0;
          vec3 p = position; p.x += sin(time * quick + own.x * 20.0 - position.z * 5.0) * 0.07 * smoothstep(-0.3, 0.5, position.z);
          p *= size; p = vec3(p.x * cos(a) + p.z * sin(a), p.y, -p.x * sin(a) + p.z * cos(a));
          float y = mix(place.z + 0.10, ${WATER_Y.toFixed(1)} - 0.07, 0.25 + 0.6 * own.z);
          vUp = position.y * 11.0; vDeep = ${WATER_Y.toFixed(1)} - y;
          gl_Position = projectionMatrix * viewMatrix * vec4(place.x + at.x + p.x, y + p.y, place.y + at.y + p.z, 1.0);
        }`,
      fragmentShader: `${LIT} varying float vUp; varying float vDeep; void main() { gl_FragColor = vec4(mix(vec3(0.040, 0.038, 0.024), vec3(0.011, 0.014, 0.010), vUp) * exp(-vDeep * 0.8) * light, 1.0);${END} }`,
    }), n);
    const still = new THREE.Matrix4(); for (let i = 0; i < n; i++) m.setMatrixAt(i, still);
    m.frustumCulled = false;
    return m;
  }

  /** Another season, weather or time: who is about. */
  suit(spec: SceneSpec, sun: THREE.Color): void {
    const winter = spec.plants === 'winter'; const night = spec.night ?? false; const clear = !spec.fall; const warm = spec.plants === 'spring' || spec.plants === 'summer';
    this.about = { ducks: !winter && !night, birds: clear && !night };
    for (const b of this.bodies) b.mesh.visible = this.about.ducks;
    this.butterflies.visible = warm && clear && !night && !spec.lamps;
    this.dragonflies.visible = spec.plants === 'summer' && clear && !night;
    this.fish.visible = !winter && !night;
    this.wakes.visible = !winter;
    this.birds.visible = false; this.flock.left = 0; this.flock.wait = 14 + Math.random() * 20;
    // Sun and sky together on something small and matt.
    const sky = night ? 0.004 : spec.sun.intensity ? 0.10 + 0.07 * spec.sun.intensity : 0.42;
    this.light.value.copy(sun).multiplyScalar(0.27).add(new THREE.Color(0.95 * sky * 1.6, sky * 1.6, 1.1 * sky * 1.6));
  }

  /** Something fell into the lake there. */
  fright(x: number, z: number): void { this.mallards.fright(x, z); }
  /** `boat`: where the rowing boat is under way, and how fast. */
  update(dt: number, eye: THREE.Vector3, boat: { x: number; z: number; yaw: number; speed: number } | null): void {
    if (this.about.ducks) this.swim(dt, eye, boat);
    this.trail(boat);
    this.pass(dt, eye);
    if (this.fish.visible) this.scatter(dt, eye);
  }

  private swim(dt: number, eye: THREE.Vector3, boat: { x: number; z: number; speed: number } | null): void {
    this.mallards.update(dt, WEATHER.clock.value, eye, boat);
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(0, 0, 0, 'YXZ'); const one = new THREE.Vector3(1, 1, 1); const at = new THREE.Vector3();
    for (const { mesh, pose, wings, who } of this.bodies) {
      who.forEach((i, k) => {
        const d = this.mallards.ducks[i];
        mesh.setMatrixAt(k, m.compose(at.set(d.x, WATER_Y + d.rise, d.z), q.setFromEuler(e.set(d.pitch, d.yaw, d.roll)), one));
        pose.setXYZW(k, d.turn, d.reach, d.bob, 0); wings.setXYZ(k, d.spread, d.beat, d.wag);
      });
      mesh.instanceMatrix.needsUpdate = pose.needsUpdate = wings.needsUpdate = true;
    }
  }

  private trail(boat: { x: number; z: number; yaw: number; speed: number } | null): void {
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); const { ducks } = this.mallards; const n = ducks.length; const { ducks: about } = this.about;
    ducks.forEach((d, i) => {
      const long = 0.45 + d.speed * 1.9; q.setFromAxisAngle(up, d.yaw);
      this.wakes.setMatrixAt(i, m.compose(new THREE.Vector3(d.x, WATER_Y + 0.006, d.z), q, new THREE.Vector3(long * 0.62, about ? THREE.MathUtils.smoothstep(d.speed, 0.04, 0.42) : 0, long)));
      const wide = 0.75 + 0.75 * d.stir;
      // The plane reaches backward from its middle; the rings lie round the bird.
      m.compose(new THREE.Vector3(d.x + Math.sin(d.yaw) * -0.42 * wide, WATER_Y + 0.005, d.z + Math.cos(d.yaw) * -0.42 * wide), q, new THREE.Vector3(wide, 1, wide)); m.elements[5] = about ? -Math.max(0.001, d.stir) : 0;
      this.wakes.setMatrixAt(n + i, m);
    });
    const s = boat ? Math.abs(boat.speed) : 0; const long = 2.5 + s * 4;
    m.compose(new THREE.Vector3(boat?.x ?? 0, WATER_Y + 0.008, boat?.z ?? 0), q.setFromAxisAngle(up, (boat?.yaw ?? 0) + ((boat?.speed ?? 0) < 0 ? Math.PI : 0)), new THREE.Vector3(1.4 + long * 0.45, Math.min(1, s * 1.3), long));
    this.wakes.setMatrixAt(n * 2, m);
    this.wakes.instanceMatrix.needsUpdate = true;
  }

  private pass(dt: number, eye: THREE.Vector3): void {
    const { flock, birds } = this;
    if (!this.about.birds) return;
    if (flock.left <= 0) {
      birds.visible = false;
      flock.wait -= dt;
      if (flock.wait > 0) return;
      const a = Math.random() * Math.PI * 2; const off = (Math.random() - 0.5) * 50; const high = 26 + Math.random() * 16;
      flock.way.set(Math.cos(a), 0, Math.sin(a));
      flock.from.set(eye.x * 0.4 - flock.way.x * 150 - flock.way.z * off, high, 24 - flock.way.z * 150 + flock.way.x * off);
      flock.left = 300 / 10.5; flock.wait = 45 + Math.random() * 70;
      birds.rotation.y = Math.atan2(-flock.way.x, -flock.way.z);
      birds.geometry.instanceCount = 5 + Math.floor(Math.random() * 7);
    }
    flock.left -= dt; flock.from.addScaledVector(flock.way, 10.5 * dt);
    birds.position.copy(flock.from); birds.visible = true;
    birds.material.uniforms.time.value += dt;
  }

  private scatter(dt: number, eye: THREE.Vector3): void {
    const flights = (this.fish.material.uniforms.flights as { value: THREE.Vector4[] }).value;
    this.shoals.forEach((s, i) => {
      const dx = s.at.x - eye.x; const dz = s.at.z - eye.z; const far = Math.hypot(dx, dz);
      const scared = far < 2.6 && eye.y < 0.5; const f = flights[i];
      if (scared) f.set(dx / Math.max(far, 0.1), dz / Math.max(far, 0.1), 1, f.w);
      f.z = Math.max(0, f.z - dt * 1.4);
      f.w += ((scared ? 1.7 : 0) - f.w) * (1 - Math.exp(-dt * (scared ? 3 : 0.25)));
    });
  }
}
