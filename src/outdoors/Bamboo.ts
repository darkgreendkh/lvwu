import * as THREE from 'three';
import { CULMS, bamboo } from '../layout/bamboo';
import { random } from '../layout/trees';
import type { Quality } from '../settings';
import { bindSeason } from '../weather/season';
import { SETTLE_GLSL, SNOW_COLOR } from '../weather/snow';
import { GROUND_LIGHT_GLSL, bindGround, softGloss, wedgeSees, withFarSun, type OutdoorUniforms, type Wedge } from './shared';
import { send } from './undergrowth';

/** Within this distance (metres) every leaf is there; beyond it a third of them, each as much larger. In between they change over little by little. */
const FULL = 7; const FEW = 14; const SHARE = 0.34; const LARGER = 1.62;
/** Shadows are drawn this far: the edge of the live shadow box. */
const CASTS = 30;
const DARK = 'vec3(0.030, 0.066, 0.018)'; const PALE = 'vec3(0.092, 0.142, 0.030)';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** One culm as blender/grove.py bends it, with sprays of narrow leaves. `few`: for afar. Every corner knows the place it hangs on (`anchor`) and lies `position` from there, so that leaves can grow and shrink. */
function culm(k: number, few: boolean): THREE.InstancedBufferGeometry {
  const r = random(200 + k); const between = (a: number, b: number): number => a + (b - a) * r(); const H = 7.4 + 0.32 * k; const way = r() * 6.2832; const bend = between(0.5, 1.5); const o = V(Math.cos(way), 0, Math.sin(way));
  const at = (h: number): THREE.Vector3 => o.clone().multiplyScalar(bend * (h / H) ** 2.6).add(V(0, h - 0.25 * bend * (h / H) ** 4, 0));
  const position: number[] = []; const anchor: number[] = []; const normal: number[] = []; const own: number[] = []; const index: number[] = [];
  const put = (off: THREE.Vector3, hang: THREE.Vector3, n: THREE.Vector3, rank: number, leaf: number, tone: number, high: number): number => { position.push(off.x, off.y, off.z); anchor.push(hang.x, hang.y, hang.z); normal.push(n.x, n.y, n.z); own.push(rank, leaf, tone, high); return position.length / 3 - 1; };
  const rings = few ? 7 : 19; const sides = few ? 3 : 7; const thick = (h: number): number => 0.034 * (1 - (h / H) ** 1.5 * 0.88);
  let last: number[] = [];
  for (let i = 0; i < rings; i++) {
    const h = H * i / (rings - 1); const p = at(h); const now = Array.from({ length: sides }, (_, s) => { const a = s / sides * 6.2832; const n = V(Math.cos(a), 0, Math.sin(a)); return put(n.clone().multiplyScalar(thick(h)), p, n, 0, 0, 0.5, h / H); });
    if (i) for (let s = 0; s < sides; s++) { const t = (s + 1) % sides; index.push(last[s], now[s], now[t], last[s], now[t], last[t]); }
    last = now;
  }
  // Twigs leave the culm at its nodes and hang in tufts of leaves.
  const tufts = 104;
  for (let i = 0; i < tufts; i++) {
    const rank = (i * 0.61803) % 1; const t = 0.34 + 0.66 * ((i + r()) / tufts); const a = i * 2.39996 + between(-0.3, 0.3); const reach = between(0.25, 1.15) * (1.2 - 0.62 * t); const root = at(H * t); const out = V(Math.cos(a), 0, Math.sin(a));
    const end = root.clone().addScaledVector(out, reach).add(V(0, between(0.05, 0.30) - 0.20 * reach, 0)); const tone = r(); const big = few ? 1 : between(0.85, 1.2);
    if (!few) { const side = V(-out.z, 0, out.x).multiplyScalar(0.0035); const [p, q, s] = [put(side, root, V(0, 1, 0), 0, 0.5, tone, t), put(side.clone().negate(), root, V(0, 1, 0), 0, 0.5, tone, t), put(V(0, 0, 0), end, V(0, 1, 0), 0, 0.5, tone, t)]; index.push(p, q, s); }
    const seven = 8;
    for (let j = 0; j < seven; j++) {
      // Two thirds of them go with distance, spread over all the tufts.
      const mine = (rank + j * 0.37) % 1; const along = between(0.25, 1.05); const hang = root.clone().lerp(end, along).add(V(between(-0.10, 0.10), between(-0.06, 0.06), between(-0.10, 0.10))); const b = a + between(-1.5, 1.5); const d = V(Math.cos(b), between(-1.0, 0.05), Math.sin(b)).normalize(); const side = d.clone().cross(V(between(-0.4, 0.4), 1, between(-0.4, 0.4))).normalize(); const long = between(0.13, 0.215) * big; const wide = long * 0.095;
      if (few && mine > SHARE) continue;
      const face = side.clone().cross(d).normalize(); if (face.y < 0) face.negate(); const n = face.multiplyScalar(0.55).addScaledVector(out, 0.40).add(V(0, 0.42, 0)).normalize(); const c = tone * 0.6 + r() * 0.4; const mid = d.clone().multiplyScalar(long * 0.36).add(V(0, long * 0.02, 0)); const tip = d.clone().multiplyScalar(long).add(V(0, -long * 0.16, 0));
      const [p, q, s, e] = [put(V(0, 0, 0), hang, n, mine, 1, c, t), put(mid.clone().addScaledVector(side, wide), hang, n, mine, 1, c, t), put(tip, hang, n, mine, 1, c, t), put(mid.clone().addScaledVector(side, -wide), hang, n, mine, 1, c, t)]; index.push(p, q, s, p, s, e);
    }
  }
  const g = new THREE.InstancedBufferGeometry(); for (const [name, list, n] of [['position', position, 3], ['anchor', anchor, 3], ['normal', normal, 3], ['own', own, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  g.setIndex(index); return g;
}

/** Where every corner is: leaves thinned with distance, the culm swaying, bowed down by snow. */
const GROWS = /* glsl */`
attribute vec3 anchor; attribute vec4 own; uniform float time; uniform vec3 eye; uniform float snow;
vec3 grown(vec3 off, vec3 stem, float yaw) {
  float far = clamp((length(stem.xz - eye.xz) - ${FULL.toFixed(1)}) / ${(FEW - FULL).toFixed(1)}, 0.0, 1.0);
  float size = own.y > 0.75 ? (own.x > ${SHARE.toFixed(2)} ? 1.0 - smoothstep(own.x - 0.35, own.x + 0.001, far * 1.36 - 0.001) : mix(1.0, ${LARGER.toFixed(2)}, far)) : 1.0;
  vec3 p = anchor + off * size; float high = own.w * own.w;
  float gust = 0.55 + 0.45 * sin(time * 0.31 + stem.x * 0.09 + stem.z * 0.05); float phase = time * 0.9 + stem.x * 0.8 + stem.z * 0.7;
  p.x += high * gust * (0.16 * sin(phase) + 0.05 * sin(phase * 2.3)); p.z += high * gust * (0.13 * cos(phase * 0.83) + 0.04 * sin(phase * 2.9));
  if (own.y > 0.75) p += off * 0.0 + vec3(0.0, 0.012 * gust * sin(time * 3.7 + anchor.x * 9.0 + anchor.y * 5.0), 0.0);
  float bows = snow * high * (0.7 + 0.5 * fract(stem.x * 7.3)); p.x += bows * 1.1; p.y -= bows * own.w * 0.75;
  return p;
}`;

function look(u: OutdoorUniforms): { shown: THREE.MeshStandardMaterial; shade: THREE.MeshDepthMaterial } {
  const shown = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  const place = '#include <begin_vertex>\n vec3 stem = instanceMatrix[3].xyz; transformed = grown(position, stem, 0.0);';
  shown.onBeforeCompile = (s) => {
    s.uniforms.time = u.time; s.uniforms.eye = u.eye; bindSeason(s); bindGround(s, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GROWS}\nvarying vec3 vAt; varying vec4 vOwn; varying vec3 vWay; varying float vCulm;`)
      .replace('#include <begin_vertex>', `${place}\nvAt = (instanceMatrix * vec4(transformed, 1.0)).xyz; vOwn = own; vWay = normalize(mat3(instanceMatrix) * normal); vCulm = fract(stem.x * 3.7 + stem.z * 5.1);`);
    s.fragmentShader = softGloss(s.fragmentShader).replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec4 vOwn; varying vec3 vWay; varying float vCulm; uniform float spring, autumn;\n${SETTLE_GLSL}\n${GROUND_LIGHT_GLSL}
      // Up in the crowns the sun is not kept off as on the ground beneath.
      float crownSun(vec3 p, float live, float blur) { return mix(farSun(p, live, blur), 0.70, smoothstep(16.0, 22.0, length(p.xz - shadowCentre.xz)) * smoothstep(0.35, 0.95, vOwn.w)); }`)
      .replace('#include <map_fragment>', `
        float leaf = step(0.75, vOwn.y); float metres = vOwn.w * 8.0;
        // The culms: fresh green, older ones yellower; a pale ring of bloom under each node, a dark line on it.
        float node = fract(metres / (0.20 + 0.16 * smoothstep(0.0, 2.6, metres))); float wide = max(fwidth(metres) * 4.0, 0.0001);
        vec3 wood = mix(vec3(0.075, 0.135, 0.038), vec3(0.205, 0.190, 0.058), smoothstep(0.45, 1.0, vCulm)) * (0.86 + 0.28 * fract(vCulm * 17.3));
        wood = mix(wood, vec3(0.30, 0.34, 0.24), 0.55 * smoothstep(0.80, 0.93, node) * (1.0 - smoothstep(0.96, 0.98, node)) * (1.0 - smoothstep(0.3, 1.2, wide)));
        wood *= 1.0 - 0.55 * smoothstep(0.965, 0.98, node) * (1.0 - smoothstep(0.3, 1.2, wide));
        vec3 blade = mix(${DARK}, ${PALE}, vOwn.z) * mix(1.0, 1.18, spring); blade = mix(blade, vec3(0.20, 0.165, 0.042), step(0.93 - 0.05 * autumn, vOwn.z) * 0.8);
        diffuseColor.rgb = mix(wood, blade * mix(0.62, 1.12, smoothstep(0.35, 1.0, vOwn.w)), leaf) * mix(1.0, 0.70, wet);
        float lumps = fract(sin(dot(floor(vAt * 19.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW_COLOR}, settle(vWay.y + 0.12 * leaf, 0.25 + 0.55 * lumps) * mix(0.35, 0.92, leaf));`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.42, 0.68, leaf) * mix(1.0, 0.8, wet);')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
          float leafy = step(0.75, vOwn.y); float dotNL = mix(saturate(dot(geometryNormal, directLight.direction)), saturate(dot(geometryNormal, directLight.direction) * 0.8 + 0.2) * 0.62, leafy);
          // Thousands of thin blades: seen together they glint, they do not turn white.
          reflectedLight.directSpecular *= mix(1.0, 0.12, leafy);
          float through = leafy * (pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.55 + saturate(-dot(geometryNormal, directLight.direction)) * 0.22);
          reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution * mix(vec3(1.35, 1.5, 0.6), vec3(1.0), snow));`))
      .replace('#include <lights_fragment_begin>', withFarSun('vAt', 3).replace('farSun(', 'crownSun('))
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', `
          // Under the crowns it is as dark as on the ground there, on top as light as the sky.
          iblIrradiance += mix(bakedSky(vAt) * (0.85 + 0.3 * vWay.y), getIBLIrradiance(geometryNormal) * 0.80, smoothstep(0.30, 1.0, vOwn.w) * 0.9);`)
        .replace('radiance += iblRadiance;', 'radiance += iblRadiance * mix(0.22, 0.6, vOwn.w) * (1.0 + wet) * mix(1.0, 0.45, leaf);'));
  };
  shown.customProgramCacheKey = () => 'bamboo';
  const shade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  shade.onBeforeCompile = (s) => { s.uniforms.time = { value: 0 }; s.uniforms.eye = u.eye; bindSeason(s); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GROWS}`).replace('#include <begin_vertex>', place); };
  shade.customProgramCacheKey = () => 'bamboo-shade';
  return { shown, shade };
}

/** The grove behind the gate. */
export class Bamboo {
  readonly group = new THREE.Group();
  private readonly kinds: { all: { x: number; z: number; place: Float32Array }[]; near: THREE.InstancedMesh; far: THREE.InstancedMesh; caster: THREE.InstancedMesh }[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private full = FEW;

  constructor(u: OutdoorUniforms) {
    const { shown, shade } = look(u); const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); this.group.name = 'bamboo';
    for (let k = 0; k < CULMS; k++) {
      const all = bamboo().filter((c) => c.kind === k).map((c) => ({ x: c.x, z: c.z, place: new Float32Array(m.compose(V(c.x, c.y, c.z), q.setFromEuler(e.set(c.lean[0], c.yaw, c.lean[1], 'XZY')), V(c.wide, c.tall, c.wide)).elements) }));
      const few = culm(k, true); const make = (g: THREE.BufferGeometry): THREE.InstancedMesh => { const mesh = new THREE.InstancedMesh(g, shown, all.length); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.count = 0; this.group.add(mesh); return mesh; };
      const near = make(culm(k, false)); const far = make(few); const caster = make(few);
      caster.castShadow = true; caster.customDepthMaterial = shade; caster.visible = false; caster.userData.shadows = 0;
      caster.onBeforeShadow = () => { caster.count = caster.userData.shadows as number; }; caster.onAfterShadow = () => { caster.count = 0; };
      this.kinds.push({ all, near, far, caster });
    }
  }

  set quality(q: Quality) { this.full = q === 'high' ? FEW : FULL; this.last.set(1e9, 0, 0); }
  /** As `Forest.shading`. */
  set shading(on: boolean) { for (const { caster } of this.kinds) caster.visible = on && (caster.userData.shadows as number) > 0; }

  /** True when other culms throw shadows than before. */
  update(eye: THREE.Vector3, wedge: Wedge, turned: boolean): boolean {
    const moved = this.last.distanceToSquared(eye) >= 0.25; if (!moved && !turned) return false;
    if (moved) this.last.copy(eye);
    for (const { all, near, far, caster } of this.kinds) {
      const n = [0, 0, 0]; const put = (mesh: THREE.InstancedMesh, k: number, place: Float32Array): void => { (mesh.instanceMatrix.array as Float32Array).set(place, n[k]++ * 16); };
      for (const { x, z, place } of all) {
        const d = Math.hypot(x - eye.x, z - eye.z); if (moved && d < CASTS) put(caster, 2, place);
        if (d > 3 && !wedgeSees(wedge, x, z, 2)) continue;
        if (d < this.full) put(near, 0, place); else put(far, 1, place);
      }
      [near, far].forEach((mesh, k) => { mesh.count = n[k]; mesh.visible = n[k] > 0; send(mesh, n[k]); });
      if (moved) { caster.count = 0; caster.userData.shadows = n[2]; send(caster, n[2]); }
    }
    return moved;
  }
}
