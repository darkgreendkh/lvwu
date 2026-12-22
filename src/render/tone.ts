import * as THREE from 'three';

/** Blender's AgX with its "Medium High Contrast" look, fitted to pictures Blender wrote itself (rms error 1.3%),
 *  so renders from both sides can be compared directly. */
export function installToneMapping(renderer: THREE.WebGLRenderer): void {
  const agx = THREE.ShaderChunk.tonemapping_pars_fragment;
  const body = agx.slice(agx.indexOf('vec3 AgXToneMapping( vec3 color ) {')).split('\n}')[0]
    .replace('AgXToneMapping', 'CustomToneMapping')
    .replace('color = agxDefaultContrastApprox( color );', `
      color = 0.9719 / pow(1.0 + exp(-11.6519 * (color - 0.6381)), vec3(0.914)) + 0.0213;
      color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.0683);`);
  const plain = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (agx.includes(plain)) THREE.ShaderChunk.tonemapping_pars_fragment = agx.replace(plain, `${body}\n}`);
  renderer.toneMapping = THREE.CustomToneMapping;
}
