import * as THREE from 'three';
import { SHELTER_GLSL, shelterUniforms } from './shelter';
import { WEATHER } from './state';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';

/** Two clouds of streaks round the eye: fine ones close by, longer faint ones filling the middle distance. Beyond that rain is haze. */
const CLOUDS = [
  { count: 3400, box: [15, 10, 15], speed: 8.2, long: 0.26, wide: 0.0011, strength: 0.85, near: 0.7 },
  { count: 9000, box: [52, 18, 52], speed: 9, long: 0.55, wide: 0.0022, strength: 0.6, near: 5 },
] as const;
const SPLASHES = 900;

const uniforms = (): Record<string, THREE.IUniform> => ({ clock: WEATHER.clock, haze: WEATHER.haze, ...shelterUniforms(), amount: WEATHER.rain, nearLamps: NEAR_LAMPS, pixel: { value: 0.001 } });

function seeds(g: THREE.InstancedBufferGeometry, count: number): void {
  const v = new Float32Array(count * 4);
  let a = 20261;
  for (let i = 0; i < v.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) | 0; v[i] = (a >>> 0) / 4294967296; }
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(v, 4));
  g.instanceCount = count;
}

function quad(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** Falling rain and the splashes it makes on decks, steps and railings. Nothing falls under a roof. */
export class Rain {
  readonly group = new THREE.Group();
  private readonly all: THREE.InstancedBufferGeometry[] = [];

  constructor() {
    for (const c of CLOUDS) {
      const g = quad();
      seeds(g, c.count);
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: uniforms(),
        vertexShader: /* glsl */`
          attribute vec4 seed; uniform float clock; uniform float pixel; varying vec2 vAcross; varying float vAlpha; varying vec3 vLamps;
          ${SHELTER_GLSL}
          ${NEAR_LAMPS_GLSL}
          void main() {
            vec3 box = vec3(${c.box.map((n) => n.toFixed(1)).join(', ')});
            vec3 fall = vec3(0.09, -1.0, 0.05) * ${c.speed.toFixed(1)} * (0.85 + 0.3 * seed.w);
            vec3 p = seed.xyz * box + fall * clock;
            p = mod(p - cameraPosition, box) - 0.5 * box + cameraPosition;
            float tall = roofAt(p.xz);
            vec3 along = normalize(fall);
            vec3 toEye = cameraPosition - p; float far = length(toEye);
            vec3 side = normalize(cross(along, toEye));
            // Never thinner than a pixel: fainter instead, or streaks would break up into dots.
            float real = ${c.wide.toFixed(4)}; float wide = max(real, far * pixel * 0.6);
            float edge = 1.0 - smoothstep(0.38, 0.5, max(abs(p.x - cameraPosition.x) / box.x, abs(p.z - cameraPosition.z) / box.z));
            vAlpha = min(1.0, real / wide * 1.6) * edge * smoothstep(${(c.near * 0.6).toFixed(2)}, ${(c.near * 1.6).toFixed(2)}, far) * (0.5 + 0.5 * fract(seed.w * 7.3));
            if (p.y < tall) vAlpha = 0.0;
            vAcross = position.xy; vLamps = lampsNear(p) * 0.22;
            vec3 w = p + side * position.x * wide - along * position.y * ${c.long.toFixed(2)} * (0.7 + 0.6 * fract(seed.w * 3.7));
            gl_Position = vAlpha > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 haze; uniform float amount; varying vec2 vAcross; varying float vAlpha; varying vec3 vLamps;
          void main() {
            float a = vAlpha * (1.0 - vAcross.x * vAcross.x) * smoothstep(0.0, 0.25, vAcross.y) * smoothstep(1.0, 0.55, vAcross.y);
            gl_FragColor = vec4(haze * 1.7 + vLamps, a * amount * ${c.strength.toFixed(2)});
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      this.add(g, m, 3);
    }
    const g = quad();
    seeds(g, SPLASHES);
    this.add(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: uniforms(),
      vertexShader: /* glsl */`
        attribute vec4 seed; uniform float clock; varying vec2 vAt; varying float vAge; varying float vSeed; varying vec3 vLamps;
        ${SHELTER_GLSL}
        ${NEAR_LAMPS_GLSL}
        void main() {
          float beat = clock * 4.5 + seed.w * 37.0; float turn = floor(beat);
          vAge = fract(beat); vSeed = fract(seed.x * 91.7 + turn * 0.37);
          vec2 at = fract(seed.xy + fract(turn * vec2(0.7548777, 0.5698403)));
          vec2 near = floor(cameraPosition.xz / 13.0 + 0.5 - at + 0.5);
          vec3 p; p.xz = (at + near - 0.5) * 13.0;
          p.y = roofAt(p.xz);
          vec3 toEye = cameraPosition - p; float far = length(toEye);
          float size = (0.012 + 0.016 * seed.z) * (0.5 + vAge);
          vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x));
          vAt = position.xy; vLamps = lampsNear(p) * 0.22;
          p += side * position.x * size + vec3(0.0, position.y * size * 1.5, 0.0);
          gl_Position = far < 8.0 && p.y > -50.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 haze; uniform float amount; varying vec2 vAt; varying float vAge; varying float vSeed; varying vec3 vLamps;
        void main() {
          // A crown of a few droplets thrown up and falling back.
          float a = 0.0;
          for (int i = 0; i < 5; i++) {
            float k = float(i) / 4.0 * 2.0 - 1.0; float h = fract(vSeed * 13.7 + float(i) * 0.61);
            vec2 at = vec2(k * vAge * 0.9, (0.45 + 0.5 * h) * 4.0 * vAge * (1.0 - vAge));
            a += 1.0 - smoothstep(0.05, 0.13, length((vAt - at) * vec2(1.0, 1.5)));
          }
          a += (1.0 - smoothstep(0.0, 0.5, length(vAt * vec2(1.0, 5.0)))) * 0.7 * (1.0 - vAge);
          gl_FragColor = vec4(haze * 1.6 + vLamps, min(a, 1.0) * (1.0 - vAge * vAge) * 0.55 * amount);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), 3);
  }

  private add(g: THREE.InstancedBufferGeometry, m: THREE.ShaderMaterial, order: number): void {
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.onBeforeRender = (renderer, _s, camera) => {
      const e = camera.projectionMatrix.elements;
      m.uniforms.pixel.value = 2 / (e[5] * renderer.getDrawingBufferSize(SIZE).y);
      m.uniformsNeedUpdate = true;
    };
    g.userData.full = g.instanceCount;
    this.all.push(g);
    this.group.add(mesh);
  }

  /** 1 = full; the medium quality setting draws fewer. */
  set density(d: number) { for (const g of this.all) g.instanceCount = Math.round((g.userData.full as number) * d); }
}
const SIZE = new THREE.Vector2();
