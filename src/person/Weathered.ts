/** Seconds rain takes to soak somebody by two thirds, and a room to dry them as far; the same for snow lying on them and melting. */
const SOAKS = 32; const DRIES = 45; const LIES = 40; const MELTS = 9;

/** How wet somebody is, and how much snow lies on them, 0..1 each. */
export class Weathered {
  wet = 0; snow = 0;

  /** `falls`: what comes down on them where they are. */
  update(dt: number, falls: 'rain' | 'snow' | null): void {
    const was = this.snow; this.wet += falls === 'rain' ? (1 - this.wet) * (1 - Math.exp(-dt / SOAKS)) : -this.wet * (1 - Math.exp(-dt / DRIES));
    if (falls === 'snow') this.snow += (1 - this.snow) * (1 - Math.exp(-dt / LIES)); else { this.snow *= Math.exp(-dt / MELTS); if (this.snow < 0.03) this.snow = 0; this.wet = Math.min(1, this.wet + 0.35 * (was - this.snow)); }
  }
  reset(): void { this.wet = this.snow = 0; }
}
