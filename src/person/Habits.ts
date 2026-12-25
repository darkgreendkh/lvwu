/** Somebody who stands about for a minute stretches. */
const WAIT = 60; const SPREAD = 10;

export class Habits {
  private left = WAIT + SPREAD * (Math.random() * 2 - 1);

  /** `still`: nothing is being done right now. True when it is time to stretch. */
  update(dt: number, still: boolean): boolean {
    this.left -= dt; if (still && this.left > 0) return false;
    const due = still; this.left = WAIT + SPREAD * (Math.random() * 2 - 1); return due;
  }
}
