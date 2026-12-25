import * as THREE from 'three';
import { GLASSHOUSE as G, glassAt } from '../layout/glasshouse';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';
import { WEATHER } from './state';

/** Rain on the glass roof: a film that gathers into runs and slides down to the eaves, seen from below and, out of the bedroom's window, from above. One draw, only while it rains. */
export class GlassRoof {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const { x0, x1, z0, z1, mid } = G; const over = 0.012; const at: number[] = []; const flow: number[] = [];
    for (const edge of [z0 + 0.02, z1 - 0.02]) {
      const long = Math.hypot(edge - mid, G.ridge - G.eave); const [low, high] = [glassAt(edge) + over, G.ridge + 0.03 + over];
      // Metres along the roof, and down from the ridge.
      const corners = [[x0, high, mid, 0], [x1, high, mid, 0], [x1, low, edge, long], [x0, low, edge, long]];
      for (const k of [0, 1, 2, 0, 2, 3]) { const [x, y, z, down] = corners[k]; at.push(x, y, z); flow.push(x + (edge < mid ? 31 : 0), down); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: { clock: WEATHER.clock, amount: WEATHER.rain, haze: WEATHER.haze, day: WEATHER.day, nearLamps: NEAR_LAMPS },
      vertexShader: /* glsl */`
        ${NEAR_LAMPS_GLSL}
        attribute vec2 flow; varying vec2 vFlow; varying vec3 vLamps;
        void main() { vFlow = flow; vLamps = lampsNear(position) * 0.318; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float clock; uniform float amount; uniform vec3 haze; uniform float day; varying vec2 vFlow; varying vec3 vLamps;
        float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        // Runs of water, "wide" metres apart: x how much light they catch (one side bright, the other dark), y how solid they are.
        vec2 runs(vec2 at, float wide, float speed) {
          float col = floor(at.x / wide); float own = hash(vec2(col, 7.0 * wide));
          float x = (at.x / wide - col - 0.5) * wide; float bend = 0.10 * wide * sin(at.y * 9.0 + own * 40.0) + 0.16 * wide * (noise(vec2(at.y * 5.0 + own * 90.0, own * 13.0)) - 0.5);
          // More water lower down, in waves that slide along the run.
          float wave = noise(vec2(at.y * 3.2 - clock * speed * (0.7 + 0.6 * own), own * 57.0)); float r = wide * (0.035 + 0.06 * wave * wave) * (0.45 + 0.35 * at.y);
          float d = (x - bend) / max(r, 1e-4); float there = smoothstep(0.30, 0.62, wave + 0.25 * own + 0.12 * at.y);
          return vec2(d, (1.0 - smoothstep(0.7, 1.0, abs(d))) * there);
        }
        void main() {
          float fine = max(fwidth(vFlow.x), fwidth(vFlow.y));
          vec2 a = runs(vFlow, 0.17, 1.5); vec2 b = runs(vFlow + vec2(4.1, 0.3), 0.075, 0.9); vec2 run = a.y > b.y ? a : vec2(b.x, b.y * 0.7);
          // Drops bursting on it.
          vec2 cell = floor(vFlow / 0.045); float beat = clock * 2.6 + 9.0 * hash(cell); vec2 spot = (fract(vFlow / 0.045) - 0.5) + 0.5 * (vec2(hash(cell + floor(beat)), hash(cell.yx + floor(beat) + 5.0)) - 0.5);
          float age = fract(beat); float ring = (1.0 - smoothstep(0.03, 0.10, abs(length(spot) - 0.34 * age))) * (1.0 - age) * step(hash(cell + floor(beat) * 1.7), 0.35) * (1.0 - smoothstep(0.004, 0.012, fine));
          float solid = run.y * (1.0 - smoothstep(0.006, 0.03, fine)); float film = 0.05 + 0.05 * noise(vec2(vFlow.x * 4.0, vFlow.y * 1.6 - clock * 0.8));
          float light = 0.55 + 0.75 * smoothstep(-0.2, 0.9, run.x) - 0.35 * smoothstep(0.1, 0.9, -run.x);
          vec3 c = (haze * mix(0.7, 1.0, day) + vLamps) * mix(0.9, light, solid);
          gl_FragColor = vec4(c, amount * clamp(film + 0.34 * solid + 0.30 * ring, 0.0, 0.6));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'glass-roof-water'; this.mesh.visible = false; this.mesh.renderOrder = 7; this.mesh.raycast = () => {};
  }

  /** Dry when no rain falls. */
  update(): void { this.mesh.visible = WEATHER.rain.value > 0; }
}
