/** Görsel kanıt (deneme) varlıkları: palet indeksli dövüşçü atlası, sahne katmanları, balon ve bulutlar. */

export const BASE = '/gorsel-kanit/';

export type Frame = { x: number; y: number; w: number; h: number; ox: number; oy: number };
export type AnimStep = { f: number; t: number };
export type FighterMeta = {
  anchor: [number, number];
  ppm: number;
  walk: { ileri: number; geri: number };
  anims: Record<string, { loop: boolean; seq: AnimStep[] }>;
  frames: Frame[];
  palettes: Record<string, string[]>;
};
export type StageMeta = {
  floorY: number;
  stageW: number;
  layers: { img: string; par: number }[];
  balloons: Record<string, string[]>;
  clouds: string[];
};

export type FighterSet = { meta: FighterMeta; atlas: Record<string, HTMLCanvasElement> };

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

function hexToRgba(hex: string): [number, number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const a = hex.length > 7 ? Number.parseInt(hex.slice(7, 9), 16) : 255;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

/** Kırmızı kanalı palet indeksi olan atlası verilen paletle boyar (renk seçenekleri ek çizim istemez). */
export function paint(idx: HTMLImageElement, palette: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = idx.width;
  c.height = idx.height;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D bağlam yok');
  g.drawImage(idx, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const lut = palette.map(hexToRgba);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const col = lut[px[i] ?? 0] ?? [255, 0, 255, 255];
    px[i] = col[0];
    px[i + 1] = col[1];
    px[i + 2] = col[2];
    px[i + 3] = col[3];
  }
  g.putImageData(data, 0, 0);
  return c;
}

export async function loadFighter(size: string): Promise<FighterSet> {
  const [meta, idx] = await Promise.all([
    loadJson<FighterMeta>(`pehlivan_${size}.json`),
    loadImage(`pehlivan_${size}_idx.png`),
  ]);
  const atlas: Record<string, HTMLCanvasElement> = {};
  for (const [name, pal] of Object.entries(meta.palettes)) atlas[name] = paint(idx, pal);
  return { meta, atlas };
}
