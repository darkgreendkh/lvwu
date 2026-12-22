import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { groundLit, withFarSun } from '../src/outdoors/shared';
import { installSoftShadows, withDarkRooms } from '../src/render/shadows';
import { installToneMapping } from '../src/render/tone';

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

  it('still finds the tone curve', () => {
    installToneMapping({} as THREE.WebGLRenderer);
    expect(THREE.ShaderChunk.tonemapping_pars_fragment).toContain('11.6519');
  });

  it('still finds the lines the surfaces and plants replace', () => {
    expect(THREE.ShaderChunk.lights_physical_pars_fragment).toContain('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );');
    for (const line of ['irradiance += lightMapIrradiance;', 'iblIrradiance += getIBLIrradiance( geometryNormal );', 'radiance += iblRadiance;']) expect(THREE.ShaderChunk.lights_fragment_maps).toContain(line);
    expect(THREE.ShaderChunk.envmap_physical_pars_fragment).toContain('vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );');
    expect(THREE.ShaderChunk.normal_fragment_begin).toContain('gl_FrontFacing ? 1.0 : - 1.0');
  });
});
