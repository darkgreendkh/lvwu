import * as THREE from 'three';
import { FRAME, PLAYER } from './config';
import { Input } from './core/Input';
import { InteractionSystem } from './interact/InteractionSystem';
import { PhysicsWorld, initPhysics } from './physics/PhysicsWorld';
import { PlayerController } from './player/PlayerController';
import { Hud } from './ui/Hud';
import { STILLS, VIEWS, type View } from './views';
import { World } from './world/World';
import { loadAssets, loadScene, type Assets } from './render/assets';
import { expose, installSkyFog, installToneMapping } from './render/tone';
import { installSoftShadows } from './render/shadows';
import { Footsteps } from './audio/Footsteps';
import { Sound, type Cue } from './audio/Sound';
import { levelsAt, surfaceAt } from './audio/soundscape';
import { expandHouse } from './layout/house';
import { QUALITY, loadSettings, saveSettings } from './settings';
import { isMade, isSeason, isWeather, sceneId, sceneName, type Season, type Weather } from './scenes';
import { WallSwitch } from './world/Circuit';
import { Lamp } from './world/Lamp';

const rad = THREE.MathUtils.degToRad;

async function start(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const viewId = params.get('view');
  const debug = params.has('debug');
  const canvas = document.querySelector<HTMLCanvasElement>('#app')!;
  await initPhysics();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const settings = loadSettings();
  const asked = params.get('quality');
  if (asked === 'high' || asked === 'medium') settings.quality = asked;
  // The address can name a scene for this visit; it is not remembered.
  const now = { season: settings.season, weather: settings.weather };
  const [season, weather] = [params.get('season') ?? now.season, params.get('weather') ?? now.weather];
  if (isSeason(season) && isWeather(weather) && isMade(season, weather)) Object.assign(now, { season, weather });
  const sharpness = (): number => Math.min(devicePixelRatio, QUALITY[settings.quality].pixelRatio);
  renderer.setPixelRatio(sharpness());

  const camera = new THREE.PerspectiveCamera(PLAYER.fovDeg, 1, 0.05, 1200);
  const physics = new PhysicsWorld();
  const player = new PlayerController(camera);
  const world = new World(physics, { sit: (s) => player.sit(s), isSitting: () => player.sitting });
  const input = new Input(canvas);
  const sound = new Sound(settings.volume);
  const hud = new Hud(() => { sound.unlock(); input.requestLock(); }, settings, now, (what) => {
    if (what === 'volume') sound.setVolume(settings.volume);
    else if (what === 'season') { void change(); return; }
    else { renderer.setPixelRatio(sharpness()); world.setQuality(settings.quality); }
    saveSettings(settings);
  });
  let assets: Assets | null = null;
  let order = 0;
  /** Brings in the season and weather picked on the pause page. The last pick wins; a failure leaves everything as it was. */
  const change = async (): Promise<void> => {
    const mine = ++order;
    if (!assets) return;
    const wish = { ...now };
    const showing = { season: settings.season, weather: settings.weather };
    hud.setLoading(`正在换成${sceneName(wish.season, wish.weather)}…`);
    try {
      const next = await loadScene(sceneId(wish.season, wish.weather), assets.stamps, assets.surfaces, world.sceneAssets);
      if (mine !== order) { next.dispose(world.sceneAssets); return; }
      // Let the message show before the picture stands still for a moment.
      await new Promise((r) => setTimeout(r, 30));
      if (mine !== order) { next.dispose(world.sceneAssets); return; }
      world.enter(next, renderer);
      Object.assign(settings, wish);
      saveSettings(settings);
      hud.setHint(null);
    } catch (err) {
      if (mine !== order) return;
      console.error(err);
      Object.assign(now, showing);
      hud.showScene();
      hud.setHint(`${sceneName(wish.season, wish.weather)}没能加载，先留在原来的天气`);
    }
    hud.setLoading(null);
  };
  world.fire.onChange = (lit) => { if (lit) sound.play('match', { at: world.fire.object.position }); };
  world.awning.onMove = () => { for (const [delay, gain] of [[0, 1], [900, 0.7], [2100, 0.6]]) setTimeout(() => sound.play('cloth', { at: { x: -1.4, y: 8.7, z: 2 }, gain }), delay); };
  const interaction = new InteractionSystem(hud, (item) => { if (item instanceof Lamp || item instanceof WallSwitch) sound.play('switch', { at: item.object.getWorldPosition(new THREE.Vector3()) }); });
  for (const d of world.doors) {
    const at = { x: d.threshold.x, y: d.threshold.y + 1, z: d.threshold.z };
    d.onMove = (what) => {
      if (d.spec.type === 'slider') { if (what !== 'latch') sound.play('slide', { at }); }
      else if (what !== 'close') sound.play(what === 'open' ? 'doorOpen' : 'doorClose', { at });
    };
  }
  player.onSitChange = ({ sitting, seatId }) => {
    const cue: Cue = !sitting ? 'cloth' : /sofa|armchair/.test(seatId ?? '') ? 'cushion' : seatId?.includes('chair') ? 'chair' : 'cloth';
    sound.play(cue, { gain: sitting ? 1 : 0.6 });
  };
  const rugs = [
    ...expandHouse().furniture.filter((f) => f.type === 'rug').map((f) => ({ x: f.base[0], y: f.base[1], z: f.base[2], w: f.size[0], d: f.size[2] })),
    // The study rug and the corridor runner belong to the fixed parts (blender/upstairs.py).
    { x: 3.7, y: 3.3, z: 2.35, w: 2.9, d: 1.7 }, { x: 2.8, y: 3.3, z: -0.16, w: 4.4, d: 0.8 },
  ];
  const steps = new Footsteps((weight) => { const { surface, soft } = surfaceAt(player.position, rugs, world.snowAt(player.position)); sound.step(surface, soft, weight); });
  input.onLockChange((on) => {
    hud.setPaused(!on);
    sound.setPaused(!on);
    hud.setHint(on && input.dragLook ? '这个浏览器不能锁定鼠标：按住左键拖动转视角，Esc 暂停' : null);
  });

  const go = (v: View): void => {
    player.teleport(new THREE.Vector3(...v.feet), rad(v.yaw));
    player.setAngles(rad(v.yaw), rad(v.pitch ?? 0));
  };
  player.attach(physics, { position: new THREE.Vector3(...VIEWS[0].feet), yaw: rad(VIEWS[0].yaw) });
  go(VIEWS[0]);
  addEventListener('keydown', (e) => {
    const v = /^Digit[1-9]$/.test(e.code) ? VIEWS[Number(e.code.slice(5)) - 1] : undefined;
    if (v && input.active) go(v);
  });

  // Fixed pictures: a named spot, or plan1..3 = a storey cut open and seen from above (north up).
  const plan = /^plan([123])$/.exec(viewId ?? '');
  let still = [...VIEWS, ...STILLS].find((v) => v.id === viewId);
  let shot: THREE.Camera = camera;
  if (plan) {
    const cut = [0.3, 3.3, 6.3][Number(plan[1]) - 1] + 2.05;
    const top = new THREE.OrthographicCamera(-8, 8, 5, -5, 0.1, 60);
    top.position.set(0.75, 40, 0.3);
    top.up.set(0, 0, -1);
    top.lookAt(0.75, 0, 0.3);
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cut)];
    world.surroundings.visible = false;
    world.addSection(cut);
    shot = top;
  }
  if (plan || viewId) hud.hide();

  // The finished rooms; `?white=1` stays with the whitebox, and so does a copy without the generated files.
  if (!params.has('white') && !plan) {
    hud.setLoading('正在布置房间…');
    // Downloads still running after a failure must not bring the message back.
    let loading = true;
    try {
      const got = await loadAssets(renderer, world.usable(), sceneId(now.season, now.weather), (done, total) => loading && hud.setLoading(`正在布置房间… ${Math.round((done / total) * 100)}%`));
      installToneMapping(renderer);
      installSkyFog();
      installSoftShadows();
      world.dress(got.assets, got.scene, renderer);
      assets = got.assets;
      world.setQuality(settings.quality);
      renderer.shadowMap.autoUpdate = false;
    } catch (err) {
      console.error(err);
      hud.setHint('精装素材缺失或损坏，先显示白模。运行 npm run assets 可重新生成');
    }
    loading = false;
    hud.setLoading(null);
    // Another scene may have been picked while the first one came in.
    if (assets && world.sceneId !== sceneId(now.season, now.weather)) void change();
  }

  const resize = (): void => {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (shot instanceof THREE.OrthographicCamera) {
      const half = Math.max(8.8, (6.2 * w) / h);
      shot.left = -half; shot.right = half;
      shot.top = (half * h) / w; shot.bottom = -shot.top;
      shot.updateProjectionMatrix();
    }
  };
  addEventListener('resize', resize);
  resize();

  renderer.info.autoReset = false;
  let first = true;
  const outside = world.doors.filter((d) => ['slider', 'entry', 'terrace'].includes(d.id));
  const frame = (dt: number): void => {
    // Counted over the whole frame: shadows, the lake's mirror picture and the view itself.
    renderer.info.reset();
    const active = input.active;
    if (still) {
      camera.position.set(still.feet[0], Math.max(still.feet[1], -50) + PLAYER.eyeHeight, still.feet[2]);
      camera.rotation.set(rad(still.pitch ?? 0), rad(still.yaw), 0, 'YXZ');
      world.update(first ? 0 : dt, new THREE.Vector3(...still.feet), camera);
      first = false;
    } else if (plan) {
      world.update(dt, new THREE.Vector3(0, 0, 0));
    } else {
      player.update(dt, input.moveInput(), input.consumeMouseDelta(), active);
      world.update(dt, player.position, camera);
      physics.step(dt);
      if (!player.sitting) steps.update(dt, player.position, player.onGround);
      sound.update(levelsAt(player.position, outside.map((d) => ({ ...d.threshold, open: d.openness })), world.airs), camera);
      interaction.exposure = world.exposure;
      interaction.update(camera, physics, world.interactables, input.consumeInteract(), active && !player.sitting);
    }
    expose(renderer, world.exposure, world.view);
    if (world.shadowsStale) { renderer.shadowMap.needsUpdate = true; world.shadowsStale = false; }
    renderer.render(world.scene, shot);
  };

  let last = performance.now();
  let smooth = 16;
  renderer.setAnimationLoop((now) => {
    const ms = now - last;
    last = now;
    frame(Math.min(FRAME.maxDt, Math.max(0, ms / 1000)));
    if (!debug) return;
    smooth += (ms - smooth) * 0.05;
    const p = player.position;
    const { calls, triangles } = renderer.info.render;
    hud.setStats(`${(1000 / smooth).toFixed(0)} fps  ${calls} draws  ${(triangles / 1000).toFixed(0)}k tris\n${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`);
  });

  if (debug) {
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    Object.assign(window, {
      __lvwu: { surfaces: assets?.surfaces,
        player, world, camera, sound, renderer,
        /** Same as picking it on the pause page. */
        pick(season: Season, weather: Weather): Promise<void> { Object.assign(now, { season, weather }); hud.showScene(); return change(); },
        go: (id: string) => go([...VIEWS, ...STILLS].find((v) => v.id === id)!),
        /** Moves the fixed camera of a `?view=` page without reloading. */
        look(to: string | View): void { still = typeof to === 'string' ? [...VIEWS, ...STILLS].find((v) => v.id === to)! : to; first = true; },
        /** Lays pictures of several spots over the page, `columns` in a row, to compare them at a glance. No spots: takes them away. */
        sheet(ids: (string | View)[] = [], columns = 3): void {
          document.querySelector('#sheet')?.remove();
          if (!ids.length) return;
          const c = document.createElement('canvas'); const w = Math.floor(innerWidth / columns); const h = Math.round((w * innerHeight) / innerWidth);
          Object.assign(c, { id: 'sheet', width: w * columns * 2, height: h * Math.ceil(ids.length / columns) * 2 });
          c.style.cssText = `position:fixed;inset:0;z-index:99;width:${w * columns}px`;
          const pen = c.getContext('2d')!; pen.font = '24px sans-serif'; pen.fillStyle = 'red';
          ids.forEach((id, i) => {
            still = typeof id === 'string' ? [...VIEWS, ...STILLS].find((v) => v.id === id)! : id; first = true;
            for (let k = 0; k < 3; k++) frame(1 / 60);
            const [x, y] = [(i % columns) * w * 2, Math.floor(i / columns) * h * 2];
            pen.drawImage(renderer.domElement, x, y, w * 2, h * 2); pen.fillText(still.name, x + 10, y + 30);
          });
          document.body.append(c);
        },
        /** Mean milliseconds per frame over `n` frames at 1920x1080, waiting for the GPU. */
        bench(n = 60): number {
          renderer.setPixelRatio(1);
          renderer.setSize(1920, 1080, false);
          const run = (k: number): number => {
            const t = performance.now();
            for (let i = 0; i < k; i++) { frame(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); }
            return (performance.now() - t) / k;
          };
          run(5);
          const ms = run(n);
          renderer.setPixelRatio(sharpness());
          resize();
          return ms;
        },
        info: () => ({ ...renderer.info.render }),
        /** A repeatable picture from a named spot: same size, wind and rain at a fixed moment. */
        shot(id: string | View, time = 0, width = 1280): string {
          renderer.setPixelRatio(1);
          renderer.setSize(width, Math.round((width * 9) / 16), false);
          camera.aspect = 16 / 9;
          camera.updateProjectionMatrix();
          still = typeof id === 'string' ? [...VIEWS, ...STILLS].find((v) => v.id === id)! : id;
          world.clock = time;
          for (let i = 0; i < 2; i++) { first = true; frame(0); }
          // Leaf edges leave the canvas half transparent; over black, as on the page, that does not show.
          const flat = document.createElement('canvas');
          flat.width = canvas.width; flat.height = canvas.height;
          flat.getContext('2d', { alpha: false })!.drawImage(canvas, 0, 0);
          const picture = flat.toDataURL('image/png');
          renderer.setPixelRatio(sharpness());
          resize();
          return picture;
        },
      },
    });
  }
}

start().catch((err: unknown) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:0;margin:auto;height:2em;text-align:center">打不开场景，请换用新版 Chrome 或 Edge，并确认已开启硬件加速。</p>');
});
