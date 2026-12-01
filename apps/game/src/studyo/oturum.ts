import type { CharPack } from '../karakter/paket';
import { fetchPack } from '../karakter/yukle';
import { createHistory, type History } from './model';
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

export async function openSession(
  id: string,
  store: DraftStore,
  loadBuiltin: (base: string) => Promise<CharPack> = fetchPack,
): Promise<Session> {
  const base = `/karakterler/${id}/`;
  const builtin = await loadBuiltin(base);
  const draft = await store.load(id);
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
