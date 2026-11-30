/** Son karelerin süre istatistiği (ms): FPS, ortanca, %99. Yazma karede bellek ayırmaz; okuma arada bir yapılır. */
export class FrameStats {
  private readonly ring: Float64Array;
  private readonly scratch: Float64Array;
  private head = 0;
  private filled = 0;
  private sum = 0;

  constructor(size = 240) {
    this.ring = new Float64Array(size);
    this.scratch = new Float64Array(size);
  }

  push(ms: number): void {
    if (this.filled === this.ring.length) this.sum -= this.ring[this.head] ?? 0;
    else this.filled++;
    this.ring[this.head] = ms;
    this.sum += ms;
    this.head = (this.head + 1) % this.ring.length;
  }

  get fps(): number {
    return this.filled === 0 || this.sum <= 0 ? 0 : (1000 * this.filled) / this.sum;
  }

  get p50(): number {
    return this.quantile(0.5);
  }

  get p99(): number {
    return this.quantile(0.99);
  }

  private quantile(q: number): number {
    const n = this.filled;
    if (n === 0) return 0;
    const s = this.scratch.subarray(0, n);
    s.set(this.ring.subarray(0, n));
    s.sort();
    return s[Math.min(n - 1, Math.floor(q * n))] ?? 0;
  }
}
