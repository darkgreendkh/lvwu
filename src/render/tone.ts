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

/** three mixes fog in after the tone curve, at one brightness for every exposure. That suits blue haze on a sunny day; rain and
 *  snow are lit by the sky, so there (marked by a negative density) the colour is light and goes through the curve like the rest. */
export function installSkyFog(): void {
  const line = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
  THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(line, `vec3 haze = fogColor;
    #if defined( TONE_MAPPING ) && defined( FOG_EXP2 )
      if (fogDensity < 0.0) haze = linearToOutputTexel(vec4(toneMapping(sRGBTransferEOTF(vec4(fogColor, 1.0)).rgb), 1.0)).rgb;
    #endif
    #ifdef FOG_EXP2
      // Falling water thickens evenly with distance, sooner than haze does.
      if (fogDensity < 0.0) fogFactor = 1.0 - exp(fogDensity * vFogDepth);
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, fogFactor);`);
}
