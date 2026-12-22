/** Smoothstep-eased 0..1 open/close state that reverses smoothly mid-way. */
export class Toggle {
  private _open: boolean;
  private progress: number;

  constructor(private readonly duration: number, open = false) {
    this._open = open;
    this.progress = open ? 1 : 0;
  }

  get open(): boolean { return this._open; }

  /** Eased progress 0 (closed) .. 1 (open). */
  get t(): number {
    const p = this.progress;
    return p * p * (3 - 2 * p);
  }

  get moving(): boolean {
    return this._open ? this.progress < 1 : this.progress > 0;
  }

  toggle(): void {
    this._open = !this._open;
  }

  update(dt: number): void {
    const target = this._open ? 1 : 0;
    if (this.progress === target) return;
    if (this.duration <= 0) {
      this.progress = target;
      return;
    }
    const step = dt / this.duration;
    if (this._open) this.progress = this.progress + step >= 1 - 1e-6 ? 1 : this.progress + step;
    else this.progress = this.progress - step <= 1e-6 ? 0 : this.progress - step;
  }
}
