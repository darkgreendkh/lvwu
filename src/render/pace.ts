/** Frames longer than this break the rhythm of a 60 Hz screen. Faster screens are welcome to more, but sharpness is not given up for it. */
const LONG = 21;
/** So many frames are looked at together; more than this share of long ones is too many, fewer than the other is smooth. */
const SPAN = 60; const TOO_MANY = 0.2; const SMOOTH = 0.03;
/** Steps of sharpness, as a share of what the quality setting asks for. */
const STEPS = [1, 0.88, 0.77, 0.67] as const;
/** Smooth seconds before a sharper picture is tried again; doubled each time that was too much. */
const PATIENCE = 12;

/** Whether a graphics card's name is that of the slow one built into the processor, or of none at all. Laptops with two often hand browsers the slow one. */
export const isWeak = (name: string): boolean => /\bIntel\b(?!.*\bArc\b)|Radeon\(TM\) Graphics|SwiftShader|Basic Render|llvmpipe/i.test(name);

/** Gives up a little sharpness while the graphics card cannot keep up, and takes it back when it can. Leaves it alone where that does not help, because something else is slow. */
export class Pace {
  private step = 0;
  private count = 0;
  private long = 0;
  private sum = 0;
  private calm = 0;
  private wait = PATIENCE;
  /** What was measured before the last step down, to see whether it helped. */
  private before: number | null = null;
  private rest = 0;
  private rising = false;

  get share(): number { return STEPS[this.step]; }

  /** Takes one frame's length in ms; true when `share` has changed. */
  frame(ms: number): boolean {
    // A tab in the background, a scene just loaded: no measure of anything.
    if (ms > 250) { this.clear(); return false; }
    this.count++; this.sum += ms; if (ms > LONG) this.long++;
    if (this.count < SPAN) return false;
    const mean = this.sum / this.count; const share = this.long / this.count; const { before } = this;
    this.clear();
    this.rest = Math.max(0, this.rest - (mean * SPAN) / 1000);
    this.before = null;
    if (before !== null && mean > before * 0.93) { this.step--; this.rest = 60; return true; }
    if (share > TOO_MANY) {
      this.calm = 0;
      if (this.rising) this.wait = Math.min(300, this.wait * 2);
      this.rising = false;
      if (this.rest > 0 || this.step === STEPS.length - 1) return false;
      this.before = mean; this.step++;
      return true;
    }
    this.calm = share < SMOOTH ? this.calm + (mean * SPAN) / 1000 : 0;
    if (this.step === 0 || this.calm < this.wait) return false;
    this.calm = 0; this.rising = true; this.step--;
    return true;
  }

  private clear(): void { this.count = this.long = this.sum = 0; }
}
