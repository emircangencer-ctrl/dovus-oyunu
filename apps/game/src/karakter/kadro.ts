import { ROSTER, registerFighter } from '@dovus/fight';
import type { SpriteRenderer } from '@dovus/render';
import { type CharPack, KUKLA_PACK } from './paket';
import { type CharArt, fetchPack, loadArt } from './yukle';

/**
 * Oyunun kadrosu: yerleşik karakter paketleri açılışta (menüdeyken) arka planda yüklenir. Paket gelince kare verisi
 * kadroya yazılır; dokular gelince dövüş resimli çizilir. Yüklenemeyen paket oyunu durdurmaz (kukla kalır).
 * Dokular uygulama boyunca yaşar: dövüş ekranları paylaşır, bırakmaz.
 */

export const BUILTIN = ['pehlivan'] as const;

type Entry = { pack: CharPack | null; art: CharArt | null; failed: boolean; ready: Promise<CharArt | null> };
const entries = new Map<string, Entry>();

const kadroParam = (search: string): string[] | null => {
  const v = new URLSearchParams(search).get('kadro');
  return v === null ? null : v.split(',').filter(Boolean);
};

/** Açılışta yüklenecek yerleşik paketler: adres kadroyu sabitlediyse yalnız istenenler (kullanılmayan doku inmez). */
export function wantedPacks(search: string): string[] {
  const ids = kadroParam(search);
  return BUILTIN.filter((id) => ids === null || ids.includes(id));
}

export function preloadRoster(r: SpriteRenderer, search: string): void {
  for (const id of wantedPacks(search)) {
    if (entries.has(id)) continue;
    const base = `/karakterler/${id}/`;
    const e: Entry = { pack: null, art: null, failed: false, ready: Promise.resolve(null) };
    e.ready = fetchPack(base)
      .then((pack) => {
        e.pack = pack;
        registerFighter(pack.fighter);
        return loadArt(r, base, pack);
      })
      .then((art) => {
        e.art = art;
        return art;
      })
      .catch((err: unknown) => {
        e.failed = true;
        console.warn(err);
        return null;
      });
    entries.set(id, e);
  }
  (window as unknown as { __kadro?: () => unknown }).__kadro = () =>
    Object.fromEntries([...entries].map(([id, e]) => [id, { paket: !!e.pack, doku: !!e.art, hata: e.failed }]));
}

const entryOf = (index: number): Entry | undefined => {
  const id = ROSTER[index]?.id;
  return id ? entries.get(id) : undefined;
};

/** Kadrodaki dövüşçünün paketi (kukla ve paketsizler için kukla paketi). */
export const packOf = (index: number): CharPack => entryOf(index)?.pack ?? KUKLA_PACK;
/** Dokular hazırsa çizim. */
export const artOf = (index: number): CharArt | null => entryOf(index)?.art ?? null;
/** Dokular gelince (gelmezse null). */
export const whenArt = (index: number): Promise<CharArt | null> => entryOf(index)?.ready ?? Promise.resolve(null);

/**
 * Maçın dövüşçüleri. `?kadro=a` iki tarafa a, `?kadro=a,b` sırayla (testler ve deneme için). Varsayılan: pehlivan
 * kayıtlıysa iki taraf pehlivan, değilse kukla. Bilinmeyen kimlik o tarafta varsayılana düşer.
 */
export function chooseChars(search: string, indexOf: (id: string) => number): [number, number] {
  const p = indexOf('pehlivan');
  const fallback = Math.max(p, 0);
  const ids = kadroParam(search) ?? [];
  const pick = (id: string | undefined): number => {
    const i = id ? indexOf(id) : -1;
    return i >= 0 ? i : fallback;
  };
  const a = pick(ids[0]);
  return [a, ids.length > 1 ? pick(ids[1]) : ids.length === 1 ? a : fallback];
}
