import * as THREE from 'three';
import { afloat, belowCreeper, fallenLeaves, fallenPetals, ginkgoFall, leavesOnBoards, letsGo, type Fallen } from '../layout/litter';
import { HILL } from '../layout/hill';
import type { Surfaces } from '../render/surfaces';
import type { SceneSpec } from '../scenes';
import { isOpen } from '../weather/shelter';
import { WEATHER } from '../weather/state';
import { NEAR_LAMPS, NEAR_LAMPS_GLSL } from '../render/warmth';
import { leafy, type OutdoorUniforms } from './shared';

type Pictures = Record<'cardsColor' | 'cardsNormal', THREE.Texture>;

/** Side of a quarter of the tile, metres: `loose` in blender/plants.py. */
const SIZE = 0.1;
/** Where that tile lies in the sheet, from the top left: the last one. */
const TILE = 0.75;
/** Leaves of the ginkgo by the temple: as bright as they are, but gold. */
const GOLD = (c: string): string => `vec3(1.10, 0.74, 0.08) * (0.45 + 2.6 * dot(${c}, vec3(0.3, 0.55, 0.15)))`;
const UP = new THREE.Vector3(0, 1, 0);

/** One quarter of the tile lying on the ground; leaves curl up a little along their middle. */
function sheet(kind: number, curl: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, curl ? 2 : 1, curl ? 2 : 1).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute; const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i); const v = uv.getY(i);
    p.setY(i, curl * SIZE * (Math.abs(u - 0.5) * 0.36 + (v - 0.5) ** 2 * 0.5));
    uv.setXY(i, TILE + (0.01 + 0.98 * u + (kind % 2)) / 8, TILE + (0.01 + 0.98 * (1 - v) + (kind < 2 ? 1 : 0)) / 8);
  }
  // Sway, chance, depth in the crown: lying still, in the open.
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [0, 0.5, 1]).flat(), 3));
  return g;
}

/** Fallen leaves in autumn, petals in spring: what lies on grass, boards and water, and the few still in the air. */
export class Litter {
  readonly group = new THREE.Group();
  /** Leaves and petals on their way down; left out of mirrors. */
  readonly falling = new THREE.Group();
  /** Under the ginkgo in the temple: only worth drawing up there. */
  readonly gold = new THREE.Group();
  private readonly made = new Map<string, { lying: THREE.Group; falling: THREE.Mesh }>();
  private readonly light = { haze: WEATHER.haze, mist: WEATHER.mist, nearLamps: NEAR_LAMPS };

  constructor(private tex: Pictures, private readonly surfaces: Surfaces, private readonly u: OutdoorUniforms, private readonly toSun: THREE.Vector3, private readonly sun: THREE.Color) {
    this.group.add(this.falling);
  }

  /** Lays out what belongs to the season; made at its first visit. */
  lie(plants: SceneSpec['plants'], tex: Pictures): void {
    this.tex = tex;
    for (const { lying, falling } of this.made.values()) lying.visible = falling.visible = false;
    if (plants !== 'autumn' && plants !== 'spring') return;
    let now = this.made.get(plants);
    if (!now) {
      const petals = plants === 'spring'; const own = petals ? null : belowCreeper();
      const lying = new THREE.Group();
      const ground = own ? [...fallenLeaves(), ...own.ground] : fallenPetals();
      const boards = [...afloat(petals), ...(own ? [...leavesOnBoards((p) => isOpen(WEATHER.shelterMap.value, p)), ...own.boards] : [])];
      // On the ground they stand in its baked light; boards and water lie open to the sky.
      lying.add(...this.lay(ground, petals, true), ...this.lay(boards, petals, false));
      if (!petals) { this.gold.add(...this.lay(ginkgoFall(), false, false, true)); lying.add(this.gold); }
      now = { lying, falling: this.drop(petals) };
      this.group.add(lying);
      this.falling.add(now.falling);
      this.made.set(plants, now);
    }
    now.lying.visible = now.falling.visible = true;
    ((now.falling.material as THREE.ShaderMaterial).uniforms.map as THREE.IUniform).value = tex.cardsColor;
  }

  private lay(spots: Fallen[], petals: boolean, low: boolean, gold = false): THREE.InstancedMesh[] {
    const m = leafy(this.u, { to: petals ? 30 : 42, fade: 14, part: 'leaf', low, plain: true, loose: true }, this.tex, this.surfaces);
    // Of a ginkgo they are all gold.
    if (gold) { const { onBeforeCompile } = m; const key = m.customProgramCacheKey.call(m); m.onBeforeCompile = (s, r) => { onBeforeCompile.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', `diffuseColor.rgb = ${GOLD('diffuseColor.rgb')};\n#include <normal_fragment_begin>`); }; m.customProgramCacheKey = () => `${key}-gold`; }
    const q = new THREE.Quaternion(); const lean = new THREE.Quaternion(); const matrix = new THREE.Matrix4(); const axis = new THREE.Vector3();
    return [0, 1, 2, 3].flatMap((kind) => {
      const mine = spots.filter((s) => s.kind === kind);
      if (!mine.length) return [];
      const mesh = new THREE.InstancedMesh(sheet(kind, petals ? 0 : 1), m, mine.length);
      mine.forEach((s, i) => {
        q.setFromAxisAngle(UP, s.yaw).premultiply(lean.setFromAxisAngle(axis.set(Math.cos(s.yaw * 7), 0, Math.sin(s.yaw * 7)), s.tilt));
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3().setScalar(s.scale)));
      });
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      return [mesh];
    });
  }

  /** Each one lets go now and then, tumbles down with the wind, rests a moment and is gone. */
  private drop(petals: boolean): THREE.Mesh {
    const all = letsGo(petals);
    const g = new THREE.InstancedBufferGeometry();
    const flat = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('position', flat.attributes.position); g.setAttribute('uv', flat.attributes.uv); g.setIndex(flat.index);
    g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((f) => [f.x, f.from, f.z, f.to])), 4));
    g.instanceCount = all.length;
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...this.light, clock: WEATHER.clock, map: { value: this.tex.cardsColor }, toSun: { value: this.toSun }, sun: { value: this.sun } },
      vertexShader: /* glsl */`
        attribute vec4 way; uniform float clock; varying vec2 vAt; varying vec3 vNormalW; varying float vFar; varying vec3 vLamps; varying float vGold;
        ${NEAR_LAMPS_GLSL}
        void main() {
          float a = fract(sin(way.x * 91.3 + way.z * 47.7) * 4375.5); float b = fract(a * 57.31); float c = fract(a * 173.7);
          vGold = step(distance(way.xz, vec2(${HILL.temple.ginkgo[0].toFixed(2)}, ${HILL.temple.ginkgo[1].toFixed(2)})), 4.0);
          float speed = ${petals ? '0.42 + 0.25 * b' : '0.62 + 0.45 * b'};
          float falls = (way.y - way.w) / speed;
          // Mostly it still hangs in the tree.
          float t = mod(clock + a * 500.0, falls * ${petals ? '(2.0 + 4.0 * c)' : '(2.5 + 4.5 * c)'} + 4.0);
          float airborne = min(t, falls);
          vec3 at = vec3(way.x, way.y - speed * airborne, way.z);
          float swing = airborne * (1.3 + 0.9 * b) + a * 40.0;
          at.xz += ${petals ? 'vec2(0.30, 0.17)' : 'vec2(0.16, 0.09)'} * airborne + vec2(sin(swing), cos(swing * 0.8 + c * 6.0)) * (0.10 + 0.22 * c) * min(airborne, 1.0);
          at.y += 0.06 * sin(swing * 2.0) * step(t, falls);
          float land = smoothstep(falls - 0.4, falls, t);
          vec2 turn = mix(vec2(swing * 1.4, airborne * (0.8 + 2.0 * c)), vec2(1.5707963, a * 6.0), land);
          float s1 = sin(turn.x), c1 = cos(turn.x), s2 = sin(turn.y), c2 = cos(turn.y);
          mat3 spin = mat3(c2, 0.0, -s2, s2 * s1, c1, c2 * s1, s2 * c1, -s1, c2 * c1);
          float size = ${petals ? '0.016 + 0.006 * a' : '0.070 + 0.040 * a'};
          vFar = length(cameraPosition - at);
          // One right before the eye would be a big flat blot.
          vec3 p = at + spin * (position * size * smoothstep(0.4, 1.6, vFar));
          vNormalW = spin * vec3(0.0, 0.0, 1.0);
          float quarter = ${petals ? '3.0' : 'floor(b * 4.0)'};
          vAt = (vec2(mod(quarter, 2.0), floor(quarter / 2.0)) + 0.01 + 0.98 * uv) / 8.0 + vec2(${TILE.toFixed(2)}, 0.0);
          vLamps = lampsNear(at) * 0.318;
          bool gone = t > falls + 3.0 || vFar > 60.0;
          gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform vec3 haze, sun, toSun; uniform float mist; varying vec2 vAt; varying vec3 vNormalW; varying float vFar; varying vec3 vLamps; varying float vGold;
        void main() {
          vec4 c = texture2D(map, vAt);
          if (c.a < 0.4) discard;
          if (vGold > 0.5) c.rgb = ${GOLD('c.rgb')};
          // Lit from either side, half of the time in the shade of its tree.
          vec3 light = haze * 1.15 + sun * 0.318 * (0.12 + 0.5 * abs(dot(normalize(vNormalW), toSun))) + vLamps;
          gl_FragColor = vec4(mix(haze, c.rgb * light, exp(-mist * vFar)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }
}
