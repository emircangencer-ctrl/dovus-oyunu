/**
 * Taslak sayfaları: videodan eklenen hareketlerin görüntü dosyaları, yayınlanana dek (S4) bu tarayıcıda. Taslağın
 * kendisi (JSON) ayrı depodadır; sayfa hep taslaktan önce yazılır, böylece eksik sayfalı taslak oluşmaz.
 */
export interface PageStore {
  put(id: string, files: ReadonlyMap<string, Blob>): Promise<void>;
  list(id: string): Promise<Map<string, Blob>>;
  /** `files` dışındakileri siler; son bir günde yazılanlar durur (başka sekme eklemenin ortasında olabilir). */
  keepOnly(id: string, files: ReadonlySet<string>): Promise<void>;
  removeAll(id: string): Promise<void>;
}

type Row = { blob: Blob; at: number };
const KEEP_MS = 24 * 3600 * 1000;

/** Bellekte (testler için). */
export function memoryPages(now: () => number = Date.now): PageStore {
  const m = new Map<string, Row>();
  const mine = (id: string): string[] => [...m.keys()].filter((k) => k.startsWith(`${id}/`));
  return {
    async put(id, files) {
      for (const [f, blob] of files) m.set(`${id}/${f}`, { blob, at: now() });
    },
    async list(id) {
      return new Map(mine(id).map((k) => [k.slice(id.length + 1), (m.get(k) as Row).blob]));
    },
    async keepOnly(id, files) {
      for (const k of mine(id))
        if (!files.has(k.slice(id.length + 1)) && now() - (m.get(k) as Row).at > KEEP_MS) m.delete(k);
    },
    async removeAll(id) {
      for (const k of mine(id)) m.delete(k);
    },
  };
}

/** Tarayıcıda IndexedDB: ayrı veritabanı (taslak veritabanının sürümü değişmesin, açık eski sekme kilitlemesin). */
export function idbPages(dbName = 'sysko-studyo-sayfa'): PageStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('sayfa');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return db;
  };
  /** Bütün iş tek işlemde: ya hepsi yazılır ya hiçbiri. */
  const run = async (mode: IDBTransactionMode, work: (s: IDBObjectStore) => void): Promise<void> => {
    const d = await open();
    return new Promise((resolve, reject) => {
      const tx = d.transaction('sayfa', mode);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      work(tx.objectStore('sayfa'));
    });
  };
  // '0', '/' karakterinden hemen sonra gelir: yalnız bu kimliğin dosyaları
  const range = (id: string): IDBKeyRange => IDBKeyRange.bound(`${id}/`, `${id}0`, false, true);
  const each = (s: IDBObjectStore, id: string, fn: (file: string, row: Row, c: IDBCursorWithValue) => void): void => {
    const req = s.openCursor(range(id));
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      fn(String(c.key).slice(id.length + 1), c.value as Row, c);
      c.continue();
    };
  };
  return {
    put: (id, files) =>
      run('readwrite', (s) => {
        for (const [f, blob] of files) s.put({ blob, at: Date.now() } satisfies Row, `${id}/${f}`);
      }),
    async list(id) {
      const out = new Map<string, Blob>();
      await run('readonly', (s) => each(s, id, (f, row) => out.set(f, row.blob)));
      return out;
    },
    keepOnly: (id, files) =>
      run('readwrite', (s) =>
        each(s, id, (f, row, c) => {
          if (!files.has(f) && Date.now() - row.at > KEEP_MS) c.delete();
        }),
      ),
    removeAll: (id) =>
      run('readwrite', (s) => {
        s.delete(range(id));
      }),
  };
}
