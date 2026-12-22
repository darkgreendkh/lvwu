import { VIEWS } from '../views';

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; color: #fff; font: 15px/1.6 "Microsoft YaHei UI", system-ui, sans-serif; }
#hud .dot { position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; border-radius: 50%; background: #fff; opacity: .75; box-shadow: 0 0 3px #0008; }
#hud .prompt { position: absolute; left: 50%; top: calc(50% + 28px); transform: translateX(-50%); padding: 3px 12px; border-radius: 6px; background: #2b2a27b8; white-space: nowrap; }
#hud .prompt[hidden], #hud .veil[hidden], #hud .dot[hidden] { display: none; }
#hud .veil { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: #2b2a2799; pointer-events: auto; cursor: pointer; text-align: center; }
#hud h1 { margin: 0; font-size: 30px; font-weight: 500; letter-spacing: .12em; }
#hud .veil p { margin: 0; max-width: 34em; padding: 0 20px; }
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

  constructor(onEnter: () => void) {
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
      <p>WASD 走动　鼠标转视角　Shift 小跑　E 或左键 开关门、坐下、开灯　Esc 暂停</p><p>数字键直接到达：${places}</p>`;
    this.veil.addEventListener('click', onEnter);
    root.append(this.dot, this.prompt, this.hint, this.stats, this.veil);
    document.body.append(root);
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
  setPaused(paused: boolean): void { this.veil.hidden = !paused; }
  setHint(text: string | null): void { this.hint.textContent = text ?? ''; }
  setStats(text: string): void { this.stats.textContent = text; }
  /** Bare picture for screenshots. */
  hide(): void { this.veil.hidden = true; this.dot.hidden = true; }
}
