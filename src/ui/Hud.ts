import { SEASONS, TIMES, isMade, weatherName, type Pick, type Season, type Time, type Weather } from '../scenes';
import { NAMES, PEOPLE, type Who } from '../person/people';
import { RANGES, type Quality, type Settings, type Slider } from '../settings';
import { VIEWS } from '../views';

/** What the pause page says of the folder of music. */
export interface Shelf { state: 'none' | 'open' | 'ask' | 'lost'; name: string; found: { songs: number; odd: number } | null }
export type ShelfWish = 'choose' | 'allow' | 'forget';

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; color: #fff; font: 15px/1.6 "Microsoft YaHei UI", system-ui, sans-serif; }
#hud .dot { position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; border-radius: 50%; background: #fff; opacity: .75; box-shadow: 0 0 3px #0008; }
#hud .prompt { position: absolute; left: 50%; top: calc(50% + 28px); transform: translateX(-50%); padding: 3px 12px; border-radius: 6px; background: #2b2a27b8; white-space: nowrap; }
#hud .prompt[hidden], #hud .veil[hidden], #hud .dot[hidden] { display: none; }
#hud .veil { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: #2b2a2799; pointer-events: auto; cursor: pointer; text-align: center; }
#hud h1 { margin: 0; font-size: 30px; font-weight: 500; letter-spacing: .12em; }
#hud .veil p { margin: 0; max-width: 46em; padding: 0 20px; text-wrap: balance; }
#hud .veil .note { font-size: 13px; color: #ffd9a0; }
#hud .set { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 34px; padding: 10px 24px; cursor: default; }
#hud .set > div { display: flex; align-items: center; gap: 10px; }
#hud .set button { padding: 3px 14px; border: 1px solid #fff6; border-radius: 6px; background: none; color: #fff; font: inherit; cursor: pointer; }
#hud .set button:disabled { opacity: .38; cursor: default; }
#hud .set.shelf { padding-top: 0; }
#hud .set.shelf[hidden] { display: none; }
#hud .set.scene { padding-bottom: 0; pointer-events: auto; }
#hud .set button[aria-pressed=true] { background: #f3e6cf; border-color: #f3e6cf; color: #2b2a27; }
#hud .set :focus-visible { outline: 2px solid #ffc070; outline-offset: 2px; }
#hud .set input { width: 110px; accent-color: #f3e6cf; cursor: pointer; }
#hud .hint { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); padding: 2px 12px; border-radius: 6px; background: #2b2a2790; font-size: 13px; }
#hud .hint:empty, #hud .busy:empty { display: none; }
#hud .busy { position: absolute; right: 18px; top: 14px; padding: 2px 12px; border-radius: 6px; background: #2b2a2790; font-size: 13px; }
#hud .bar { width: 260px; height: 3px; margin-top: -6px; border-radius: 2px; background: #fff3; overflow: hidden; }
#hud .bar i { display: block; height: 100%; width: 100%; background: #f3e6cf; transform-origin: left; transform: scaleX(0); transition: transform .35s ease-out; }
#hud .bar.done { visibility: hidden; }
/* Until the lake itself is there: a picture of it. */
#hud .veil.first { background: linear-gradient(#1b1a1766, #1b1a1799), url(/assets/title.webp) center / cover, linear-gradient(#5d7c8c, #a9bcbd 46%, #dcd3bd 54%, #6f8b8c 55%, #3c5656); }
#hud .veil { transition: background 1.2s; }
#hud .camera { position: absolute; inset: 22px; pointer-events: none; }
#hud .camera[hidden] { display: none; }
#hud .camera i { position: absolute; width: 26px; height: 26px; border: solid #fffb; border-width: 2px 0 0 2px; }
#hud .camera i:nth-child(2) { right: 0; transform: rotate(90deg); }
#hud .camera i:nth-child(3) { right: 0; bottom: 0; transform: rotate(180deg); }
#hud .camera i:nth-child(4) { bottom: 0; transform: rotate(270deg); }
#hud .camera p { position: absolute; left: 0; right: 0; bottom: 30px; margin: 0; text-align: center; font-size: 13px; text-shadow: 0 1px 3px #000; transition: opacity 1s; }
#hud .blink { position: absolute; inset: 0; background: #000; opacity: 0; }
#hud .stats { position: absolute; left: 10px; top: 8px; font: 12px/1.5 Consolas, monospace; text-shadow: 0 1px 2px #000; white-space: pre; }
`;

export class Hud {
  private readonly dot = document.createElement('div');
  private readonly prompt = document.createElement('div');
  private readonly veil = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly stats = document.createElement('div');
  private readonly busy = document.createElement('div');
  private readonly camera = document.createElement('div');
  private readonly blink = document.createElement('div');
  private lasting = '';
  private flashing = 0;

  /** `settings` and `scene` (what is asked for right now) are changed in place, then `onChange` told; 'season' stands for season, weather and time of day. */
  constructor(onEnter: () => void, settings: Settings, private readonly scene: Pick, onChange: (what: 'quality' | 'season' | 'person' | Slider) => void) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    const root = document.createElement('div');
    root.id = 'hud';
    this.dot.className = 'dot';
    this.prompt.className = 'prompt';
    this.prompt.hidden = true;
    this.veil.className = 'veil first';
    this.busy.className = 'busy';
    this.stats.className = 'stats';
    this.hint.className = 'hint';
    this.camera.className = 'camera';
    this.camera.innerHTML = '<i></i><i></i><i></i><i></i><p></p>';
    this.camera.hidden = true;
    this.blink.className = 'blink';
    const places = VIEWS.map((v, i) => `${(i + 1) % 10} ${v.name}`).join('　');
    this.veil.innerHTML = `<h1>綠屋</h1><p class="enter">点击画面进入</p><div class="bar"><i></i></div>
      <p>WASD 或方向键走动　鼠标转视角　Shift 小跑　E 或左键 开关门、坐下、开灯　P 拍照　Esc 暂停</p><p>C 蹲下　空格 跳　Z 就地坐下　V 从身后看自己　H 挥手</p><p>数字键直接到达：${places}</p>
      <div class="set scene"><div role="group" aria-label="季节">季节 ${Object.entries(SEASONS).map(([id, name]) => `<button data-season="${id}">${name}</button>`).join('')}</div><div role="group" aria-label="天气">天气 <button data-weather="clear"></button><button data-weather="wet"></button></div><div role="group" aria-label="时间">时间 ${Object.entries(TIMES).map(([id, name]) => `<button data-time="${id}">${name}</button>`).join('')}</div></div>
      <div class="set play"><div role="group" aria-label="人物">人物 ${PEOPLE.map((w) => `<button data-person="${w}">${NAMES[w]}</button>`).join('')}</div><div role="group" aria-label="画质">画质 <button data-q="high">高</button><button data-q="medium">中</button></div>${([['volume', '音量'], ['look', '鼠标快慢'], ['fov', '视野']] as const).map(([id, name]) => `<div><label for="${id}">${name}</label><input id="${id}" type="range" min="${RANGES[id][0]}" max="${RANGES[id][1]}" step="${RANGES[id][2]}"></div>`).join('')}<div><button data-full>全屏</button></div></div>
      <div class="set shelf" hidden><div role="group" aria-label="收音机">收音机 <span aria-live="polite"></span></div></div>`;
    this.wireScene(onChange);
    this.veil.querySelector('.shelf')!.addEventListener('click', (e) => e.stopPropagation());
    this.wireSettings(settings, onChange);
    this.veil.addEventListener('click', onEnter);
    root.append(this.dot, this.prompt, this.camera, this.blink, this.hint, this.stats, this.veil, this.busy);
    document.body.append(root);
  }

  /** Told what is wanted of the folder of music. */
  onShelf?: (wish: ShelfWish) => void;
  /** The radio's row on the pause page. */
  showShelf({ state, name, found }: Shelf): void {
    const row = this.veil.querySelector<HTMLElement>('.shelf')!; const group = row.firstElementChild!; const quoted = `“${name.length > 24 ? `${name.slice(0, 23)}…` : name}”`;
    row.hidden = false;
    group.querySelector('span')!.textContent = state === 'none' ? '' : state === 'lost' ? `${quoted}找不到了` : state === 'ask' ? '' : !found ? `正在看${quoted}…`
      : `${quoted} ${found.songs ? `${found.songs} 首` : '里没有能放的音频'}${found.odd ? `，另有 ${found.odd} 个放不了` : ''}`;
    const wishes: [ShelfWish, string][] = state === 'none' ? [['choose', '选择音乐文件夹']] : [state === 'ask' ? ['allow', `继续用${quoted}`] : ['choose', state === 'lost' ? '重新选择' : '换一个'], ['forget', '不用了']];
    group.querySelectorAll('button').forEach((b) => b.remove());
    for (const [wish, text] of wishes) { const b = document.createElement('button'); b.textContent = text; b.addEventListener('click', () => this.onShelf?.(wish)); group.append(b); }
  }

  /** Marks the season, weather and time asked for, and greys out what has not been made yet. */
  showScene(): void {
    const { scene } = this;
    for (const b of this.veil.querySelectorAll<HTMLButtonElement>('.scene button')) {
      const season = (b.dataset.season ?? scene.season) as Season; const weather = (b.dataset.weather ?? scene.weather) as Weather; const time = (b.dataset.time ?? scene.time) as Time;
      if (b.dataset.weather) b.textContent = weatherName(season, weather);
      // A season counts as made with either weather: picking it takes the one there is.
      const made = b.dataset.season ? isMade(season, 'clear') || isMade(season, 'wet') : isMade(season, weather, b.dataset.weather ? 'day' : time);
      b.disabled = !made;
      b.title = made ? '' : time === 'dawn' || time === 'dusk' ? '晴天才有清晨和黄昏' : '还没做好';
      b.setAttribute('aria-pressed', String(b.dataset.season ? season === scene.season : b.dataset.time ? time === scene.time : weather === scene.weather));
    }
  }

  private wireScene(onChange: (what: 'season') => void): void {
    const row = this.veil.querySelector<HTMLElement>('.scene')!;
    row.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled || b.getAttribute('aria-pressed') === 'true') return;
      const { scene } = this;
      if (b.dataset.season) {
        scene.season = b.dataset.season as Season;
        if (!isMade(scene.season, scene.weather)) scene.weather = scene.weather === 'clear' ? 'wet' : 'clear';
      } else if (b.dataset.time) scene.time = b.dataset.time as Time;
      else scene.weather = b.dataset.weather as Weather;
      if (!isMade(scene.season, scene.weather, scene.time)) scene.time = 'day';
      this.showScene();
      onChange('season');
    });
    this.showScene();
  }

  private wireSettings(settings: Settings, onChange: (what: 'quality' | 'person' | Slider) => void): void {
    const set = this.veil.querySelector<HTMLElement>('.play')!;
    // The rest of the page enters the scene on a click; this row does not.
    set.addEventListener('click', (e) => e.stopPropagation());
    const buttons = [...set.querySelectorAll<HTMLButtonElement>('[data-q]')];
    const people = [...set.querySelectorAll<HTMLButtonElement>('[data-person]')];
    const show = (): void => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.q === settings.quality)); for (const b of people) b.setAttribute('aria-pressed', String(b.dataset.person === settings.person)); };
    for (const b of people) b.addEventListener('click', () => { if (settings.person === b.dataset.person) return; settings.person = b.dataset.person as Who; show(); onChange('person'); });
    for (const b of buttons) b.addEventListener('click', () => { settings.quality = b.dataset.q as Quality; show(); onChange('quality'); });
    for (const slider of set.querySelectorAll('input')) {
      const what = slider.id as Slider;
      slider.value = String(settings[what]);
      slider.addEventListener('input', () => { settings[what] = Number(slider.value); onChange(what); });
      // A double click puts back the usual.
      slider.addEventListener('dblclick', () => { settings[what] = { volume: 0.8, look: 1, fov: 65 }[what]; slider.value = String(settings[what]); onChange(what); });
    }
    const full = set.querySelector<HTMLButtonElement>('[data-full]')!;
    full.hidden = !document.fullscreenEnabled;
    full.addEventListener('click', () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); });
    document.addEventListener('fullscreenchange', () => { full.textContent = document.fullscreenElement ? '退出全屏' : '全屏'; });
    show();
  }

  setPrompt(text: string | null): void {
    this.prompt.hidden = text === null;
    if (text !== null) this.prompt.textContent = `E　${text}`;
  }

  /** Shown on the start page while files download; null when ready. */
  setLoading(text: string | null, share = 0): void {
    this.veil.querySelector('.enter')!.textContent = text ? `${text}…` : '点击画面进入';
    this.veil.querySelector('.bar')!.classList.toggle('done', text === null);
    if (text === null) this.veil.classList.remove('first');
    this.setProgress(share);
    this.veil.style.pointerEvents = text === null ? '' : 'none';
  }
  /** How much has come in so far, 0..1. */
  setProgress(share: number): void { this.veil.querySelector<HTMLElement>('.bar i')!.style.transform = `scaleX(${share})`; }
  /** Something still going on while one walks about; null when it is over. */
  setBusy(text: string | null): void { this.busy.textContent = text ?? ''; }
  /** A lasting remark on the pause page. */
  setNote(text: string): void { const p = document.createElement('p'); p.className = 'note'; p.textContent = text; this.veil.append(p); }
  setPaused(paused: boolean): void { this.veil.hidden = !paused; if (!paused) (document.activeElement as HTMLElement | null)?.blur(); }
  setHint(text: string | null): void { this.lasting = text ?? ''; this.settle(); }
  /** What to do with a book or a boat would lie across the finder's own line. */
  private settle(): void { clearTimeout(this.flashing); this.hint.textContent = this.camera.hidden ? this.lasting : ''; }
  /** The mark in the middle; not while reading. */
  aim(shown: boolean): void { this.dot.hidden = !shown || !this.camera.hidden; }
  /** A remark that goes away by itself. */
  flash(text: string, seconds = 3): void { clearTimeout(this.flashing); this.hint.textContent = text; this.flashing = window.setTimeout(() => this.settle(), seconds * 1000); }
  /** The finder, with what it says about the lens; null puts the camera away. */
  setCamera(lens: string | null, hint = ''): void { const was = this.camera.hidden; this.camera.hidden = lens === null; this.dot.hidden = lens !== null; if (was !== this.camera.hidden) this.settle(); if (lens !== null) this.camera.querySelector('p')!.textContent = `${lens}　　${hint}`; }
  /** Dark for a moment, as when a shutter opens. */
  shutter(): void { this.blink.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' }); }
  setStats(text: string): void { this.stats.textContent = text; }
  /** Bare picture for screenshots. */
  hide(): void { this.veil.hidden = true; this.dot.hidden = true; }
}
