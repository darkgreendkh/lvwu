import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { REACH, border } from '../src/layout/border';
import { groundHeight, lineDistance } from '../src/layout/grounds';
import { OUTER } from '../src/layout/house';
import { GATE, NORTH_STONES, PORCH, WAY, gatePoint, porchDistance, wallDistance } from '../src/layout/porch';
import { Border, plantBeds } from '../src/world/Border';

/** The corners of what is drawn, and the colour of each. */
const corners = (g: THREE.BufferGeometry): { p: THREE.Vector3; c: THREE.Color }[] => { const [at, rgb] = [g.getAttribute('position'), g.getAttribute('color')]; return Array.from({ length: at.count }, (_, i) => ({ p: new THREE.Vector3().fromBufferAttribute(at, i), c: new THREE.Color().fromBufferAttribute(rgb, i) })); };
const triangles = (g: THREE.BufferGeometry): number => g.index!.count / 3;
const summer = plantBeds('summer', true);

describe('the beds on the way to the front door', () => {
  it('leave the way, its steps and the stepping stones free', () => {
    for (const p of border()) {
      const name = `${p.kind} ${p.x} ${p.z}`; const potted = p.y > groundHeight(p.x, p.z) + 0.1;
      expect(lineDistance(WAY, p.x, p.z), name).toBeGreaterThan(0.45 + 0.25 * REACH[p.kind].side); expect(porchDistance(p.x, p.z), name).toBeGreaterThan(potted ? 0.02 : 0.2); expect(wallDistance(p.x, p.z), name).toBeGreaterThan(0.1);
      for (const [x, z, r] of NORTH_STONES) expect(Math.hypot(p.x - x, p.z - z), name).toBeGreaterThan(r + 0.3);
      for (const u of [-0.4, 0, 0.4]) { const [x, z] = gatePoint(u, 0.6); expect(Math.hypot(p.x - x, p.z - z), `${name} and the gate at ${GATE.x}`).toBeGreaterThan(0.7); }
    }
    // Not even a leaf in the middle of it.
    for (const { p } of corners(summer)) if (p.y > 0.05 + groundHeight(p.x, p.z)) expect(lineDistance(WAY, p.x, p.z)).toBeGreaterThan(0.3);
  });

  it('stay below the kitchen window and out of the walls and boards', () => {
    for (const { p } of corners(summer)) {
      if (p.x > PORCH.x1 && p.z > -6.2) expect(p.y).toBeLessThan(1.4);
      expect(p.x > OUTER.x0 && p.x < OUTER.x1 && p.z > OUTER.z0 + 0.02).toBe(false); expect(p.x > PORCH.x0 && p.x < PORCH.x1 && p.z > PORCH.z0 + 0.12 && p.y < PORCH.floor).toBe(false);
    }
  });

  it('go through the year: no flowers in spring, blue in summer, faded in autumn, dry heads on bare sticks in winter', () => {
    const share = (plants: Parameters<typeof plantBeds>[0], yes: (c: THREE.Color) => boolean): number => { const all = corners(plantBeds(plants, true)); return all.filter(({ c }) => yes(c)).length / all.length; };
    const blue = (c: THREE.Color): boolean => c.b > 1.25 * c.r && c.b > 1.25 * c.g; const green = (c: THREE.Color): boolean => c.g > 1.1 * c.r && c.g > c.b;
    expect(share('summer', blue)).toBeGreaterThan(0.2); expect(share('summer', green)).toBeGreaterThan(0.2);
    expect(share('spring', blue)).toBe(0); expect(share('spring', green)).toBeGreaterThan(0.7); expect(share('autumn', blue)).toBe(0); expect(share('winter', green)).toBe(0); expect(share('winter', blue)).toBe(0);
    const hostas = border().filter((p) => p.kind === 'hosta'); const near = (plants: Parameters<typeof plantBeds>[0]): number => corners(plantBeds(plants, false)).filter(({ p }) => hostas.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 0.15 && p.y < h.y + 0.12)).length;
    expect(near('winter')).toBe(0); expect(near('summer')).toBeGreaterThan(40);
  });

  it('are one thing to draw, much simpler from afar, and gone behind the house', () => {
    expect(triangles(summer)).toBeLessThan(110000); expect(triangles(plantBeds('summer', false))).toBeLessThan(0.3 * triangles(summer));
    const beds = new Border({ time: { value: 0 }, eye: { value: new THREE.Vector3() }, groundLight: { value: new THREE.Texture() }, groundSun: { value: new THREE.Texture() }, shadowCentre: { value: new THREE.Vector3() } });
    let n = 0; beds.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; }); expect(n).toBe(1);
    const at = (x: number, z: number): boolean => { beds.thin(new THREE.Vector3(x, 1.5, z), 'high', true); return beds.group.visible; };
    expect(at(-6.6, -15)).toBe(true); expect(at(-1, 60)).toBe(false);
    // For pictures taken all round nothing is left out for being behind the house.
    beds.thin(new THREE.Vector3(0, 1.5, 12), 'high', false); expect(beds.group.visible).toBe(true);
  });

  it('still finds where its light goes into the shader', () => {
    const beds = new Border({ time: { value: 0 }, eye: { value: new THREE.Vector3() }, groundLight: { value: new THREE.Texture() }, groundSun: { value: new THREE.Texture() }, shadowCentre: { value: new THREE.Vector3() } });
    const m = (beds.group.children[0] as THREE.Mesh).material as THREE.Material; const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    for (const part of ['farSun(vAt', 'bakedSky(vAt)', 'iblIrradiance += lampsNear(vAt)', 'float through =', 'vec3 lampsNear(', 'mix(1.0, 0.72, wet)']) expect(s.fragmentShader).toContain(part);
    expect(s.fragmentShader).not.toContain('gl_FrontFacing ? 1.0 : - 1.0'); expect(s.vertexShader).toContain('vAt = position;'); for (const u of ['groundLight', 'wet', 'nearLamps']) expect(s.uniforms).toHaveProperty(u);
  });
});
