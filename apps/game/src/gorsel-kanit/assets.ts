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
  glow: { img: string; par: number; phase: number }[];
  fires: { x: number; y: number; par: number; s: number }[];
  crowd: { img: string; x: number; y: number; flip: boolean; w: number; h: number; ph: number }[];
};
export type Sheet = HTMLImageElement | HTMLCanvasElement;
export type FighterSet = { meta: FighterMeta; sheetsFor(color: string): Sheet[] };

/** Kıspet renkleri: siyah özgün; diğerleri parlaklık korunarak boyanır. */
export const COLORS: Record<string, [number, number, number] | null> = {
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

/** Maske görselini tek kanallı diziye çevir (görsel bellekten atılabilsin). */
function maskBytes(mask: HTMLImageElement): Uint8Array {
  const c = document.createElement('canvas');
  c.width = mask.width;
  c.height = mask.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D bağlam yok');
  g.drawImage(mask, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint8Array(c.width * c.height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = d[i] ?? 0;
  return out;
}

function recolor(base: HTMLImageElement, m: Uint8Array, tint: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D bağlam yok');
  g.drawImage(base, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const [tr, tg, tb] = tint;
  for (let i = 0; i < d.length; i += 4) {
    const k = (m[i >> 2] ?? 0) / 255;
    if (k <= 0) continue;
    const r = d[i] ?? 0;
    const gg = d[i + 1] ?? 0;
    const b = d[i + 2] ?? 0;
    // siyah parlak kumaş: parlaklığı renge çevir (koyu kısım doygun, parlama beyaza yakın)
    const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
    const base2 = Math.min(1, lum * 2.6 + 0.12);
    const spec = Math.max(0, lum - 0.35) * 1.4;
    const nr = Math.min(255, (tr * base2 + spec) * 255);
    const ng = Math.min(255, (tg * base2 + spec) * 255);
    const nb = Math.min(255, (tb * base2 + spec) * 255);
    d[i] = r + (nr - r) * k;
    d[i + 1] = gg + (ng - gg) * k;
    d[i + 2] = b + (nb - b) * k;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export async function loadFighter(): Promise<FighterSet> {
  const meta = await loadJson<FighterMeta>('pehlivan.json');
  const idx = Array.from({ length: meta.pages }, (_, i) => i);
  const base = await Promise.all(idx.map((i) => loadImage(`pehlivan_${i}.webp`)));
  const masks = (await Promise.all(idx.map((i) => loadImage(`pehlivan_maske_${i}.webp`)))).map(maskBytes);
  // yalnızca kullanılan renkler boyanır ve saklanır (ekran kartı belleği: her renk ~70 MB)
  const cache = new Map<string, Sheet[]>([['siyah', base]]);
  return {
    meta,
    sheetsFor(color: string): Sheet[] {
      const hit = cache.get(color);
      if (hit) return hit;
      const tint = COLORS[color];
      if (!tint) return base;
      if (cache.size >= 3) {
        for (const key of cache.keys()) {
          if (key !== 'siyah') {
            cache.delete(key);
            break;
          }
        }
      }
      const made = base.map((b, i) => recolor(b, masks[i] as Uint8Array, tint));
      cache.set(color, made);
      return made;
    },
  };
}
