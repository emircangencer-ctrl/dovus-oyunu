import type { Gl, Rgb, Tex } from './gl';

/**
 * Görsel kanıt (deneme) varlıkları.
 * Dövüşçü: Canva görselinden üretilen hareket videolarından kesilmiş HD kareler; kıspet rengi maske ile değişir.
 * Sahne: Emir'in Canva'daki Kapadokya arenası, katmanlı HD piksel art (manzara, orta, zemin) + balon, ışık, alev.
 */

export const BASE = '/gorsel-kanit/';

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
export type StageLayer = { img: string; par: number; w: number };
export type StageMeta = {
  floorY: number;
  stageW: number;
  grid: number;
  layers: StageLayer[];
  balloons: { img: string; x: number; y: number; par: number; w: number; h: number }[];
  /** pencere ışıklarının hazır durumları (orta katmanın 4 sürümü) */
  ortaStates: string[];
  fires: { x: number; y: number; par: number; s: number }[];
  crowd: { img: string; x: number; y: number; flip: boolean; w: number; h: number; ph: number }[];
};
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

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Görsel yüklenemedi: ${src}`));
    img.src = BASE + src;
  });
}

export async function loadJson<T>(src: string): Promise<T> {
  const res = await fetch(BASE + src);
  if (!res.ok) throw new Error(`Veri yüklenemedi: ${src}`);
  return (await res.json()) as T;
}

export async function loadFighter(gl: Gl): Promise<FighterSet> {
  const meta = await loadJson<FighterMeta>('pehlivan.json');
  const idx = Array.from({ length: meta.pages }, (_, i) => i);
  const [cols, masks] = await Promise.all([
    Promise.all(idx.map((i) => loadImage(`pehlivan_${i}.webp`))),
    Promise.all(idx.map((i) => loadImage(`pehlivan_maske_${i}.webp`))),
  ]);
  return {
    meta,
    pages: cols.map((im) => gl.texture(im)),
    masks: masks.map((im) => gl.texture(im, { red: true })),
  };
}
