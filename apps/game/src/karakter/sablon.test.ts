import { KUKLA, proveCombo, registerFighter } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { checkPack } from './paket';
import { newPack, packId } from './sablon';

describe('yeni karakter şablonu', () => {
  test('addan kimlik: Türkçe harfler, boşluk ve sayılar', () => {
    expect(packId('AYŞE', [])).toBe('ayse');
    expect(packId('Kara Çocuk 2', [])).toBe('kara-cocuk-2');
    expect(packId('IŞIL İpek', [])).toBe('isil-ipek');
    expect(packId('  ***  ', [])).toBe('karakter');
    expect(packId('Ayşe', ['ayse', 'ayse-2'])).toBe('ayse-3');
    expect(packId('x'.repeat(90), []).length).toBeLessThanOrEqual(24);
  });

  test('paket geçerli, çizimsiz; kare verisi kuklanınki, ölçüsü HD boyda', () => {
    const p = newPack('ayse', 'AYŞE');
    expect(checkPack(p).errors).toEqual([]);
    expect([p.id, p.fighter.id, p.name, p.fighter.name, p.art]).toEqual(['ayse', 'ayse', 'AYŞE', 'AYŞE', null]);
    expect(p.fighter.standHurt.h).toBe(Math.round(KUKLA.standHurt.h * 1.5));
    expect(p.fighter.attacks.map((a) => a.startup)).toEqual(KUKLA.attacks.map((a) => a.startup));
  });

  test('hazır kombolar yeni ölçüde de gerçek', () => {
    const p = newPack('ayse', 'AYŞE');
    const i = registerFighter(p.fighter);
    for (const c of p.fighter.combos) expect([c.name, proveCombo(c, [i, i]).ok]).toEqual([c.name, true]);
  }, 120_000);
});
