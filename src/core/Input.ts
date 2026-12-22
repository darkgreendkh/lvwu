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
    return {
      forward: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
      right: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      run: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.dx, dy: this.dy };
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
    this.keys.add(e.code);
    if (e.code === 'KeyE' && !e.repeat) this.interactPending = true;
  };
  private readonly onMouseDown = (e: MouseEvent): void => {
    if (e.button === 0 && this.locked) this.interactPending = true;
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
