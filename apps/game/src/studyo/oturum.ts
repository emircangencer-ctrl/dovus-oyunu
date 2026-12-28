import { type CharPack, checkPack, pageFiles, pruneArt } from '../karakter/paket';
import { fetchPack } from '../karakter/yukle';
import { createHistory, type History } from './model';
import { memoryPages, type PageStore } from './sayfalar';
import type { DraftStore } from './taslak';

/**
 * Stüdyo oturumu: bir karakterin açık taslağı. Düzenleyici, Komutlar ve Dene aynı oturumu (aynı geçmişi) paylaşır;
 * birinde yapılan değişiklik ötekilerde görünür, Ctrl+Z hepsinde geçerlidir. Kayıt: değişiklikten 250 ms sonra
 * IndexedDB'ye; sayfa kapanırken eşzamanlı (saveNow).
 */
export type Session = {
  readonly id: string;
  readonly base: string;
  readonly builtin: CharPack;
  readonly hist: History;
  readonly current: CharPack;
  /** açılışta tarayıcıda taslak vardı */
  readonly fromDraft: boolean;
  /** yazılmamış değişiklik var */
  readonly dirty: boolean;
  readonly savedAt: Date | null;
  /** sayfa dosyasının adresi: taslak sayfası tarayıcıdaki kopyadan, yerleşik sayfa karakterin klasöründen */
  readonly pageUrl: (file: string) => string;
  /** Yeni sayfaları kalıcı yazar. Onları kullanan paket ancak bu bittikten sonra `commit` edilir. */
  addPages(files: ReadonlyMap<string, Blob>): Promise<void>;
  commit(p: CharPack): boolean;
  undo(): boolean;
  redo(): boolean;
  /** taslağı sil, yerleşik pakete dön */
  reset(): Promise<void>;
  flush(): Promise<void>;
  /** sayfa kapanıyor: bekleyen değişikliği hemen yaz */
  leave(): void;
  /** içerik değişti (düzenleme, geri al, sıfırla) */
  subscribe(fn: () => void): () => void;
  /** kayıt durumu değişti (yazıldı); içerik aynı, yeniden çizim gerekmez */
  onSaved(fn: () => void): () => void;
};

const SAVE_MS = 250;

const filesOf = (p: CharPack): string[] =>
  p.art
    ? Array.from({ length: p.art.pages }, (_, i) => pageFiles(p.art as NonNullable<typeof p.art>, i))
        .flat()
        .filter((f) => f !== null)
    : [];

/** Sayfası bulunamayan canlandırmaları çıkarır (hareket yer tutucuya düşer); taslak yine kullanılamıyorsa null. */
function dropMissing(p: CharPack, has: (file: string) => boolean): CharPack | null {
  const art = p.art;
  if (!art || filesOf(p).every(has)) return p;
  const gone = new Set<number>();
  for (let i = 0; i < art.pages; i++) if (!pageFiles(art, i).every((f) => f === null || has(f))) gone.add(i);
  const ok = (name: string | null | undefined): boolean =>
    !!name && !!art.anims[name]?.steps.every((s) => !gone.has(art.frames[s.f]?.p ?? -1));
  const lost = Object.keys(art.anims).filter((n) => !ok(n));
  console.warn(`[studyo] ${p.id}: sayfası bulunamayan çizimler çıkarıldı: ${lost.join(', ')}`);
  const out = {
    ...p,
    art: pruneArt({
      ...art,
      states: Object.fromEntries(Object.entries(art.states).filter(([, n]) => ok(n))),
      attacks: art.attacks.map((n) => (ok(n) ? n : null)),
    }),
  };
  return checkPack(out).pack;
}

export async function openSession(
  id: string,
  store: DraftStore,
  loadBuiltin: (base: string) => Promise<CharPack> = fetchPack,
  pages: PageStore = memoryPages(),
): Promise<Session> {
  const base = `/karakterler/${id}/`;
  const builtin = await loadBuiltin(base);
  const blobs = await pages.list(id);
  const known = new Set(filesOf(builtin));
  const stored = await store.load(id);
  const whole = stored ? dropMissing(stored, (f) => known.has(f) || blobs.has(f)) : null;
  // yeni karakterde dönülecek yerleşik çizim yok: çizim gitse de kare verisi korunur
  const draft = whole ?? (stored && !builtin.art ? { ...stored, art: null } : null);
  void pages.keepOnly(id, new Set(draft ? filesOf(draft) : [])).catch(() => {});
  const urls = new Map<string, string>();
  let hist = createHistory(draft ?? builtin);
  let dirty = false;
  let savedAt: Date | null = null;
  let edits = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const subs = new Set<() => void>();
  const savedSubs = new Set<() => void>();
  const notify = (): void => {
    for (const fn of [...subs]) fn();
  };
  const notifySaved = (): void => {
    for (const fn of [...savedSubs]) fn();
  };
  const listen = (set: Set<() => void>, fn: () => void): (() => void) => {
    set.add(fn);
    return () => {
      set.delete(fn);
    };
  };

  const write = async (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!dirty) return;
    const mine = edits;
    await store.save(hist.current);
    if (mine === edits) {
      dirty = false;
      savedAt = new Date();
      notifySaved();
    }
  };
  const changed = (): void => {
    dirty = true;
    edits++;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void write(), SAVE_MS);
    notify();
  };

  return {
    id,
    base,
    builtin,
    fromDraft: !!draft,
    get hist() {
      return hist;
    },
    get current() {
      return hist.current;
    },
    get dirty() {
      return dirty;
    },
    get savedAt() {
      return savedAt;
    },
    pageUrl(file) {
      let u = urls.get(file);
      if (!u) {
        const b = blobs.get(file);
        if (!b) return base + file;
        u = URL.createObjectURL(b);
        urls.set(file, u);
      }
      return u;
    },
    async addPages(files) {
      try {
        await pages.put(id, files);
      } catch (err) {
        if ((err as { name?: string } | null)?.name === 'QuotaExceededError')
          throw new Error('Tarayıcının deposu dolu: diskte yer aç, sonra yeniden dene.');
        throw err;
      }
      for (const [f, b] of files) blobs.set(f, b);
    },
    commit(p) {
      if (p === hist.current) return false;
      hist.push(p);
      changed();
      return true;
    },
    undo() {
      if (!hist.undo()) return false;
      changed();
      return true;
    },
    redo() {
      if (!hist.redo()) return false;
      changed();
      return true;
    },
    async reset() {
      if (timer) clearTimeout(timer);
      timer = null;
      edits++;
      dirty = false;
      await store.remove(id);
      hist = createHistory(builtin);
      savedAt = null;
      notify();
    },
    flush: write,
    leave() {
      if (!dirty) return;
      if (timer) clearTimeout(timer);
      timer = null;
      store.saveNow(hist.current);
      dirty = false;
    },
    subscribe: (fn) => listen(subs, fn),
    onSaved: (fn) => listen(savedSubs, fn),
  };
}
