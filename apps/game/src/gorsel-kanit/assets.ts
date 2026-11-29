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
export type Sheet = ImageBitmap;
export type FighterSet = {
  meta: FighterMeta;
  sheetsFor(color: string): Sheet[];
  /** kullanılmayan boyalı sayfaları ekran kartı belleğinden at */
  keep(colors: string[]): void;
};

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

async function recolor(base: ImageBitmap, m: Uint8Array, tint: [number, number, number]): Promise<ImageBitmap> {
  const c = document.createElement('canvas');
  c.width = base.width;
  c.height = base.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2D bağlam yok');
  g.drawImage(base, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const [tr, tg, tb] = tint;
  for (let j = 0; j < m.length; j++) {
    const mk = m[j] ?? 0;
    if (mk === 0) continue;
    const k = mk / 255;
    const i = j << 2;
    const r = d[i] ?? 0;
    const gg = d[i + 1] ?? 0;
    const b = d[i + 2] ?? 0;
    // siyah parlak kumaş: parlaklığı renge çevir (koyu kısım doygun, parlama beyaza yakın)
    const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
    const base2 = Math.min(1, lum * 2.6 + 0.12);
    const spec = Math.max(0, lum - 0.35) * 1.4;
    d[i] = r + (Math.min(255, (tr * base2 + spec) * 255) - r) * k;
    d[i + 1] = gg + (Math.min(255, (tg * base2 + spec) * 255) - gg) * k;
    d[i + 2] = b + (Math.min(255, (tb * base2 + spec) * 255) - b) * k;
  }
  // işlemci tuvali yerine ekran kartına giden görüntü
  return createImageBitmap(img);
}

export async function loadFighter(startColors: string[]): Promise<FighterSet> {
  const meta = await loadJson<FighterMeta>('pehlivan.json');
  const idx = Array.from({ length: meta.pages }, (_, i) => i);
  const base = await Promise.all(
    idx.map(async (i) => createImageBitmap(await loadImage(`pehlivan_${i}.webp`), { premultiplyAlpha: 'premultiply' })),
  );
  const maskImgs = await Promise.all(idx.map((i) => loadImage(`pehlivan_maske_${i}.webp`)));
  const masks = maskImgs.map(maskBytes);
  const ready = new Map<string, Sheet[]>([['siyah', base]]);
  const pending = new Map<string, Promise<void>>();
  const make = (color: string): Promise<void> => {
    const tint = COLORS[color];
    if (!tint || ready.has(color)) return Promise.resolve();
    const run = pending.get(color);
    if (run) return run;
    const p = Promise.all(base.map((b, i) => recolor(b, masks[i] as Uint8Array, tint))).then((made) => {
      ready.set(color, made);
      pending.delete(color);
    });
    pending.set(color, p);
    return p;
  };
  // başlangıç renkleri yüklemede hazırlanır; diğerleri ilk istendiğinde arka planda boyanır
  await Promise.all(startColors.map(make));
  return {
    meta,
    sheetsFor(color: string): Sheet[] {
      const hit = ready.get(color);
      if (hit) return hit;
      void make(color);
      return base;
    },
    keep(colors) {
      for (const [c, sheets] of ready) {
        if (c === 'siyah' || colors.includes(c)) continue;
        for (const b of sheets) b.close();
        ready.delete(c);
      }
    },
  };
}
