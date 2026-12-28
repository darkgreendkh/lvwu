import * as THREE from 'three';
import type { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Surfaces } from '../render/surfaces';
import { GROUND_COVER, type SceneSpec } from '../scenes';
import { Bamboo } from './Bamboo';
import { Forest } from './forest';
import { Grass } from './grass';
import { buildWater, type Struck } from './lake';
import { noiseTexture, viewWedge, type OutdoorUniforms } from './shared';
import { Litter } from './litter';
import { COVER, buildRidges, buildTerrain } from './terrain';
import { Undergrowth } from './undergrowth';
import { buildWaterweed } from './waterweed';
import { NightSky, buildFireflies } from './nightsky';
import { glasshouseDistance } from '../layout/glasshouse';
import { porchDistance } from '../layout/porch';
import { undergrowth } from '../layout/undergrowth';
import { groundHeight } from '../layout/grounds';
import { setSeason } from '../weather/season';
import { WEATHER } from '../weather/state';
import type { Gap } from '../world/rooms';

export interface OutdoorAssets {
  plants: THREE.Group;
  tex: PlantPictures;
}
/** What leaves, twigs and far trees look like in one season. */
export type PlantPictures = Record<'cardsColor' | 'cardsNormal' | 'farColor' | 'farNormal', THREE.Texture>;

/** Fine twigs and small leaves need a gentler cut than a summer crown, or they vanish with distance. */
const CUT: Record<SceneSpec['plants'], number> = { spring: 0.75, summer: 1, autumn: 0.9, winter: 0.55 };

/** Everything outside the house: ground, grass, woods, lake, ridges. */
export class Outdoors {
  readonly group = new THREE.Group();
  readonly forest: Forest;
  readonly bamboo: Bamboo;
  readonly grass: Grass;
  readonly undergrowth: Undergrowth;
  readonly litter: Litter;
  readonly water: THREE.Mesh;
  private readonly weed: THREE.Mesh;
  readonly night: NightSky;
  /** On warm clear nights; left out of the rooms' reflections. */
  readonly fireflies: THREE.Points;
  readonly uniforms: OutdoorUniforms;

  constructor(a: OutdoorAssets, ground: { light: THREE.Texture; sun: THREE.Texture }, private readonly surfaces: Surfaces, toSun: THREE.Vector3, sun: THREE.Color, shadowCentre: THREE.Vector3, hideInWater: () => THREE.Object3D[]) {
    this.uniforms = { time: WEATHER.clock, eye: { value: new THREE.Vector3() }, groundLight: { value: ground.light }, groundSun: { value: ground.sun }, shadowCentre: { value: shadowCentre } };
    const noise = noiseTexture(512, 5, 4242);
    WEATHER.patches.value = noise;
    this.forest = new Forest(a.plants, a.tex, surfaces, this.uniforms);
    this.bamboo = new Bamboo(this.uniforms);
    this.grass = new Grass(this.uniforms, noise, surfaces);
    this.undergrowth = new Undergrowth(a.plants, a.tex, noise, surfaces, this.uniforms);
    this.litter = new Litter(a.tex, surfaces, this.uniforms, toSun, sun);
    this.weed = buildWaterweed(this.uniforms);
    this.water = buildWater(this.uniforms, noise, toSun, sun, () => [this.grass.group, this.weed, ...hideInWater()]);
    this.night = new NightSky(toSun, noise);
    // Where flowers and ferns grow, as far from the glasshouse as a firefly strays.
    const haunts = undergrowth().filter((p) => /flower|fern|reed/.test(p.kind) && Math.hypot(p.x - 1, p.z - 8) < 34 && glasshouseDistance(p.x, p.z) > 1.5 && porchDistance(p.x, p.z) > 1.5).filter((_, i) => i % 7 === 0);
    this.fireflies = buildFireflies(haunts.map((p) => ({ x: p.x, y: groundHeight(p.x, p.z), z: p.z })));
    this.group.add(this.night.group, this.fireflies, buildTerrain(surfaces, this.uniforms, noise), buildRidges(noise), this.forest.group, this.bamboo.group, this.undergrowth.group, this.grass.group, this.litter.group, this.weed, this.water);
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
    const sorted = [this.undergrowth.update(eye, wedge, turned), this.bamboo.update(eye, wedge, turned)].some(Boolean);
    this.grass.update(eye, wedge, turned || gaps !== this.gaps, gaps);
    this.gaps = gaps;
    return sorted;
  }

  /** Something strikes the lake there: rings spread. */
  strike(x: number, z: number, force: number): void { (this.water.userData.struck as Struck).add(x, z, this.uniforms.time.value, force); }

  /** Whether the shadow picture is about to be drawn anew: the plants that are there only to throw shadows are left out of every other frame. */
  shade(on: boolean): void { this.forest.shading = this.bamboo.shading = this.undergrowth.shading = this.water.userData.busy = on; }

  /** Another season: new pictures on the same plants, other things on the ground. */
  wear(tex: PlantPictures, plants: SceneSpec['plants']): void {
    setSeason(plants);
    this.litter.lie(plants, tex);
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      const kind = m?.userData.wears as 'cards' | 'far' | undefined;
      if (!m || !kind) return;
      m.map = tex[`${kind}Color`]; m.normalMap = tex[`${kind}Normal`];
      m.alphaTest = (m.userData.cut ??= m.alphaTest) as number * CUT[plants];
    });
    const cover = GROUND_COVER[plants];
    if (cover) for (const k of ['color', 'normal'] as const) COVER[k].value = this.surfaces.texture(cover, k, false);
    this.undergrowth.plants = plants;
    // Died back under the ice.
    this.weed.visible = plants !== 'winter';
    this.forest.turn();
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
