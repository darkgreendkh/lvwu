import * as THREE from 'three';
import type { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Surfaces } from '../render/surfaces';
import { Forest } from './forest';
import { Grass } from './grass';
import { buildWater } from './lake';
import { noiseTexture, viewWedge, type OutdoorUniforms } from './shared';
import { SNOW, buildRidges, buildTerrain } from './terrain';
import { Undergrowth } from './undergrowth';
import { WEATHER } from '../weather/state';
import type { Gap } from '../world/rooms';

export interface OutdoorAssets {
  plants: THREE.Group;
  tex: PlantPictures;
}
/** What leaves, twigs and far trees look like in one season. */
export type PlantPictures = Record<'cardsColor' | 'cardsNormal' | 'farColor' | 'farNormal', THREE.Texture>;

/** Everything outside the house: ground, grass, woods, lake, ridges. */
export class Outdoors {
  readonly group = new THREE.Group();
  readonly forest: Forest;
  readonly grass: Grass;
  readonly undergrowth: Undergrowth;
  readonly water: THREE.Mesh;
  readonly uniforms: OutdoorUniforms;

  constructor(a: OutdoorAssets, ground: { light: THREE.Texture; sun: THREE.Texture }, private readonly surfaces: Surfaces, toSun: THREE.Vector3, sun: THREE.Color, shadowCentre: THREE.Vector3, hideInWater: () => THREE.Object3D[]) {
    this.uniforms = { time: WEATHER.clock, eye: { value: new THREE.Vector3() }, groundLight: { value: ground.light }, groundSun: { value: ground.sun }, shadowCentre: { value: shadowCentre } };
    const noise = noiseTexture(512, 5, 4242);
    WEATHER.patches.value = noise;
    this.forest = new Forest(a.plants, a.tex, surfaces, this.uniforms);
    this.grass = new Grass(this.uniforms, noise, surfaces);
    this.undergrowth = new Undergrowth(a.plants, a.tex, noise, surfaces, this.uniforms);
    this.water = buildWater(this.uniforms, noise, toSun, sun, () => [this.grass.group, ...hideInWater()]);
    this.group.add(buildTerrain(surfaces, this.uniforms, noise), buildRidges(noise), this.forest.group, this.undergrowth.group, this.grass.group, this.water);
  }

  /** `gaps`: the windows grass can be seen through, or null outdoors. Without a camera everything round the player is kept, for pictures taken in all directions.
   *  True when the set of plants that throw shadows may have changed. */
  update(dt: number, eye: THREE.Vector3, camera: THREE.PerspectiveCamera | null, gaps: Gap[] | null = null): boolean {
    this.uniforms.time.value += dt;
    this.uniforms.eye.value.copy(eye);
    const wedge = viewWedge(camera, eye);
    // The wedge has 8 degrees to spare on each side; refill the lists before that is used up.
    const turned = Math.acos(Math.min(1, wedge.dx * this.dx + wedge.dz * this.dz)) > 0.06 || Math.abs(wedge.half - this.half) > 0.04;
    if (turned) { this.dx = wedge.dx; this.dz = wedge.dz; this.half = wedge.half; }
    this.forest.update(dt, eye, wedge, turned);
    const sorted = this.undergrowth.update(eye, wedge, turned);
    this.grass.update(eye, wedge, turned || gaps !== this.gaps, gaps);
    this.gaps = gaps;
    return sorted;
  }

  /** New pictures on the same plants. Bare twigs are finer than leaves: they need a gentler cut or they vanish with distance. */
  wear(tex: PlantPictures, winter: boolean): void {
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      const kind = m?.userData.wears as 'cards' | 'far' | undefined;
      if (!m || !kind) return;
      m.map = tex[`${kind}Color`]; m.normalMap = tex[`${kind}Normal`];
      m.alphaTest = (m.userData.cut ??= m.alphaTest) as number * (winter ? 0.55 : 1);
    });
    if (winter) for (const k of ['color', 'normal'] as const) SNOW[k].value = this.surfaces.texture('snow', k, false);
    this.undergrowth.winter = winter;
    this.forest.bare = winter;
    this.grass.refresh();
  }

  setQuality(lake: [number, number], grass: number): void {
    (this.water as Reflector).getRenderTarget().setSize(...lake);
    this.grass.density = grass;
    this.grass.refresh();
  }

  private gaps: Gap[] | null = null;
  private dx = 0;
  private dz = 0;
  private half = 0;
}
