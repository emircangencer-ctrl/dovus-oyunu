import { type CharPack, checkPack } from '../karakter/paket';

/**
 * Taslaklar: Stüdyo'daki düzenlemeler tarayıcıda saklanır (yayın S4'te). Yüklenen taslak yeniden denetlenir: biçim
 * değiştiyse ya da bozulduysa yok sayılır ve yerleşik paket açılır.
 */
export interface DraftStore {
  load(id: string): Promise<CharPack | null>;
  save(p: CharPack): Promise<void>;
  /** Eşzamanlı kayıt: sayfa kapanırken (IndexedDB'nin bitmesi beklenemez); sonraki yükleme bunu alır. */
  saveNow(p: CharPack): void;
  remove(id: string): Promise<void>;
  /** taslağı olan karakterler (yerleşik ve yeni) */
  list(): Promise<string[]>;
}

/** Saklanmış JSON'u denetler; geçersizse uyarıp null döner. */
function revive(raw: unknown, id: string): CharPack | null {
  if (raw === undefined || raw === null) return null;
  const r = checkPack(raw);
  if (!r.pack) {
    console.warn(`[studyo] ${id} taslağı geçersiz, yok sayıldı: ${r.errors.join('; ')}`);
    return null;
  }
  return r.pack;
}

/** Bellekte (testler için): JSON kopyasıyla saklar, tarayıcıdaki gibi nesne paylaşılmaz. */
export function memoryStore(): DraftStore {
  const m = new Map<string, string>();
  return {
    async load(id) {
      const t = m.get(id);
      return t === undefined ? null : revive(JSON.parse(t), id);
    },
    async save(p) {
      m.set(p.id, JSON.stringify(p));
    },
    saveNow(p) {
      m.set(p.id, JSON.stringify(p));
    },
    async remove(id) {
      m.delete(id);
    },
    async list() {
      return [...m.keys()];
    },
  };
}

/** Sayfa kapanırken yazılan taslağın yeri (localStorage eşzamanlıdır). */
const JOURNAL = 'studyo:taslak:';
const journalKey = (id: string): string => JOURNAL + id;

/** Tarayıcıda IndexedDB: veritabanı `sysko-studyo`, nesne deposu `taslak`, anahtar paket kimliği. */
export function idbStore(dbName = 'sysko-studyo'): DraftStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('taslak');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return db;
  };
  const run = async <T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const d = await open();
    return new Promise((resolve, reject) => {
      const req = op(d.transaction('taslak', mode).objectStore('taslak'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  };
  const readJournal = (id: string): unknown => {
    try {
      const t = localStorage.getItem(journalKey(id));
      return t === null ? undefined : JSON.parse(t);
    } catch {
      return undefined;
    }
  };
  const dropJournal = (id: string): void => {
    try {
      localStorage.removeItem(journalKey(id));
    } catch {
      /* yok */
    }
  };
  const store: DraftStore = {
    async load(id) {
      // sayfa kapanırken yazılan taslak en yenisidir: veritabanına taşınır
      const j = readJournal(id);
      if (j !== undefined) {
        const p = revive(j, id);
        if (p) await store.save(p);
        dropJournal(id);
        if (p) return p;
      }
      return revive(await run('readonly', (s) => s.get(id)), id);
    },
    async save(p) {
      await run('readwrite', (s) => s.put(JSON.parse(JSON.stringify(p)), p.id));
    },
    saveNow(p) {
      try {
        localStorage.setItem(journalKey(p.id), JSON.stringify(p));
      } catch {
        void store.save(p);
      }
    },
    async remove(id) {
      dropJournal(id);
      await run('readwrite', (s) => s.delete(id));
    },
    async list() {
      const ids = new Set((await run('readonly', (s) => s.getAllKeys())).map(String));
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(JOURNAL)) ids.add(k.slice(JOURNAL.length));
      } catch {
        /* yok */
      }
      return [...ids];
    },
  };
  return store;
}

export function exportPack(p: CharPack): string {
  return `${JSON.stringify(p)}\n`;
}

export function importPack(text: string): CharPack {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Dosya JSON değil: paket dosyası (pack.json) seç.');
  }
  const r = checkPack(raw);
  if (!r.pack) throw new Error(`Paket geçersiz: ${r.errors.join('; ')}`);
  return r.pack;
}
