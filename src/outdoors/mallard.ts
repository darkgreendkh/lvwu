import * as THREE from 'three';
import { WATER_Y } from '../layout/grounds';
import { DRAWN, THROAT } from './ducks';

/** How a duck's points move: moved(p, n) gives a point of the model where the bird's pose puts it, and turns its normal n. */
export const MOVES_GLSL = /* glsl */`
attribute vec4 pose; attribute vec3 wings; attribute vec2 legs; attribute float limb;
vec2 spin(vec2 p, float a) { return vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }
// Neck and head: down first, then to the side; w: how much of the turn has reached here.
vec3 nodding(vec3 p, float w) { p.zy = spin(p.zy, pose.y * w); p.xz = spin(p.xz, -pose.x * w); return p; }
vec3 moved(vec3 p, inout vec3 n) {
  if (abs(limb) > 0.5) {
    // The feet row in turn: drawn forward folded, pushed back spread.
    vec3 hip = vec3(limb * 0.034, -0.014, 0.045); vec3 q = p - hip; float t = legs.x + (limb > 0.0 ? 0.0 : 3.1416); float a = legs.y * sin(t) - 0.35;
    q.x = mix(q.x, 0.0, 0.62 * smoothstep(-0.2, 0.9, cos(t)) * smoothstep(0.03, 0.05, -q.y));
    q.zy = spin(q.zy, a); n.zy = spin(n.zy, a); return hip + q;
  }
  const vec3 throat = vec3(0.0, ${THROAT.y.toFixed(3)}, ${THROAT.z.toFixed(3)});
  float before = smoothstep(-0.055, -0.105, p.z); float neck = smoothstep(0.085, 0.165, p.y) * before;
  // The open wings lie apart from the body in the model, so they are known by that.
  float wing = step(0.115, abs(p.x)); float side = sign(p.x); neck *= 1.0 - wing;
  if (wing > 0.5) {
    n.xy = spin(n.xy, side * wings.y);
    vec3 root = vec3(side * 0.055, 0.085, -0.03); vec3 out_ = p - vec3(side * 0.120, 0.085, -0.03);
    // The hand follows the arm.
    float far = abs(out_.x); out_.y += far * sin(wings.y) - far * far * 0.9 * cos(wings.y * 1.3); out_.x *= cos(wings.y * 0.85);
    return root + out_ * wings.x;
  }
  n = nodding(n, neck); float tail = max(0.0, p.z - 0.10);
  // The neck is drawn out above the drake's white ring; the head stays as long as it is.
  p.y += pose.w * ${DRAWN.toFixed(3)} * smoothstep(0.137, 0.168, p.y) * before; p.yz += pose.w * vec2(0.0, 0.010) * neck;
  p = throat + nodding(p - throat, neck) + vec3(0.0, 0.0, -pose.z) * neck;
  p.x += wings.z * tail;
  return p;
}`;

/** Two webbed feet, orange, for the model that has none; limb tells them from the rest. */
export function withFeet(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos: number[] = []; const index: number[] = []; const limb: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], s: number): void => { const k = pos.length / 3; pos.push(...a, ...b, ...c, ...d); limb.push(s, s, s, s); index.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2); };
  for (const s of [-1, 1]) {
    const x = s * 0.034; const y = -0.014; const z = 0.045; const w = 0.0035;
    quad([x - w, y, z], [x + w, y, z], [x + w * 0.8, y - 0.044, z], [x - w * 0.8, y - 0.044, z], s); quad([x, y, z - w], [x, y, z + w], [x, y - 0.044, z + w * 0.8], [x, y - 0.044, z - w * 0.8], s);
    // Three toes with skin between them, spread flat against the water.
    quad([x, y - 0.042, z], [x - 0.021, y - 0.076, z - 0.006], [x, y - 0.088, z - 0.004], [x + 0.021, y - 0.076, z - 0.006], s);
  }
  const n = g.getAttribute('position').count; const more = limb.length; const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const array = new (a.array.constructor as Float32ArrayConstructor)((n + more) * a.itemSize); array.set(a.array); const to = new THREE.BufferAttribute(array, a.itemSize, a.normalized);
    for (let i = 0; i < more; i++) {
      for (let c = 0; c < a.itemSize; c++) to.setComponent(n + i, c, a.getComponent(0, c));
      if (name === 'position') to.setXYZ(n + i, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); else if (name === 'normal') to.setXYZ(n + i, 0, 0.6, 0.8); else if (name === 'tint') to.setXYZ(n + i, 0.62, 0.17, 0.025);
    }
    out.setAttribute(name, to);
  }
  out.setAttribute('limb', new THREE.Float32BufferAttribute([...new Array<number>(n).fill(0), ...limb], 1));
  out.setIndex([...Array.from(g.index!.array), ...index.map((i) => i + n)]);
  return out;
}

/** What of the ducks is under water: head, breast and rowing feet, paler and greener the deeper. The lake itself is drawn without looking into it, so this is laid on its surface, exactly where the eye looks through. */
export function underWater(light: { value: THREE.Color }, clock: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, uniforms: { light, clock },
    vertexShader: /* glsl */`
      ${MOVES_GLSL}
      attribute vec4 tint; uniform float clock; varying vec3 vTint; varying float vDeep; varying float vPath; varying float vSteep; varying float vUp;
      void main() {
        vec3 n = normal; vec4 w = modelMatrix * instanceMatrix * vec4(moved(position, n), 1.0); vUp = (instanceMatrix * vec4(n, 0.0)).y; vTint = tint.rgb;
        vDeep = ${WATER_Y.toFixed(3)} - w.y; vPath = 0.0; vSteep = 1.0;
        if (vDeep > 0.0 && cameraPosition.y > ${(WATER_Y + 0.02).toFixed(3)}) {
          // Water makes things look nearer the surface than they are, and never quite still.
          w.y = ${WATER_Y.toFixed(3)} - vDeep * 0.75; w.xz += min(vDeep, 0.12) * 0.07 * vec2(sin(clock * 5.1 + w.z * 40.0), cos(clock * 4.3 + w.x * 37.0));
          vec3 ray = w.xyz - cameraPosition; float far = length(ray); float k = (cameraPosition.y - ${WATER_Y.toFixed(3)}) / (cameraPosition.y - w.y); vPath = far * (1.0 - k); vSteep = -ray.y / far;
          // On the surface, along the same line of sight; what is nearer a little before what is farther.
          w.xyz = cameraPosition + ray * k - ray / far * (0.004 + 0.016 * exp(-vPath * 4.0));
        }
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 light; varying vec3 vTint; varying float vDeep; varying float vPath; varying float vSteep; varying float vUp;
      void main() {
        if (vDeep < 0.0) discard;
        // Red goes first.
        vec3 c = vTint * light * (0.42 + 0.30 * vUp) * exp(-vPath * vec3(5.0, 2.0, 2.6)); float mirrored = 0.02 + 0.98 * pow(1.0 - vSteep, 5.0);
        gl_FragColor = vec4(c, exp(-vPath * 4.5) * (1.0 - mirrored) * smoothstep(0.0, 0.004, vDeep));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
