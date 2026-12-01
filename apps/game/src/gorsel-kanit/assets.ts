import { loadBitmap, type Rgb, type SpriteRenderer, type Tex } from '@dovus/render';

/**
 * Görsel kanıt (deneme) varlıkları.
 * Dövüşçü: Canva görselinden üretilen hareket videolarından kesilmiş HD kareler; kıspet rengi maske ile değişir.
 */

export const BASE = '/gorsel-kanit/';
/** doku sayfaları karakter paketinde (oyunla ortak) */
const PAGES = '/karakterler/pehlivan/';

export type Frame = { p: number; x: number; y: number; w: number; h: number };
export type AnimStep = { f: number; t: number; hx: number; ox: number; oy: number };
export type Anim = {
  loop: boolean;
  active: number | null;
  seq: AnimStep[];
  /** vuruş anındaki en uç nokta: kalçaya göre x, tabana göre y */
  tip?: [number, number];
  /** yürüyüş döngüsünün bir turda aldığı yol */
  cycle_dx?: number;
};
export type FighterMeta = { target_h: number; pages: number; anims: Record<string, Anim>; frames: Frame[] };
/** Ekran kartında duran görüntü (her karede yeniden yüklenmez). */
export type FighterSet = {
  meta: FighterMeta;
  /** renkli sayfalar ve aynı yerleşimdeki kıspet maskeleri (ekran kartında) */
  pages: Tex[];
  masks: Tex[];
};

/** Kıspet renkleri: siyah özgün (boyanmaz); diğerleri ekran kartında parlaklık korunarak boyanır. */
export const COLORS: Record<string, Rgb | null> = {
  siyah: null,
  kizil: [0.78, 0.13, 0.1],
  lacivert: [0.14, 0.26, 0.66],
};

export async function loadJson<T>(src: string): Promise<T> {
  const res = await fetch(BASE + src);
  if (!res.ok) throw new Error(`Veri yüklenemedi: ${src}`);
  return (await res.json()) as T;
}

export async function loadFighter(gl: SpriteRenderer): Promise<FighterSet> {
  const meta = await loadJson<FighterMeta>('pehlivan.json');
  const idx = Array.from({ length: meta.pages }, (_, i) => i);
  const [cols, masks] = await Promise.all([
    Promise.all(idx.map((i) => loadBitmap(`${PAGES}sayfa_${i}.webp`))),
    Promise.all(idx.map((i) => loadBitmap(`${PAGES}maske_${i}.webp`, { mask: true }))),
  ]);
  return {
    meta,
    pages: cols.map((im) => gl.texture(im)),
    masks: masks.map((im) => gl.texture(im, { red: true })),
  };
}
