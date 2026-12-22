import * as THREE from 'three';
import type { Surfaces } from '../render/surfaces';
import { Forest } from './forest';
import { Grass } from './grass';
import { buildWater } from './lake';
import { noiseTexture, type OutdoorUniforms } from './shared';
import { buildRidges, buildTerrain } from './terrain';

export interface OutdoorAssets {
  plants: THREE.Group;
  tex: Record<'cardsColor' | 'cardsNormal' | 'farColor' | 'farNormal', THREE.Texture>;
  groundLight: THREE.Texture;
  groundSun: THREE.Texture;
}

/** Everything outside the house: ground, grass, woods, lake, ridges. */
export class Outdoors {
  readonly group = new THREE.Group();
  readonly forest: Forest;
  readonly grass: Grass;
  readonly water: THREE.Mesh;
  readonly uniforms: OutdoorUniforms;

  constructor(a: OutdoorAssets, surfaces: Surfaces, toSun: THREE.Vector3, sun: THREE.Color, shadowCentre: THREE.Vector3, hideInWater: THREE.Object3D[]) {
    this.uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, groundLight: { value: a.groundLight }, groundSun: { value: a.groundSun }, shadowCentre: { value: shadowCentre } };
    const noise = noiseTexture(512, 5, 4242);
    this.forest = new Forest(a.plants, a.tex, surfaces, this.uniforms);
    this.grass = new Grass(this.uniforms, noise, surfaces);
    this.water = buildWater(this.uniforms, noise, toSun, sun, () => [this.grass.group, ...hideInWater]);
    this.group.add(buildTerrain(surfaces, this.uniforms, noise), buildRidges(), this.forest.group, this.grass.group, this.water);
  }

  update(dt: number, eye: THREE.Vector3): void {
    this.uniforms.time.value += dt;
    this.uniforms.eye.value.copy(eye);
    this.forest.update(eye);
    this.grass.update(eye);
  }
}
