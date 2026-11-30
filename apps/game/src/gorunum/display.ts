/**
 * Ekran: uygulamanın tek çizicisi, tuvalin çizim tamponu ve otomatik kalite.
 *
 * - Çizici bir kez açılır (WebGL2, olmazsa Canvas 2D yedek); bütün ekranlar onu kullanır.
 * - Çizim tamponu görünen alanın cihaz pikseli × kalite katıdır (en çok 2560×1440).
 * - Kalite: ekran kartı süresi ölçülebiliyorsa ona, ölçülemiyorsa kaçırılan ekran tazelemelerine bakılır.
 * - F3: köşede küçük performans göstergesi. `__perf`: testler ve ölçüm için okunabilir özet.
 */
import { createRenderer, FrameStats, QualityController, type Rgb, type SpriteRenderer } from '@dovus/render';
import { backingSize } from '../viewport/scale';

/** 144 Hz üstü ekranlarda hedef yine 144 (240 Hz'i kovalamak için çözünürlük düşürülmez). */
const MIN_TARGET_MS = 1000 / 144;

export interface Display {
  readonly renderer: SpriteRenderer;
  /** Görünen alanın cihaz pikseli (sığdırma her değiştiğinde güncellenir). */
  setDeviceSize(width: number, height: number): void;
  /** Kare başı: kalite örneğini işle, tamponu ayarla, çizimi başlat. Tampon boyutunu döndürür. */
  begin(now: number, clear?: Rgb): { readonly width: number; readonly height: number };
  end(): void;
  /** Döngüsü olmayan ekranlar (menüler): tuvali tek renge boya; boyut değişirse yeniden boyar. */
  still(color: Rgb): void;
  /** Ölçüm için: ekranın yalnızca çizim işi (w,h tampon); ekran kapanınca null. */
  setBenchScene(draw: ((w: number, h: number) => void) | null): void;
}

export function createDisplay(canvas: HTMLCanvasElement, opts: { force2d?: boolean } = {}): Display {
  const renderer = createRenderer(canvas, { force2d: opts.force2d });
  const el = renderer.canvas;
  // kaçırılan tazeleme ölçüsünde (bütçe 1,5 aralık) küçük titremeler yükseltmeyi engellemesin
  // yazılımla çizen cihazda (ekran kartı yok/engelli) en düşük çözünürlükten başla; güç yeterse kendisi yükselir
  const quality = new QualityController({ upRatio: 0.75, startLevel: renderer.software ? 3 : 0 });
  const intervals = new FrameStats(120);
  const size = { width: el.width, height: el.height };
  let deviceW = el.width;
  let deviceH = el.height;
  let last = 0;
  let vsyncMs = 1000 / 60;
  let sinceVsync = 0;

  // sürücü sıfırlanırsa (bağlam kaybı) sayfa kendini tazeler; kayıp anında varsayılan davranış engellenir
  el.addEventListener('webglcontextlost', (e) => e.preventDefault());
  el.addEventListener('webglcontextrestored', () => location.reload());
  // sekme gizlenip dönünce ilk aralık ölçüme girmesin
  document.addEventListener('visibilitychange', () => {
    last = 0;
  });

  const overlay = perfOverlay();
  const readInfo = (): PerfInfo => ({
    fps: intervals.fps,
    p99: intervals.p99,
    gpu: renderer.stats.gpuMs,
    q: quality.scale,
    w: size.width,
    h: size.height,
    calls: renderer.stats.calls,
    kind: renderer.kind,
  });

  let stillColor: Rgb | null = null;
  let benchScene: ((w: number, h: number) => void) | null = null;

  function paintStill(): void {
    if (!stillColor) return;
    renderer.begin(size.width, size.height);
    renderer.rect(0, 0, size.width, size.height, stillColor[0], stillColor[1], stillColor[2]);
    renderer.end();
  }

  function apply(): void {
    const b = backingSize(deviceW, deviceH, quality.scale);
    if (el.width !== b.width || el.height !== b.height) {
      el.width = b.width;
      el.height = b.height;
    }
    size.width = el.width;
    size.height = el.height;
  }

  const display: Display = {
    renderer,
    setDeviceSize(width, height) {
      deviceW = Math.max(1, Math.round(width));
      deviceH = Math.max(1, Math.round(height));
      apply();
      paintStill();
    },
    setBenchScene(draw) {
      benchScene = draw;
    },
    still(color) {
      stillColor = color;
      last = 0;
      paintStill();
    },
    begin(now, clear) {
      stillColor = null;
      const dt = last > 0 ? now - last : 0;
      if (dt > 0 && dt < 250) {
        intervals.push(dt);
        // ekran tazeleme aralığı: son karelerin en hızlıları (yük varken de doğru kalsın diye en küçüğü tutulur)
        if (++sinceVsync >= 60) {
          sinceVsync = 0;
          const fast = intervals.p50;
          if (fast > 0) vsyncMs = Math.min(vsyncMs, Math.max(fast * 0.98, 4));
        }
        const target = Math.max(vsyncMs, MIN_TARGET_MS);
        const gpu = renderer.stats.gpuMs;
        const before = quality.scale;
        if (gpu !== null) quality.push(gpu, target * 0.85);
        else quality.push(dt, target * 1.5);
        if (quality.scale !== before) apply();
      }
      last = now;
      renderer.begin(size.width, size.height);
      if (clear) renderer.rect(0, 0, size.width, size.height, clear[0], clear[1], clear[2]);
      return size;
    },
    end() {
      renderer.end();
      overlay.update(readInfo);
    },
  };

  (window as unknown as { __perf?: () => unknown }).__perf = () => ({
    kind: renderer.kind,
    calls: renderer.stats.calls,
    quads: renderer.stats.quads,
    uploads: renderer.stats.uploads,
    gpuMs: renderer.stats.gpuMs,
    quality: quality.scale,
    fps: Math.round(intervals.fps),
    p99: Math.round(intervals.p99 * 10) / 10,
    vsyncMs: Math.round(vsyncMs * 100) / 100,
    gpu: renderer.gpuName,
    software: renderer.software,
    backing: [size.width, size.height],
  });
  /** Ölçüm: n kare çiz, her karede ekran kartının bitirmesini bekle; kare başına ortalama ms (tam kalitede de dener). */
  (window as unknown as { __perfBench?: (n: number) => unknown }).__perfBench = (n: number) => {
    if (!benchScene) return { hata: 'ölçülecek dövüş ekranı yok' };
    const run = (): number => {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        renderer.begin(size.width, size.height);
        benchScene?.(size.width, size.height);
        renderer.end();
        renderer.finish();
      }
      return (performance.now() - t0) / n;
    };
    run(); // ısınma
    const ms = run();
    return { ms: Math.round(ms * 100) / 100, calls: renderer.stats.calls, backing: [size.width, size.height] };
  };
  return display;
}

type PerfInfo = {
  fps: number;
  p99: number;
  gpu: number | null;
  q: number;
  w: number;
  h: number;
  calls: number;
  kind: string;
};

/** F3 ile açılıp kapanan küçük gösterge; yazı yarım saniyede bir ve yalnız değişince güncellenir. */
function perfOverlay(): { update(read: () => PerfInfo): void } {
  let box: HTMLElement | null = null;
  let shown = false;
  let lastAt = 0;
  let lastText = '';
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F3') return;
    e.preventDefault();
    shown = !shown;
    if (!box) {
      box = document.createElement('div');
      box.className = 'perf-gosterge';
      box.dataset.testid = 'perf';
      document.body.append(box);
    }
    box.hidden = !shown;
  });
  return {
    update(read) {
      if (!shown || !box) return;
      const now = performance.now();
      if (now - lastAt < 500) return;
      lastAt = now;
      const p = read();
      const gpu = p.gpu === null ? '—' : `${p.gpu.toFixed(1)} ms`;
      const text = `${Math.round(p.fps)} FPS · en kötü ${p.p99.toFixed(1)} ms · ekran kartı ${gpu} · ${p.w}×${p.h} (%${Math.round(p.q * 100)}) · ${p.calls} çağrı · ${p.kind === 'webgl2' ? 'WebGL2' : 'yedek 2D'}`;
      if (text !== lastText) {
        box.textContent = text;
        lastText = text;
      }
    },
  };
}
