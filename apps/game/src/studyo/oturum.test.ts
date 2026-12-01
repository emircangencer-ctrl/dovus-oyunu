import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack } from '../karakter/paket';
import { setAttack } from './model';
import { openSession } from './oturum';
import { memoryStore } from './taslak';

const pack = (): CharPack =>
  checkPack(JSON.parse(readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')))
    .pack as CharPack;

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
});
