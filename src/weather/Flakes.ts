import * as THREE from 'three';
import { SHELTER_GLSL, shelterUniforms } from './shelter';
import { WEATHER } from './state';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';

/** Clouds of flakes round the eye. The near ones can be told apart; the far ones are specks that thicken the haze. */
const CLOUDS = [
  { count: 11000, box: [12, 8, 12], speed: 0.95, size: 0.0085, strength: 0.95, near: 0.45 },
  { count: 42000, box: [44, 18, 44], speed: 1.15, size: 0.0145, strength: 0.8, near: 4.5 },
] as const;
const SIZE = new THREE.Vector2();

/** Snow drifting down. Nothing falls under a roof. */
export class Flakes {
  readonly group = new THREE.Group();
  private readonly all: THREE.InstancedBufferGeometry[] = [];

  constructor() {
    for (const c of CLOUDS) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const seed = new Float32Array(c.count * 4);
      let a = 71993;
      for (let i = 0; i < seed.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) | 0; seed[i] = (a >>> 0) / 4294967296; }
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
      g.instanceCount = c.count;
      this.all.push(g);
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { clock: WEATHER.clock, haze: WEATHER.haze, mist: WEATHER.mist, nearLamps: NEAR_LAMPS, ...shelterUniforms(), pixel: { value: 0.001 } },
        vertexShader: /* glsl */`
          attribute vec4 seed; uniform float clock; uniform float pixel; uniform float mist;
          varying vec2 vAt; varying float vAlpha; varying float vSeed; varying vec3 vLamps;
          ${SHELTER_GLSL}
          ${NEAR_LAMPS_GLSL}
          void main() {
            vec3 box = vec3(${c.box.map((n) => n.toFixed(1)).join(', ')});
            float own = 6.2831853 * seed.w; float lazy = 0.65 + 0.7 * fract(seed.w * 7.31);
            // A light wind that comes and goes, the same for all; each flake also swings on its own.
            vec3 gone = vec3(0.22, -${c.speed.toFixed(2)} * lazy, 0.12) * clock + vec3(0.5, 0.0, 0.3) * sin(clock * 0.21);
            vec3 swing = vec3(sin(clock * 1.3 * lazy + own), 0.35 * sin(clock * 2.1 + own * 3.0), cos(clock * 1.1 * lazy + own * 2.0)) * (0.06 + 0.10 * fract(seed.w * 3.7));
            vec3 p = seed.xyz * box + gone + swing;
            p = mod(p - cameraPosition, box) - 0.5 * box + cameraPosition;
            float far = length(cameraPosition - p);
            float size = ${c.size.toFixed(4)} * (0.55 + 0.9 * fract(seed.w * 13.7));
            // Never smaller than a pixel: fainter instead, or flakes would twinkle.
            float drawn = max(size, far * pixel * 0.75);
            float edge = 1.0 - smoothstep(0.38, 0.5, max(max(abs(p.x - cameraPosition.x) / box.x, abs(p.z - cameraPosition.z) / box.z), abs(p.y - cameraPosition.y) / box.y));
            vAlpha = min(1.0, size * size / (drawn * drawn) * 1.5) * edge * smoothstep(${(c.near * 0.7).toFixed(2)}, ${(c.near * 1.5).toFixed(2)}, far) * exp(-mist * far);
            if (p.y < roofAt(p.xz) + 0.03) vAlpha = 0.0;
            vAt = position.xy; vSeed = seed.w; vLamps = lampsNear(p) * 0.30;
            float turn = own + clock * (fract(seed.w * 5.1) - 0.5) * 2.0;
            vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * vec2(1.0, 0.72 + 0.28 * sin(clock * 1.7 + own));
            vec4 v = viewMatrix * vec4(p, 1.0);
            v.xy += q * drawn * 1.25;
            gl_Position = vAlpha > 0.004 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 haze; varying vec2 vAt; varying float vAlpha; varying float vSeed; varying vec3 vLamps;
          void main() {
            // A clump of crystals: a soft, uneven little star.
            float r = length(vAt); float a = atan(vAt.y, vAt.x);
            float rim = 0.72 + 0.13 * sin(a * 3.0 + vSeed * 40.0) + 0.10 * sin(a * 5.0 + vSeed * 90.0);
            float alpha = (1.0 - smoothstep(rim * 0.45, rim, r)) * vAlpha * ${c.strength.toFixed(2)};
            if (alpha < 0.004) discard;
            gl_FragColor = vec4(haze * 1.12 + vLamps, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.onBeforeRender = (renderer, _s, camera) => {
        m.uniforms.pixel.value = 2 / (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(SIZE).y);
        m.uniformsNeedUpdate = true;
      };
      this.group.add(mesh);
    }
  }

  /** 1 = full; the medium quality setting draws fewer. */
  set density(d: number) { this.all.forEach((g, i) => { g.instanceCount = Math.round(CLOUDS[i].count * d); }); }
}
