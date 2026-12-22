import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { groundLit, withFarSun } from '../src/outdoors/shared';
import { installSoftShadows, withDarkRooms } from '../src/render/shadows';
import { expose, installSkyFog, installToneMapping } from '../src/render/tone';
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
    installSoftShadows();
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('vogelDiskSample(i, 12, 0.4)');
  });

  it('still finds the fog and where wetness goes in', () => {
    installSkyFog();
    expect(THREE.ShaderChunk.fog_fragment).toContain('fogDensity < 0.0');
    expect(THREE.ShaderChunk.colorspace_pars_fragment).toContain('vec4 sRGBTransferEOTF(');
    const wet = wetSurface(THREE.ShaderLib.physical.fragmentShader, 'vAt');
    expect(wet).toContain('openSky(vAt');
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
