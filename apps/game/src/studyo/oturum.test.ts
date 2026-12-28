import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { type CharPack, checkPack, pageFiles } from '../karakter/paket';
import { setAttack } from './model';
import { openSession } from './oturum';
import { memoryPages } from './sayfalar';
import { memoryStore } from './taslak';

const pack = (): CharPack =>
  checkPack(JSON.parse(readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')))
    .pack as CharPack;

/** Zafer hareketini yeni bir sayfadaki tek kareyle ekler (videodan eklenmiş gibi). */
function withPage(p: CharPack, file: string): CharPack {
  const art = p.art;
  if (!art) throw new Error('çizim yok');
  const files = Array.from({ length: art.pages }, (_, i): [string, string | null] => pageFiles(art, i));
  return {
    ...p,
    art: {
      ...art,
      pages: art.pages + 1,
      pageSizes: [...art.pageSizes, [64, 64]],
      files: [...files, [file, null]],
      frames: [...art.frames, { p: art.pages, x: 0, y: 0, w: 60, h: 60 }],
      anims: {
        ...art.anims,
        zafer: { loop: null, active: null, steps: [{ f: art.frames.length, t: 5, dx: 0, dy: -60 }] },
      },
      states: { ...art.states, zafer: 'zafer' },
    },
  };
}
const blob = (text: string): Blob => new Blob([text], { type: 'image/webp' });

describe('Stüdyo oturumu', () => {
  test('taslak yoksa yerleşikle açılır; düzenleme yazılır, bildirilir', async () => {
    const store = memoryStore();
    const s = await openSession('pehlivan', store, async () => pack());
    expect(s.fromDraft).toBe(false);
    let calls = 0;
    const off = s.subscribe(() => calls++);
    s.subscribe(() => calls++);
    expect(s.commit(setAttack(s.current, 2, { startup: 9 }))).toBe(true);
    expect(calls).toBe(2);
    expect(s.dirty).toBe(true);
    let saved = 0;
    s.onSaved(() => saved++);
    await s.flush();
    expect(saved).toBe(1);
    expect(s.dirty).toBe(false);
    expect(s.savedAt).not.toBeNull();
    expect((await store.load('pehlivan'))?.fighter.attacks[2]?.startup).toBe(9);
    off();
    s.undo();
    expect(calls).toBe(3);
    expect(s.current.fighter.attacks[2]?.startup).toBe(7);
  });

  test('değişmeyen düzenleme yazılmaz', async () => {
    const s = await openSession('pehlivan', memoryStore(), async () => pack());
    expect(s.commit(s.current)).toBe(false);
    expect(s.dirty).toBe(false);
  });

  test('taslak varsa ondan açılır; sıfırla taslağı siler, geçmiş yerleşikle başlar', async () => {
    const store = memoryStore();
    await store.save(setAttack(pack(), 2, { startup: 11 }));
    const s = await openSession('pehlivan', store, async () => pack());
    expect(s.fromDraft).toBe(true);
    expect(s.current.fighter.attacks[2]?.startup).toBe(11);
    await s.reset();
    expect(s.current.fighter.attacks[2]?.startup).toBe(7);
    expect(s.hist.canUndo).toBe(false);
    expect(await store.load('pehlivan')).toBeNull();
  });

  test('sayfadan çıkarken bekleyen düzenleme eşzamanlı yazılır', async () => {
    const store = memoryStore();
    const s = await openSession('pehlivan', store, async () => pack());
    s.commit(setAttack(s.current, 2, { startup: 12 }));
    s.leave();
    expect((await store.load('pehlivan'))?.fighter.attacks[2]?.startup).toBe(12);
  });

  test('taslak sayfası: eklenince adresi olur, yeniden açılınca da; yerleşik sayfa klasörden gelir', async () => {
    const store = memoryStore();
    const pages = memoryPages();
    const s = await openSession('pehlivan', store, async () => pack(), pages);
    expect(s.pageUrl('sayfa_0.webp')).toBe('/karakterler/pehlivan/sayfa_0.webp');
    await s.addPages(new Map([['h-1.webp', blob('bir')]]));
    expect(await (await fetch(s.pageUrl('h-1.webp'))).text()).toBe('bir');
    s.commit(withPage(s.current, 'h-1.webp'));
    await s.flush();
    const again = await openSession('pehlivan', store, async () => pack(), pages);
    expect(again.current.art?.states.zafer).toBe('zafer');
    expect(await (await fetch(again.pageUrl('h-1.webp'))).text()).toBe('bir');
  });

  test('sayfası kaybolmuş hareket yer tutucuya düşer, taslağın geri kalanı durur', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = memoryStore();
    await store.save(setAttack(withPage(pack(), 'h-yok.webp'), 2, { startup: 11 }));
    const s = await openSession('pehlivan', store, async () => pack(), memoryPages());
    expect(s.current.fighter.attacks[2]?.startup).toBe(11);
    expect(s.current.art?.states.zafer).toBeUndefined();
    expect(s.current.art?.anims.zafer).toBeUndefined();
    expect(checkPack(s.current).errors).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test('kullanılmayan taslak sayfası bir gün sonra silinir; yenisi (başka sekmede eklenmekte olan) durur', async () => {
    const store = memoryStore();
    let now = 1_000_000;
    const pages = memoryPages(() => now);
    await pages.put('pehlivan', new Map([['h-eski.webp', blob('e')]]));
    now += 25 * 3600 * 1000;
    await pages.put('pehlivan', new Map([['h-yeni.webp', blob('y')]]));
    await pages.put('baska', new Map([['h-baska.webp', blob('b')]]));
    await openSession('pehlivan', store, async () => pack(), pages);
    expect([...(await pages.list('pehlivan')).keys()]).toEqual(['h-yeni.webp']);
    expect([...(await pages.list('baska')).keys()]).toEqual(['h-baska.webp']);
  });

  test('sayfa yazılamazsa (depo dolu) hata verir, adres eklenmez', async () => {
    const pages = memoryPages();
    pages.put = async () => {
      throw new DOMException('dolu', 'QuotaExceededError');
    };
    const s = await openSession('pehlivan', memoryStore(), async () => pack(), pages);
    await expect(s.addPages(new Map([['h-1.webp', blob('bir')]]))).rejects.toThrow(/deposu dolu/);
    expect(s.pageUrl('h-1.webp')).toBe('/karakterler/pehlivan/h-1.webp');
  });

  test('yeni karakter: bekle sayfası kaybolsa da kare verisi durur (çizimsiz açılır)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = memoryStore();
    const blank = { ...pack(), art: null };
    const drawn = withPage(pack(), 'h-yok.webp');
    const art = drawn.art as NonNullable<CharPack['art']>;
    await store.save({
      ...setAttack(drawn, 2, { startup: 11 }),
      art: { ...art, files: art.files?.map(() => ['h-yok.webp', null]) },
    });
    const s = await openSession('pehlivan', store, async () => blank, memoryPages());
    expect(s.current.art).toBeNull();
    expect(s.current.fighter.attacks[2]?.startup).toBe(11);
    warn.mockRestore();
  });
});
