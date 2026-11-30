import { DOWN, HK, HP, LK, LP } from '@dovus/engine';
import { describe, expect, test } from 'vitest';
import { KUKLA } from './kukla';
import { attacksOf, contacted, dirBits, motion, now, p1, p2, script, startAt } from './test-util';
import { type FightState, ST } from './types';

const idx = (name: string): number => {
  const i = KUKLA.attacks.findIndex((a) => a.name === name);
  if (i < 0) throw new Error(`saldırı yok: ${name}`);
  return i;
};
const LP_I = idx('Hafif Yumruk');
const LK_I = idx('Hafif Tekme');
const HP_I = idx('Ağır Yumruk');
const HK_I = idx('Ağır Tekme');
const SWEEP = idx('Süpürme');
const ATES = idx('Ateş Topu');
const EJDER = idx('Ejder Yumruğu');
const HUCUM = idx('Hücum Dirseği');

/** Bu saldırı temas etti (zincirin önceki halkasının temasıyla karışmasın). */
const hitWith =
  (i: number) =>
  (s: FightState): boolean =>
    p1(s).attack === i && contacted(s);

/** Uzak dur (vuruşlar boşa), yakın dur (isabet). */
const far = (): FightState => startAt(300, 900);
const near = (): FightState => startAt(600, 670);
/** P2 geri tutar: P1'e göre sağda, geri = sağ. */
const BLOCK_P2 = dirBits(4, -1);

describe('özel hareketler: komutlar', () => {
  test('↓↘→ + yumruk ateş topu atar; doğma karesinde ekranda mermi olur', () => {
    const frames = script(far(), motion([2, 3, 6], LP, 1), 40);
    expect(attacksOf(frames)).toEqual([ATES]);
    const spawned = frames.find((s) => s.shots[0] !== null);
    expect(spawned).toBeDefined();
    expect(p1(spawned as FightState).stateFrame).toBe(KUKLA.attacks[ATES]?.projectile?.spawn);
  });

  test('rakip soldayken komut aynalanır: ↓↙← (mutlak) yine ileri ateş topudur', () => {
    const s = startAt(900, 300);
    expect(p1(s).facing).toBe(-1);
    const frames = script(s, motion([2, 3, 6], HP, -1), 30);
    expect(attacksOf(frames)).toEqual([ATES]);
    const shot = frames.find((f) => f.shots[0])?.shots[0];
    expect(shot?.vx).toBeLessThan(0);
  });

  test('→↓↘ + yumruk ejder yumruğu; ↓↘→ ateş topu (ikisi karışmaz)', () => {
    expect(attacksOf(script(far(), motion([6, 2, 3], LP, 1), 10))).toEqual([EJDER]);
    expect(attacksOf(script(far(), motion([2, 3, 6], LP, 1), 10))).toEqual([ATES]);
  });

  test('↓↙← + tekme hücum dirseği; yumrukla çıkmaz', () => {
    expect(attacksOf(script(far(), motion([2, 1, 4], LK, 1), 10))).toEqual([HUCUM]);
    expect(attacksOf(script(far(), motion([2, 1, 4], LP, 1), 10))).not.toContain(HUCUM);
  });

  test('ekranda mermisi varken ikinci ateş topu çıkmaz (yerine normal vuruş)', () => {
    const cues = [...motion([2, 3, 6], LP, 1), (s: FightState) => p1(s).state === ST.IDLE, ...motion([2, 3, 6], LP, 1)];
    const frames = script(far(), cues, 80);
    expect(attacksOf(frames)).toEqual([ATES, LP_I]);
  });
});

describe('iptal merdiveni', () => {
  /** P1 bir vuruşla temas eder; temas anında (donmada) ikinci girdiyi verir. */
  const chainAfter = (first: number[], second: number[], p2Input = 0, s = near()): number[] =>
    attacksOf(script(s, [...first, contacted, ...second], 60, p2Input));

  test('hafif → özel: isabette ve blokta', () => {
    expect(chainAfter([LP], motion([2, 3, 6], LP, 1))).toEqual([LP_I, ATES]);
    expect(chainAfter([LP], motion([2, 3, 6], LP, 1), BLOCK_P2)).toEqual([LP_I, ATES]);
  });

  test('hafif → hafif (zincir) ve hafif → ağır', () => {
    expect(chainAfter([LP], [LK])).toEqual([LP_I, LK_I]);
    expect(chainAfter([LK], [HP])).toEqual([LK_I, HP_I]);
  });

  test('ağır → özel olur; ağır → ağır olmaz (imza kombo dışında)', () => {
    expect(chainAfter([HP], motion([6, 2, 3], LP, 1))).toEqual([HP_I, EJDER]);
    expect(chainAfter([HK], [HP])).toEqual([HK_I]);
  });

  test('süpürme özel harekete iptal edilmez; özel hareket hiçbir şeye iptal edilmez', () => {
    const sweep = [DOWN, DOWN | HK];
    expect(chainAfter(sweep, motion([2, 3, 6], LP, 1))).toEqual([SWEEP]);
    expect(chainAfter(motion([6, 2, 3], LP, 1), [LP])).toEqual([EJDER]);
  });

  test('boşa giden vuruş iptal edilmez', () => {
    const frames = script(far(), [LP, now, now, now, now, ...motion([2, 3, 6], LP, 1)], 40);
    expect(attacksOf(frames)).toEqual([LP_I]);
  });

  test('iptal penceresi kapanınca (aktif kareler + 2) basılan tuş bağlanmaz', () => {
    const atk = KUKLA.attacks[LP_I];
    if (!atk) throw new Error('LP yok');
    const closed = (s: FightState) => s.hitstop === 0 && p1(s).stateFrame >= atk.startup + atk.active + 2;
    const frames = script(near(), [LP, contacted, closed, LK], 60);
    expect(attacksOf(frames)).toEqual([LP_I]);
  });
});

describe('imza kombolar', () => {
  test('Kukla Üçlüsü: hafif yumruk → ağır yumruk → hafif tekme (ağır → hafif yalnız bu dizide)', () => {
    const frames = script(near(), [LP, contacted, HP, hitWith(HP_I), LK], 90);
    expect(attacksOf(frames)).toEqual([LP_I, HP_I, LK_I]);
    // üçü de gerçek kombo: savunan arada serbest kalmadı
    expect(Math.max(...frames.map((f) => p2(f).combo))).toBe(3);
  });

  test('yanlış sırada bağlanmaz: tek başına ağır yumruk → hafif tekme', () => {
    expect(attacksOf(script(near(), [HP, contacted, LK], 60))).toEqual([HP_I]);
  });

  test('Çift Darbe: ağır yumruk → ağır tekme; Üçlü içinden gelen ağır yumruktan da bağlanır', () => {
    expect(attacksOf(script(near(), [HP, contacted, HK], 60))).toEqual([HP_I, HK_I]);
    expect(attacksOf(script(near(), [LP, contacted, HP, hitWith(HP_I), HK], 90))).toEqual([LP_I, HP_I, HK_I]);
  });

  test('imza kombo blokta da çalışır', () => {
    expect(attacksOf(script(near(), [LP, contacted, HP, hitWith(HP_I), LK], 90, BLOCK_P2))).toEqual([LP_I, HP_I, LK_I]);
  });

  test('donma sırasında girilen komut donma bitince özel harekete dönüşür', () => {
    // temastan hemen sonra (donmanın ilk karelerinde) komut girilir
    const frames = script(near(), [HP, contacted, ...motion([6, 2, 3], LP, 1)], 60);
    const hp = frames.findIndex((s) => p1(s).attack === HP_I && s.hitstop > 0);
    const ej = frames.findIndex((s) => p1(s).attack === EJDER);
    expect(hp).toBeGreaterThan(0);
    expect(ej).toBeGreaterThan(hp);
    expect((frames[ej - 1] as FightState).hitstop).toBe(0);
  });
});
