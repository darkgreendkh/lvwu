import * as THREE from 'three';
import { FRAME, PLAYER } from './config';
import { Input } from './core/Input';
import type { Interactable } from './interact/Interactable';
import { InteractionSystem } from './interact/InteractionSystem';
import { PhysicsWorld, initPhysics } from './physics/PhysicsWorld';
import { PlayerController } from './player/PlayerController';
import { Acts } from './person/Acts';
import { Walker } from './person/Walker';
import { Hud } from './ui/Hud';
import { Photo, pictureName } from './ui/Photo';
import { STILLS, VIEWS, type View } from './views';
import { World } from './world/World';
import { loadAssets, loadScene, type Assets, type Loaded } from './render/assets';
import { expose, installSkyFog, installToneMapping } from './render/tone';
import { installSoftShadows } from './render/shadows';
import { BodyShadow } from './render/bodyShadow';
import { Finish } from './render/post';
import { compileAll } from './render/twins';
import { Pace, isWeak } from './render/pace';
import { Footsteps } from './audio/Footsteps';
import { PIECES, Sound, type Cue } from './audio/Sound';
import { Folder } from './audio/Folder';
import { Programme } from './audio/Programme';
import { notches } from './audio/songs';
import { levelsAt, surfaceAt } from './audio/soundscape';
import { QUALITY, loadSettings, saveSettings } from './settings';
import { isMade, isSeason, isTime, isWeather, sceneId, sceneName, type Pick, type Season } from './scenes';
import { RUGS } from './world/footing';
import { HEAD_LAYER } from './person/people';
import { Pebbles, grain } from './world/Pebbles';
import { groundSeat } from './world/places';
import { WATER_Y, groundHeight } from './layout/grounds';
import { wanders } from './render/surfaces';
import { WallSwitch } from './world/Circuit';
import { Lamp } from './world/Lamp';
import { insideness, roomAt } from './world/rooms';

const rad = THREE.MathUtils.degToRad;

async function start(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const viewId = params.get('view');
  const debug = params.has('debug');
  const canvas = document.querySelector<HTMLCanvasElement>('#app')!;
  await initPhysics();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const settings = loadSettings();
  const asked = params.get('quality');
  if (asked === 'high' || asked === 'medium') settings.quality = asked;
  // The address can name a scene for this visit; it is not remembered.
  const now: Pick = { season: settings.season, weather: settings.weather, time: settings.time };
  const [season, weather, time] = [params.get('season') ?? now.season, params.get('weather') ?? now.weather, params.get('time') ?? now.time];
  if (isSeason(season) && isWeather(weather) && isTime(time) && isMade(season, weather, time)) Object.assign(now, { season, weather, time });
  const pace = new Pace();
  const sharpness = (): number => Math.min(devicePixelRatio, QUALITY[settings.quality].pixelRatio) * pace.share;
  renderer.setPixelRatio(sharpness());

  const camera = new THREE.PerspectiveCamera(viewId ? PLAYER.fovDeg : settings.fov, 1, 0.05, 1200);
  const physics = new PhysicsWorld();
  // The walker's own eyes; `camera` looks through them, or from behind.
  const eyes = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 1200);
  const player = new PlayerController(eyes);
  const walker = new Walker(physics, player, eyes);
  const world = new World(physics, { sit: (s) => player.sit(s), isSitting: () => player.sitting, feet: () => player.position, eyes: () => eyes });
  const acts = new Acts(physics, player, eyes); walker.acts = acts; walker.onDip = (at) => { if (!world.iceAt(at.x, at.z)) world.strike(at.x, at.z, 0.13); };
  player.stairs = () => walker.footing.tread(player.position.x, player.position.z, player.position.y) !== null;
  walker.footing.snow = (x, y, z) => world.snowLies(x, y, z);
  world.scene.add(walker.person.group); world.company.push(walker.person.group);
  const input = new Input(canvas);
  input.sensitivity = settings.look;
  const sound = new Sound(settings.volume);
  const hud = new Hud(() => { sound.unlock(); input.requestLock(); }, settings, now, (what) => {
    if (what === 'volume') sound.setVolume(settings.volume);
    else if (what === 'look') input.sensitivity = settings.look;
    else if (what === 'fov') { camera.fov = settings.fov; camera.updateProjectionMatrix(); }
    else if (what === 'season') { void change(); return; }
    else if (what === 'person') void embody();
    else { renderer.setPixelRatio(sharpness()); world.setQuality(settings.quality); }
    saveSettings(settings);
  });
  let assets: Assets | null = null;
  let furnish: Loaded['rest'] | null = null;
  const named = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
  if (named && isWeak(String(renderer.getContext().getParameter(named.UNMASKED_RENDERER_WEBGL)))) hud.setNote('浏览器现在用的是集成显卡，画面会卡。电脑若有独立显卡：Windows 设置 → 系统 → 屏幕 → 显示卡，把浏览器设为“高性能”，再重开浏览器。');
  let order = 0;
  /** While a new scene gets ready behind the pause page the picture stands still. */
  let getting = false;
  /** Brings in the season, weather and time of day picked on the pause page. The last pick wins; a failure leaves everything as it was. */
  const watch = (mine: number): THREE.LoadingManager => {
    const manager = new THREE.LoadingManager();
    manager.onProgress = (_url, done, total) => { if (mine === order) hud.setProgress(done / total); };
    return manager;
  };
  /** The stones of the beach that can be picked up: they are lit like whoever carries them. */
  const scatter = async (assets: Assets): Promise<void> => {
    const m = new THREE.MeshStandardMaterial({ color: 0xb8b2a8, map: grain(), roughness: 0.62, envMap: assets.blank }); wanders(m, walker.person.air); const stones = new Pebbles({ ground: groundHeight, ice: (x, z) => world.iceAt(x, z) }, Math.random, m); acts.pebbles = stones;
    await compileAll(renderer, stones.group, camera, world.scene); world.scene.add(stones.group); world.company.push(stones.group); world.interactables.push(stones);
    stones.onTouch = ({ kind, x, z, force }) => {
      const at = { x, y: WATER_Y, z }; const wet = kind === 'skip' || kind === 'sink'; if (wet) world.strike(x, z, 0.35 + 0.65 * force);
      if (kind === 'ice') sound.play('stone', { at, gain: 0.10 + 0.25 * force, pitch: 1.9, outdoors: true }); else sound.play(wet ? 'oar' : 'gravel', { at, gain: (kind === 'sink' ? 0.5 : 0.28) * (0.4 + 0.6 * force), pitch: kind === 'skip' ? 1.9 : 1.25, outdoors: true });
    };
  };
  /** Brings in the body of whoever was picked, dressed for the season. Without it one walks about as nobody. */
  const embody = async (): Promise<void> => {
    if (!assets || viewId) return;
    try { (await walker.dress(settings.person, world.sceneId!.split('-')[0] as Season, { surfaces: assets.surfaces, blank: assets.blank, renderer, camera, scene: world.scene }))?.(); if (!acts.pebbles) await scatter(assets); } catch (err) { console.error(err); }
  };
  const change = async (): Promise<void> => {
    const mine = ++order;
    if (!assets) return;
    const wish = { ...now };
    const showing: Pick = { season: settings.season, weather: settings.weather, time: settings.time };
    hud.setLoading(`正在换成${sceneName(wish.season, wish.weather, wish.time)}`, 0);
    try {
      const next = await loadScene(sceneId(wish.season, wish.weather, wish.time), assets.stamps, assets.surfaces, world.sceneAssets, watch(mine));
      if (mine !== order) { next.dispose(world.sceneAssets); return; }
      // Let the message show before the picture stands still for a moment.
      await new Promise((r) => setTimeout(r, 30));
      if (mine !== order) { next.dispose(world.sceneAssets); return; }
      getting = true;
      acts.reset(); walker.person.weather.reset(); world.enter(next, renderer);
      await lookRound();
      Object.assign(settings, wish);
      saveSettings(settings);
      void embody();
      hud.setHint(null);
    } catch (err) {
      if (mine !== order) return;
      console.error(err);
      Object.assign(now, showing);
      hud.showScene();
      hud.setHint(`${sceneName(wish.season, wish.weather, wish.time)}没能加载，先留在原来的样子`);
    }
    getting = false;
    hud.setLoading(null);
  };
  world.fire.onChange = (lit) => { if (lit) sound.play('match', { at: world.fire.object.position }); };
  world.awning.onMove = () => { for (const [delay, gain] of [[0, 1], [900, 0.7], [2100, 0.6]]) setTimeout(() => sound.play('cloth', { at: { x: -1.4, y: 8.7, z: 2 }, gain }), delay); };
  const interaction = new InteractionSystem(hud, (item) => { if (item instanceof Lamp || item instanceof WallSwitch) sound.play('switch', { at: item.object.getWorldPosition(new THREE.Vector3()) }); });
  interaction.use = (item, spot, then) => acts.use(item, spot, then); acts.say = (text) => hud.flash(text);
  for (const d of world.doors) {
    const at = { x: d.threshold.x, y: d.threshold.y + 1, z: d.threshold.z };
    d.onMove = (what) => {
      if (d.spec.type === 'slider') { if (what !== 'latch') sound.play('slide', { at }); }
      // The gate is a light thing.
      else if (what !== 'close') sound.play(what === 'open' ? 'doorOpen' : 'doorClose', d.id === 'gate' ? { at, gain: 0.5, pitch: 1.2, outdoors: true } : { at });
    };
  }
  player.onSitChange = ({ sitting }) => {
    if (!sitting && world.household?.boat.aboard) { world.household.boat.leave(); hud.setHint(null); }
    if (!sitting) sound.play('cloth', { gain: 0.6 });
  };
  player.onDown = (id) => { const cue: Cue = /sofa|armchair|bed|lounger|swing/.test(id) ? 'cushion' : id.includes('chair') ? 'chair' : 'cloth'; sound.play(cue, { gain: id === 'rail' || id === 'cat' ? 0.4 : 1 }); if (id === world.swing.seat.id) world.swing.push(); };
  world.swing.onCreak = (gain) => sound.play('rope', { at: world.swing.ropes, gain, outdoors: true, pitch: 0.94 + 0.12 * Math.random() });
  const steps = new Footsteps((weight) => {
    const { surface, soft } = surfaceAt(player.position, RUGS, world.snowAt(player.position));
    sound.step(surface, soft, weight);
    if (surface === 'snow') world.household?.step(player.position, player.yaw);
  });
  walker.onStep = (at, yaw, side, weight) => {
    const { surface, soft } = surfaceAt(player.position, RUGS, world.snowAt(player.position));
    sound.step(surface, soft, weight);
    if (surface === 'snow') world.household?.step({ x: at.x - Math.sin(yaw) * 0.075, y: player.position.y, z: at.z - Math.cos(yaw) * 0.075 }, yaw, side);
  };
  const photo = new Photo(camera, hud, () => settings.fov);
  let shutter = false;
  // The radio: the user's own folder of music, or the pieces it came with.
  const folder = new Folder(); let aimed: Interactable | null = null; let told = false; const notch = notches();
  const programme = new Programme(sound.deck, () => folder.look(), PIECES, (title, note) => {
    const why = told ? '' : folder.state === 'ask' ? `“${folder.name}”要在暂停页重新允许一次。` : folder.state === 'lost' ? `“${folder.name}”找不到了，可以在暂停页重新选。` : '';
    if (why) told = true;
    hud.flash(why ? `${why}先放：${title}` : note + title, why ? 7 : 4);
  });
  if (Folder.possible) {
    folder.onChange = () => hud.showShelf(folder); hud.showShelf(folder);
    hud.onShelf = (wish) => void (async () => {
      if (wish === 'forget') await folder.forget();
      else if (!(await folder[wish]())) return;
      told = false; await programme.reshelve(wish !== 'allow');
    })();
    void folder.recall().then(() => programme.reshelve());
  }
  addEventListener('pagehide', () => programme.keep());
  input.onWheel = (turns) => {
    if (photo.on) photo.zoom(turns);
    else if (aimed && aimed === world.household?.radio) { const step = notch(turns, performance.now()); if (step) programme.turn(step); }
  };
  input.onPress = (code) => {
    const home = world.household; const book = home?.reading;
    if (code === 'KeyV') { if (book && !walker.outside) facing = { yaw: player.yaw, pitch: player.pitch }; return walker.toggle(); }
    if (book) {
      if (code === 'KeyE' || code === 'KeyW' || code === 'KeyS') book.close();
      else if (['Mouse0', 'KeyD', 'ArrowRight', 'Space'].includes(code)) book.turn(1);
      else if (['Mouse2', 'KeyA', 'ArrowLeft'].includes(code)) book.turn(-1);
      if (!book.open) hud.setHint(null);
      return true;
    }
    if (!photo.on && acts.press(code)) return true;
    if (code === 'KeyH') return walker.wave();
    if (code === 'KeyC' && !player.sitting) { const down = player.crouch(); if (!down && player.crouching) hud.flash('上面太低，站不起来'); return true; }
    if (code === 'KeyZ') {
      if (player.sitting) { if (!home?.boat.aboard) player.standUp(); return true; }
      if (!player.afoot || !player.onGround) return true; const at = groundSeat(physics, player.position, player.yaw); if (at) player.sit(at); else hud.flash('这里坐不下'); return true;
    }
    if (code === 'Space' && !player.sitting) { player.jump(); return true; }
    if (code === 'KeyP') { photo.toggle(); return true; }
    if (photo.on) { if (code === 'Mouse0' || code === 'KeyE') shutter = true; return code === 'Mouse0' || code === 'KeyE'; }
    if (home?.boat.aboard && (code === 'KeyE' || code === 'Mouse0')) {
      if (code === 'KeyE') { if (home.boat.home) player.standUp(); else hud.flash('离栈桥太远了，划回去才能上岸'); }
      return true;
    }
    return false;
  };
  addEventListener('contextmenu', (e) => { if (input.active) e.preventDefault(); });
  /** How to go on with what one is at, where that is not plain. */
  const doing = (): string | null => (world.household?.reading ? '左键 往后翻　右键 往前翻　E 合上' : world.household?.boat.aboard ? 'W S 划船　A D 转弯　划回栈桥边按 E 上岸' : world.household?.kettle.mug.held ? '左键 喝一口　E 对着桌面放下' : acts.pebbles?.held ? '左键 朝湖面扔出去' : null);
  /** The way one faced when one went to look at oneself reading. */
  let facing = { yaw: 0, pitch: 0 }; let drinks = false; let carries = false;
  input.onLockChange((on) => {
    hud.setPaused(!on);
    sound.setPaused(!on);
    hud.setHint(on ? doing() ?? (input.dragLook ? '这个浏览器不能锁定鼠标：按住左键拖动转视角，Esc 暂停' : null) : null);
  });

  const go = (v: View): void => {
    if (world.household?.reading) world.household.reading.close(); acts.reset();
    player.teleport(new THREE.Vector3(...v.feet), rad(v.yaw));
    player.setAngles(rad(v.yaw), rad(v.pitch ?? 0));
  };
  player.attach(physics, { position: new THREE.Vector3(...VIEWS[0].feet), yaw: rad(VIEWS[0].yaw) });
  go(VIEWS[0]);
  addEventListener('keydown', (e) => {
    const v = /^Digit[0-9]$/.test(e.code) ? VIEWS[(Number(e.code.slice(5)) + 9) % 10] : undefined;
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
    hud.setLoading('正在铺开湖面和树林', 0);
    // Downloads still running after a failure must not bring the message back.
    let loading = true;
    try {
      const got = await loadAssets(renderer, world.usable(), sceneId(now.season, now.weather, now.time), (done, total) => loading && hud.setLoading('正在铺开湖面和树林', done / total));
      installToneMapping(renderer);
      installSkyFog();
      installSoftShadows();
      world.dress(got.assets, got.scene, renderer);
      assets = got.assets;
      furnish = got.rest;
      world.setQuality(settings.quality);
      renderer.shadowMap.autoUpdate = false;
    } catch (err) {
      console.error(err);
      hud.setHint('精装素材缺失或损坏，先显示白模。运行 npm run assets 可重新生成');
    }
    loading = false;
  }

  const resize = (): void => {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix(); eyes.aspect = camera.aspect;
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
  const shadow = new BodyShadow(renderer, world.sun); walker.person.onDress = (meshes) => shadow.wear(meshes);
  const finish = new Finish();
  let first = true;
  const outside = world.doors.filter((d) => ['slider', 'entry', 'terrace', 'glasshouse'].includes(d.id));
  const frame = (dt: number): void => {
    // Counted over the whole frame: shadows, the lake's mirror picture and the view itself.
    renderer.info.reset();
    const active = input.active;
    if (still || plan) { walker.person.group.visible = false; camera.layers.disable(HEAD_LAYER); }
    if (still) {
      camera.position.set(still.feet[0], Math.max(still.feet[1], -50) + PLAYER.eyeHeight, still.feet[2]);
      camera.rotation.set(rad(still.pitch ?? 0), rad(still.yaw), 0, 'YXZ');
      world.update(first ? 0 : dt, new THREE.Vector3(...still.feet), camera);
      first = false;
    } else if (plan) {
      world.update(dt, new THREE.Vector3(0, 0, 0));
    } else {
      const reading = world.household?.reading ?? null; const apart = walker.outside; const beside = reading !== null && apart; walker.gaze = beside ? facing : null;
      if (beside && !walker.follow.on) { const k = Math.exp(-dt / 0.1); player.setAngles(facing.yaw + Math.atan2(Math.sin(player.yaw - facing.yaw), Math.cos(player.yaw - facing.yaw)) * k, facing.pitch + (player.pitch - facing.pitch) * k); }
      hud.aim(!reading);
      input.sensitivity = settings.look * photo.calm;
      photo.update(dt);
      const look = input.consumeMouseDelta();
      player.update(dt, reading ? { forward: 0, right: 0, run: false } : input.moveInput(), reading && !walker.follow.on ? { dx: 0, dy: 0 } : look, active);
      if (reading && !apart) reading.tip(look.dx, look.dy);
      walker.occupied = photo.on || !!reading; walker.person.weather.update(dt, world.fallsOn(player.position)); world.shineOn(dt, walker.person.lamps, player.position); walker.update(dt, camera, (room) => world.roomLight(room));
      const home = world.household; if (home) { home.outside = walker.follow.share; walker.person.air.near.value = home.foremost ? 1 : 0; if (home.kettle.mug.held !== drinks) { drinks = home.kettle.mug.held; hud.setHint(doing()); } }
      if (acts.pebbles && acts.pebbles.held !== carries) { carries = acts.pebbles.held; hud.setHint(doing()); }
      world.update(dt, player.position, camera, walker.from, eyes);
      physics.step(dt);
      if (!player.sitting && !walker.ready) steps.update(dt, player.position, player.onGround);
      sound.update(levelsAt(player.position, outside.map((d) => ({ ...d.threshold, open: d.openness })), world.airs), eyes,
        insideness(player.position) > 0.5 ? roomAt(player.position.x, player.position.y, player.position.z) : null);
      interaction.exposure = world.exposure;
      aimed = interaction.update(camera, physics, player.sitting ? [acts.place] : world.interactables, input.consumeInteract(), active && (!player.sitting || drinks) && !reading && !photo.on, walker.outside ? eyes.position : undefined);
    }
    expose(renderer, world.exposure, world.view, world.sceneAssets?.spec.night, world.sceneAssets?.spec.fog.low);
    if (world.shadowsStale) { renderer.shadowMap.needsUpdate = true; world.shadowsStale = false; }
    if (world.sceneAssets) shadow.update(world.scene, !still && !plan && walker.present ? walker.person.group.position : null);
    finish.shades = QUALITY[settings.quality].shades;
    // Whoever reads sees nothing else sharply, and brings the book close: a longer lens.
    const near = finish.focus; finish.focus = world.household?.held ?? 0;
    if (near > 0 || finish.focus > 0) { camera.fov = world.household!.lens(settings.fov); camera.updateProjectionMatrix(); }
    finish.render(renderer, world.scene, shot, world.dazzle);
    if (shutter) {
      shutter = false;
      photo.save(canvas, pictureName(sceneName(now.season, now.weather, now.time), new Date()));
      hud.shutter(); sound.play('shutter');
    }
  };

  /** Compiles everything, then draws the main spots once out of sight: whatever the graphics card does only at first sight of a thing is done before one walks up to it. */
  async function lookRound(): Promise<void> {
    await compileAll(renderer, world.scene, camera);
    if (still || plan) return;
    const spots = ['lakeside', 'deck', 'living', 'kitchen', 'stairs', 'bedroom', 'bath', 'terrace', 'north', 'gate', 'porch', 'glasshouse'];
    for (const id of spots) { still = [...VIEWS, ...STILLS].find((v) => v.id === id)!; first = true; frame(0); }
    still = undefined;
    world.update(0, player.position);
  }
  /** Brings in what stands in the rooms. One can walk about outside meanwhile. */
  async function moveIn(bring: Loaded['rest']): Promise<void> {
    hud.setBusy('屋里的家具还在搬进来…');
    try {
      await world.furnish(await bring(), renderer, camera);
      const home = world.household!;
      home.sound = sound; home.radio.onSwitch = (on) => programme.switch(on); acts.home = home; acts.topAt = (at) => home.topAt(at); world.interactables.push(acts.place);
      home.onPush = (x, z) => player.nudge(x, z);
      home.onRead = () => hud.setHint(doing());
      home.onBoard = (seat) => { player.sit(seat); hud.setHint(doing()); };
      home.onAshore = () => player.teleport(home.boat.seat.standPosition);
      hud.setBusy(null);
    } catch (err) {
      console.error(err);
      hud.setBusy('屋里的东西没能搬进来，刷新页面再试一次');
    }
  }
  if (assets) await lookRound();
  hud.setLoading(null);
  const settled = furnish ? Promise.all([moveIn(furnish), embody()]) : Promise.resolve();
  // A fixed picture shows the finished house or nothing.
  if (still) { await settled; world.unveil(); }
  // Another scene may have been picked while the first one came in.
  if (assets && world.sceneId !== sceneId(now.season, now.weather, now.time)) void change();

  let last = performance.now();
  let smooth = 16;
  renderer.setAnimationLoop((now) => {
    const ms = now - last;
    last = now;
    if (getting) return;
    if (!still && !plan && pace.frame(ms)) renderer.setPixelRatio(sharpness());
    frame(Math.min(FRAME.maxDt, Math.max(0, ms / 1000)));
    if (!debug) return;
    smooth += (ms - smooth) * 0.05;
    const p = player.position;
    const { calls, triangles } = renderer.info.render;
    hud.setStats(`${(1000 / smooth).toFixed(0)} fps  ${calls} draws  ${(triangles / 1000).toFixed(0)}k tris\n${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`);
  });

  if (debug) {
    // Measuring and looking at things begins with everything in place; `&early` does not wait.
    if (!params.has('early')) { await settled; world.unveil(); if (!still && !plan) await lookRound(); }
    const { installTools } = await import('./tools');
    installTools({
      surfaces: assets?.surfaces, player, walker, input, world, camera, sound, renderer, canvas, frame, sharpness, resize,
      show: (v) => { still = v; first = true; },
      step: (v) => { still = v; },
      showing: () => still,
      go,
      pick: (wish) => { Object.assign(now, wish); hud.showScene(); return change(); },
    });
  }
}

start().catch((err: unknown) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:0;margin:auto;height:2em;text-align:center">打不开场景，请换用新版 Chrome 或 Edge，并确认已开启硬件加速。</p>');
});
