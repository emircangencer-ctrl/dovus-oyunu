import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { type CharPack, checkPack } from '../karakter/paket';
import { exportPack, importPack, memoryStore } from './taslak';

const text = readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8');
const pack = (): CharPack => checkPack(JSON.parse(text)).pack as CharPack;

describe('taslak deposu', () => {
  test('kaydet ve yükle: aynı içerik, ayrı kopya; sil → yok', async () => {
    const s = memoryStore();
    const p = pack();
    await s.save(p);
    const back = await s.load('pehlivan');
    expect(back).toEqual(p);
    expect(back).not.toBe(p);
    await s.remove('pehlivan');
    expect(await s.load('pehlivan')).toBeNull();
  });

  test('kayıtlı karakterlerin listesi', async () => {
    const s = memoryStore();
    expect(await s.list()).toEqual([]);
    await s.save(pack());
    s.saveNow({ ...pack(), id: 'ayse', fighter: { ...pack().fighter, id: 'ayse' } });
    expect((await s.list()).sort()).toEqual(['ayse', 'pehlivan']);
  });

  test('anında kayıt (sayfa kapanırken): eşzamanlı yazılır, sonraki yüklemede gelir', async () => {
    const s = memoryStore();
    const p = pack();
    s.saveNow({ ...p, version: 7 });
    expect((await s.load('pehlivan'))?.version).toBe(7);
  });

  test('saklanan taslak geçersizse yok sayılır (yerleşik paket açılır)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = memoryStore();
    await s.save({ ...pack(), v: 2 } as unknown as CharPack);
    expect(await s.load('pehlivan')).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('paket dosyası', () => {
  test('dışa aktar → içe aktar aynı paket', () => {
    const p = pack();
    expect(importPack(exportPack(p))).toEqual(p);
    expect(exportPack(p).endsWith('\n')).toBe(true);
  });

  test('bozuk dosya anlamlı hatayla reddedilir', () => {
    expect(() => importPack('{')).toThrow(/JSON değil/);
    expect(() => importPack(JSON.stringify({ ...pack(), v: 2 }))).toThrow(/Paket geçersiz.*sürüm/);
  });
});
