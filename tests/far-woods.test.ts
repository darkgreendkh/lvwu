import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GROUNDS, groundHeight } from '../src/layout/grounds';
import { onTemple } from '../src/layout/hill';
import { treeSpots } from '../src/layout/trees';
import { Forest, woods } from '../src/outdoors/forest';
import { ridgeHeight } from '../src/outdoors/terrain';
import type { OutdoorUniforms } from '../src/outdoors/shared';
import type { Surfaces } from '../src/render/surfaces';
import { installSkyFog } from '../src/render/tone';

const [cx, cz] = GROUNDS.play.center; const from = (t: { x: number; z: number }): number => Math.hypot(t.x - cx, t.z - cz);

describe('the woods far off', () => {
  const trees = woods();
  it('cover the slopes and the first ridge, in one draw call that stays affordable', () => {
    const slopes = trees.filter((t) => from(t) > 118 && from(t) < 285).length; const ridge = trees.filter((t) => from(t) > 295).length;
    expect(slopes).toBeGreaterThan(10000); expect(ridge).toBeGreaterThan(5000); expect(trees.length).toBeLessThan(28000);
  });
  it('stand on the ground there, never floating over it, and keep out of the temple', () => {
    // Four behind the hall were set there by hand.
    for (const t of trees.slice(treeSpots().length)) {
      // The ground ends at 330 m, the ridges begin at 292 m.
      const top = Math.max(from(t) < 330 ? groundHeight(t.x, t.z) : -99, from(t) > 292 ? ridgeHeight(t.x - cx, t.z - cz) : -99);
      expect(t.y).toBeLessThanOrEqual(top + 0.01); expect(t.y).toBeGreaterThan(top - 2.5);
      expect(onTemple(t.x, t.z, 3)).toBe(false);
    }
  });
  it('are shaded: dark between their twigs, and in each other\'s shade', () => {
    const plants = new THREE.Group();
    for (const s of ['oak', 'beech', 'birch', 'spruce', 'pine']) for (const v of [0, 1, 2]) for (const lod of [0, 1]) for (const part of ['bark', 'leaf']) { const m = new THREE.Mesh(new THREE.PlaneGeometry()); m.name = `${s}-${v}-${lod}-${part}`; plants.add(m); }
    const t = new THREE.Texture(); const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, groundLight: { value: t }, groundSun: { value: t }, shadowCentre: { value: new THREE.Vector3() } } as OutdoorUniforms;
    const forest = new Forest(plants, { cardsColor: t, cardsNormal: t, farColor: t, farNormal: t }, { texture: () => t } as unknown as Surfaces, uniforms, t, new THREE.Vector3(0, 1, 0));
    const far = forest.group.children.map((o) => (o as THREE.Mesh).material as THREE.MeshStandardMaterial).find((m) => m.userData.wears === 'far')!;
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    far.onBeforeCompile(s, undefined as unknown as THREE.WebGLRenderer);
    for (const piece of ['float open = texture2D(normalMap, vNormalMapUv).b;', 'sunHere = smoothstep(', '* 0.64 * sunHere;', '* 0.16 * sunHere;', 'np.z = sqrt(']) expect(s.fragmentShader).toContain(piece);
    for (const piece of ['vMirror =', 'vAt = stem +', 'vRise = position.y;']) expect(s.vertexShader).toContain(piece);
    expect(s.uniforms).toHaveProperty('patches'); expect(s.uniforms).toHaveProperty('toSun');
  });
  it('leaves the farthest hills some shape in the haze', () => {
    installSkyFog();
    expect(THREE.ShaderChunk.fog_fragment).toContain('else if (vFogDepth > 350.0)');
    expect(THREE.ShaderChunk.fog_fragment.indexOf('vFogDepth > 350.0')).toBeLessThan(THREE.ShaderChunk.fog_fragment.indexOf('mix(gl_FragColor.rgb, haze, fogFactor)'));
  });
});
