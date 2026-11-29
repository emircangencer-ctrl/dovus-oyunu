/** Görsel kanıt (deneme) varlıkları: HD dövüşçü sayfaları (renk seçenekleri), sahne katmanları, balon ve bulutlar. */

export const BASE = '/gorsel-kanit/';

export type Frame = { p: number; x: number; y: number; w: number; h: number; ox: number; oy: number };
export type AnimStep = { f: number; t: number; hx: number };
export type FighterMeta = {
  anchor: [number, number];
  anims: Record<string, { loop: boolean; active: number | null; seq: AnimStep[] }>;
  frames: Frame[];
  colors: string[];
  pages: number;
};
export type StageMeta = {
  floorY: number;
  stageW: number;
  layers: { img: string; par: number }[];
  balloons: Record<string, string[]>;
  clouds: string[];
};
export type FighterSet = { meta: FighterMeta; sheets: Record<string, HTMLImageElement[]> };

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

export async function loadFighter(): Promise<FighterSet> {
  const meta = await loadJson<FighterMeta>('pehlivan.json');
  const sheets: Record<string, HTMLImageElement[]> = {};
  for (const c of meta.colors) {
    sheets[c] = await Promise.all(Array.from({ length: meta.pages }, (_, i) => loadImage(`pehlivan_${c}_${i}.webp`)));
  }
  return { meta, sheets };
}
