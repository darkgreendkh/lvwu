import * as THREE from 'three';
import { HUT, OUTER, type Rect } from '../layout/house';

/** Metres outside a rectangle on the plan, negative inside it. */
const beside = (r: Rect): string => `max(abs(p.x - ${((r.x0 + r.x1) / 2).toFixed(3)}) - ${((r.x1 - r.x0) / 2).toFixed(3)}, abs(p.z - ${((r.z0 + r.z1) / 2).toFixed(3)}) - ${((r.z1 - r.z0) / 2).toFixed(3)})`;

/** Blender's AgX with its "Medium High Contrast" look, fitted to pictures Blender wrote itself (rms error 1.3%),
 *  so renders from both sides can be compared directly. */
export function installToneMapping(renderer: THREE.WebGLRenderer): void {
  const agx = THREE.ShaderChunk.tonemapping_pars_fragment;
  const body = agx.slice(agx.indexOf('vec3 AgXToneMapping( vec3 color ) {')).split('\n}')[0]
    .replace('AgXToneMapping', 'CustomToneMapping')
    // Sunlit walls and floors indoors: the eye takes the glare down and still sees their grain. Fades out toward the door.
    .replace('color *= toneMappingExposure;', `color *= toneMappingExposure;
      float glare = max(dot(color, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float over = max(glare - 0.9, 0.0);
      color *= mix(1.0, (glare - over + over / (1.0 + over / 1.5)) / glare, smoothstep(0.0, 0.5, 1.0 - toneMappingRatio));`)
    .replace('color = agxDefaultContrastApprox( color );', `
      color = 0.9719 / pow(1.0 + exp(-11.6519 * (color - 0.6381)), vec3(0.914)) + 0.0213;
      color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.0683);
      // In the dark eyes see hardly any colour, and what there is looks bluish.
      if (toneMappingNight < 0.0) {
        float seen = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(0.90, 1.0, 1.16) * seen, color, 0.42 + 0.58 * smoothstep(0.05, 0.30, seen));
      }`);
  const plain = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (agx.includes(plain)) {
    const [head, rest] = agx.replace(plain, `${body}\n}`).split('uniform float toneMappingExposure;');
    THREE.ShaderChunk.tonemapping_pars_fragment = head + EXPOSURE_GLSL + rest.replaceAll('toneMappingExposure', 'exposureHere()').replaceAll('toneMappingRatio', 'toneMappingExposure.y').replaceAll('toneMappingNight', 'toneMappingExposure.w');
  }
  renderer.toneMapping = THREE.CustomToneMapping;
}

/** Eyes get used to a dim room and to the bright day in its window at the same time; one exposure for the whole picture cannot.
 *  So everything beyond the walls has its own. x: here, y: beyond the walls, next to x; zw: picture size in pixels, z negative on misty mornings, w negative at night. */
const EXPOSURE_GLSL = /* glsl */`
uniform vec4 toneMappingExposure;
uniform mat4 projectionMatrix;
// Where in the world this pixel lies.
vec3 placeHere() {
  vec2 at = gl_FragCoord.xy / abs(toneMappingExposure.zw) * 2.0 - 1.0;
  vec3 ray = vec3((at + vec2(projectionMatrix[2][0], projectionMatrix[2][1])) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.0);
  return ray / gl_FragCoord.w * mat3(viewMatrix) + cameraPosition;
}
// Morning mist: a thin layer that lies on the lake (at -1 m) and thins out upward, golden toward the low sun (azimuth 112 in layout/scenes.json).
vec3 lowMist(vec3 seen) {
  vec3 p = placeHere(); vec3 way = p - cameraPosition; float far = length(way);
  float a = max(cameraPosition.y + 1.0, 0.0) / 1.7; float b = max(p.y + 1.0, 0.0) / 1.7;
  float mean = abs(b - a) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
  float drifts = 1.0 + 0.45 * sin(p.x * 0.11 + 1.7 * sin(p.z * 0.07)) * sin(p.z * 0.09 + 1.3);
  float thick = min(0.72, 1.0 - exp(-0.05 * drifts * mean * max(0.0, far - 12.0)));
  float sunward = smoothstep(0.1, 1.0, dot(normalize(way.xz + 1e-5), vec2(0.927, 0.375)));
  return mix(seen, mix(vec3(0.62, 0.67, 0.74), vec3(0.90, 0.78, 0.63), sunward), thick);
}
float exposureHere() {
  if (toneMappingExposure.y == 1.0) return toneMappingExposure.x;
  float beyond = 1.0;
  // The sky is drawn at the very back.
  if (gl_FragCoord.z < 0.999999) {
    vec3 p = placeHere();
    float out_ = ${beside(OUTER)};
    // On the roof only the stair hut is indoors.
    if (p.y > 6.2) out_ = ${beside(HUT)};
    beyond = smoothstep(0.05, 0.25, out_);
  }
  return toneMappingExposure.x * mix(1.0, toneMappingExposure.y, beyond);
}`;

const size = new THREE.Vector2();
const exposure = new THREE.Vector4();

/** Sets both exposures for the next picture on the canvas. */
export function expose(renderer: THREE.WebGLRenderer, here: number, beyond: number, night = false, mist = false): void {
  // The plain grey model keeps three's own tone curve.
  if (renderer.toneMapping !== THREE.CustomToneMapping) { renderer.toneMappingExposure = here; return; }
  renderer.getDrawingBufferSize(size);
  exposure.set(here, Math.abs(beyond / here - 1) < 1e-3 ? 1 : beyond / here, mist ? -size.x : size.x, night ? -size.y : size.y);
  // three hands the value to the shader as it is; the shader above takes four numbers.
  renderer.toneMappingExposure = exposure as unknown as number;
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
      // Reckoned by the square of the distance the farthest hills would be one flat colour. Out there haze thickens evenly, and turns bluer.
      else if (vFogDepth > 350.0) {
        float near = fogDensity * 350.0; float past = vFogDepth - 350.0;
        fogFactor = 1.0 - exp(-near * near - 0.75 * fogDensity * past);
        haze *= mix(vec3(1.0), vec3(0.90, 0.985, 1.08), smoothstep(0.0, 500.0, past));
      }
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, fogFactor);
    #if defined( TONE_MAPPING ) && defined( FOG_EXP2 )
      if (toneMappingExposure.z < 0.0) gl_FragColor.rgb = lowMist(gl_FragColor.rgb);
    #endif`);
}
