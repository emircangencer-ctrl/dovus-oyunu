/**
 * Gerçek cihazda çizim kapasitesi ölçümü (`__perfBench`): dövüş ekranına girmeden, ekran döngüsü çalışmasa da
 * (arka plandaki sekme) çalışır. Kapadokya sahnesi + iki dövüşçü + vuruş kıvılcımı, istenen tampon boyutunda
 * n kare çizilir; her karede ekran kartının bitirmesi beklenir.
 */
import { HP, LEFT, RIGHT } from '@dovus/engine';
import { type FightState, initialState, step } from '@dovus/fight';
import type { SpriteRenderer } from '@dovus/render';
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
