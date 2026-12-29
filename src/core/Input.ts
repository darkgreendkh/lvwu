import type { MoveInput } from '../player/movement';

const MAX_MOUSE_DELTA = 200;

export class Input {
  private readonly keys = new Set<string>();
  private dx = 0;
  private dy = 0;
  private skipNextMove = false;
  /** Where the browser refuses pointer lock (embedded views): look by dragging, leave with Esc. */
  private dragging = false;
  private interactPending = false;
  /** How far the view turns with the mouse, next to the usual. */
  sensitivity = 1;
  /** Told of every key as it goes down, and of 'Mouse0' and 'Mouse2', while in control. True: seen to, nothing else shall come of it. */
  onPress?: (code: string) => boolean;
  /** Told how far the wheel has turned, in notches, forward positive. */
  onWheel?: (turns: number) => void;
  private lockCallbacks: Array<(locked: boolean) => void> = [];

  constructor(
    private readonly lockTarget: HTMLElement,
    private readonly win: Window = window,
  ) {
    win.addEventListener('keydown', this.onKeyDown);
    win.addEventListener('keyup', this.onKeyUp);
    win.addEventListener('blur', this.clearKeys);
    win.addEventListener('mousemove', this.onMouseMove);
    win.addEventListener('mousedown', this.onMouseDown);
    win.addEventListener('wheel', this.onTurn, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    document.addEventListener('pointerlockchange', this.onLockChanged);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.lockTarget;
  }

  /** In control: the pointer is locked, or drag-to-look has taken its place. */
  get active(): boolean { return this.locked || this.dragging; }
  get dragLook(): boolean { return this.dragging; }

  requestLock(): void {
    try {
      // Chrome returns a promise that can reject (e.g. WrongDocumentError); swallow it.
      const result = (this.lockTarget.requestPointerLock as (() => unknown) | undefined)?.call(this.lockTarget);
      if (result instanceof Promise) {
        result.catch((err: unknown) => this.onLockRefused(err));
      }
    } catch (err) {
      this.onLockRefused(err);
    }
  }

  moveInput(): MoveInput {
    const k = this.keys;
    const held = (a: string, b: string): number => (k.has(a) || k.has(b) ? 1 : 0);
    return {
      forward: held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'),
      right: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'),
      run: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.dx * this.sensitivity, dy: this.dy * this.sensitivity };
    this.dx = 0;
    this.dy = 0;
    return d;
  }

  /** True once per E keydown (repeats ignored) or left mousedown while pointer-locked. */
  consumeInteract(): boolean {
    const v = this.interactPending;
    this.interactPending = false;
    return v;
  }

  onLockChange(cb: (locked: boolean) => void): void {
    this.lockCallbacks.push(cb);
  }

  dispose(): void {
    this.win.removeEventListener('keydown', this.onKeyDown);
    this.win.removeEventListener('keyup', this.onKeyUp);
    this.win.removeEventListener('blur', this.clearKeys);
    this.win.removeEventListener('mousemove', this.onMouseMove);
    this.win.removeEventListener('mousedown', this.onMouseDown);
    this.win.removeEventListener('wheel', this.onTurn);
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.removeEventListener('pointerlockchange', this.onLockChanged);
    this.lockCallbacks = [];
    this.keys.clear();
    this.interactPending = false;
  }

  private onLockRefused(err: unknown): void {
    // Re-locking too soon after Esc is refused as well; only an unsupported document needs the fallback.
    if (!(err instanceof DOMException) || (err.name !== 'WrongDocumentError' && err.name !== 'NotSupportedError')) {
      console.warn('Pointer lock request failed:', err);
      return;
    }
    this.dragging = true;
    for (const cb of this.lockCallbacks) cb(true);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.dragging) {
      this.dragging = false;
      this.clearKeys();
      for (const cb of this.lockCallbacks) cb(false);
      return;
    }
    // Arrow keys walk and the space bar jumps here; they must not move a slider or press a button left in focus on the pause page.
    if (this.active && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (this.active && this.onPress?.(e.code)) return;
    if (e.code === 'KeyE') this.interactPending = true;
  };
  private readonly onMouseDown = (e: MouseEvent): void => {
    if (this.active && this.onPress?.(`Mouse${e.button}`)) return;
    if (e.button === 0 && this.locked) this.interactPending = true;
  };
  private readonly onTurn = (e: WheelEvent): void => {
    if (this.active && e.deltaY) this.onWheel?.(-Math.sign(e.deltaY) * Math.min(3, Math.max(0.2, Math.abs(e.deltaY) / 100)));
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };
  private readonly clearKeys = (): void => {
    this.keys.clear();
    this.interactPending = false;
  };
  private readonly onVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      this.keys.clear();
      this.interactPending = false;
    }
  };
  private readonly onMouseMove = (e: MouseEvent): void => {
    if (this.dragging && (e.buttons & 1)) {
      // Dragging pulls the view along, like turning a photo.
      this.dx -= e.movementX * 1.6;
      this.dy -= e.movementY * 1.6;
      return;
    }
    if (!this.locked) return;
    // Some Chromium builds emit one spurious large delta right after lock is acquired.
    if (this.skipNextMove) {
      this.skipNextMove = false;
      return;
    }
    if (Math.abs(e.movementX) > MAX_MOUSE_DELTA || Math.abs(e.movementY) > MAX_MOUSE_DELTA) return;
    this.dx += e.movementX;
    this.dy += e.movementY;
  };
  private readonly onLockChanged = (): void => {
    const locked = this.locked;
    this.dx = 0;
    this.dy = 0;
    this.skipNextMove = locked;
    if (!locked) {
      this.keys.clear();
      this.interactPending = false;
    }
    for (const cb of this.lockCallbacks) cb(locked);
  };
}
