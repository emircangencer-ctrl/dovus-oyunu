import type { Fighter, FighterDef } from '@dovus/fight';
import type { Rgb, SpriteRenderer, Tex } from '@dovus/render';
import { newPick, pickFrame } from './kare';
import type { CharArt } from './yukle';

/**
 * Resimli dövüşçüyü çizer: tek dörtgen (sayfa + kıspet maskesi), ayak noktasına oturur, sola bakarken aynalanır.
 * Karede bellek ayırmaz: seçim ve çizim seçenekleri tek nesne, yerinde güncellenir.
 */
export function createCharDrawer(r: SpriteRenderer) {
  const pick = newPick();
  const opt: { flip: boolean; alpha: number; mask: Tex | null; tint: Rgb | null } = {
    flip: false,
    alpha: 1,
    mask: null,
    tint: null,
  };
  return {
    /** footX, footY: ayak noktası (çizim tamponu pikseli); K: taban pikseli → tampon pikseli; color: renk sırası.
     *  Çizilen canlandırmanın adını döndürür. */
    draw(
      art: CharArt,
      d: FighterDef,
      f: Fighter,
      footX: number,
      footY: number,
      K: number,
      color: number,
      alpha: number,
    ): string {
      const pa = art.pack.art;
      pickFrame(art.pack, d, f, pick);
      const a = pick.anim;
      const st = a?.steps[pick.step];
      const fr = st ? pa?.frames[st.f] : undefined;
      const page = fr ? art.pages[fr.p] : undefined;
      if (!pa || !st || !fr || !page) return 'kutu';
      const s = pa.scale * K;
      const sy = pick.sy;
      const w = fr.w * s;
      const h = fr.h * s * sy;
      const flip = f.facing < 0;
      const rgb = pa.colors[color]?.rgb ?? null;
      opt.flip = flip;
      opt.alpha = alpha;
      opt.tint = rgb;
      opt.mask = rgb ? (art.masks[fr.p] ?? null) : null;
      r.quad(
        page,
        fr.x,
        fr.y,
        fr.w,
        fr.h,
        flip ? footX - st.dx * s - w : footX + st.dx * s,
        footY + st.dy * s * sy,
        w,
        h,
        opt,
      );
      return pick.name;
    },
  };
}
export type CharDrawer = ReturnType<typeof createCharDrawer>;
