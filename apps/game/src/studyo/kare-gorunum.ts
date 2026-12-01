import { createRenderer, hex, type QuadOpts, type Rgb, type SpriteRenderer } from '@dovus/render';
import type { PackAnim } from '../karakter/paket';
import type { CharArt } from '../karakter/yukle';
import { el } from '../ui/dom';

/** Kare görünümü ölçüleri (sahne pikseli): 900×500, ayak noktası (450, 470), sprite × 0.9, taban pikseli × 1.8. */
export const VIEW_W = 900;
export const VIEW_H = 500;
export const FOOT_X = 450;
export const FOOT_Y = 470;
export const SPRITE_K = 0.9;
export const BASE_K = 1.8;
const TILE = 40;

export type FrameView = {
  readonly renderer: SpriteRenderer;
  readonly kind: string;
  setArt(art: CharArt | null): void;
  /** Kareyi çizer: dama zemin, zemin çizgisi, ayak işareti, sprite (canlandırma yoksa yalnız zemin). */
  draw(anim: PackAnim | null, step: number, sy?: number): void;
  /** sahne ölçeği değişti: tamponu ekranın gerçek pikseline göre ayarla, yeniden çiz */
  resize(stageScale: number): void;
  release(): void;
};

/**
 * Stüdyo'nun tek çizicisi: görünümün içinde kendi tuvali (WebGL2, olmazsa 2D yedek). Tampon görünümün ekrandaki
 * gerçek piksel boyutundadır; çizim yalnız istenince yapılır (oynarken her karede, dururken değişince).
 */
export function createFrameView(host: HTMLElement): FrameView {
  const canvas = el('canvas', { class: 'st-tuval', 'aria-hidden': 'true' });
  host.append(canvas);
  const r = createRenderer(canvas);
  const css = getComputedStyle(document.documentElement);
  const v = (name: string): Rgb => hex(css.getPropertyValue(`--${name}`).trim() || '#ff00ff');
  const dark = v('navy-800');
  const light = v('navy-700');
  const floor = v('ink-500');
  const foot = v('cyan-400');
  const opt: QuadOpts = {};
  let art: CharArt | null = null;
  let last: { anim: PackAnim | null; step: number; sy: number } = { anim: null, step: 0, sy: 1 };

  /** sy: dikey ölçek (çömelik yer tutucu oyundaki gibi basık çizilir) */
  const draw = (anim: PackAnim | null, step: number, sy = 1): void => {
    last = { anim, step, sy };
    const W = canvas.width;
    const H = canvas.height;
    if (W === 0 || H === 0) return;
    const k = W / VIEW_W;
    r.begin(W, H);
    r.rect(0, 0, W, H, dark[0], dark[1], dark[2]);
    for (let y = 0; y * TILE < VIEW_H; y++)
      for (let x = (y & 1) === 0 ? 1 : 0; x * TILE < VIEW_W; x += 2)
        r.rect(x * TILE * k, y * TILE * k, TILE * k, TILE * k, light[0], light[1], light[2]);
    r.rect(0, FOOT_Y * k, W, 3 * k, floor[0], floor[1], floor[2]);
    const pa = art?.pack.art;
    const st = anim?.steps[step];
    const fr = st ? pa?.frames[st.f] : undefined;
    const page = fr && art ? art.pages[fr.p] : undefined;
    if (st && fr && page) {
      const s = SPRITE_K * k;
      r.quad(
        page,
        fr.x,
        fr.y,
        fr.w,
        fr.h,
        (FOOT_X + st.dx * SPRITE_K) * k,
        (FOOT_Y + st.dy * SPRITE_K * sy) * k,
        fr.w * s,
        fr.h * s * sy,
        opt,
      );
    }
    r.rect((FOOT_X - 14) * k, (FOOT_Y - 1) * k, 28 * k, 4 * k, foot[0], foot[1], foot[2]);
    r.rect((FOOT_X - 1) * k, (FOOT_Y - 14) * k, 4 * k, 28 * k, foot[0], foot[1], foot[2]);
    r.end();
  };

  return {
    renderer: r,
    kind: r.kind,
    setArt(a) {
      art = a;
      draw(last.anim, last.step, last.sy);
    },
    draw,
    resize(stageScale) {
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(VIEW_W * stageScale * dpr));
      const h = Math.max(1, Math.round(VIEW_H * stageScale * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      draw(last.anim, last.step, last.sy);
    },
    release() {
      if (art) {
        for (const t of art.pages) r.release(t);
        for (const t of art.masks) if (t) r.release(t);
      }
      art = null;
    },
  };
}
