import * as THREE from 'three';
import { GLASSHOUSE, glassAt } from '../layout/glasshouse';
import { PORCH, porchRoofAt } from '../layout/porch';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';
import { WEATHER } from './state';

/** Rain on the glass roofs, that of the arbour and that before the front door: a film that gathers into runs and slides down, away from the house, seen from below and, out of the bedroom's window, from above. In winter it is the underside of the snow that lies on the glass, grey against the sky (the snow model has only an upper side). One draw, only in rain or snow. */
export class GlassRoof {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const over = 0.012; const at: number[] = []; const flow: number[] = [];
    // `flow`: metres along the wall of the house, and down from it.
    const sheet = (corners: [x: number, y: number, z: number, along: number, down: number][]): void => { for (const k of [0, 1, 2, 0, 2, 3]) { const [x, y, z, along, down] = corners[k]; at.push(x, y + over, z); flow.push(along, down); } };
    const { x0, x1, z0, z1 } = GLASSHOUSE.roof; const long = Math.hypot(x1 - x0, glassAt(x1) - glassAt(x0));
    sheet([[x1, glassAt(x1), z0, z0, 0], [x0, glassAt(x0), z0, z0, long], [x0, glassAt(x0), z1, z1, long], [x1, glassAt(x1), z1, z1, 0]]);
    const p = PORCH.roof; const [top, low] = [porchRoofAt(p.z1), porchRoofAt(p.z0)]; const deep = Math.hypot(p.z1 - p.z0, top - low);
    sheet([[p.split, top, p.z1, p.split, 0], [p.x1, top, p.z1, p.x1, 0], [p.x1, low, p.z0, p.x1, deep], [p.split, low, p.z0, p.split, deep]]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      uniforms: { clock: WEATHER.clock, amount: WEATHER.rain, snow: WEATHER.snow, haze: WEATHER.haze, day: WEATHER.day, nearLamps: NEAR_LAMPS },
      vertexShader: /* glsl */`
        ${NEAR_LAMPS_GLSL}
        attribute vec2 flow; varying vec2 vFlow; varying vec3 vLamps;
        void main() { vFlow = flow; vLamps = lampsNear(position) * 0.318; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float clock; uniform float amount; uniform float snow; uniform vec3 haze; uniform float day; varying vec2 vFlow; varying vec3 vLamps;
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
          if (snow > 0.5) {
            // A little of the sky comes through, more where the snow is thin; by night only what the lamps send up.
            float thick = 0.6 * noise(vFlow * 1.7 + 3.0) + 0.3 * noise(vFlow * 5.3) + 0.1 * noise(vFlow * 21.0);
            gl_FragColor = vec4(haze * mix(0.62, 0.40, thick) * vec3(0.95, 0.99, 1.04) + vLamps * mix(0.72, 0.82, thick), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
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

  /** Nothing on it when no rain falls and no snow lies. */
  update(): void { const snow = WEATHER.snow.value > 0; this.mesh.visible = snow || WEATHER.rain.value > 0; /* No flake shows through snow. */ this.mesh.material.depthWrite = snow; }
}
