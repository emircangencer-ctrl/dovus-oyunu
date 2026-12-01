import { readFileSync } from 'node:fs';
import { DOWN, HK, HP, LK, LP } from '@dovus/engine';
import { type Fighter, type FightState, initialState, proveCombo, registerFighter, ST } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack } from '../karakter/paket';
import { comboFromAttacks, createRecorder, inputFor } from './kayit';

const pehlivan = (): CharPack =>
  checkPack(JSON.parse(readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')))
    .pack as CharPack;

describe('kombo kaydı: saldırı dizisinden girdi', () => {
  const d = pehlivan().fighter;
  const special = (name: string): number => d.specials.find((s) => s.name === name)?.attack as number;

  test('normal, çömelik, imza kombo adımı ve özel hareket girdileri', () => {
    expect(inputFor(d, d.normals.st[0], null)).toEqual({ button: LP });
    expect(inputFor(d, d.normals.st[3], null)).toEqual({ button: HK });
    expect(inputFor(d, d.normals.cr[1], null)).toEqual({ dir: DOWN, button: LK });
    // Kukla Üçlüsü: Ağır Yumruk'tan sonra Hafif Tekme imza adımıdır (tuşu LK)
    expect(inputFor(d, 1, 2)).toEqual({ button: LK });
    const dp = d.specials.find((s) => s.name === 'Ejder Yumruğu');
    expect(inputFor(d, special('Ejder Yumruğu'), 0)).toEqual({ motion: dp?.motion, button: LP });
    expect(inputFor(d, d.normals.air[0], null)).toBeNull();
  });

  test('pehlivanın üç kombosu saldırı dizisinden yeniden kurulur ve kanıtlanır', () => {
    const [kukla, cift, alcak] = d.combos;
    const fromKukla = comboFromAttacks(d, [0, 2, 1, special('Ejder Yumruğu')], 4, 105, 'k');
    expect(fromKukla?.steps).toEqual(kukla?.steps);
    // Ateş Topu her yumrukla aynı saldırı: kayıt en düşük tuşu (LP) yazar
    const fromCift = comboFromAttacks(d, [2, 3, special('Ateş Topu')], 3, 105, 'c');
    expect(fromCift?.steps).toEqual([{ button: HP }, { button: HK }, { motion: cift?.steps[2]?.motion, button: LP }]);
    const fromAlcak = comboFromAttacks(d, [5, 5, 4, special('Hücum Dirseği')], 4, 105, 'a');
    expect(fromAlcak?.steps).toEqual(alcak?.steps);
    const i = registerFighter(d);
    for (const spec of [fromKukla, fromCift, fromAlcak]) {
      expect(spec).not.toBeNull();
      if (spec) expect(proveCombo(spec, [i, i]).ok, spec.name).toBe(true);
    }
  });

  test('havada saldırı içeren dizi kaydedilemez; ad, vuruş ve mesafe korunur', () => {
    expect(comboFromAttacks(d, [d.normals.air[2], 0], 2, 80, 'x')).toBeNull();
    expect(comboFromAttacks(d, [0, 2], 2, 80.6, 'Yeni kombo')).toMatchObject({
      name: 'Yeni kombo',
      hits: 2,
      range: 81,
    });
  });
});

describe('kombo kaydı: dövüşü izleyen kaydedici', () => {
  const base = initialState({ seed: 1, intro: false });
  type F = Partial<Fighter>;
  const frame = (p1: F, p2: F): FightState => ({
    ...base,
    fighters: [
      { ...base.fighters[0], ...p1 },
      { ...base.fighters[1], ...p2 },
    ] as FightState['fighters'],
  });
  const at = (x: number): number => x * 256;

  test('P2 vurulmaya başlayınca dizi açılır, P1 saldırıları eklenir, sayaç düşünce kapanır', () => {
    const r = createRecorder();
    const atk = (attack: number, stateFrame: number): F => ({ state: ST.ATTACK, attack, stateFrame });
    const seq: [F, F][] = [
      [
        { state: ST.IDLE, attack: -1, x: at(100) },
        { combo: 0, x: at(205) },
      ],
      [
        { ...atk(5, 0), x: at(100) },
        { combo: 0, x: at(205) },
      ],
      [
        { ...atk(5, 4), x: at(100) },
        { combo: 1, x: at(205) },
      ],
      [{ ...atk(5, 0), x: at(102) }, { combo: 1 }], // aynı saldırı yeniden (kare sıfırlandı)
      [{ ...atk(5, 4) }, { combo: 2 }],
      [{ ...atk(4, 0) }, { combo: 2 }],
      [{ ...atk(4, 3) }, { combo: 3 }],
      [{ ...atk(14, 0) }, { combo: 3 }],
      [{ ...atk(14, 9) }, { combo: 4 }],
    ];
    for (const [a, b] of seq) r.step(frame(a, b));
    expect(r.inCombo).toBe(true);
    expect(r.current).toBeNull();
    r.step(frame({ state: ST.IDLE, attack: -1 }, { combo: 0 }));
    expect(r.inCombo).toBe(false);
    expect(r.current).toEqual({ attacks: [5, 5, 4, 14], hits: 4, range: 105 });
  });

  test('tek vuruşluk dizi kaydı değiştirmez', () => {
    const r = createRecorder();
    r.step(frame({ state: ST.ATTACK, attack: 0, stateFrame: 0 }, { combo: 0 }));
    r.step(frame({ state: ST.ATTACK, attack: 0, stateFrame: 5 }, { combo: 1 }));
    r.step(frame({ state: ST.IDLE, attack: -1 }, { combo: 0 }));
    expect(r.current).toBeNull();
  });
});
