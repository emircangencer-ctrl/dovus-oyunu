/**
 * Yedek çizici (Canvas 2D): WebGL2 açılamayan cihazlarda oyun yine oynansın diye. Aynı çağrıları alır; kıspet
 * boyamasını yapmaz, ışık karışımını yaklaşık uygular. Hız değil, açılabilirlik hedeflenir.
 */

import type { QuadOpts, RenderStats, Rgb, SpriteOpts, SpriteRenderer, Target, Tex, TextureOpts } from './types';

interface CTex extends Tex {
  readonly src: CanvasImageSource;
  readonly nearest: boolean;
}

interface CTarget extends Target {
  readonly tex: CTex;
  readonly ctx: CanvasRenderingContext2D;
}

const MAX_TINTS = 96;

export class CanvasRenderer implements SpriteRenderer {
  readonly kind = 'canvas2d' as const;
  readonly gpuName = 'Canvas 2D';
  /** WebGL2'nin açılamadığı cihaz büyük olasılıkla zayıf: kalite en alttan başlar, güç yeterse yükselir */
  readonly software = true;
  private readonly main: CanvasRenderingContext2D;
  private g: CanvasRenderingContext2D;
  private readonly s: { calls: number; quads: number; uploads: number; gpuMs: number | null } = {
    calls: 0,
    quads: 0,
    uploads: 0,
    gpuMs: null,
  };
  private readonly colors = new Map<number, string>();
  private readonly tints = new Map<string, HTMLCanvasElement>();
  private resW = 1;
  private resH = 1;
  /** mantıksal koordinat → hedefin gerçek pikseli */
  private bs = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('2D bağlam yok');
    this.main = g;
    this.g = g;
  }

  get stats(): RenderStats {
    return this.s;
  }

  texture(src: TexImageSource, opts: TextureOpts = {}): Tex {
    this.s.uploads++;
    const w = 'width' in src ? Number(src.width) : 1;
    const h = 'height' in src ? Number(src.height) : 1;
    const out: CTex = { src: src as CanvasImageSource, w, h, nearest: Boolean(opts.nearest) };
    return out;
  }

  readonly compressed = false;
  /** Yedekte sıkıştırma yok; kaynak görüntü çizim için saklanır (kapatılmaz). */
  async compress(src: TexImageSource, opts: TextureOpts = {}): Promise<Tex> {
    return this.texture(src, opts);
  }

  release(_t: Tex): void {}

  begin(w: number, h: number): void {
    this.g = this.main;
    this.resW = w;
    this.resH = h;
    this.bs = this.canvas.width / Math.max(1, w);
    const g = this.g;
    g.setTransform(this.bs, 0, 0, this.bs, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    this.s.calls = 0;
    this.s.quads = 0;
  }

  end(): void {}

  flush(): void {}

  finish(): void {
    this.main.getImageData(0, 0, 1, 1);
  }

  private blend(add: boolean, alpha: number): void {
    const g = this.g;
    g.globalCompositeOperation = add ? 'lighter' : 'source-over';
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
  }

  quad(
    tex: Tex,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    o: QuadOpts = {},
  ): void {
    if (dx > this.resW || dy > this.resH || dx + dw < 0 || dy + dh < 0) return;
    if (sw === 0 || sh === 0 || dw === 0 || dh === 0) return;
    const t = tex as CTex;
    const g = this.g;
    this.blend(o.add ?? false, o.alpha ?? 1);
    g.imageSmoothingEnabled = !t.nearest;
    const b = this.bs;
    if (o.flip) g.setTransform(-b, 0, 0, b, (dx * 2 + dw) * b, 0);
    g.drawImage(t.src, sx, sy, sw, sh, dx, dy, dw, dh);
    if (o.flip) g.setTransform(b, 0, 0, b, 0, 0);
    this.s.calls++;
    this.s.quads++;
  }

  sprite(
    tex: Tex,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    cx: number,
    cy: number,
    w: number,
    h: number,
    o: SpriteOpts = {},
  ): void {
    const ext = Math.abs(w / 2) + Math.abs(h / 2);
    if (cx - ext > this.resW || cy - ext > this.resH || cx + ext < 0 || cy + ext < 0) return;
    const t = tex as CTex;
    const g = this.g;
    const src = o.rgb ? this.tinted(t, sx, sy, sw, sh, o.rgb) : t.src;
    const ox = o.rgb ? 0 : sx;
    const oy = o.rgb ? 0 : sy;
    this.blend((o.cover ?? 1) < 0.8, o.alpha ?? 1);
    g.imageSmoothingEnabled = !t.nearest;
    const cs = Math.cos(o.rot ?? 0);
    const sn = Math.sin(o.rot ?? 0);
    const fx = o.flip ? -1 : 1;
    const b = this.bs;
    g.setTransform(cs * fx * b, sn * fx * b, -sn * b, cs * b, cx * b, cy * b);
    g.drawImage(src, ox, oy, sw, sh, -w / 2, -h / 2, w, h);
    g.setTransform(b, 0, 0, b, 0, 0);
    this.s.calls++;
    this.s.quads++;
  }

  image(t: Tex, dx: number, dy: number, o: QuadOpts = {}): void {
    this.quad(t, 0, 0, t.w, t.h, dx, dy, t.w, t.h, o);
  }

  rect(x: number, y: number, w: number, h: number, r: number, g: number, b: number, a = 1, add = false): void {
    if (x > this.resW || y > this.resH || x + w < 0 || y + h < 0) return;
    this.blend(add, a);
    this.g.fillStyle = this.color(r, g, b);
    this.g.fillRect(x, y, w, h);
    this.s.calls++;
    this.s.quads++;
  }

  target(size: number): Target {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('2D bağlam yok');
    const out: CTarget = { tex: { src: c, w: size, h: size, nearest: true }, ctx, size };
    return out;
  }

  bindTarget(target: Target | null, w: number, h: number, clear: boolean): void {
    this.g = target ? (target as CTarget).ctx : this.main;
    this.resW = w;
    this.resH = h;
    this.bs = (target ? target.size : this.canvas.width) / Math.max(1, w);
    this.g.setTransform(this.bs, 0, 0, this.bs, 0, 0);
    if (clear) this.g.clearRect(0, 0, w, h);
  }

  private color(r: number, g: number, b: number): string {
    const key = (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
    let c = this.colors.get(key);
    if (!c) {
      c = `#${key.toString(16).padStart(6, '0')}`;
      this.colors.set(key, c);
    }
    return c;
  }

  /** Renk çarpanı için parçanın boyanmış kopyası (az sayıda renk; önbellekte tutulur). */
  private tinted(t: CTex, sx: number, sy: number, sw: number, sh: number, rgb: Rgb): HTMLCanvasElement {
    const key = `${sx},${sy},${sw},${sh},${rgb[0]},${rgb[1]},${rgb[2]}`;
    let c = this.tints.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(sw));
    c.height = Math.max(1, Math.ceil(sh));
    const g = c.getContext('2d');
    if (g) {
      g.drawImage(t.src, sx, sy, sw, sh, 0, 0, sw, sh);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = this.color(rgb[0], rgb[1], rgb[2]);
      g.fillRect(0, 0, sw, sh);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(t.src, sx, sy, sw, sh, 0, 0, sw, sh);
    }
    if (this.tints.size >= MAX_TINTS) this.tints.clear();
    this.tints.set(key, c);
    return c;
  }
}
