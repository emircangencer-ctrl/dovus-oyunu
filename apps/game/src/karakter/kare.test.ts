import { type AttackDef, type Fighter, initialState, KUKLA, ST } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { newPick, pickFrame, stepAt, stepAttack, stepFit } from './kare';
import { type CharPack, KUKLA_PACK, type PackAnim } from './paket';

const anim = (durs: number[], loop: number | null, active: number | null = null): PackAnim => ({
  loop,
  active,
  steps: durs.map((t, f) => ({ f, t, dx: 0, dy: 0 })),
});
const A3 = (loop: number | null) => anim([2, 2, 2], loop);
const atk = (startup: number, active: number, recovery: number, spawn?: number): AttackDef => ({
  ...(KUKLA.attacks[0] as AttackDef),
  startup,
  active,
  recovery,
  ...(spawn !== undefined
    ? { box: null, projectile: { spawn, x: 0, y: 0, vx: 0, life: 10, box: { x: 0, y: 0, w: 1, h: 1 } } }
    : {}),
});

describe('adım seçiciler', () => {
  test('stepAt: sürelerle ilerler; döngü başına döner ya da son adımda kalır', () => {
    expect([0, 1, 2, 5].map((t) => stepAt(A3(0), t))).toEqual([0, 0, 1, 2]);
    expect(stepAt(A3(0), 6)).toBe(0);
    expect(stepAt(A3(null), 6)).toBe(2);
    expect(stepAt(A3(null), 600)).toBe(2);
    // döngü 1. adımdan: 2..6 arası 4 karelik tur; 10 → 2 + 8 mod 4 = 2 → adım 1
    expect(stepAt(A3(1), 10)).toBe(1);
    expect(stepAt(A3(1), 9)).toBe(2);
  });

  test('stepFit: canlandırma verilen süreye orantılı yayılır; süre bitti ya da yoksa son adım', () => {
    expect([0, 4, 11].map((t) => stepFit(A3(null), t, 12))).toEqual([0, 1, 2]);
    expect(stepFit(A3(null), 0, 0)).toBe(2);
    expect(stepFit(A3(null), 12, 12)).toBe(2);
    expect(stepFit(A3(null), -3, 12)).toBe(0);
  });

  test('stepAttack: başlangıç, aktif ve toparlanma evreleri kendi adımlarına oturur', () => {
    const a = anim([1, 1, 1, 1, 1], null, 2);
    const k = atk(4, 2, 6);
    expect([0, 3, 4, 5, 6, 11, 40].map((t) => stepAttack(a, t, k, false))).toEqual([0, 1, 2, 2, 3, 4, 4]);
    // mermi: vuruş adımı mermi doğuşuna oturur
    const m = atk(4, 2, 20, 8);
    expect([7, 8].map((t) => stepAttack(a, t, m, false))).toEqual([1, 2]);
    // havada toparlanma adımları kendi süreleriyle, sonra son adım
    expect([6, 7, 30].map((t) => stepAttack(a, t, k, true))).toEqual([3, 4, 4]);
    // vuruş adımı yoksa tüm canlandırma toplam süreye yayılır
    expect(stepAttack(anim([1, 1, 1, 1, 1], null), 11, k, false)).toBe(4);
  });
});

/** Saldırı 0 (Hafif Yumruk) çizili; bekle, darbe, iki zıplama canlandırması var. */
function pack(): CharPack {
  return {
    ...KUKLA_PACK,
    id: 'deneme',
    fighter: { ...KUKLA, id: 'deneme' },
    art: {
      scale: 0.5,
      pages: 1,
      pageSizes: [[64, 64]],
      masks: false,
      frames: [{ p: 0, x: 0, y: 0, w: 8, h: 8 }],
      anims: {
        bekle: A3(0),
        darbe: A3(null),
        zi: A3(null),
        zg: A3(null),
        yumruk: anim([1, 1, 1, 1, 1], null, 2),
      },
      states: { bekle: 'bekle', darbe: 'darbe', zipla_ileri: 'zi', zipla_geri: 'zg' },
      attacks: KUKLA.attacks.map((_, i) => (i === 0 ? 'yumruk' : null)),
      colors: [{ name: 'siyah', rgb: null }],
      shadow: 40,
    },
  };
}

const base: Fighter = initialState({ seed: 1 }).fighters[0];
const fighter = (patch: Partial<Fighter>): Fighter => ({ ...base, ...patch });

describe('durumdan kare seçimi', () => {
  const p = pack();
  const d = p.fighter;
  const out = newPick();

  test('beklerken bekle, kendi canlandırmasıyla', () => {
    const r = pickFrame(p, d, fighter({ state: ST.IDLE, stateFrame: 2 }), out);
    expect(r).toBe(out);
    expect([r.name, r.step, r.sy, r.placeholder]).toEqual(['bekle', 1, 1, false]);
  });

  test('ayakta darbe: ağır sersemlemede darbe, hafifte darbe_hafif (yoksa darbe, yer tutucu)', () => {
    const heavy = pickFrame(p, d, fighter({ state: ST.HIT_ST, stateFrame: 0, stun: 19 }), out);
    expect([heavy.name, heavy.placeholder]).toEqual(['darbe', false]);
    const light = pickFrame(p, d, fighter({ state: ST.HIT_ST, stateFrame: 0, stun: 10 }), out);
    expect([light.name, light.placeholder]).toEqual(['darbe', true]);
  });

  test('çömelme canlandırması yoksa bekle dikeyde basılır', () => {
    const r = pickFrame(p, d, fighter({ state: ST.CROUCH }), out);
    expect([r.name, r.sy, r.placeholder]).toEqual(['bekle', 100 / 160, true]);
  });

  test('zıplama yönü baktığı yöne göre', () => {
    expect(pickFrame(p, d, fighter({ state: ST.AIR, vx: 512, facing: 1 }), out).name).toBe('zi');
    expect(pickFrame(p, d, fighter({ state: ST.AIR, vx: 512, facing: -1 }), out).name).toBe('zg');
    expect(pickFrame(p, d, fighter({ state: ST.AIR, vx: 0, facing: 1 }), out).name).toBe('bekle');
  });

  test('saldırı: kendi canlandırması; yoksa aynı sınıftan hazır olan (yer tutucu); çömelikse basık', () => {
    const own = pickFrame(p, d, fighter({ state: ST.ATTACK, attack: 0, stateFrame: 4 }), out);
    expect([own.name, own.step, own.placeholder]).toEqual(['yumruk', 2, false]);
    const lk = pickFrame(p, d, fighter({ state: ST.ATTACK, attack: 1 }), out);
    expect([lk.name, lk.placeholder, lk.sy]).toEqual(['yumruk', true, 1]);
    const crlp = pickFrame(p, d, fighter({ state: ST.ATTACK, attack: d.normals.cr[0] }), out);
    expect([crlp.name, crlp.sy]).toEqual(['yumruk', 100 / 160]);
    const heavy = pickFrame(p, d, fighter({ state: ST.ATTACK, attack: d.normals.st[2] }), out);
    expect(heavy.name).toBe('yumruk');
  });

  test('dokusuz paket: kutu', () => {
    const r = pickFrame(KUKLA_PACK, KUKLA, fighter({ state: ST.IDLE }), out);
    expect([r.name, r.anim]).toEqual(['kutu', null]);
  });
});
