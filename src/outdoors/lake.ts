import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GROUNDS, WATER_Y, groundHeight, shoreDistance } from '../layout/grounds';
import { WEATHER } from '../weather/state';
import { RINGS_GLSL } from '../weather/wet';
import { withTwins } from '../render/twins';
import { FIELD, type OutdoorUniforms } from './shared';

/** The lake: a live mirror at half size, broken by small ripples, clear at the shore and dark farther out. */
export function buildWater(u: OutdoorUniforms, noise: THREE.Texture, toSun: THREE.Vector3, sun: THREE.Color, hide: () => THREE.Object3D[]): THREE.Mesh {
  const [cx, cz] = GROUNDS.lake.center;
  // Small squares over all the water and a strip of bank, so that any outline will do. The shader finds the edge by the depth.
  const step = 0.4; const nx = Math.ceil(56 / step); const nz = Math.ceil(48 / step);
  const pos: number[] = []; const depth: number[] = []; const index: number[] = [];
  const known = new Map<number, number>();
  const at = (i: number, j: number): [number, number] => [-28 + i * step, -23 + j * step];
  const corner = (i: number, j: number): number => {
    const key = j * (nx + 1) + i; let k = known.get(key);
    if (k === undefined) {
      known.set(key, k = depth.length);
      const [x, z] = at(i, j);
      // The mirror wants its plane in xy, facing +z.
      pos.push(x, -z, 0); depth.push(WATER_Y - groundHeight(cx + x, cz + z));
    }
    return k;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const [x, z] = at(i + 0.5, j + 0.5);
    if (shoreDistance(cx + x, cz + z) > 0.6) continue;
    const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeVertexNormals();

  const shader = {
    name: 'Lake',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: /* glsl */`
      uniform mat4 textureMatrix; attribute float depth;
      varying vec4 vMirror; varying vec3 vAt; varying float vDepth;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vMirror = textureMatrix * vec4(position, 1.0);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xyz; vDepth = depth;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tDiffuse; uniform vec2 fieldCorner; uniform sampler2D ripples; uniform float time; uniform vec3 toSun; uniform vec3 sunColor; uniform float rainfall; uniform vec3 haze; uniform float mist; uniform float snow; uniform float day; uniform sampler2D groundLight; uniform sampler2D groundSun;
      varying vec4 vMirror; varying vec3 vAt; varying float vDepth;
      #include <common>
      #include <fog_pars_fragment>
      ${RINGS_GLSL}
      vec2 slope(vec2 p, float t) {
        return (texture2D(ripples, p / 5.1 + t * vec2(0.012, 0.007)).rg + texture2D(ripples, p.yx / 2.3 - t * vec2(0.016, 0.011)).rg
          + texture2D(ripples, p / 0.9 + t * vec2(-0.03, 0.026)).rg * 0.6) - 1.3;
      }
      void main() {
        vec3 v = cameraPosition - vAt; float far = length(v); v /= far;
        // Patches of breeze between smooth water.
        float breeze = smoothstep(0.3, 0.75, texture2D(ripples, vAt.xz / 41.0 + time * 0.0016).b);
        vec2 s = slope(vAt.xz, time) * (0.025 + 0.085 * breeze) * smoothstep(-0.05, 0.5, vDepth);
        if (rainfall > 0.0) {
          // Rings close by; farther off the struck water just turns rough.
          float near = 1.0 - smoothstep(6.0, 22.0, far);
          if (near > 0.0) s += rings(vAt.xz, time) * 0.32 * near * rainfall;
          s += slope(vAt.xz * 3.7, time * 2.0) * 0.05 * (1.0 - near) * rainfall;
        }
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec2 uv = vMirror.xy / vMirror.w;
        // Ripples stretch reflections up and down far more than sideways.
        vec3 mirror = texture2D(tDiffuse, uv + vec2(s.x * 0.25, s.y * 0.8) * clamp(5.0 / far + 0.12, 0.0, 0.6)).rgb;
        float clear = exp(-max(vDepth, 0.0) * 1.5);
        vec3 body = mix(vec3(0.016, 0.040, 0.030), vec3(0.011, 0.018, 0.019), snow) * (0.35 * sunColor.g + 0.9 * day);
        float glint = pow(max(dot(reflect(-v, n), toSun), 0.0), 900.0) * 60.0;
        float alpha = 1.0 - (1.0 - f) * clear * step(0.0, vDepth);
        float veil = 1.0 - exp(-mist * far);
        vec3 c = f * (mirror + sunColor * glint) + (1.0 - f) * (1.0 - clear) * body;
        if (snow > 0.5) {
          // Ice grows out from the shore: snowed over by the land, then grey and bare, then a ragged edge with loose plates.
          float wide = texture2D(ripples, vAt.xz / 13.0).b; float mid = texture2D(ripples, vAt.zx / 3.7).b; float small = texture2D(ripples, vAt.xz / 0.9).b;
          float reach = vDepth + (wide - 0.5) * 1.15 + (mid - 0.5) * 0.28;
          float edge = max(fwidth(reach) * 1.5, 0.012);
          float ice = 1.0 - smoothstep(1.02 - edge, 1.02 + edge, reach);
          float plates = smoothstep(0.60, 0.60 + edge * 2.0, texture2D(ripples, vAt.xz / 5.3 + 0.37).b + (small - 0.5) * 0.05) * (1.0 - smoothstep(1.5, 1.9, reach));
          ice = max(ice, plates);
          if (ice > 0.0) {
            float cover = smoothstep(0.0, 0.22, 0.86 - reach * 0.62 + (mid - 0.5) * 0.7 + (small - 0.5) * 0.25);
            vec2 spot = (vAt.xz - fieldCorner) / 100.0;
            vec3 light = texture2D(groundLight, spot).rgb + sunColor * toSun.y / PI * texture2D(groundSun, spot).r;
            float fi = 0.035 + 0.6 * pow(1.0 - max(v.y, 0.0), 5.0);
            vec3 dull = texture2D(tDiffuse, uv + (vec2(mid, small) - 0.5) * 0.02).rgb;
            vec3 bare = light * mix(vec3(0.10, 0.125, 0.13), vec3(0.26, 0.28, 0.29), smoothstep(0.35, 0.7, small * 0.4 + mid * 0.6)) + dull * fi;
            vec3 rim = light * 0.62 * smoothstep(1.02 - edge - 0.05, 1.02 - edge, reach) * (1.0 - smoothstep(1.02, 1.05, reach));
            c = mix(c, mix(bare + rim, light * vec3(0.76, 0.78, 0.81) * (0.92 + 0.16 * small), cover), ice);
            alpha = mix(alpha, 1.0, ice);
          }
        }
        c = mix(c, haze, veil); alpha = mix(alpha, 1.0, veil);
        gl_FragColor = vec4(c / max(alpha, 1e-3), alpha * mix(smoothstep(-0.02, 0.05, vDepth), smoothstep(-0.05, -0.02, vDepth), snow));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  };
  const water = new Reflector(g, { textureWidth: 960, textureHeight: 540, clipBias: 0.02, multisample: 0, shader });
  const mat = water.material as THREE.ShaderMaterial;
  Object.assign(mat.uniforms, { time: u.time, ripples: { value: noise }, toSun: { value: toSun }, sunColor: { value: sun }, rainfall: WEATHER.rain, haze: WEATHER.haze, mist: WEATHER.mist, snow: WEATHER.snow, day: WEATHER.day, groundLight: u.groundLight, groundSun: u.groundSun, fieldCorner: { value: new THREE.Vector2(FIELD.x0, FIELD.z0) } });
  mat.transparent = true;
  water.rotation.x = -Math.PI / 2;
  water.position.set(cx, WATER_Y, cz);
  water.renderOrder = 2;
  const mirror = water.onBeforeRender;
  // Drawing all that is mirrored costs a second view. The waves never let one see that it is a frame old, so it is done every other frame, and not in one that draws shadows anew.
  const drawn = { at: new THREE.Vector3(1e9, 0, 0), gaze: new THREE.Vector3(), age: 0 }; const spot = new THREE.Vector3(); const gaze = new THREE.Vector3();
  water.onBeforeRender = function (...args) {
    const camera = args[2] as THREE.PerspectiveCamera;
    spot.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(gaze);
    const jumped = spot.distanceToSquared(drawn.at) > 0.25 || gaze.dot(drawn.gaze) < 0.985;
    if (!jumped && ++drawn.age < (water.userData.busy ? 3 : 2)) return;
    drawn.at.copy(spot); drawn.gaze.copy(gaze); drawn.age = 0;
    const hidden = hide().filter((o) => o.visible);
    for (const o of hidden) o.visible = false;
    withTwins(args[1], () => mirror.apply(this, args));
    for (const o of hidden) o.visible = true;
  };
  return water;
}
