import { loadBitmap, type SpriteRenderer, type Tex } from '@dovus/render';
import { type CharPack, checkPack } from './paket';

/** Ekran kartında duran karakter çizimi: renkli sayfalar ve aynı yerleşimdeki kıspet maskeleri. */
export type CharArt = { pack: CharPack; pages: Tex[]; masks: (Tex | null)[] };

/** `pack.json` okunur ve denetlenir; hata varsa fırlatır (oyun kuklayla sürer). */
export async function fetchPack(base: string): Promise<CharPack> {
  const res = await fetch(`${base}pack.json`);
  if (!res.ok) throw new Error(`Karakter paketi yüklenemedi: ${base} (${res.status})`);
  const r = checkPack(await res.json());
  if (!r.pack) throw new Error(`Karakter paketi geçersiz (${base}): ${r.errors.join('; ')}`);
  for (const w of r.warnings) console.warn(`[karakter] ${r.pack.id}: ${w}`);
  return r.pack;
}

/** Doku sayfalarını çözüp ekran kartına bir kez yükler. */
export async function loadArt(r: SpriteRenderer, base: string, pack: CharPack): Promise<CharArt> {
  const art = pack.art;
  if (!art) throw new Error(`${pack.id}: çizim yok`);
  const idx = Array.from({ length: art.pages }, (_, i) => i);
  const [cols, masks] = await Promise.all([
    Promise.all(idx.map((i) => loadBitmap(`${base}sayfa_${i}.webp`))),
    Promise.all(idx.map((i) => (art.masks ? loadBitmap(`${base}maske_${i}.webp`, { mask: true }) : null))),
  ]);
  return {
    pack,
    pages: cols.map((im) => r.texture(im)),
    masks: masks.map((im) => (im ? r.texture(im, { red: true }) : null)),
  };
}
