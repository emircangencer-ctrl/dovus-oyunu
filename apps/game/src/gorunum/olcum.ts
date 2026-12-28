/**
 * Gerçek cihazda çizim kapasitesi ölçümü (`__perfBench`): dövüş ekranına girmeden, ekran döngüsü çalışmasa da
 * (arka plandaki sekme) çalışır. Kapadokya sahnesi + iki dövüşçü + vuruş kıvılcımı, istenen tampon boyutunda
 * n kare çizilir; her karede ekran kartının bitirmesi beklenir.
 */
import { HP, LEFT, RIGHT } from '@dovus/engine';
import { type FightState, initialState, step } from '@dovus/fight';
import { GlRenderer, loadBitmap, type SpriteRenderer } from '@dovus/render';
import { createFightView, readFightPalette } from '../dovus/render';
import { fxAtlas, kapadokya } from '../sahne/kaynak';

type BenchResult = { ms: number; fps: number; calls: number; backing: [number, number]; gpu: string };

export function installBench(r: SpriteRenderer): void {
  (window as unknown as { __perfBench?: (n?: number, w?: number, h?: number) => Promise<BenchResult> }).__perfBench =
    async (n = 120, w?: number, h?: number) => {
      const canvas = r.canvas;
      const bw = w ?? canvas.width;
      const bh = h ?? canvas.height;
      const view = createFightView(r, readFightPalette(), fxAtlas(r));
      view.setStage(await kapadokya(r));
      // dövüşçüler birbirine yürüsün, biri vursun: sahne, gölge, kutu ve kıvılcım hepsi çizilsin
      let s: FightState = initialState({ seed: 7, training: true });
      let prev = s;
      for (let i = 0; i < 90; i++) {
        prev = s;
        s = step(s, [i % 30 < 20 ? RIGHT : HP, LEFT]);
      }
      const ow = canvas.width;
      const oh = canvas.height;
      canvas.width = bw;
      canvas.height = bh;
      const frame = () => {
        r.begin(bw, bh);
        view.draw(s, prev, 0.5, false, bw, bh);
        r.end();
        r.finish();
      };
      for (let i = 0; i < 10; i++) frame(); // ısınma
      const t0 = performance.now();
      for (let i = 0; i < n; i++) frame();
      const ms = (performance.now() - t0) / n;
      canvas.width = ow;
      canvas.height = oh;
      view.release();
      return {
        ms: Math.round(ms * 100) / 100,
        fps: Math.round(1000 / ms),
        calls: r.stats.calls,
        backing: [bw, bh],
        gpu: r.gpuName,
      };
    };
}

type TexCheck = { sikisik: boolean; renk: number; boyali: number; opak: number; bayt: number; ham: number };

/**
 * Doku sıkıştırma sınavı (`__dokuSinav`): bir karakter sayfası ham ve sıkıştırılmış yüklenir, ikisi de bire bir çizilip
 * okunur. `renk` / `boyali`: PSNR (dB; boyalı: kıspet maskesiyle), `opak`: aslı tam opak piksellerin en düşük alfası.
 */
export function installTexCheck(): void {
  (window as unknown as { __dokuSinav?: (base: string, page: number) => Promise<TexCheck> }).__dokuSinav = async (
    base,
    page,
  ) => {
    const r = new GlRenderer(document.createElement('canvas'), { forceCompress: true });
    const gl = r.gl;
    const load = () =>
      Promise.all([loadBitmap(`${base}sayfa_${page}.webp`), loadBitmap(`${base}maske_${page}.webp`, { mask: true })]);
    const [c0, m0] = await load();
    const [w, h] = [c0.width, c0.height];
    const raw = { c: r.texture(c0), m: r.texture(m0, { red: true }) };
    const [c1, m1] = await load();
    const bc = { c: await r.compress(c1), m: await r.compress(m1, { red: true }) };
    const T = 1024;
    const target = r.target(T);
    const read = (t: typeof raw, x: number, y: number, tinted: boolean): Uint8Array => {
      const out = new Uint8Array(T * T * 4);
      r.bindTarget(target, T, T, true);
      r.quad(t.c, x, y, T, T, 0, 0, T, T, tinted ? { mask: t.m, tint: [0.78, 0.13, 0.1] } : {});
      r.flush();
      gl.readPixels(0, 0, T, T, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    };
    const err = [0, 0];
    let n = 0;
    let opaque = 255;
    for (let y = 0; y + 1 < h; y += T)
      for (let x = 0; x + 1 < w; x += T)
        for (const [k, tinted] of [false, true].entries()) {
          const a = read(raw, x, y, tinted);
          const b = read(bc, x, y, tinted);
          for (let i = 0; i < a.length; i += 4) {
            // yalnız çizili pikseller: boş alan sonucu olduğundan iyi göstermesin
            if (a[i + 3] === 0 || x + ((i / 4) % T) >= w || y + (T - 1 - Math.floor(i / 4 / T)) >= h) continue;
            if (!tinted) {
              n += 4;
              if (a[i + 3] === 255) opaque = Math.min(opaque, b[i + 3] as number);
            }
            for (let j = 0; j < 4; j++)
              err[k] = (err[k] as number) + ((a[i + j] as number) - (b[i + j] as number)) ** 2;
          }
        }
    const psnr = (e: number): number => Math.round(100 * 10 * Math.log10((255 * 255 * n) / Math.max(e, 1e-9))) / 100;
    const res: TexCheck = {
      sikisik: r.compressed,
      renk: psnr(err[0] as number),
      boyali: psnr(err[1] as number),
      opak: opaque,
      bayt: bc.c.w * bc.c.h * 1.125,
      ham: w * h * 5,
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return res;
  };
}
