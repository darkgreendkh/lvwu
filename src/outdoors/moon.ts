import * as THREE from 'three';

/** Seas as they lie on the near side: longitude, latitude and half widths in degrees (east, the side of Crisium, to the right), how dark. */
const SEAS: [lon: number, lat: number, wide: number, high: number, dark: number][] = [
  [-16, 33, 19, 16.5, 0.92], [18, 27.5, 11.5, 10, 0.95], [30, 8.5, 14, 10.5, 1], [22, 2, 8, 6, 0.9], [59, 17, 7.5, 5.5, 1.05], [51, -4, 8, 8, 0.85], [53, -13, 6, 8, 0.8], [34, -15.5, 5.5, 5.5, 0.85],
  [-57, 22, 14, 20, 0.95], [-48, 3, 15, 12, 0.9], [-62, 42, 9, 9, 0.8], [-39, -24, 6.5, 6.5, 1], [-16, -20, 10.5, 9, 0.8], [-23, -10, 7, 6, 0.8], [-31, 7, 9, 7, 0.75], [4, 13, 4.5, 4, 0.75], [1.5, 1.5, 4, 2.5, 0.7], [-9, 11, 4, 3.5, 0.75],
  [-22, 57, 13, 3.4, 0.65], [4, 57.5, 14, 3, 0.65], [27, 55, 9, 3, 0.6], [38, 28, 5, 4, 0.55], [-68, -5.5, 2.6, 3.6, 1.1], [-9.3, 51.5, 1.7, 1.3, 1.15], [86, 13, 5, 7, 0.7], [87, -2, 4, 6, 0.7], [-50, -44, 3, 2, 0.4],
];
/** Young craters, bright with what they threw out: longitude, latitude, radius of the bright patch, how bright, how far their rays reach (degrees), how many rays. */
const YOUNG: [lon: number, lat: number, r: number, light: number, reach: number, rays: number][] = [
  [-11.3, -43.3, 3.2, 0.5, 62, 13], [-20, 9.7, 3.4, 0.42, 17, 17], [-38, 8.1, 2, 0.42, 11, 11], [-47.5, 23.7, 1.9, 0.75, 8, 9], [47, 16.1, 1.7, 0.5, 9, 7], [61, -8.9, 3, 0.22, 10, 9], [54.2, -32.5, 2.2, 0.35, 18, 9], [-10, 73.5, 2.4, 0.32, 22, 9], [32, 46.7, 2, 0.22, 9, 7], [16.7, -1, 1, 0.4, 3, 5], [80, 40, 3, 0.25, 14, 7],
];

const rad = Math.PI / 180;
const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Smooth noise over the plane, -1..1, the same on every visit. */
function noise(x: number, y: number, seed: number): number {
  const at = (i: number, j: number): number => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };
  const i = Math.floor(x); const j = Math.floor(y); const u = step(0, 1, x - i); const v = step(0, 1, y - j);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
const rough = (x: number, y: number, seed: number, octaves: number): number => { let sum = 0; for (let o = 0, k = 1; o < octaves; o++, k /= 2) sum += noise(x / k, y / k, seed + o) * k; return sum / 1.8; };

/** The near side of the moon as it hangs in the south: red its light grey and dark grey, green and blue the slope of the ground there, for the shadows along the edge of the night. */
export function moonFace(size = 384): Uint8Array<ArrayBuffer> {
  const n = size; const light = new Float32Array(n * n); const height = new Float32Array(n * n);
  const spot = (lon: number, lat: number): [number, number, number] => [Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad), Math.cos(lat * rad) * Math.cos(lon * rad)];
  const young = YOUNG.map(([lon, lat, r, bright, reach, rays]) => ({ at: spot(lon, lat), east: [Math.cos(lon * rad), 0, -Math.sin(lon * rad)], r: r * rad, bright, reach: reach * rad, rays }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // A little past the rim, so that nothing dark is mixed in there.
    let x = (i + 0.5) / n * 2 - 1; let y = (j + 0.5) / n * 2 - 1; const far = Math.hypot(x, y) * 1.02; if (far > 0.999) { x *= 0.999 / far; y *= 0.999 / far; } else { x *= 1.02; y *= 1.02; }
    const z = Math.sqrt(Math.max(1e-4, 1 - x * x - y * y));
    const lat = Math.asin(y) / rad; const lon = Math.atan2(x, z) / rad;
    // Seas have ragged shores and run into each other.
    const wobble = rough(lon / 10, lat / 10, 3, 5); let sum = 0; let deep = 0;
    for (const [a, b, wide, high, dark] of SEAS) {
      const squeeze = Math.cos(lat * rad) / Math.cos(b * rad); const d2 = (((lon - a) * squeeze) / wide) ** 2 + ((lat - b) / high) ** 2;
      // Two that lie close flow together.
      if (d2 < 5) { const w = Math.exp(-1.15 * d2); sum += w; deep += w * dark; }
    }
    const sea = sum > 0.02 ? step(0.15, 0.42, sum + wobble * 0.20) * Math.min(1.05, deep / sum) : 0;
    let g = 0.70 + 0.11 * rough(lon / 6, lat / 6, 11, 5) + 0.05 * step(-10, -50, lat);
    g += (0.35 + 0.13 * rough(lon / 13, lat / 13, 23, 4) - g) * Math.min(1, sea);
    for (const c of young) {
      const cos = x * c.at[0] + y * c.at[1] + z * c.at[2]; const d = Math.acos(Math.min(1, Math.max(-1, cos)));
      if (d > c.reach) continue;
      const e = x * c.east[0] + z * c.east[2]; const up = (y - c.at[1] * cos) / Math.max(1e-3, Math.cos(Math.asin(c.at[1])));
      const a = Math.atan2(up, e); const streak = Math.max(0, Math.sin(a * c.rays / 2 + 2.4 * noise(a * 2.1, c.r * 90, 7))) ** 5 * (0.55 + 0.45 * noise(a * 5, d * 9, 5));
      const fade = (1 - d / c.reach) ** 1.6;
      g += c.bright * (Math.exp(-((d / c.r) ** 2)) * 0.75 + 0.55 * Math.exp(-d / (c.r * 1.7)) + 0.42 * streak * fade * step(c.r * 0.6, c.r * 2, d));
    }
    light[j * n + i] = g; height[j * n + i] = 0.006 * rough(lon / 4, lat / 4, 41, 4) * (1 - 0.8 * Math.min(1, sea));
  }
  // Craters without number, small ones most of all; the seas have drowned theirs.
  let s = 77; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 900; k++) {
    const r = 0.007 + 0.042 * rnd() ** 5; const a = rnd() * 6.283; const q = Math.sqrt(rnd()) * 0.985; const cx = Math.cos(a) * q; const cy = Math.sin(a) * q; const cz = Math.sqrt(1 - q * q);
    const ci = (cx / 1.02 + 1) / 2 * n; const cj = (cy / 1.02 + 1) / 2 * n; const reach = Math.ceil(r * 1.6 * n / 2);
    if (light[Math.min(n - 1, Math.floor(cj)) * n + Math.min(n - 1, Math.floor(ci))] < 0.60 && r > 0.011) continue;
    for (let j = Math.max(0, Math.floor(cj) - reach); j <= Math.min(n - 1, cj + reach); j++) for (let i = Math.max(0, Math.floor(ci) - reach); i <= Math.min(n - 1, ci + reach); i++) {
      // Round on the ball, so narrow near the rim.
      const dx = (i - ci) / n * 2; const dy = (j - cj) / n * 2; const radial = (dx * cx + dy * cy) / Math.max(q, 1e-3); const across = Math.sqrt(Math.max(0, dx * dx + dy * dy - radial * radial));
      const d = Math.hypot(radial / Math.max(cz, 0.12), across) / r; if (d > 1.6) continue;
      height[j * n + i] += r * 0.15 * (d < 1 ? d * d - 0.75 : 0.25 * Math.exp(-(d - 1) * 5)); light[j * n + i] += 0.07 * Math.exp(-(((d - 1) / 0.25) ** 2)) - 0.03 * (d < 0.8 ? 1 : 0);
    }
  }
  const out = new Uint8Array(n * n * 4); const h = (i: number, j: number): number => height[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  const byte = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.set([byte(light[j * n + i] / 1.4), byte(0.5 + (h(i + 1, j) - h(i - 1, j)) * n / 8), byte(0.5 + (h(i, j + 1) - h(i, j - 1)) * n / 8), 255], (j * n + i) * 4);
  return out;
}

/** How big it is drawn, as half its width in radians. People remember it far bigger than its quarter of a degree. */
export const MOON_SIZE = 0.0165;
/** The picture round it, in moon radii: its glow in the air. */
const AROUND = 26;

/** Paints the moon's face when it first rises: a quarter of a second nobody needs to wait for by day. */
export function faceMoon(moon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>): void {
  const { face } = moon.material.uniforms; if (face.value) return;
  const size = 384; const t = new THREE.DataTexture(moonFace(size), size, size);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; face.value = t;
}

/** The moon in front of the painted night sky, two days before full. It only adds light: its dark edge is as blue as the sky before it. */
export function buildMoon(toMoon: { value: THREE.Vector3 }, sky: { value: THREE.Texture | null }, glow: { value: number }, noise: THREE.Texture, clock: { value: number }): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { toMoon, sky, glow, noise: { value: noise }, face: { value: null }, clock },
    vertexShader: /* glsl */`
      uniform vec3 toMoon; varying vec2 vAt; varying vec3 vWay;
      void main() {
        vAt = position.xy * ${AROUND.toFixed(1)};
        vec3 right = normalize(cross(toMoon, vec3(0.0, 1.0, 0.0))); vec3 up = cross(right, toMoon);
        vWay = toMoon + (right * position.x + up * position.y) * ${(MOON_SIZE * AROUND).toFixed(4)};
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * vWay, 1.0)).xyww;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D noise; uniform sampler2D face; uniform sampler2D sky; uniform float glow; uniform float clock; varying vec2 vAt; varying vec3 vWay;
      vec3 shown(vec3 c) {
        #ifdef TONE_MAPPING
          c = toneMapping(c);
        #endif
        return linearToOutputTexel(vec4(c, 1.0)).rgb;
      }
      void main() {
        float r = length(vAt); float edge = max(fwidth(r), 1e-4); vec2 at = vAt / 1.02 * 0.5 + 0.5; vec4 ground = texture2D(face, at);
        // Thin cloud drifts by, brightest right before the moon.
        vec2 drift = vec2(clock * 0.0011, clock * 0.0002);
        float veil = texture2D(noise, vAt * vec2(0.010, 0.022) + drift).b * 0.65 + texture2D(noise, vAt * vec2(0.031, 0.058) + drift * 2.3 + 0.37).b * 0.35;
        veil = smoothstep(0.44, 0.72, veil);
        float disc = 1.0 - smoothstep(1.0 - edge, 1.0 + edge * 0.5, r);
        vec3 light = vec3(0.0);
        if (disc > 0.0) {
          vec3 n = vec3(vAt, sqrt(max(0.0, 1.0 - min(1.0, r * r)))); vec2 slope = (ground.gb - 0.5) * 4.0;
          vec3 to = normalize(vec3(0.40, 0.11, 0.91)); float even = dot(n, to); float lit = dot(normalize(n - vec3(slope, 0.0) * 0.9), to);
          // Moon dust throws light back the way it came: hardly darker towards the rim, then quickly dark along the edge of the night.
          lit = smoothstep(-0.02, 0.34, lit) * (0.80 + 0.20 * sqrt(max(even, 0.0)));
          float grey = ground.r * 1.4; grey = pow(grey, 1.7);
          light = vec3(1.0, 0.955, 0.875) * (grey * lit * 1.75 + 0.010) * disc * (1.0 - 0.38 * veil);
        }
        // Its glow in clear air falls off fast; a wide ring stands in the veil, brownish at its rim.
        float out_ = max(r - 1.0, 0.0); float end = 1.0 - smoothstep(0.45, 1.0, r / ${AROUND.toFixed(1)});
        float near = 0.085 / (1.0 + out_ * out_ * 2.2) + 0.030 / (1.0 + out_ * 0.55);
        float ring = veil * (0.13 / (1.0 + out_ * out_ * 0.16));
        light += (vec3(0.74, 0.86, 1.0) * near + mix(vec3(0.95, 0.96, 1.0), vec3(1.0, 0.80, 0.62), smoothstep(1.5, 6.0, out_) * 0.5) * ring) * end * end * (1.0 - 0.75 * disc);
        // As bright on the picture on every night, however wide the eyes are open.
        #ifdef TONE_MAPPING
          light /= max(exposureHere(), 1e-3);
        #else
          light *= 0.2;
        #endif
        // What it adds to the sky there, reckoned as light and not as paint.
        vec3 d = normalize(vWay); vec3 behind = textureLod(sky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5), 0.0).rgb * glow;
        gl_FragColor = vec4(max(vec3(0.0), shown(behind + light) - shown(behind)), 1.0);
      }`,
  }));
  moon.frustumCulled = false;
  moon.renderOrder = -1;
  return moon;
}
