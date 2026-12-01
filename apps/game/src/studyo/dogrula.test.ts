import { readFileSync } from 'node:fs';
import type { ComboSpec } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack } from '../karakter/paket';
import { judge } from './dogrula';
import { setAttack, setSpecialMotion } from './model';

const pack = (): CharPack =>
  checkPack(JSON.parse(readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')))
    .pack as CharPack;

describe('kombo doğrulayıcı', () => {
  test('pehlivanın üç kombosu gerçek', () => {
    const v = judge(pack());
    expect(v.length).toBe(3);
    for (const x of v) expect([x.name, x.ok, x.escapes, x.hits >= x.expected]).toEqual([x.name, true, [], true]);
  }, 60_000);

  test('bozuk kombo tek başına düşer, diğerleri sürer', () => {
    const p = pack();
    const combos = p.fighter.combos.slice();
    combos[1] = { ...(combos[1] as ComboSpec), steps: undefined as unknown as ComboSpec['steps'] };
    const v = judge({ ...p, fighter: { ...p.fighter, combos } });
    expect(v[1]?.ok).toBe(false);
    expect(v[1]?.error).toBeTruthy();
    expect(v[0]?.ok).toBe(true);
    expect(v[2]?.ok).toBe(true);
  }, 60_000);

  test('kare verisi bozulunca kombo kaçılabilir olur; neden ve çare yazılır', () => {
    const p = setAttack(pack(), 0, { hitstun: 1 });
    const v = judge(p);
    const bad = v.find((x) => !x.ok);
    expect(bad).toBeTruthy();
    expect(bad?.advice).toMatch(/kare boşluk/);
    expect(bad?.advice).toContain(p.fighter.attacks[0]?.name as string);
    for (const e of bad?.escapes ?? []) expect(e).toMatch(/\(ilk vuruştan \d+ kare sonra\)$/);
    for (const x of v.filter((y) => y.ok)) expect(x.advice).toBe('');
  }, 60_000);

  test('komutu değişen özel hareketi kullanan kombo düşer; öneri eski komutu söyler', () => {
    const p = pack();
    const i = p.fighter.specials.findIndex((s) => s.name === 'Ateş Topu');
    const v = judge(setSpecialMotion(p, i, 'QCB'));
    const cift = v.find((x) => x.name === 'Çift Darbe → Ateş Topu');
    expect(cift?.ok).toBe(false);
    expect(cift?.advice).toBe(
      "3. adımın komutu (↓↘→ + Ağır Yumruk) artık hiçbir özel harekete ait değil: komboyu Dene'de yeniden kaydet ya da komutu geri al.",
    );
    expect(v.filter((x) => x.ok)).toHaveLength(2);
  }, 60_000);
});
