import { loadBitmap, type SpriteRenderer, type Tex } from '@dovus/render';
import { type CharPack, checkPack, pageFiles } from './paket';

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

/** Sayfa dosyasının adresi (yerleşik pakette klasör, Stüdyo taslağında tarayıcıdaki kopya). */
export type PageSource = (file: string) => string;

/** Bir çizicideki sayfalar: dosya adıyla bir kez yüklenir; paket değişince yalnız yeni sayfalar gelir. */
export type ArtCache = {
  /** eksik sayfaları yükler (sırayla: aynı anda tek ham sayfa bellekte) */
  get(p: CharPack): Promise<CharArt>;
  /** bütün sayfalar hazırsa hemen, değilse null */
  peek(p: CharPack): CharArt | null;
  release(): void;
};

export function createArtCache(r: SpriteRenderer, src: PageSource): ArtCache {
  const ready = new Map<string, Tex>();
  const loading = new Map<string, Promise<Tex>>();
  let closed = false;
  const load = (file: string, mask: boolean): Promise<Tex> => {
    let job = loading.get(file);
    if (!job) {
      job = loadBitmap(src(file), { mask })
        .then((im) => r.compress(im, { red: mask }))
        .then((t) => {
          if (closed) r.release(t);
          else ready.set(file, t);
          return t;
        });
      loading.set(file, job);
      job.catch(() => loading.delete(file)); // sonra yeniden denenebilsin
    }
    return job;
  };
  const files = (p: CharPack): [string, string | null][] =>
    p.art ? Array.from({ length: p.art.pages }, (_, i) => pageFiles(p.art as NonNullable<typeof p.art>, i)) : [];
  const peek = (p: CharPack): CharArt | null => {
    const pages: Tex[] = [];
    const masks: (Tex | null)[] = [];
    for (const [c, m] of files(p)) {
      const ct = ready.get(c);
      const mt = m ? ready.get(m) : null;
      if (!ct || mt === undefined) return null;
      pages.push(ct);
      masks.push(mt);
    }
    return { pack: p, pages, masks };
  };
  return {
    peek,
    async get(p) {
      for (const [c, m] of files(p)) await Promise.all([load(c, false), m ? load(m, true) : null]);
      const art = peek(p);
      if (!art) throw new Error(`${p.id}: çizim yüklenemedi`);
      return art;
    },
    release() {
      closed = true;
      for (const t of ready.values()) r.release(t);
      ready.clear();
    },
  };
}

/** Paketin bütün sayfaları (oyunun kadrosu: dokular uygulama boyunca yaşar). */
export async function loadArt(r: SpriteRenderer, base: string, pack: CharPack): Promise<CharArt> {
  if (!pack.art) throw new Error(`${pack.id}: çizim yok`);
  return createArtCache(r, (f) => base + f).get(pack);
}
