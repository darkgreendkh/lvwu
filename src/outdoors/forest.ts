import * as THREE from 'three';
import { GROUNDS, groundHeight } from '../layout/grounds';
import { rectAway } from '../layout/hill';
import { blossoming, chance, clearOfTemple, speciesAt, treeSpots, type Species } from '../layout/trees';
import type { Surfaces } from '../render/surfaces';
import { SEASON, THROUGH_GLSL, TREE_TONE_GLSL, bindSeason } from '../weather/season';
import { TWIG_GLSL } from '../weather/snow';
import { WEATHER } from '../weather/state';
import { placesOf, send } from './undergrowth';
import { ridgeHeight } from './terrain';
import { WET_LEAVES, DITHER, SHARE, leafy, softGloss, wedgeSees, type OutdoorUniforms, type Wedge, thinned } from './shared';

/** Species in the order of the picture sheet's rows, with the height of their models (blender/plants.py). */
const HEIGHT: Record<Species, number> = { oak: 10, beech: 11, birch: 11, spruce: 12, pine: 13 };
const SPECIES = Object.keys(HEIGHT) as Species[];
/** Full trees up to here, light ones up to the second distance, flat pictures beyond (metres), and how long a change takes (seconds). */
const NEAR = 15; const MID = 42; const CHANGE = 0.6;
/** In the temple the walls hide the trunks and most of the crowns stand over roofs: there both are this much shorter; a little so on the stairs, where all of the slope is in sight. */
const WALLED = 0.70; const CLIMBING = 0.88;
/** Trees this near throw live shadows (the shadow box reaches 26 m; long shadows come in from outside it, and the lower the sun the longer they are). */
export const castsWithin = (sunElevationDeg: number): number => Math.round(16 + 14 / Math.tan(THREE.MathUtils.degToRad(sunElevationDeg)));
/** Whether the shade of a tree this far east and south falls near by. Close ones always count; farther ones only when they stand between here and the sun. */
export function shadeReaches(x: number, z: number, casts: number, sun: { x: number; y: number }): boolean {
  const d = Math.hypot(x, z); if (d >= casts) return false;
  return d < NEARBY || (x * sun.x + z * sun.y > 0 && Math.abs(x * sun.y - z * sun.x) < NEARBY);
}
/** Half the shadow box (26 m) and a crown's width. */
const NEARBY = 31;
/** The flat pictures show a square this wide whose bottom edge is 0.15 m below ground (blender/plants.py). */
const PICTURE = 14.6; const PICTURE_LOW = -0.15;
/** The empty top of each picture is cut off, or the trunks of the row above would show as specks in the sky. */
const CROP = 0.93;
/** The first ridge wears single trees up to here, a little past its crest (metres from the middle of the grounds). */
const RIDGE_WOODS = 455;

interface Tree { x: number; y: number; z: number; scale: number; yaw: number; kind: number; tint: number; index: number;
  /** 1: a wild cherry, white in spring. */
  bloom: 0 | 1;
  /** How far the tree has turned into its full model, and into a flat picture; 0..1. */
  full: number; flat: number;
}

export function woods(): Tree[] {
  const out: Tree[] = [];
  const add = (x: number, z: number, height: number, species: Species, variant: number, bloom: 0 | 1 = 0, y = groundHeight(x, z)): void => {
    out.push({ x, z, bloom, index: out.length, full: 0, flat: 1, y, scale: height / HEIGHT[species], yaw: x * 13.7, kind: SPECIES.indexOf(species) * 3 + variant, tint: 0.5 + 0.5 * Math.sin(x * 5.1 + z * 3.3) });
  };
  const spots = treeSpots(); const cherries = blossoming(spots);
  for (const t of spots) add(t.x, t.z, t.height, t.species, t.variant, cherries.has(t) ? 1 : 0);
  // The hills beyond: only ever seen as pictures.
  const [cx, cz] = GROUNDS.play.center;
  const step = 5.2;
  for (let i = -56; i <= 56; i++) for (let j = -56; j <= 56; j++) {
    const n = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1; const m = Math.abs(Math.sin(i * 269.5 + j * 183.3) * 43758.5453) % 1;
    const x = cx + (i + n * 0.95) * step; const z = cz + (j + m * 0.95) * step;
    const r = Math.hypot(x - cx, z - cz);
    if (r < 118 || r > 285 || !clearOfTemple(x, z)) continue;
    // Conifers take over in stands and toward the tops; the odd giant breaks the skyline.
    const stand = 0.5 + 0.5 * Math.sin(x * 0.041 + 2) * Math.cos(z * 0.037 + 1);
    const { species, variant } = speciesAt(x, z, (m * 5.3) % 1 < 0.2 + 0.45 * stand + 0.25 * ((r - 118) / 167));
    const luck = (n * 7.7) % 1;
    add(x, z, 7.5 + 5.5 * luck + (luck > 0.93 ? 4 : 0) + 2 * stand, species, variant);
    // Young growth under and between them, sunk to its crown, or bare ground shows through the whole slope.
    if ((n * 3.3) % 1 < 0.75) { const [ux, uz] = [x + 2.6, z + 2.4 * (m - 0.5)]; const small = 3.6 + 2.2 * ((m * 9.1) % 1); if (clearOfTemple(ux, uz)) add(ux, uz, small, luck < 0.5 ? 'oak' : 'beech', variant, 0, groundHeight(ux, uz) - 0.2 * small); }
  }
  // The near side of the first ridge, or it looks like modelling clay above the woods. Rows wider apart the farther they are: there they cover each other.
  for (let r = 296; r < RIDGE_WOODS; r += 5.6 + (r - 296) * 0.012) for (let a = 0, n = Math.round(r * 2 * Math.PI / 6.6); a < n; a++) {
    const p = chance(r, a, 5); const q = chance(r, a, 6);
    const angle = ((a + 0.9 * p) / n) * Math.PI * 2; const far = r + 5.5 * (q - 0.5);
    const dx = Math.cos(angle) * far; const dz = Math.sin(angle) * far; const x = cx + dx; const z = cz + dz;
    const stand = 0.5 + 0.5 * Math.sin(x * 0.031 + 2) * Math.cos(z * 0.027 + 1);
    const { species, variant } = speciesAt(x, z, chance(r, a, 7) < 0.3 + 0.5 * stand);
    const y = Math.max(ridgeHeight(dx, dz), far < 330 ? groundHeight(x, z) : 0);
    add(x, z, 8 + 5 * p + (q > 0.95 ? 3 : 0) + 2 * stand, species, variant, 0, y - 0.8);
  }
  return out;
}

function bareShade(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    bindSeason(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color; uniform float bare;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nif (${thinned(1)}) transformed = vec3(0.0, -5.0, 0.0);`);
  };
  m.customProgramCacheKey = () => 'bare-shade';
  return m;
}

export class Forest {
  readonly group = new THREE.Group();
  /** How far off a tree still throws a live shadow, metres. */
  casts = castsWithin(35);
  /** Which way the sun stands on the ground plan: east and south, of length 1. */
  readonly sun = new THREE.Vector2(0, 1);
  /** Shadows of thinner crowns: without the twigs that `leafy` leaves out. */
  private readonly bareShade = bareShade();
  private readonly trees = woods();
  private readonly levels: { kind: number; lod: number; meshes: THREE.InstancedMesh[] }[] = [];
  /** Light trees that exist only for the sun: they throw every tree's shadow, seen or not. */
  private readonly casters: { kind: number; meshes: THREE.InstancedMesh[] }[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly far: THREE.InstancedMesh;
  /** The trees that can come close, by kind. */
  private readonly near: Tree[][];
  private readonly places: Float32Array[];
  private changing = true;
  /** Whether the shadow picture is about to be drawn anew. The trees that only throw shadows are left out of every other frame. */
  set shading(on: boolean) { for (const { meshes } of this.casters) for (const m of meshes) m.visible = on && (m.userData.shadows as number) > 0; }

  constructor(plants: THREE.Group, tex: Record<'cardsColor' | 'cardsNormal' | 'farColor' | 'farNormal', THREE.Texture>, surfaces: Surfaces, private readonly u: OutdoorUniforms, noise: THREE.Texture, toSun: THREE.Vector3) {
    const reach = GROUNDS.play.radius + MID + 2;
    // Round the lake, and round the ways and clearings on the hill.
    const close = (t: Tree): boolean => Math.hypot(t.x - GROUNDS.play.center[0], t.z - GROUNDS.play.center[1]) < reach || rectAway(t.x, t.z, -10, -56, 27, 43) < MID + 2;
    this.near = SPECIES.flatMap((_, s) => [0, 1, 2].map((v) => this.trees.filter((t) => t.kind === s * 3 + v && close(t))));
    this.places = this.near.map((trees) => placesOf(trees, (_x, _z, i) => trees[i].y - 0.1));
    const make = (kind: number, lod: number, mats: Record<'bark' | 'leaf', THREE.Material>): THREE.InstancedMesh[] => (['bark', 'leaf'] as const).map((part) => {
      const source = plants.getObjectByName(`${SPECIES[Math.floor(kind / 3)]}-${kind % 3}-${lod}-${part}`) as THREE.Mesh;
      const count = this.near[kind].length;
      // The same vertices, with a share for every instance.
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(source.geometry.attributes)) g.setAttribute(name, a);
      g.setIndex(source.geometry.index);
      g.setAttribute('share', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1));
      g.setAttribute('bloom', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
      const mesh = new THREE.InstancedMesh(g, mats[part], count);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    });
    const mats = { bark: leafy(this.u, { part: 'bark' }, tex, surfaces), leaf: leafy(this.u, { part: 'leaf', blooms: true }, tex, surfaces) };
    for (let kind = 0; kind < SPECIES.length * 3; kind++) {
      for (const lod of [0, 1]) {
        const meshes = make(kind, lod, mats);
        for (const m of meshes) m.receiveShadow = true;
        this.levels.push({ kind, lod, meshes });
      }
      const meshes = make(kind, 1, mats);
      for (const m of meshes) {
        m.castShadow = true;
        // Never drawn into the view itself; but like the others here, or three would change programs for them.
        m.receiveShadow = true;
        m.onBeforeShadow = (_r, _o, _c, _sc, _g, depth) => {
          m.count = m.userData.shadows as number;
          if (depth === this.bareShade) depth.alphaTest = SEASON.bare.value > 0.5 ? 0.3 : 0.38;
        };
        m.onAfterShadow = () => { m.count = 0; };
      }
      this.casters.push({ kind, meshes });
    }
    this.far = this.pictures(tex.farColor, tex.farNormal, noise, toSun);
    this.group.add(this.far);
  }

  private pictures(color: THREE.Texture, normal: THREE.Texture, noise: THREE.Texture, toSun: THREE.Vector3): THREE.InstancedMesh {
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const m = new THREE.MeshStandardMaterial({ map: color, normalMap: normal, roughness: 0.9, alphaTest: 0.35, alphaToCoverage: true, envMapIntensity: 0.16 });
    m.userData.wears = 'far';
    const mesh = new THREE.InstancedMesh(g, m, this.trees.length);
    const tile = new Float32Array(this.trees.length * 4);
    const matrix = new THREE.Matrix4();
    this.trees.forEach((t, i) => {
      matrix.makeScale(t.scale, t.scale, t.scale).setPosition(t.x, t.y - 0.1, t.z);
      mesh.setMatrixAt(i, matrix);
      tile.set([(t.kind % 3) * 2 + (Math.floor(t.yaw * 3.1 + 100) % 2), SPECIES.length - 1 - Math.floor(t.kind / 3), t.tint, 11], i * 4);
    });
    g.setAttribute('tile', new THREE.InstancedBufferAttribute(tile, 4));
    m.onBeforeCompile = (s) => {
      s.uniforms.wet = WEATHER.wet; s.uniforms.patches = { value: noise }; s.uniforms.toSun = { value: toSun };
      bindSeason(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 tile; varying vec3 vAt; varying float vRise; varying float vMirror; varying float vShare; varying vec3 vRight; varying vec3 vToEye; varying float vTint; varying vec3 vTone;\n${TREE_TONE_GLSL}`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n// Every other tree is seen mirrored: twice as many shapes.
          vMirror = fract(tile.z * 7.31) < 0.5 ? -1.0 : 1.0;
          vec2 cell = (vec2(0.5 + (uv.x - 0.5) * vMirror, uv.y * ${CROP}) + tile.xy) / vec2(6.0, ${SPECIES.length}.0);\nvMapUv = cell; vNormalMapUv = cell; vTint = tile.z;`)
        .replace('#include <begin_vertex>', `
          vec3 stem = instanceMatrix[3].xyz;
          vec3 toEye = normalize(vec3(cameraPosition.x - stem.x, 0.0, cameraPosition.z - stem.z));
          vec3 right = vec3(toEye.z, 0.0, -toEye.x);
          vec3 transformed = right * position.x * ${PICTURE.toFixed(1)} + vec3(0.0, ${PICTURE_LOW.toFixed(2)} + position.y * ${(PICTURE * CROP).toFixed(3)}, 0.0);
          vRight = right * vMirror; vToEye = toEye; vRise = position.y; vAt = stem + transformed * instanceMatrix[1][1];
          vShare = tile.w;
          // The upper three rows are broadleaf trees.
          vTone = tile.y > 1.5 ? treeTone(stem.xz) : vec3(1.0);
          if (vShare <= 10.0) transformed *= 0.0;`);
      s.fragmentShader = softGloss(s.fragmentShader).replace('#include <common>', `#include <common>\nvarying float vShare; varying vec3 vRight; varying vec3 vToEye; varying float vTint; varying vec3 vTone; varying vec3 vAt; varying float vRise; uniform float wet, autumn; uniform sampler2D patches; uniform vec3 toSun; float sunHere;\n${DITHER}\n${TWIG_GLSL}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${SHARE}`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb = winterTwig(diffuseColor.rgb, mix(vec3(0.58, 0.72, 0.48), vec3(0.82, 0.83, 0.50), vTint) * vTone, 1.0) * mix(vec3(1.0), ' + WET_LEAVES + `, wet);
          // Between its twigs a crown is dark, and low down, where it stands among others, darker still.
          float open = texture2D(normalMap, vNormalMapUv).b;
          float above = smoothstep(0.08, 0.62, vRise);
          diffuseColor.rgb *= mix(0.55, 1.50, smoothstep(0.05, 0.85, open)) * mix(0.70, 1.0, above);
          // Neighbours stand in each other's sun: tops are lit, the rest in patches that lie along the sun's way.
          vec2 way = vAt.xz - toSun.xz / max(toSun.y, 0.2) * (vRise * 9.0);
          float gaps = texture2D(patches, way / 47.0).b * 0.7 + texture2D(patches, way.yx / 131.0).b * 0.3;
          sunHere = smoothstep(0.16, 0.62, open) * smoothstep(0.34, 0.62, gaps + 0.55 * (vRise - 0.42));`)
        .replace('#include <normal_fragment_maps>', `
          vec3 np = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          np.z = sqrt(max(0.05, 1.0 - dot(np.xy, np.xy)));
          normal = normalize((viewMatrix * vec4(vRight * np.x + vec3(0.0, np.y, 0.0) + vToEye * np.z, 0.0)).xyz);`)
        .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) * 0.9 + 0.1 ) * 0.64 * sunHere;
          float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.16 * sunHere;
          reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution * ${THROUGH_GLSL});`));
    };
    mesh.frustumCulled = false;
    return mesh;
  }

  /** After a change of season: other shadows, other trees as pictures. */
  turn(): void {
    this.changing = true;
    const yes = SEASON.bare.value > 0;
    for (const { meshes: [, leaf] } of this.casters) leaf.customDepthMaterial = yes ? this.bareShade : undefined;
  }

  /** Moves every tree toward the detail its distance asks for. True while any is still changing. */
  private settle(dt: number, eye: THREE.Vector3): void {
    const tile = this.far.geometry.attributes.tile as THREE.InstancedBufferAttribute;
    // At the start, and after a jump, there is nothing to blend from.
    const step = dt <= 0 || this.last.distanceTo(eye) > 5 ? 1 : dt / CHANGE;
    const toward = (v: number, on: boolean): number => (on ? Math.min(1, v + step) : Math.max(0, v - step));
    this.changing = false;
    const reach = eye.z < -76 ? WALLED : eye.z < -50 ? CLIMBING : 1;
    for (const t of this.near.flat()) {
      const d = Math.hypot(t.x - eye.x, t.z - eye.z);
      // Half a metre of slack keeps a tree from flickering between two levels.
      const full = toward(t.full, d < NEAR * reach + (t.full > 0.5 ? 0.5 : -0.5));
      // There are no flat pictures of trees in flower: the few there are stay models.
      const flat = toward(t.flat, !(t.bloom && SEASON.spring.value) && d > MID * reach + (t.flat > 0.5 ? -0.5 : 0.5));
      if (flat !== t.flat) { tile.setW(t.index, 10 + flat); tile.needsUpdate = true; }
      t.full = full; t.flat = flat;
      if ((full > 0 && full < 1) || (flat > 0 && flat < 1)) this.changing = true;
    }
  }

  /** Re-sorts trees into detail levels once the player has moved or turned a little. */
  update(dt: number, eye: THREE.Vector3, wedge: Wedge, turned: boolean): void {
    if (!turned && !this.changing && this.last.distanceToSquared(eye) < 0.25) return;
    // Only looking elsewhere changes no shadow.
    const recast = this.changing || this.last.distanceToSquared(eye) >= 0.25;
    this.settle(dt, eye);
    if (recast) this.last.copy(eye);
    /** `share` says how much of a tree this level shows; 0 leaves it out. */
    const fill = (kind: number, meshes: THREE.InstancedMesh[], seen: boolean, share: (t: Tree) => number): number => {
      let n = 0;
      const places = this.places[kind];
      for (const [i, t] of this.near[kind].entries()) {
        const part = share(t);
        if (part === 0 || (seen && !wedgeSees(wedge, t.x, t.z, 4.5 * t.scale + 1))) continue;
        for (const mesh of meshes) { (mesh.instanceMatrix.array as Float32Array).set(places.subarray(i * 16, i * 16 + 16), n * 16); (mesh.geometry.attributes.share as THREE.InstancedBufferAttribute).setX(n, part); (mesh.geometry.attributes.bloom as THREE.InstancedBufferAttribute).setX(n, t.bloom); }
        n++;
      }
      for (const mesh of meshes) { if (seen) mesh.visible = n > 0; send(mesh, n); if (n) mesh.geometry.attributes.share.needsUpdate = mesh.geometry.attributes.bloom.needsUpdate = true; }
      return n;
    };
    for (const { kind, lod, meshes } of this.levels) {
      const n = fill(kind, meshes, true, lod === 0 ? (t) => t.full : (t) => (t.full === 1 || t.flat === 1 ? 0 : t.flat > 0 ? 1 - t.flat : 11 - t.full));
      for (const mesh of meshes) mesh.count = n;
    }
    if (recast) for (const { kind, meshes } of this.casters) {
      const n = fill(kind, meshes, false, (t) => (shadeReaches(t.x - eye.x, t.z - eye.z, this.casts, this.sun) ? 1 : 0));
      for (const mesh of meshes) { mesh.count = 0; mesh.userData.shadows = n; }
    }
  }
}
