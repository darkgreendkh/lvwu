import * as THREE from 'three';
import { WEATHER } from '../weather/state';

const STARS = 3600;
/** The moon looks bigger than its half degree, as it does to people. */
const MOON_SIZE = 0.0115;

/** Even chances, the same on every visit. */
function chances(seed: number): () => number {
  let a = seed;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) | 0; return (a >>> 0) / 4294967296; };
}

/** Directions, brightness and colour of the stars: for each magnitude about three times as many as of the one before, more of the faint ones along the Milky Way. */
export function starField(count = STARS): { at: Float32Array; tint: Float32Array } {
  const rnd = chances(90210); for (let i = 0; i < 40; i++) rnd();
  const at = new Float32Array(count * 3); const tint = new Float32Array(count * 4);
  const pole = new THREE.Vector3(0.72, 0.52, 0.46).normalize(); const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const share = (i + 0.5) / count;
    // Brightest first: magnitude -1 .. 5.8.
    const magnitude = Math.max(-1, 5.8 + Math.log10(share) / 0.48);
    for (;;) {
      v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      const l = v.length(); if (l > 1 || l < 0.05) continue;
      v.divideScalar(l);
      if (v.y < 0.01) continue;
      if (magnitude > 4 && rnd() > 0.45 + 0.55 * Math.exp(-((v.dot(pole) / 0.28) ** 2))) continue;
      break;
    }
    at.set([v.x, v.y, v.z], i * 3);
    // From orange giants to blue-white ones; most are nearly white.
    const warmth = (rnd() + rnd()) / 2;
    const c = warmth < 0.36 ? [1, 0.8, 0.6] : warmth < 0.6 ? [1, 0.95, 0.88] : [0.8, 0.89, 1];
    tint.set([...c, 10 ** (-0.4 * (magnitude - 2)) * (0.85 + 0.3 * rnd())], i * 4);
  }
  return { at, tint };
}

/** Stars and the moon in front of the painted night sky. On overcast nights neither is there. */
export class NightSky {
  readonly group = new THREE.Group();
  private readonly stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly moon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(toMoon: THREE.Vector3, noise: THREE.Texture) {
    const { at, tint } = starField();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
    const sky = { value: null as THREE.Texture | null }; const toSun = { value: toMoon };
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { sky, toMoon: toSun, clock: WEATHER.clock, pixel: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec4 tint; uniform sampler2D sky; uniform vec3 toMoon; uniform float clock; uniform float pixel; varying vec3 vLight;
        void main() {
          vec3 d = position;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
          gl_Position = p.xyww;
          // Clouds are greyer than the clear sky, and hide the stars.
          vec3 behind = textureLod(sky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5), 0.0).rgb;
          float clear = smoothstep(1.35, 1.75, behind.b / max(behind.r, 1e-5));
          // Thick air near the horizon, and the moon's own glow.
          float air = smoothstep(0.02, 0.32, d.y) * (1.0 - 0.75 * smoothstep(0.75, 1.0, dot(d, toMoon)));
          float twinkle = 1.0 + (0.30 - 0.22 * d.y) * sin(clock * (5.0 + 7.0 * fract(tint.a * 91.7)) + position.x * 400.0);
          float light = tint.a * clear * air * twinkle;
          // Faint ones are a pixel; bright ones look larger, not only brighter.
          float size = 1.5 + 1.5 * smoothstep(0.6, 9.0, tint.a);
          gl_PointSize = size * pixel;
          vLight = tint.rgb * light * 0.9 / (size * size);
          if (light < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vLight;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vLight * exp(-r * r * 2.6), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -2;
    const size = new THREE.Vector2();
    this.stars.onBeforeRender = (renderer) => {
      // Drawing into the lake's smaller mirror picture, points must shrink too.
      const height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
      this.stars.material.uniforms.pixel.value = Math.max(0.75, height / 1080);
      this.stars.material.uniformsNeedUpdate = true;
    };

    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { toMoon: toSun, noise: { value: noise } },
      vertexShader: /* glsl */`
        uniform vec3 toMoon; varying vec2 vAt;
        void main() {
          vAt = position.xy * 7.0;
          vec3 right = normalize(cross(toMoon, vec3(0.0, 1.0, 0.0))); vec3 up = cross(right, toMoon);
          vec3 d = toMoon + (right * position.x + up * position.y) * ${(MOON_SIZE * 7).toFixed(4)};
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0)).xyww;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D noise; varying vec2 vAt;
        void main() {
          float r = length(vAt); float edge = fwidth(r);
          float disc = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
          // Dark seas on the bright highlands; two days before full.
          vec3 n = vec3(vAt, sqrt(max(0.0, 1.0 - r * r)));
          vec2 at = vAt / (1.0 + n.z) * 0.9;
          float wide = texture2D(noise, at * 0.115 + vec2(0.31, 0.62)).b; float fine = texture2D(noise, at * 0.6 + 0.17).b;
          float seas = smoothstep(0.46, 0.60, wide + (fine - 0.5) * 0.12 - 0.10 * at.y);
          float lit = smoothstep(-0.05, 0.35, dot(n, normalize(vec3(0.42, 0.10, 0.90))));
          vec3 c = vec3(1.0, 0.965, 0.90) * mix(1.0, 0.56, seas) * (0.86 + 0.28 * fine) * lit * 0.34;
          float halo = 0.010 * exp(-max(r - 1.0, 0.0) * 1.1) + 0.0028 * max(0.0, 1.0 - r / 7.0);
          gl_FragColor = vec4(c * disc + vec3(0.80, 0.88, 1.0) * halo * (1.0 - disc), disc);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.moon.frustumCulled = false;
    this.moon.renderOrder = -1;
    this.group.add(this.stars, this.moon);
    this.group.visible = false;
  }

  /** `sky`: the painted sky behind, or null when there is nothing to see: by day and under cloud. */
  show(sky: THREE.Texture | null): void {
    this.group.visible = sky !== null;
    this.stars.material.uniforms.sky.value = sky;
  }
}

const FLIES = 90;

/** Fireflies over the lawn and along the shore on summer nights: each glows up now and then, drifts a little, and is dark again. */
export function buildFireflies(spots: THREE.Vector3Like[]): THREE.Points {
  const rnd = chances(4711); for (let i = 0; i < 40; i++) rnd();
  const g = new THREE.BufferGeometry();
  const n = Math.min(FLIES, spots.length);
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots.slice(0, n).flatMap((s) => [s.x, s.y + 0.25 + 1.3 * rnd() ** 1.6, s.z]), 3));
  g.setAttribute('own', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, rnd), 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { clock: WEATHER.clock, pixel: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec3 own; uniform float clock; uniform float pixel; varying float vGlow;
      void main() {
        float t = clock * (0.16 + 0.12 * own.x) + own.y * 40.0;
        vec3 p = position + vec3(sin(t * 1.7 + own.z * 6.0) * 1.3, 0.35 * sin(t * 2.9 + own.x * 9.0), cos(t * 1.3 + own.y * 6.0) * 1.3);
        // Dark for most of the time, then a slow swell of light.
        float beat = fract(clock / (5.0 + 5.0 * own.z) + own.x * 7.0);
        vGlow = smoothstep(0.0, 0.05, beat) * smoothstep(0.22, 0.08, beat);
        vec4 v = viewMatrix * vec4(p, 1.0); float far = max(-v.z, 0.3);
        float real = 0.07 * pixel / far; float drawn = max(real, 3.0);
        gl_PointSize = drawn; vGlow *= min(1.0, real * real / (drawn * drawn) * 3.0);
        gl_Position = vGlow > 0.003 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying float vGlow;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.62, 1.0, 0.16) * vGlow * (1.3 * exp(-r * r * 12.0) + 0.10 * max(0.0, 1.0 - r)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const flies = new THREE.Points(g, m); const size = new THREE.Vector2();
  flies.frustumCulled = false;
  flies.renderOrder = 4;
  flies.onBeforeRender = (renderer, _s, camera) => {
    m.uniforms.pixel.value = (camera.projectionMatrix.elements[5] * (renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y)) / 2;
    m.uniformsNeedUpdate = true;
  };
  return flies;
}
