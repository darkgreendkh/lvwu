import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { twinOf, withTwins } from '../src/render/twins';

describe('twins', () => {
  it('look like the original and follow its changes, under a number of their own', () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.3, alphaTest: 0.2 }); const compile = (): void => {}; m.onBeforeCompile = compile;
    const t = twinOf(m) as THREE.MeshStandardMaterial;
    expect(t).toBeInstanceOf(THREE.MeshStandardMaterial);
    expect(t.id).not.toBe(m.id);
    expect(t.color).toBe(m.color);
    expect([t.roughness, t.alphaTest, t.onBeforeCompile]).toEqual([0.3, 0.2, compile]);
    const picture = new THREE.Texture();
    m.lightMap = picture; m.emissiveIntensity = 2; m.needsUpdate = true;
    expect(twinOf(m)).toBe(t);
    expect([t.lightMap, t.emissiveIntensity, t.version]).toEqual([picture, 2, m.version]);
  });
  it('are taken off again, even when drawing fails', () => {
    const m = new THREE.MeshBasicMaterial(); const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m);
    expect(() => withTwins(mesh, () => { expect(mesh.material).not.toBe(m); throw new Error('no'); })).toThrow('no');
    expect(mesh.material).toBe(m);
  });
});
