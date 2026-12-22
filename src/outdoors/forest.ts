import * as THREE from 'three';
import { GROUNDS, groundHeight } from '../layout/grounds';
import { treeSpots } from '../layout/trees';
import type { Surfaces } from '../render/surfaces';
import { softGloss, type OutdoorUniforms } from './shared';

const KINDS = ['broad-a', 'broad-b', 'conifer'] as const;
const HEIGHT = { 'broad-a': 10, 'broad-b': 10, conifer: 12 };
/** Full trees up to here, light ones up to the second distance, flat pictures beyond; metres, with the width of the cross-fade. */
const NEAR = 17; const MID = 46; const FADE = 1.6;
/** The flat pictures show a 12.6 m square whose bottom edge is 0.15 m below ground (blender/plants.py). */
const PICTURE = 12.6; const PICTURE_LOW = -0.15;

interface Tree { x: number; y: number; z: number; scale: number; yaw: number; kind: number; tint: number }

/** Interleaved gradient noise: a fine, even dither for cross-fades. */
const DITHER = 'float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

function woods(): Tree[] {
  const out: Tree[] = [];
  const add = (x: number, z: number, height: number, conifer: boolean): void => {
    const kind = conifer ? 2 : Math.floor(x * 7.3 + 1000) % 2 ? 0 : 1;
    out.push({ x, z, y: groundHeight(x, z), scale: height / HEIGHT[KINDS[kind]], yaw: x * 13.7, kind, tint: 0.5 + 0.5 * Math.sin(x * 5.1 + z * 3.3) });
  };
  for (const t of treeSpots()) add(t.x, t.z, t.height, t.conifer);
  // The hills beyond: only ever seen as pictures.
  const [cx, cz] = GROUNDS.play.center;
  const step = 5.6;
  for (let i = -52; i <= 52; i++) for (let j = -52; j <= 52; j++) {
    const n = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1; const m = Math.abs(Math.sin(i * 269.5 + j * 183.3) * 43758.5453) % 1;
    const x = cx + (i + n * 0.9) * step; const z = cz + (j + m * 0.9) * step;
    const r = Math.hypot(x - cx, z - cz);
    if (r < 118 || r > 285) continue;
    add(x, z, 9 + 5 * ((n * 7.7) % 1), (m * 5.3) % 1 < 0.42);
  }
  return out;
}

export class Forest {
  readonly group = new THREE.Group();
  private readonly trees = woods();
  private readonly levels: { kind: number; lod: number; meshes: THREE.InstancedMesh[] }[] = [];
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly far: THREE.InstancedMesh;

  constructor(plants: THREE.Group, tex: Record<'cardsColor' | 'cardsNormal' | 'farColor' | 'farNormal', THREE.Texture>, surfaces: Surfaces, private readonly u: OutdoorUniforms) {
    const near = this.trees.filter((t) => Math.hypot(t.x - GROUNDS.play.center[0], t.z - GROUNDS.play.center[1]) < GROUNDS.play.radius + MID + FADE);
    const bark = (lod: number): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ map: surfaces.texture('bark', 'color'), normalMap: surfaces.texture('bark', 'normal'), normalScale: new THREE.Vector2(1, -1), vertexColors: true, roughness: 0.95, envMapIntensity: 0.5 });
      this.living(m, lod, false);
      return m;
    };
    const leaves = (lod: number): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ map: tex.cardsColor, normalMap: tex.cardsNormal, normalScale: new THREE.Vector2(0.55, -0.55), vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, alphaTest: 0.38, alphaToCoverage: true, envMapIntensity: 0.28 });
      this.living(m, lod, true);
      return m;
    };
    for (const lod of [0, 1]) {
      const mats = { bark: bark(lod), leaf: leaves(lod) };
      KINDS.forEach((k, kind) => {
        const count = near.filter((t) => t.kind === kind).length;
        const meshes = (['bark', 'leaf'] as const).map((part) => {
          const source = plants.getObjectByName(`${k}-${lod}-${part}`) as THREE.Mesh;
          const mesh = new THREE.InstancedMesh(source.geometry, mats[part], count);
          mesh.frustumCulled = false;
          mesh.castShadow = mesh.receiveShadow = true;
          this.group.add(mesh);
          return mesh;
        });
        this.levels.push({ kind, lod, meshes });
      });
    }
    this.far = this.pictures(tex.farColor, tex.farNormal);
    this.group.add(this.far);
  }

  /** Wind, see-through leaves, and a dithered hand-over between detail levels. */
  private living(m: THREE.MeshStandardMaterial, lod: number, leaf: boolean): void {
    const [from, to] = lod === 0 ? [-1, NEAR] : [NEAR, MID];
    const bend = (s: { vertexShader: string; uniforms: Record<string, unknown> }): void => {
      s.uniforms.time = this.u.time;
      s.uniforms.eye = this.u.eye;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float time; uniform vec3 eye; varying float vShare; varying vec3 vPlant;${s.vertexShader.includes('color_pars_vertex') ? '' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 stem = instanceMatrix[3].xyz;
          float dist = length(stem.xz - eye.xz);
          vShare = smoothstep(${(from - FADE).toFixed(1)}, ${from.toFixed(1)}, dist) * (1.0 - smoothstep(${(to - FADE).toFixed(1)}, ${to.toFixed(1)}, dist)) + step(${(to - FADE).toFixed(1)}, dist) * 10.0;
          float gust = 0.6 + 0.4 * sin(time * 0.37 + stem.x * 0.08);
          float phase = time * 1.1 + stem.x * 0.7 + stem.z * 0.9;
          transformed.x += gust * plantSway * (0.10 * sin(phase) + 0.03 * sin(phase * 2.7 + position.y));
          transformed.z += gust * plantSway * (0.08 * cos(phase * 0.8) + 0.03 * sin(phase * 3.1 + position.x * 2.0));
          ${leaf ? 'transformed.y += gust * 0.012 * sin(time * 4.3 + position.x * 5.0 + position.z * 7.0 + stem.x);' : ''}
          vPlant = position;`);
    };
    m.onBeforeCompile = (s) => {
      bend(s);
      s.vertexShader = s.vertexShader.replace(/plantSway/g, 'color.r');
      let f = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vShare; varying vec3 vPlant;\n${DITHER}`)
        // 0..1: fading in (keep below); 10..11: fading out (keep the complement), so two levels together cover every pixel once.
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float dz = dither(gl_FragCoord.xy);
          if (vShare >= 10.0 ? dz < 1.0 - (vShare - 10.0) : dz >= vShare) discard;`)
        // vColor: sway, hue, how deep inside the crown.
        .replace('#include <color_fragment>', leaf
          ? 'diffuseColor.rgb *= mix(vec3(0.62, 0.76, 0.50), vec3(0.86, 0.86, 0.52), vColor.g) * mix(0.42, 1.0, vColor.b);'
          : 'diffuseColor.rgb *= 0.8 + 0.3 * smoothstep(0.0, 1.2, vPlant.y);');
      if (leaf) {
        f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
          .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
            float dotNL = saturate( dot( geometryNormal, directLight.direction ) * 0.9 + 0.1 ) * 0.42;
            // Sun through the leaves: strongest when looking toward it.
            float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.22 + saturate(-dot(geometryNormal, directLight.direction)) * 0.08;
            reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution * vec3(1.25, 1.35, 0.5));`));
      }
      s.fragmentShader = leaf ? softGloss(f) : f;
    };
    m.customProgramCacheKey = () => `living-${lod}-${leaf}`;
  }

  private pictures(color: THREE.Texture, normal: THREE.Texture): THREE.InstancedMesh {
    const g = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const m = new THREE.MeshStandardMaterial({ map: color, normalMap: normal, roughness: 0.9, alphaTest: 0.35, alphaToCoverage: true, envMapIntensity: 0.16 });
    const mesh = new THREE.InstancedMesh(g, m, this.trees.length);
    const tile = new Float32Array(this.trees.length * 3);
    const matrix = new THREE.Matrix4();
    this.trees.forEach((t, i) => {
      matrix.makeScale(t.scale, t.scale, t.scale).setPosition(t.x, t.y - 0.1, t.z);
      mesh.setMatrixAt(i, matrix);
      tile.set([t.kind / 3, (Math.floor(t.yaw * 3.1 + 100) % 2) * 0.5, t.tint], i * 3);
    });
    g.setAttribute('tile', new THREE.InstancedBufferAttribute(tile, 3));
    m.onBeforeCompile = (s) => {
      s.uniforms.eye = this.u.eye;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tile; uniform vec3 eye; varying float vShare; varying vec3 vRight; varying vec3 vToEye; varying float vTint;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvec2 cell = vec2(uv.x / 3.0 + tile.x, uv.y * 0.5 + 0.5 - tile.y);\nvMapUv = cell; vNormalMapUv = cell; vTint = tile.z;')
        .replace('#include <begin_vertex>', `
          vec3 stem = instanceMatrix[3].xyz;
          vec3 toEye = normalize(vec3(cameraPosition.x - stem.x, 0.0, cameraPosition.z - stem.z));
          vec3 right = vec3(toEye.z, 0.0, -toEye.x);
          vec3 transformed = right * position.x * ${PICTURE.toFixed(1)} + vec3(0.0, ${PICTURE_LOW.toFixed(2)} + position.y * ${PICTURE.toFixed(1)}, 0.0);
          vRight = right; vToEye = toEye;
          vShare = smoothstep(${(MID - FADE).toFixed(1)}, ${MID.toFixed(1)}, length(stem.xz - eye.xz));
          if (vShare <= 0.0) transformed *= 0.0;`);
      s.fragmentShader = softGloss(s.fragmentShader).replace('#include <common>', `#include <common>\nvarying float vShare; varying vec3 vRight; varying vec3 vToEye; varying float vTint;\n${DITHER}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (dither(gl_FragCoord.xy) >= vShare) discard;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(0.58, 0.72, 0.48), vec3(0.82, 0.83, 0.50), vTint);')
        .replace('#include <normal_fragment_maps>', `
          vec3 np = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          normal = normalize((viewMatrix * vec4(vRight * np.x + vec3(0.0, np.y, 0.0) + vToEye * np.z, 0.0)).xyz);`)
        .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `
          float dotNL = saturate( dot( geometryNormal, directLight.direction ) * 0.9 + 0.1 ) * 0.34;
          float through = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0) * 0.12;
          reflectedLight.directDiffuse += through * directLight.color * BRDF_Lambert(material.diffuseContribution * vec3(1.2, 1.3, 0.5));`));
    };
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Re-sorts trees into detail levels once the player has moved a little. */
  update(eye: THREE.Vector3): void {
    if (this.last.distanceToSquared(eye) < 1) return;
    this.last.copy(eye);
    const matrix = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const s = new THREE.Vector3();
    for (const level of this.levels) {
      const [from, to] = level.lod === 0 ? [-10, NEAR + 1.5] : [NEAR - FADE - 1.5, MID + 1.5];
      let n = 0;
      for (const t of this.trees) {
        if (t.kind !== level.kind) continue;
        const d = Math.hypot(t.x - eye.x, t.z - eye.z);
        if (d < from || d > to || n >= level.meshes[0].instanceMatrix.count) continue;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t.yaw);
        matrix.compose(p.set(t.x, t.y - 0.1, t.z), q, s.setScalar(t.scale));
        for (const mesh of level.meshes) mesh.setMatrixAt(n, matrix);
        n++;
      }
      for (const mesh of level.meshes) { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; }
    }
  }
}
