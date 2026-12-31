import * as THREE from 'three';
import { openSlope } from '../layout/court';
import { leafFall } from '../layout/litter';
import { glasshouseDistance } from '../layout/glasshouse';
import { HILL_FROM, hillBuilt, hillCover, pondAt, springAt, trailAway } from '../layout/hill';
import { builtDistance } from '../layout/porch';
import { GROUNDS, beach, groundHeight, headland, houseDistance, pathMask, shoreDistance, smoothstep } from '../layout/grounds';
import type { Surfaces } from '../render/surfaces';
import { SHELTER_GLSL, shelterUniforms } from '../weather/shelter';
import { LAWN_TONE_GLSL, bindSeason } from '../weather/season';
import { sparkle } from '../weather/snow';
import { WEATHER } from '../weather/state';
import { FIELD, GROUND_LIGHT_GLSL, HILL_FIELD, bindGround, withFarSun, type OutdoorUniforms } from './shared';

const [PX, PZ] = GROUNDS.play.center;

/** x: woodland floor, y: gravel path, z: pebbly shore, w: sand and silt, the bed of the lake. The rest is grass. */
export function groundCover(x: number, z: number): [number, number, number, number] {
  const d = shoreDistance(x, z);
  const woods = smoothstep(7, 20, d) * smoothstep(5, 13, houseDistance(x, z)) * (z < HILL_FROM ? hillCover(x, z).woods : 1) * (z < -6 ? 1 - 0.9 * openSlope(x, z) : 1);
  // Pebbles lie on the beaches, a few between the headland's rocks, and stop just past the waterline.
  const pebbles = Math.max(beach(x, z), 0.6 * headland(x, z)) * (1 - smoothstep(0.25, 1.5, d)) * smoothstep(-1.5, -0.7, d);
  // The pond has a bed of silt, the spring one of pebbles.
  if (z < HILL_FROM) { const pond = 1 - smoothstep(0.95, 1.12, pondAt(x, z)); const spring = 1 - smoothstep(0.98, 1.14, springAt(x, z)); if (pond + spring > 0) return [woods * (1 - pond - spring), 0, spring, pond]; }
  return [woods, pathMask(x, z), pebbles, 1 - smoothstep(-0.4, 0.2, d)];
}

/** Free of snow: the flagstones up to the temple, swept every morning. */
const swept = (x: number, z: number): number => Math.min(trailAway('main', x, z, 3) - 0.62, trailAway('tea', x, z, 3) - 0.42, trailAway('spring', x, z, 3) - 0.42);
/** How deep snow lies: less on the trodden path, none on the flagstones, which are swept, nor right at the house, the porch, the glasshouse or in the water. */
export function snowDepth(x: number, z: number): number {
  return 0.075 * (1 - 0.8 * pathMask(x, z)) * smoothstep(0.2, 1.4, houseDistance(x, z)) * smoothstep(0.2, 1, glasshouseDistance(x, z)) * smoothstep(0.02, 0.45, builtDistance(x, z)) * (z < HILL_FROM ? smoothstep(0.02, 0.45, Math.min(hillBuilt(x, z), swept(x, z))) : 1) * smoothstep(0.0, 0.9, shoreDistance(x, z));
}

function drape(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const cover = new Float32Array(p.count * 4);
  const drift = new Float32Array(p.count);
  // How thick autumn leaves lie.
  const fallen = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const z = p.getZ(i);
    p.setY(i, groundHeight(x, z) + p.getY(i));
    const c = groundCover(x, z);
    cover.set(c, i * 4);
    fallen[i] = Math.max(leafFall(x, z), 0.8 * c[0]);
    drift[i] = snowDepth(x, z);
  }
  g.setAttribute('cover', new THREE.BufferAttribute(cover, 4));
  g.setAttribute('drift', new THREE.BufferAttribute(drift, 1));
  g.setAttribute('fallen', new THREE.BufferAttribute(fallen, 1));
  g.computeVertexNormals();
  return g;
}

/** The photos of what covers the ground, snow or autumn leaves, given to it once a scene has brought them in. */
export const COVER = { color: { value: null as THREE.Texture | null }, normal: { value: null as THREE.Texture | null } };

export function buildTerrain(surfaces: Surfaces, u: OutdoorUniforms, noise: THREE.Texture): THREE.Group {
  const tex = (n: string, k: 'color' | 'normal'): { value: THREE.Texture } => ({ value: surfaces.texture(n, k, false) });
  const maps = {
    grassC: tex('grass', 'color'), meadowC: tex('meadow', 'color'), woodsC: tex('forest-floor', 'color'), stonesC: tex('pebbles', 'color'),
    grassN: tex('grass', 'normal'), woodsBed: tex('woods-bed', 'normal'), stonesN: tex('pebbles', 'normal'), patches: { value: noise }, coverC: COVER.color, coverN: COVER.normal, ...shelterUniforms(), mist: WEATHER.mist, skyGlow: { value: new THREE.Vector3(-0.62, 0.45, 0.64).normalize() },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, maps);
    bindGround(s, u);
    bindSeason(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 cover;\nattribute float drift;\nattribute float fallen;\nuniform float snow;\nvarying vec4 vCover;\nvarying float vFallen;\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover;\nvFallen = fallen;\nvAt = position;\ntransformed.y += drift * snow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vCover; varying float vFallen; varying vec3 vAt;
        uniform sampler2D grassC, meadowC, woodsC, stonesC, grassN, woodsBed, stonesN, patches, coverC, coverN;
        uniform float snow; uniform float mist; uniform vec3 skyGlow;
        ${LAWN_TONE_GLSL}
        ${SHELTER_GLSL}
        ${GROUND_LIGHT_GLSL}
        vec4 blend4; // grass, woods, gravel, shore
        float bed;`)
      .replace('#include <map_fragment>', `
        vec2 at = vAt.xz;
        vec3 big = texture2D(patches, at / 37.0).rgb;
        float fine = texture2D(patches, at / 3.1).b;
        float gravel = smoothstep(0.35, 0.65, vCover.y + (fine - 0.5) * 0.55);
        float shore = smoothstep(0.3, 0.7, vCover.z + (fine - 0.5) * 0.5) * (1.0 - gravel);
        float woods = smoothstep(0.25, 0.75, vCover.x + (big.b - 0.5) * 0.9 + (fine - 0.5) * 0.4) * (1.0 - gravel) * (1.0 - shore);
        bed = smoothstep(0.3, 0.7, vCover.w + (fine - 0.5) * 0.5) * (1.0 - gravel) * (1.0 - shore);
        woods *= 1.0 - bed;
        blend4 = vec4(1.0 - gravel - shore - woods - bed, woods, gravel, shore);
        // Two scales of the same photo, turned, hide the repeat.
        vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * at;
        vec3 lawn = mix(texture2D(grassC, at / 2.0).rgb, texture2D(meadowC, turned / 5.3).rgb, smoothstep(0.35, 0.7, big.b));
        lawn *= (0.68 + 0.36 * texture2D(patches, turned / 11.0).b) * lawnTone();
        vec3 leaf = mix(texture2D(woodsC, at / 3.0).rgb, texture2D(woodsC, turned / 4.7).rgb, 0.5) * (1.1 + 0.6 * big.b);
        // Moss and low plants among the leaves.
        leaf = mix(leaf * 0.8, lawn * 0.8, 0.35 + 0.15 * spring + 0.5 * smoothstep(0.3, 0.7, texture2D(patches, turned / 7.3).b));
        // On the hill one looks down on it from afar, over low green that is not drawn there.
        leaf = mix(leaf, lawn * 0.55, 0.65 * smoothstep(16.0, 40.0, length(vViewPosition)) * smoothstep(-18.0, -26.0, at.y) * (1.0 - snow) * (1.0 - 0.6 * autumn));
        vec3 path = texture2D(stonesC, at / 0.9).rgb * vec3(1.25, 1.18, 1.05);
        vec3 beach = texture2D(stonesC, turned / 1.7).rgb;
        float damp = 1.0 - smoothstep(${(GROUNDS.lake.waterY + 0.02).toFixed(2)}, ${(GROUNDS.lake.waterY + 0.2).toFixed(2)}, vAt.y);
        beach *= mix(vec3(1.1, 1.03, 0.92), vec3(0.42, 0.44, 0.38), damp);
        // The lake's bed: damp earth at the bank, fine sand in the shallows, darker and darker silt where it is deep.
        float ripple = mix(texture2D(woodsBed, at / 2.4).b, texture2D(woodsBed, turned / 5.7).b, 0.45);
        float under = ${GROUNDS.lake.waterY.toFixed(2)} - vAt.y;
        vec3 sand = mix(vec3(0.185, 0.142, 0.084), vec3(0.262, 0.212, 0.134), smoothstep(0.0, 0.5, under + (big.b - 0.5) * 0.3));
        sand = mix(vec3(0.075, 0.056, 0.034), sand, smoothstep(-0.05, 0.12, under + (fine - 0.5) * 0.1));
        float silty = smoothstep(0.35, 2.0, under + (big.b - 0.5) * 1.1 + (fine - 0.5) * 0.9);
        vec3 bottom = mix(sand, vec3(0.040, 0.040, 0.022), silty) * (0.1 + 1.8 * ripple);
        // Rain: everything darker, and shallow water standing on the path.
        float weathered = wet;
        float pool = weathered * blend4.z * 0.85 * smoothstep(0.54, 0.68, texture2D(patches, at / 2.7).b * 0.6 + fine * 0.4) * inField(vAt);
        diffuseColor.rgb = lawn * blend4.x + leaf * blend4.y + path * blend4.z + beach * blend4.w + bottom * bed;
        // Autumn: fallen leaves. Few of them show only as the brightest leaves of the photo; many hide the ground.
        float strewn = 0.0;
        if (autumn > 0.5 && vFallen > 0.01) {
          vec3 one = texture2D(coverC, at / 2.4).rgb; vec3 two = texture2D(coverC, turned / 3.7).rgb;
          float lots = clamp(vFallen * (0.75 + 0.7 * (big.b * 0.5 + fine * 0.5)) * (1.0 - 0.6 * blend4.z - 0.4 * blend4.w - 0.85 * bed), 0.0, 1.0);
          vec2 bright = vec2(one.r - 0.55 * one.b, two.r - 0.55 * two.b);
          float cut = mix(0.52, -0.06, pow(lots, 0.7));
          vec2 shows = smoothstep(cut, cut + 0.07, bright);
          strewn = max(shows.x, shows.y * step(shows.x, 0.5)) * smoothstep(0.02, 0.12, lots);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(two, one, shows.x) * vec3(1.12, 0.80, 0.46), strewn);
        }
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.63, 0.60) * (1.0 - 0.22 * blend4.z), weathered);
        // The far slopes are roofed over by trees.
        diffuseColor.rgb *= mix(vec3(0.17, 0.25, 0.12), vec3(1.0), inField(vAt));
        // Snow: thin over the path's stones and the leaves under the trees, gone where a roof keeps it off.
        float lies = 0.0;
        if (snow > 0.5) {
          float grain = texture2D(patches, at / 0.77).b;
          float hold = 0.55 * blend4.z + 0.42 * blend4.w * smoothstep(${(GROUNDS.lake.waterY + 0.06).toFixed(2)}, ${(GROUNDS.lake.waterY + 0.2).toFixed(2)}, vAt.y) + 0.24 * blend4.y;
          float heap = fine * 0.5 + grain * 0.3 + big.b * 0.25;
          lies = smoothstep(hold - 0.14, hold + 0.05, heap) * openSky(vAt + vec3(0.0, 0.25, 0.0));
          lies *= smoothstep(${(GROUNDS.lake.waterY - 0.16).toFixed(2)}, ${(GROUNDS.lake.waterY - 0.06).toFixed(2)}, vAt.y);
          vec3 white = mix(texture2D(coverC, at / 2.6).rgb, texture2D(coverC, turned / 6.1).rgb, 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.75, mix(vec3(0.80, 0.815, 0.84), white, 0.8) * mix(0.62, 1.0, inField(vAt)), lies);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.4, damp * (blend4.w + 0.6 * bed));\nroughnessFactor = mix(mix(roughnessFactor, 0.55, weathered * (blend4.z + blend4.w)), 0.06, pool);\nroughnessFactor = mix(roughnessFactor, 0.7, weathered * strewn);\nroughnessFactor = mix(roughnessFactor, 0.95, lies);')
      .replace('#include <normal_fragment_maps>', `
        vec3 nt = (texture2D(grassN, at / 2.0).rgb * blend4.x + vec3(texture2D(woodsBed, at / 3.0).rg, 1.0) * blend4.y
          + texture2D(stonesN, at / 0.9).rgb * blend4.z + texture2D(stonesN, turned / 1.7).rgb * blend4.w + vec3(0.5, 0.5, 1.0) * bed) * 2.0 - 1.0;
        if (strewn > 0.01) nt = mix(nt, texture2D(coverN, at / 2.4).rgb * 2.0 - 1.0, strewn);
        normal = normalize(normal + (viewMatrix * vec4(nt.x, 0.0, -nt.y, 0.0)).xyz * 0.9 * (1.0 - pool));
        float relief = 1.0;
        if (lies > 0.0) {
          // Soft drifts, wind-worn dimples, and the photo's own grain close by.
          vec3 swell = texture2D(patches, at / 9.0).rgb; vec3 dimple = texture2D(patches, turned / 2.1).rgb;
          vec2 sn = texture2D(coverN, at / 2.6).rg * 2.0 - 1.0;
          // The photo's few steep pits would read as stains.
          sn *= 0.42 / (1.0 + 2.5 * length(sn)) * (1.0 - smoothstep(4.0, 22.0, length(vViewPosition)));
          vec2 lean = (swell.rg - 0.5) * 0.26 + (dimple.rg - 0.5) * 0.10 + vec2(sn.x, -sn.y);
          vec3 heaped = normalize(nonPerturbedNormal + (viewMatrix * vec4(-lean.x, 0.0, -lean.y, 0.0)).xyz);
          normal = normalize(mix(normal, heaped, lies));
          // Even under cloud one side of the sky is brighter; without it snow has no shape at all. In sunshine the sun does most of that.
          float facing = (mist > 0.0 ? 0.85 : 0.3) * dot(inverseTransformDirection(normal - nonPerturbedNormal, viewMatrix) * length(normal - nonPerturbedNormal), skyGlow);
          relief = mix(1.0, 1.0 + facing / (1.0 + 1.6 * abs(facing)), lies);
        }`)
      // The far slopes lie under trees: without this they mirror the sky and stand behind the trunks like a grey wall.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= inField(vAt); material.specularF90 *= inField(vAt);')
      .replace('#include <lights_fragment_begin>', withFarSun('vAt'))
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(
        'iblIrradiance += getIBLIrradiance( geometryNormal );',
        'iblIrradiance += mix(getIBLIrradiance( geometryNormal ) * 0.2, bakedSky(vAt), inField(vAt)) * relief;').replace('radiance += iblRadiance;', 'radiance += iblRadiance * mix(0.35, 0.7, pool) * (1.0 - 0.7 * max(lies, strewn));'));
    s.fragmentShader = sparkle(s.fragmentShader, 'vAt', 'lies');
  };
  const group = new THREE.Group();
  const near = new THREE.Mesh(drape(new THREE.PlaneGeometry(100, 100, 300, 300).rotateX(-Math.PI / 2).translate(PX, 0, PZ)), m);
  // Up the hill as finely as round the lake: the two meet corner to corner.
  const long = 262 / 3; const hill = new THREE.Mesh(drape(new THREE.PlaneGeometry(100, long, 300, 262).rotateX(-Math.PI / 2).translate(PX, 0, FIELD.z0 - long / 2)), m); hill.name = 'hill-ground';
  const ring = new THREE.RingGeometry(47, 330, 160, 70).rotateX(-Math.PI / 2).translate(PX, 0, PZ);
  const p = ring.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (Math.max(Math.abs(p.getX(i) - PX), Math.abs(p.getZ(i) - PZ)) < 49.5 || Math.abs(p.getX(i) - PX) < 49.5 && p.getZ(i) < PZ && p.getZ(i) > HILL_FIELD.z0 + 0.8) p.setY(i, -0.6);
  const far = new THREE.Mesh(drape(ring), m);
  near.receiveShadow = hill.receiveShadow = true;
  // Both share one program; the flag keeps the shadow code in it.
  far.receiveShadow = true;
  group.add(near, hill, far);
  return group;
}

/** Three wooded ridges one behind the other, each higher and bluer than the last: distance, crest height, its variation. */
const RIDGES = [[430, 96, 30], [720, 186, 62], [1060, 300, 112]] as const;
/** What stands above the treetops (this rise per metre of distance, seen from the lake) is pressed down to this share: low hills, with dips that still show above the woods. */
const TREETOPS = 0.17; const LOW = 0.6;

const wave = (x: number, z: number, f: number, o: number): number => Math.sin(x * f + o * 1.7) * Math.cos(z * f * 1.13 + o * 2.3) + 0.5 * Math.sin((x - z) * f * 0.63 + o);
/** How high the ridges stand, by metres east and south of the middle of the grounds. */
export function ridgeHeight(x: number, z: number): number {
  const r = Math.hypot(x, z); let best = 8 + 0.02 * r;
    RIDGES.forEach(([at, crest, vary], k) => {
      // Crest line: long swells, then shoulders; spurs and gullies run down its side.
      const top = crest + vary * (0.62 * wave(x, z, 2.6 / at, k + 1) + 0.33 * wave(x, z, 6.8 / at, k + 4) + 0.12 * wave(x, z, 17 / at, k + 7));
      const spur = 1 + 0.28 * wave(x, z, 14 / at, k + 11);
      const d = Math.abs(r - at) / (at * 0.24 * spur);
      best = Math.max(best, top * Math.max(0, 1 - d ** 1.25) + 8);
    });
    const treetops = TREETOPS * r;
    if (best > treetops) best = treetops + (best - treetops) * LOW;
  return best + 2.2 * wave(x, z, 0.11, 3);
}

export function buildRidges(noise: THREE.Texture): THREE.Mesh {
  const rings = 64; const seg = 560;
  const pos: number[] = []; const index: number[] = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
    const r = 292 * Math.pow(1170 / 292, j / rings);
    const a = (i / seg) * Math.PI * 2;
    const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    pos.push(x, ridgeHeight(x, z), z);
    if (i < seg && j < rings) { const k = j * (seg + 1) + i; index.push(k, k + seg + 1, k + 1, k + 1, k + seg + 1, k + seg + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.patches = { value: noise };
    bindSeason(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D patches; uniform float snow, spring, autumn;')
      .replace('#include <map_fragment>', `
        // Stands of broadleaf and conifer, and the speckle of single crowns.
        float stands = texture2D(patches, vAt.xz / 310.0).b;
        vec3 crowns = texture2D(patches, (vAt.xz + vAt.y * vec2(0.31, 0.23)) / 52.0).rgb;
        vec3 broad = mix(vec3(0.042, 0.070, 0.026), vec3(0.054, 0.090, 0.026), spring);
        // Autumn: each crown at its own stage between green, gold and rust.
        broad = mix(broad, mix(mix(vec3(0.075, 0.080, 0.022), vec3(0.135, 0.080, 0.016), smoothstep(0.35, 0.55, crowns.r)), vec3(0.150, 0.058, 0.016), smoothstep(0.50, 0.68, crowns.g)), autumn);
        diffuseColor.rgb = mix(vec3(0.022, 0.042, 0.020), broad, smoothstep(0.35, 0.65, stands)) * (0.35 + 1.3 * crowns.b);
        // Broad folds in the slopes, darker where they turn in; and shade under the single trees of the first ridge (src/outdoors/forest.ts).
        diffuseColor.rgb *= mix(0.62, 1.30, smoothstep(0.30, 0.68, texture2D(patches, vAt.zx / 1150.0).b));
        diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(440.0, 475.0, length(vAt.xz)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.36, 0.39), snow * (0.52 + 0.30 * smoothstep(0.25, 0.8, crowns.b)) * (0.72 + 0.28 * smoothstep(0.35, 0.65, stands)));`)
      // Woods have no sheen; without this every crest gets a white rim against the sun.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3(0.0); material.specularF90 = 0.0;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(crowns.r - 0.5, 0.0, crowns.g - 0.5, 0.0)).xyz * (0.32 - 0.16 * snow));');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(PX, 0, PZ);
  return mesh;
}
