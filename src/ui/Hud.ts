import { SEASONS, isMade, weatherName, type Pick, type Season, type Time, type Weather } from '../scenes';
import type { Quality, Settings } from '../settings';
import { VIEWS } from '../views';

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; color: #fff; font: 15px/1.6 "Microsoft YaHei UI", system-ui, sans-serif; }
#hud .dot { position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; border-radius: 50%; background: #fff; opacity: .75; box-shadow: 0 0 3px #0008; }
#hud .prompt { position: absolute; left: 50%; top: calc(50% + 28px); transform: translateX(-50%); padding: 3px 12px; border-radius: 6px; background: #2b2a27b8; white-space: nowrap; }
#hud .prompt[hidden], #hud .veil[hidden], #hud .dot[hidden] { display: none; }
#hud .veil { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: #2b2a2799; pointer-events: auto; cursor: pointer; text-align: center; }
#hud h1 { margin: 0; font-size: 30px; font-weight: 500; letter-spacing: .12em; }
#hud .veil p { margin: 0; max-width: 34em; padding: 0 20px; }
#hud .veil .note { font-size: 13px; color: #ffd9a0; }
#hud .set { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 10px 34px; padding: 10px 24px; cursor: default; }
#hud .set > div { display: flex; align-items: center; gap: 10px; }
#hud .set button { padding: 3px 14px; border: 1px solid #fff6; border-radius: 6px; background: none; color: #fff; font: inherit; cursor: pointer; }
#hud .set button:disabled { opacity: .38; cursor: default; }
#hud .set.scene { padding-bottom: 0; pointer-events: auto; }
#hud .set button[aria-pressed=true] { background: #f3e6cf; border-color: #f3e6cf; color: #2b2a27; }
#hud .set :focus-visible { outline: 2px solid #ffc070; outline-offset: 2px; }
#hud .set input { width: 130px; accent-color: #f3e6cf; cursor: pointer; }
#hud .hint { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); padding: 2px 12px; border-radius: 6px; background: #2b2a2790; font-size: 13px; }
#hud .hint:empty { display: none; }
#hud .stats { position: absolute; left: 10px; top: 8px; font: 12px/1.5 Consolas, monospace; text-shadow: 0 1px 2px #000; white-space: pre; }
`;

export class Hud {
  private readonly dot = document.createElement('div');
  private readonly prompt = document.createElement('div');
  private readonly veil = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly stats = document.createElement('div');

  /** `settings` and `scene` (what is asked for right now) are changed in place, then `onChange` told; 'season' stands for season, weather and time of day. */
  constructor(onEnter: () => void, settings: Settings, private readonly scene: Pick, onChange: (what: 'quality' | 'volume' | 'season') => void) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    const root = document.createElement('div');
    root.id = 'hud';
    this.dot.className = 'dot';
    this.prompt.className = 'prompt';
    this.prompt.hidden = true;
    this.veil.className = 'veil';
    this.stats.className = 'stats';
    this.hint.className = 'hint';
    const places = VIEWS.map((v, i) => `${i + 1} ${v.name}`).join('　');
    this.veil.innerHTML = `<h1>湖边木屋</h1><p class="enter">点击画面进入</p>
      <p>WASD 走动　鼠标转视角　Shift 小跑　E 或左键 开关门、坐下、开灯　Esc 暂停</p><p>数字键直接到达：${places}</p>
      <div class="set scene"><div role="group" aria-label="季节">季节 ${Object.entries(SEASONS).map(([id, name]) => `<button data-season="${id}">${name}</button>`).join('')}</div><div role="group" aria-label="天气">天气 <button data-weather="clear"></button><button data-weather="wet"></button></div><div role="group" aria-label="时间">时间 <button data-time="day">白天</button><button data-time="night">夜晚</button></div></div>
      <div class="set play"><div role="group" aria-label="画质">画质 <button data-q="high">高</button><button data-q="medium">中</button></div><div><label for="volume">音量</label><input id="volume" type="range" min="0" max="100" step="5"></div></div>`;
    this.wireScene(onChange);
    this.wireSettings(settings, onChange);
    this.veil.addEventListener('click', onEnter);
    root.append(this.dot, this.prompt, this.hint, this.stats, this.veil);
    document.body.append(root);
  }

  /** Marks the season, weather and time asked for, and greys out what has not been made yet. */
  showScene(): void {
    const { scene } = this;
    for (const b of this.veil.querySelectorAll<HTMLButtonElement>('.scene button')) {
      const season = (b.dataset.season ?? scene.season) as Season; const weather = (b.dataset.weather ?? scene.weather) as Weather; const time = (b.dataset.time ?? scene.time) as Time;
      if (b.dataset.weather) b.textContent = weatherName(season, weather);
      // A season counts as made with either weather: picking it takes the one there is.
      const made = b.dataset.season ? isMade(season, 'clear') || isMade(season, 'wet') : isMade(season, weather, time);
      b.disabled = !made;
      b.title = made ? '' : '还没做好';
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

  private wireSettings(settings: Settings, onChange: (what: 'quality' | 'volume') => void): void {
    const set = this.veil.querySelector<HTMLElement>('.play')!;
    // The rest of the page enters the scene on a click; this row does not.
    set.addEventListener('click', (e) => e.stopPropagation());
    const buttons = [...set.querySelectorAll('button')];
    const show = (): void => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.q === settings.quality)));
    for (const b of buttons) b.addEventListener('click', () => { settings.quality = b.dataset.q as Quality; show(); onChange('quality'); });
    const volume = set.querySelector('input')!;
    volume.value = String(Math.round(settings.volume * 100));
    volume.addEventListener('input', () => { settings.volume = Number(volume.value) / 100; onChange('volume'); });
    show();
  }

  setPrompt(text: string | null): void {
    this.prompt.hidden = text === null;
    if (text !== null) this.prompt.textContent = `E　${text}`;
  }

  /** Shown on the start page while files download; null when ready. */
  setLoading(text: string | null): void {
    this.veil.querySelector('.enter')!.textContent = text ?? '点击画面进入';
    this.veil.style.pointerEvents = text === null ? '' : 'none';
  }
  /** A lasting remark on the pause page. */
  setNote(text: string): void { const p = document.createElement('p'); p.className = 'note'; p.textContent = text; this.veil.append(p); }
  setPaused(paused: boolean): void { this.veil.hidden = !paused; }
  setHint(text: string | null): void { this.hint.textContent = text ?? ''; }
  setStats(text: string): void { this.stats.textContent = text; }
  /** Bare picture for screenshots. */
  hide(): void { this.veil.hidden = true; this.dot.hidden = true; }
}
