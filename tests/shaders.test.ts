import * as THREE from 'three';
import { Photos } from '../src/render/photos';
import { describe, expect, it, vi } from 'vitest';
import { groundLit, withFarSun } from '../src/outdoors/shared';
import { installSoftShadows, withDarkRooms } from '../src/render/shadows';
import { expose, installSkyFog, installToneMapping } from '../src/render/tone';
import { Surfaces, familyOf, tint, underCloth, type BakedLight } from '../src/render/surfaces';
import { tuck } from '../src/render/assets';
import { GLASS_LAMP, SPILL } from '../src/world/Circuit';
import { Creeper } from '../src/world/Creeper';
import { NEAR_LAMPS } from '../src/render/warmth';
import { AWNING } from '../src/weather/awning';
import { Panes, rainStrikes } from '../src/weather/Panes';
import { WEATHER } from '../src/weather/state';
import { sparkle } from '../src/weather/snow';
import { wetSurface } from '../src/weather/wet';

// The materials rewrite pieces of three's shaders by text; an upgrade that renames something must fail here, not silently on screen.
describe('changes to three\'s shaders', () => {
  it('still finds the sun and shadow code', () => {
    expect(withFarSun('vAt')).toContain('farSun(vAt, getShadow(');
    const lit = groundLit('#include <lights_fragment_begin>#include <lights_fragment_maps>', 'vAt');
    expect(lit).toContain('farSun(vAt, getShadow(');
    expect(lit).toContain('bakedSky(vAt)');
    expect(withDarkRooms('vAt')).toContain('getShadow( directionalShadowMap[ i ]');
    expect(withDarkRooms('vAt')).toContain('(1.0 - beyond)');
    // Cloth and leaves let the sun through from behind; boards do not.
    expect(withDarkRooms('vAt')).not.toContain('nonPerturbedNormal'); expect(withDarkRooms('vAt', true)).toContain('dot(nonPerturbedNormal, directLight.direction)');
    installSoftShadows();
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('vogelDiskSample(i, 12, 0.4)');
  });

  it('still finds the fog and where wetness goes in', () => {
    installSkyFog();
    expect(THREE.ShaderChunk.fog_fragment).toContain('fogDensity < 0.0');
    expect(THREE.ShaderChunk.colorspace_pars_fragment).toContain('vec4 sRGBTransferEOTF(');
    const wet = wetSurface(THREE.ShaderLib.physical.fragmentShader, 'vAt');
    expect(wet).toContain('openSky(vAt');
    // Wet moss darkens, but does not gleam like stone.
    expect(wet).toContain('min(roughnessFactor, 0.22)'); expect(wetSurface(THREE.ShaderLib.physical.fragmentShader, 'vAt', false, '0.5', true)).toContain('min(roughnessFactor, 0.92)');
    expect(familyOf('moss-cushion')).toBeNull();
    // The house's own wall stays dry under the arbour, whose floor gets wet along its open sides.
    expect(wet).toContain('max(1.0 - underGlass(vAt + facing * 0.1), blown)'); expect(wet).toContain('max(under, 0.85 * blown)');
    // The porch and the gate keep it off too, the gate beyond the edge of the map.
    // The wall's face lies at -5.000: right on the edge every dot of it would fall on this side or that.
    expect(wet).toContain('p.z < -4.980');
    // Likewise the inner face of the board along the eaves, at -8.150.
    expect(wet).toContain('p.z > -8.140');
    expect(wet).toContain('underPorch(p) > 0.5 ||'); expect(wet).toContain(': gateAt(xz)');
    // Roughness and colour must still be open to change there.
    expect(wet.indexOf('soaked = wet')).toBeLessThan(wet.indexOf('#include <lights_physical_fragment>'));
    expect(wet.indexOf('#include <roughnessmap_fragment>')).toBeLessThan(wet.indexOf('soaked = wet'));
  });

  it('still finds where snow goes in', () => {
    const f = THREE.ShaderLib.physical.fragmentShader;
    for (const line of ['#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', '#include <common>']) expect(f).toContain(line);
    expect(THREE.ShaderChunk.normal_fragment_begin).toContain('vec3 nonPerturbedNormal = normal;');
    expect(THREE.ShaderChunk.common).toContain('#define inverseTransformDirection ');
    const lit = sparkle(f, 'vAt', '1.0');
    expect(lit).toContain('* 1.0 * glitter(vAt');
    expect(lit.indexOf('float glitter(')).toBeLessThan(lit.indexOf('void main() {'));
  });

  it('still finds where the creeper lays its leaves, their pictures and their shadows', () => {
    const surfaces = new Surfaces({} as THREE.WebGLRenderer, new THREE.LoadingManager(), 1); vi.spyOn(surfaces, 'texture').mockReturnValue(new THREE.Texture());
    const leaves = new Creeper(surfaces).group.children[0] as THREE.InstancedMesh;
    for (const [m, lib] of [[leaves.material as THREE.Material, THREE.ShaderLib.physical], [leaves.customDepthMaterial!, THREE.ShaderLib.depth]] as const) {
      const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
      m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      for (const part of ['vMapUv = painted;', 'transformed *= swell;', 'attribute vec4 grown;', 'float big = max(1e-4, ']) expect(s.vertexShader).toContain(part);
      expect(s.fragmentShader).toContain('diffuseColor.a = vStalk > 0.5'); expect(s.fragmentShader).not.toContain('#include <map_fragment>');
      if (lib === THREE.ShaderLib.physical) { expect(s.vertexShader).toContain('modelMatrix * instanceMatrix * vec4(transformed, 1.0)'); expect(s.fragmentShader).toContain('diffuseColor.rgb = stalks;');
        // A leaf far along the wall gets the porch lamp from the side, as the boards behind it do.
        expect(s.fragmentShader).toContain('lampsNear(vProbeWorld, transformNormalByInverseViewMatrix(geometryNormal, viewMatrix))'); expect(s.fragmentShader).not.toContain('lampsNear(vProbeWorld);'); }
    }
  });

  it('draws surfaces of one family with colour, gloss and nap from the corners', () => {
    expect(familyOf('sofa')).toBe(familyOf('linen-rust'));
    expect(familyOf('brass')).toBe(familyOf('ceramic'));
    for (const own of ['glass', 'lamp', 'glow-strip', 'curtain', 'deck', 'mirror', 'snow']) expect(familyOf(own), own).toBeNull();
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    tint(g, 'brass');
    expect(g.getAttribute('tint').getX(1) * 1.5).toBeCloseTo(0.72, 3);
    expect(g.getAttribute('tint').getW(1)).toBeCloseTo(0.3, 3);
    expect(g.getAttribute('gloss').getX(1)).toBe(1);
    expect(g.hasAttribute('uv')).toBe(false);
    const surfaces = new Surfaces({} as THREE.WebGLRenderer, new THREE.LoadingManager(), 1); vi.spyOn(surfaces, 'texture').mockReturnValue(new THREE.Texture());
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    surfaces.make(familyOf('sofa')!, { map: new THREE.Texture() }).onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(s.vertexShader).toContain('vGloss = gloss.xyz;');
    for (const line of ['diffuseColor.rgb *= vTint.rgb;', 'roughnessFactor *= vTint.a;', 'metalnessFactor = vGloss.x;', 'material.sheenColor = mix(vTint.rgb']) expect(s.fragmentShader).toContain(line);
    // Dry colour and gloss first, then what rain makes of them.
    expect(s.fragmentShader.indexOf('roughnessFactor *= vTint.a;')).toBeLessThan(s.fragmentShader.indexOf('soaked = wet'));
  });

  it('still finds where lamp light, the cloth\'s shade and melting snow go in', () => {
    const surfaces = new Surfaces({} as THREE.WebGLRenderer, new THREE.LoadingManager(), 1); const map = new THREE.Texture();
    const compiled = (name: string, light: BakedLight): { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string } => {
      const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      surfaces.make(name, light).onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      return s;
    };
    const room = { texture: map, min: new THREE.Vector3(), max: new THREE.Vector3(1, 1, 1) };
    const levels = { value: new THREE.Vector4(1, 0, 0, 0) };
    const inside = compiled('ceramic', { map, probe: room, lamps: { map, levels, ease: 1.2 } });
    expect(inside.uniforms.lampLevels).toBe(levels);
    expect(inside.fragmentShader).toContain('dot(texture2D(lampMap, vLightMapUv), lampLevels)');
    expect(inside.fragmentShader).not.toContain('spillMap');
    const spill = compiled('ceramic', { map, probe: room, lamps: { map, levels, ease: 1.6, spill: { map, level: SPILL } } });
    expect(spill.fragmentShader).toContain('dot(spilt.yzw, spillLevel.yzw)'); expect(spill.fragmentShader).toContain('vec3(0.86, 0.93, 1.00) * spilt.x * spillLevel.x');
    expect(spill.uniforms.spillLevel).toBe(SPILL);
    // The lamp in the glasshouse shines in beside the hearth: only where both pictures are.
    const both = compiled('ceramic', { map, probe: room, fire: map, lamps: { map, levels, ease: 1.6, spill: { map, level: SPILL } } });
    expect(both.fragmentShader).toContain('+ hearth.a * glassLamp'); expect(both.uniforms.glassLamp).toBe(GLASS_LAMP);
    for (const s of [spill, inside, compiled('ceramic', { map, probe: room, fire: map })]) expect(s.fragmentShader).not.toContain('glassLamp');
    expect(inside.fragmentShader.indexOf('lampGlow.g')).toBeGreaterThan(inside.fragmentShader.indexOf('vec3 lampGlow'));
    expect(compiled('ceramic', { map, probe: room }).fragmentShader).not.toContain('lampMap');
    const outside = compiled('ceramic', { map });
    expect(outside.fragmentShader).toContain('lightMapIrradiance *= clothShade(vProbeWorld)');
    expect(outside.uniforms.awningState).toBe(AWNING.state);
    // Whatever has no baked light of its own takes some from the lamps near it.
    expect(outside.fragmentShader).not.toContain('lampsNear');
    const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    surfaces.make('ceramic').onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(s.fragmentShader).toContain('iblIrradiance += lampsNear(vProbeWorld);'); expect(s.uniforms.nearLamps).toBe(NEAR_LAMPS);
    const snow = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
    underCloth(snow as unknown as THREE.WebGLProgramParametersWithUniforms);
    expect(snow.vertexShader).toContain('transformed.y -=');
    expect(snow.fragmentShader).toContain('if (vMelted > 0.7) discard;');
  });

  it('moves a channel from one picture into another, and only between pictures of one size', () => {
    const picture = (...v: number[]): THREE.DataTexture => new THREE.DataTexture(Uint16Array.from(v), v.length / 4, 1);
    const to = picture(1, 2, 3, 4, 5, 6, 7, 8);
    tuck(to, 3, picture(10, 20, 30, 40, 50, 60, 70, 80), 2); expect([...to.image.data as unknown as Uint16Array]).toEqual([1, 2, 3, 30, 5, 6, 7, 70]);
    tuck(to, 0); expect([...to.image.data as unknown as Uint16Array]).toEqual([0, 2, 3, 30, 0, 6, 7, 70]);
    expect(() => tuck(to, 3, picture(1, 2, 3, 4), 2)).toThrow('大小不一样');
  });

  it('wets the outer side of a pane, as seen from the middle of its building', () => {
    expect(rainStrikes([0, 0, 1], [1, 2, 3.9], [0, 0])).toBe(true); expect(rainStrikes([0, 0, -1], [1, 2, 3.9], [0, 0])).toBe(false);
    const panes = new Panes(); const pane = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()); const root = new THREE.Group().add(pane);
    panes.cover(root, () => true); panes.wears = 'rain';
    const m = panes.meshes[0].material as THREE.ShaderMaterial; expect((m.uniforms.middle.value as THREE.Vector2).toArray()).toEqual([0, 0]); expect(m.uniforms.clock).toBe(WEATHER.clock);
    expect(m.fragmentShader).toContain('vWorld.xz - middle');
    panes.wears = 'snow'; expect(((panes.meshes[0].material as THREE.ShaderMaterial).uniforms.middle.value as THREE.Vector2).x).toBe(0);
  });

  it('lets the sky through the cloth overhead', () => {
    const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    // No pictures outside a browser.
    const load = vi.spyOn(Photos.prototype, 'load').mockImplementation(() => new THREE.Texture());
    new Surfaces({} as THREE.WebGLRenderer, new THREE.LoadingManager(), 1).make('awning').onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    load.mockRestore();
    expect(s.fragmentShader).toContain('getIBLIrradiance(-geometryNormal)');
  });

  it('lights milk glass by its circuit only', () => {
    const m = new Surfaces({} as THREE.WebGLRenderer, new THREE.LoadingManager(), 1).make('lamp@living');
    expect(m.name).toBe('lamp@living'); expect(m.emissive.r).toBeGreaterThan(0); expect(m.emissiveIntensity).toBe(0);
  });

  it('still finds the tone curve', () => {
    installToneMapping({} as THREE.WebGLRenderer);
    const tone = THREE.ShaderChunk.tonemapping_pars_fragment;
    expect(tone).toContain('11.6519');
    // Every curve takes the exposure of the spot it draws, and ours softens glare indoors.
    expect(tone).not.toContain('uniform float toneMappingExposure');
    expect(tone).not.toContain('toneMappingRatio');
    expect(tone.slice(tone.indexOf('return toneMappingExposure.x * mix'))).toContain('color *= exposureHere();');
    expect(tone).toContain('1.0 - toneMappingExposure.y');
  });

  it('gives the outdoors its own exposure only as seen from indoors', () => {
    const renderer = { toneMapping: THREE.CustomToneMapping, toneMappingExposure: 1 as unknown, getDrawingBufferSize: (v: THREE.Vector2) => v.set(1920, 1080) };
    const seen = (here: number, beyond: number): number[] => { expose(renderer as unknown as THREE.WebGLRenderer, here, beyond); return (renderer.toneMappingExposure as THREE.Vector4).toArray(); };
    expect(seen(4, 2)).toEqual([4, 0.5, 1920, 1080]);
    expect(seen(1.9, 1.9)).toEqual([1.9, 1, 1920, 1080]);
    renderer.toneMapping = THREE.NeutralToneMapping as typeof renderer.toneMapping;
    expose(renderer as unknown as THREE.WebGLRenderer, 2, 1);
    expect(renderer.toneMappingExposure).toBe(2);
  });

  it('still finds the lines the surfaces and plants replace', () => {
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toContain('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );');
    for (const line of ['irradiance += lightMapIrradiance;', 'iblIrradiance += getIBLIrradiance( geometryNormal );', 'radiance += iblRadiance;']) expect(THREE.ShaderChunk.lights_fragment_maps).toContain(line);
    expect(THREE.ShaderChunk.envmap_physical_pars_fragment).toContain('vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );');
    expect(THREE.ShaderChunk.normal_fragment_begin).toContain('gl_FrontFacing ? 1.0 : - 1.0');
  });
});
