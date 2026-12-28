import { type FighterDef, KUKLA } from '@dovus/fight';

/**
 * Karakter paketi: oyunun okuduğu tek karakter biçimi. Kare verisi (FighterDef) ve çizim (doku sayfaları, kareler,
 * canlandırmalar, yuva eşlemesi, kıspet renkleri). Stüdyo bunu üretir ve düzenler; oyun yalnız bunu okur.
 * Dosyalar: `karakterler/<id>/pack.json`, `sayfa_N.webp`, `maske_N.webp`.
 */

/** Doku sayfasındaki kare (sprite pikseli). */
export type PackFrame = { p: number; x: number; y: number; w: number; h: number };
/** Canlandırma adımı. dx, dy: karenin sol üstü, ayak noktasına göre (sprite pikseli, sağa bakarken); t: süre (kare). */
export type PackStep = { f: number; t: number; dx: number; dy: number };
/** loop: döngünün başladığı adım (null: son karede kal); active: vuruş adımı; activeEnd: aktif bitişi (yoksa active+1). */
export type PackAnim = { loop: number | null; active: number | null; activeEnd?: number; steps: PackStep[] };
/** Kıspet rengi; null özgün renk (boyanmaz). */
export type PackColor = { name: string; rgb: [number, number, number] | null };

/** Hareket şablonu (KOF seti): dövüşçü durumlarının çizildiği yuvalar. Saldırılar ayrı (`attacks`). */
export const SLOTS = [
  'bekle',
  'yuru_ileri',
  'yuru_geri',
  'kos',
  'geri_sicra',
  'comel',
  'zipla_hazir',
  'zipla',
  'zipla_ileri',
  'zipla_geri',
  'inis',
  'blok',
  'blok_comel',
  'darbe_hafif',
  'darbe',
  'darbe_comel',
  'darbe_hava',
  'yere_dus',
  'kalk',
  'ko',
  'zafer',
] as const;
export type Slot = (typeof SLOTS)[number];

/** Yer tutucu: yuvanın canlandırması yoksa bu yuvaya düşülür (zincir hep bekle'de biter). */
export const FALLBACK: Readonly<Record<Slot, Slot | null>> = {
  bekle: null,
  yuru_ileri: 'bekle',
  yuru_geri: 'bekle',
  kos: 'yuru_ileri',
  geri_sicra: 'yuru_geri',
  comel: 'bekle',
  zipla_hazir: 'comel',
  zipla: 'bekle',
  zipla_ileri: 'zipla',
  zipla_geri: 'zipla',
  inis: 'zipla_hazir',
  blok: 'bekle',
  blok_comel: 'comel',
  darbe_hafif: 'darbe',
  darbe: 'bekle',
  darbe_comel: 'darbe_hafif',
  darbe_hava: 'darbe',
  yere_dus: 'darbe',
  kalk: 'bekle',
  ko: 'yere_dus',
  zafer: 'bekle',
};

/** Çömelik yuvalar: ayakta bir canlandırmaya düşerlerse dikeyde basılarak çizilir. */
export const CROUCH_SLOTS: ReadonlySet<Slot> = new Set<Slot>(['comel', 'blok_comel', 'darbe_comel']);

export type PackArt = {
  /** sprite pikselinin taban pikseli karşılığı (sahne pikseli = 0.5) */
  scale: number;
  pages: number;
  /** her sayfanın [genişlik, yükseklik] değeri (doku belleği hesabı için) */
  pageSizes: [number, number][];
  /** kıspet maskeleri var mı (`maske_N.webp`) */
  masks: boolean;
  /** sayfa başına [renk, maske] dosya adı; yoksa `sayfa_N.webp` ve `maske_N.webp`. Videodan gelen sayfanın adı
   *  içeriğinin özetidir (aynı ad hep aynı görüntü). */
  files?: [string, string | null][];
  /** ayakta duruş boyu (sprite pikseli); yoksa BODY_H. Yeni hareketler bu boya getirilir. */
  bodyH?: number;
  frames: PackFrame[];
  anims: Record<string, PackAnim>;
  states: Partial<Record<Slot, string>>;
  /** saldırı sırasıyla canlandırma adı; null yer tutucu */
  attacks: (string | null)[];
  colors: PackColor[];
  /** gölge yarı genişliği (taban pikseli) */
  shadow: number;
};

/** Ayakta duruş boyu: 1080 satırlık ekranda ~%44 (Emir'in seçtiği en büyük boy). */
export const BODY_H = 480;

export type CharPack = { v: 1; id: string; name: string; version: number; fighter: FighterDef; art: PackArt | null };

/** Kukla: dokusuz paket (kutu çizilir). */
export const KUKLA_PACK: CharPack = { v: 1, id: KUKLA.id, name: KUKLA.name, version: 1, fighter: KUKLA, art: null };

/** Karakter başına ekran kartı belleği üst sınırı (aşılırsa uyarı). */
export const TEX_BUDGET = 128 * 1024 * 1024;

/** Sayfanın dosya adları: [renk, maske]. */
export function pageFiles(art: PackArt, i: number): [string, string | null] {
  return art.files?.[i] ?? [`sayfa_${i}.webp`, art.masks ? `maske_${i}.webp` : null];
}

/** Ekran kartındaki doku belleği (sıkıştırılmış): renk piksel başına 1 bayt, yarı çözünürlükteki maske 1/8 bayt. */
export function textureBytes(art: PackArt): number {
  let color = 0;
  let mask = 0;
  art.pageSizes.forEach(([w, h], i) => {
    color += w * h;
    if (pageFiles(art, i)[1]) mask += w * h;
  });
  return color + Math.ceil(mask / 8);
}

/** Hiçbir yuvaya ya da saldırıya bağlı olmayan canlandırmaları, sonra kullanılmayan kare ve sayfaları atar. */
export function pruneArt(art: PackArt): PackArt {
  const used = new Set<string>();
  for (const n of [...Object.values(art.states), ...art.attacks]) if (n) used.add(n);
  const names = Object.keys(art.anims).filter((n) => used.has(n));
  const frameSet = new Set<number>();
  for (const n of names) for (const s of art.anims[n]?.steps ?? []) frameSet.add(s.f);
  const frames = [...frameSet].sort((a, b) => a - b);
  const pages = [...new Set(frames.map((f) => art.frames[f]?.p ?? 0))].sort((a, b) => a - b);
  if (
    names.length === Object.keys(art.anims).length &&
    frames.length === art.frames.length &&
    pages.length === art.pages
  )
    return art;
  const frameAt = new Map(frames.map((f, i) => [f, i]));
  const pageAt = new Map(pages.map((p, i) => [p, i]));
  return {
    ...art,
    pages: pages.length,
    pageSizes: pages.map((p) => art.pageSizes[p] as [number, number]),
    files: pages.map((p) => pageFiles(art, p)),
    frames: frames.map((f) => {
      const fr = art.frames[f] as PackFrame;
      return { ...fr, p: pageAt.get(fr.p) ?? 0 };
    }),
    anims: Object.fromEntries(
      names.map((n) => {
        const a = art.anims[n] as PackAnim;
        return [n, { ...a, steps: a.steps.map((s) => ({ ...s, f: frameAt.get(s.f) ?? 0 })) }];
      }),
    ),
  };
}

/** Paketi olan karakterde kendi canlandırması olmayan yuvalar (Stüdyo "eksik" diye gösterir). */
export function missingSlots(p: CharPack): Slot[] {
  const art = p.art;
  if (!art) return [];
  return SLOTS.filter((s) => {
    const name = art.states[s];
    return !name || !art.anims[name];
  });
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
/** yalın dosya adı: klasör ya da adres içermez */
const isFile = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9_-]{1,80}(\.m)?\.(webp|png)$/.test(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Paketi denetler: hatalar yüklemeyi engeller, uyarılar (bütçe) engellemez. Tüm hatalar toplanır. */
export function checkPack(raw: unknown): { pack: CharPack | null; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string): void => {
    errors.push(m);
  };
  if (!isObj(raw)) return { pack: null, errors: ['paket bir nesne değil'], warnings };
  if (raw.v !== 1) err(`paket biçim sürümü desteklenmiyor: ${String(raw.v)}`);
  const id = raw.id;
  if (typeof id !== 'string' || id === '') err('paket kimliği yok');
  if (typeof raw.name !== 'string' || raw.name === '') err('paket adı yok');
  if (!isInt(raw.version) || raw.version < 1) err('paket sürümü 1 ya da büyük bir tam sayı olmalı');
  const f = raw.fighter;
  if (!isObj(f)) err('kare verisi (fighter) yok');
  else checkFighter(f, id, err);
  const art = raw.art;
  if (art !== null) {
    if (!isObj(art)) err('çizim (art) geçersiz');
    else checkArt(art, isObj(f) && Array.isArray(f.attacks) ? f.attacks.length : -1, err);
  }
  if (errors.length) return { pack: null, errors, warnings };
  const pack = raw as unknown as CharPack;
  if (pack.art && textureBytes(pack.art) > TEX_BUDGET) {
    const mb = Math.round(textureBytes(pack.art) / (1024 * 1024));
    warnings.push(`doku belleği ${mb} MB; bütçe ${TEX_BUDGET / (1024 * 1024)} MB`);
  }
  return { pack, errors, warnings };
}

/** Kare verisindeki tüm sayılar tam sayı olmalı (sabit noktalı simülasyon). */
function intsDeep(v: unknown, path: string, err: (m: string) => void): void {
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) err(`fighter.${path} tam sayı değil (${v})`);
  } else if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) intsDeep(v[i], `${path}[${i}]`, err);
  } else if (isObj(v)) for (const [k, x] of Object.entries(v)) intsDeep(x, path ? `${path}.${k}` : k, err);
}

function checkFighter(f: Obj, id: unknown, err: (m: string) => void): void {
  if (f.id !== id) err(`kare verisinin kimliği (${String(f.id)}) paket kimliğiyle (${String(id)}) aynı değil`);
  intsDeep(f, '', err);
  const attacks = f.attacks;
  if (!Array.isArray(attacks) || attacks.length === 0) {
    err('fighter.attacks boş');
    return;
  }
  const n = attacks.length;
  const inRange = (i: unknown): boolean => isInt(i) && i >= 0 && i < n;
  attacks.forEach((a, i) => {
    if (!isObj(a)) {
      err(`fighter.attacks[${i}] geçersiz`);
      return;
    }
    if (!isInt(a.startup) || a.startup < 1 || !isInt(a.active) || a.active < 1 || !isInt(a.recovery) || a.recovery < 0)
      err(`fighter.attacks[${i}] (${String(a.name)}) zamanlaması geçersiz`);
  });
  const normals = f.normals;
  if (!isObj(normals)) err('fighter.normals yok');
  else
    for (const k of ['st', 'cr', 'air'] as const) {
      const row = normals[k];
      if (!Array.isArray(row) || row.length !== 4 || !row.every(inRange))
        err(`fighter.normals.${k}: dört geçerli saldırı sırası olmalı`);
    }
  const specials = f.specials;
  if (!Array.isArray(specials)) err('fighter.specials yok');
  else
    specials.forEach((s, i) => {
      if (!isObj(s) || !inRange(s.attack) || !Array.isArray(s.motion))
        err(`fighter.specials[${i}]: saldırı sırası ya da komut geçersiz`);
    });
  const tcs = f.targetCombos;
  if (!Array.isArray(tcs)) err('fighter.targetCombos yok');
  else
    tcs.forEach((t, i) => {
      if (!isObj(t) || !Array.isArray(t.seq) || !t.seq.every((s) => isObj(s) && inRange(s.attack)))
        err(`fighter.targetCombos[${i}]: adımların saldırı sırası geçersiz`);
    });
  if (!Array.isArray(f.combos)) err('fighter.combos yok');
}

function checkArt(a: Obj, attackCount: number, err: (m: string) => void): void {
  if (!isNum(a.scale) || a.scale <= 0) err('art.scale pozitif olmalı');
  const pages = a.pages;
  if (!isInt(pages) || pages < 1) err('art.pages en az 1 olmalı');
  const sizes = a.pageSizes;
  if (!Array.isArray(sizes) || sizes.length !== pages) err('art.pageSizes sayfa sayısıyla aynı uzunlukta olmalı');
  else
    sizes.forEach((s, i) => {
      if (!Array.isArray(s) || s.length !== 2 || !isInt(s[0]) || !isInt(s[1]) || s[0] < 1 || s[1] < 1)
        err(`art.pageSizes[${i}] geçersiz`);
    });
  const files = a.files;
  if (files !== undefined) {
    if (!Array.isArray(files) || files.length !== pages) err('art.files sayfa sayısıyla aynı uzunlukta olmalı');
    else
      files.forEach((f, i) => {
        const ok = Array.isArray(f) && f.length === 2 && isFile(f[0]) && (f[1] === null || isFile(f[1]));
        if (!ok) err(`art.files[${i}] geçersiz`);
      });
  }
  if (a.bodyH !== undefined && !(isNum(a.bodyH) && a.bodyH >= 100 && a.bodyH <= 1000))
    err('art.bodyH 100 ile 1000 arasında olmalı');
  const frames = a.frames;
  const nFrames = Array.isArray(frames) ? frames.length : 0;
  if (!Array.isArray(frames)) err('art.frames yok');
  else
    frames.forEach((fr, i) => {
      if (!isObj(fr) || ![fr.p, fr.x, fr.y, fr.w, fr.h].every(isInt)) {
        err(`art.frames[${i}] geçersiz`);
        return;
      }
      const p = fr.p as number;
      if (!isInt(pages) || p < 0 || p >= pages) {
        err(`art.frames[${i}]: sayfa ${p} yok`);
        return;
      }
      const size = Array.isArray(sizes) ? sizes[p] : undefined;
      const [x, y, w, h] = [fr.x, fr.y, fr.w, fr.h] as [number, number, number, number];
      if (Array.isArray(size) && (x < 0 || y < 0 || w < 1 || h < 1 || x + w > size[0] || y + h > size[1]))
        err(`art.frames[${i}]: sayfa sınırı dışında`);
    });
  const anims = a.anims;
  if (!isObj(anims)) err('art.anims yok');
  else
    for (const [name, an] of Object.entries(anims)) {
      if (!isObj(an) || !Array.isArray(an.steps) || an.steps.length === 0) {
        err(`canlandırma ${name}: adım yok`);
        continue;
      }
      const n = an.steps.length;
      an.steps.forEach((s, i) => {
        if (!isObj(s) || !isNum(s.dx) || !isNum(s.dy)) {
          err(`canlandırma ${name} adım ${i} geçersiz`);
          return;
        }
        if (!isInt(s.f) || s.f < 0 || s.f >= nFrames) err(`canlandırma ${name} adım ${i}: kare ${String(s.f)} yok`);
        if (!isInt(s.t) || s.t < 1) err(`canlandırma ${name} adım ${i}: süre en az 1 olmalı`);
      });
      if (an.loop !== null && !(isInt(an.loop) && an.loop >= 0 && an.loop < n))
        err(`canlandırma ${name}: döngü başı adımı geçersiz`);
      if (an.active !== null && !(isInt(an.active) && an.active >= 0 && an.active < n))
        err(`canlandırma ${name}: vuruş adımı geçersiz`);
      if (an.activeEnd !== undefined) {
        const lo = isInt(an.active) ? an.active : 0;
        if (!(isInt(an.activeEnd) && an.activeEnd > lo && an.activeEnd <= n))
          err(`canlandırma ${name}: vuruş bitiş adımı geçersiz`);
      }
    }
  const has = (name: unknown): boolean => typeof name === 'string' && isObj(anims) && isObj(anims[name]);
  const states = a.states;
  if (!isObj(states)) err('art.states yok');
  else {
    if (!has(states.bekle)) err('bekle yuvası zorunlu ve bir canlandırmaya bağlı olmalı');
    for (const [slot, name] of Object.entries(states)) {
      if (!(SLOTS as readonly string[]).includes(slot)) err(`art.states: bilinmeyen yuva ${slot}`);
      else if (!has(name)) err(`art.states.${slot}: canlandırma ${String(name)} yok`);
    }
  }
  const atk = a.attacks;
  if (!Array.isArray(atk) || atk.length !== attackCount) err('art.attacks saldırı sayısıyla aynı uzunlukta olmalı');
  else
    atk.forEach((name, i) => {
      if (name !== null && !has(name)) err(`art.attacks[${i}]: canlandırma ${String(name)} yok`);
    });
  const colors = a.colors;
  if (!Array.isArray(colors) || colors.length === 0) err('art.colors en az bir renk içermeli');
  else
    colors.forEach((c, i) => {
      const ok =
        isObj(c) &&
        typeof c.name === 'string' &&
        (c.rgb === null ||
          (Array.isArray(c.rgb) && c.rgb.length === 3 && c.rgb.every((v) => isNum(v) && v >= 0 && v <= 1)));
      if (!ok) err(`art.colors[${i}] geçersiz`);
    });
  if (!isNum(a.shadow) || a.shadow < 0) err('art.shadow geçersiz');
  if (typeof a.masks !== 'boolean') err('art.masks doğru/yanlış olmalı');
}
