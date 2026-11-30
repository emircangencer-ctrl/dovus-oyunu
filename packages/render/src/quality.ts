/**
 * Otomatik kalite: kare süresi bütçeyi sık aşarsa çizim çözünürlüğü bir kademe düşer; uzun süre bol pay
 * kalırsa bir kademe geri çıkar. Yükseltme hemen geri düşerse bir sonraki deneme iki kat uzun beklenir
 * (titreşim olmaz). Saf: zaman ölçmez, yalnızca verilen örnekleri sayar; karede bellek ayırmaz.
 */

export interface QualityOpts {
  /** çözünürlük katları, en iyiden en düşüğe */
  readonly levels: readonly number[];
  /** son kaç örneğe bakılır */
  readonly window: number;
  /** penceredeki kaç örnek bütçeyi aşarsa düşülür */
  readonly downAt: number;
  /** yükseltmeden önce beklenen ilk örnek sayısı (60 Hz'de ~5 sn) */
  readonly upWait: number;
  /** yükseltmek için penceredeki bütün örnekler bütçenin bu oranının altında olmalı */
  readonly upRatio: number;
  /** yükselttikten sonra bu kadar örnek içinde düşerse bekleme iki katına çıkar */
  readonly failWithin: number;
  /** beklemenin üst sınırı */
  readonly maxUpWait: number;
  /** bundan uzun örnekler (sekme gizlenmesi, hata ayıklama) yok sayılır */
  readonly ignoreAbove: number;
  /** başlangıç kademesi (0 en iyi); yazılımla çizen cihazda en alttan başlanır */
  readonly startLevel: number;
}

const DEFAULTS: QualityOpts = {
  levels: [1, 0.85, 0.7, 0.55],
  window: 60,
  downAt: 12,
  upWait: 300,
  upRatio: 0.7,
  failWithin: 600,
  maxUpWait: 3600,
  ignoreAbove: 250,
  startLevel: 0,
};

const OVER = 1;
const SLOW = 2;

export class QualityController {
  private readonly o: QualityOpts;
  private readonly ring: Uint8Array;
  private head = 0;
  private filled = 0;
  private over = 0;
  private slow = 0;
  private level = 0;
  private since = 0;
  private wait: number;
  /** son yükseltmeden bu yana örnek sayısı; -1: yükseltme yok */
  private sinceUp = -1;

  constructor(opts: Partial<QualityOpts> = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.ring = new Uint8Array(this.o.window);
    this.wait = this.o.upWait;
    this.level = Math.max(0, Math.min(this.o.levels.length - 1, this.o.startLevel));
  }

  get scale(): number {
    return this.o.levels[this.level] ?? 1;
  }

  /** Bir kare örneği (ms) ve o karenin bütçesi (ms); güncel çözünürlük katını döndürür. */
  push(ms: number, budgetMs: number): number {
    if (!(ms > 0) || ms > this.o.ignoreAbove || !(budgetMs > 0)) return this.scale;
    const flags = (ms > budgetMs ? OVER : 0) | (ms > budgetMs * this.o.upRatio ? SLOW : 0);
    if (this.filled === this.ring.length) {
      const old = this.ring[this.head] ?? 0;
      if (old & OVER) this.over--;
      if (old & SLOW) this.slow--;
    } else this.filled++;
    this.ring[this.head] = flags;
    this.head = (this.head + 1) % this.ring.length;
    if (flags & OVER) this.over++;
    if (flags & SLOW) this.slow++;
    this.since++;
    if (this.sinceUp >= 0) this.sinceUp++;

    const last = this.o.levels.length - 1;
    if (this.level < last && this.over >= this.o.downAt && this.since >= this.o.window) {
      if (this.sinceUp >= 0 && this.sinceUp <= this.o.failWithin) {
        this.wait = Math.min(this.o.maxUpWait, this.wait * 2);
      }
      this.sinceUp = -1;
      this.change(this.level + 1);
    } else if (this.level > 0 && this.since >= this.wait && this.slow === 0 && this.filled === this.ring.length) {
      this.sinceUp = 0;
      this.change(this.level - 1);
    }
    return this.scale;
  }

  reset(): void {
    this.wait = this.o.upWait;
    this.sinceUp = -1;
    this.change(0);
  }

  private change(level: number): void {
    this.level = level;
    this.since = 0;
    this.ring.fill(0);
    this.head = 0;
    this.filled = 0;
    this.over = 0;
    this.slow = 0;
  }
}
