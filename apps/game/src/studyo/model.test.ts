import { readFileSync } from 'node:fs';
import type { AttackDef } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack, KUKLA_PACK } from '../karakter/paket';
import {
  addCombo,
  advantageOf,
  createHistory,
  drawnAnim,
  hurtKeyOf,
  motionPreset,
  motionText,
  moveList,
  ownAnim,
  removeCombo,
  removeTargetCombo,
  renameCombo,
  renameSpecial,
  renameTargetCombo,
  setActiveStep,
  setAttack,
  setAttackBox,
  setHurtBox,
  setSpecialButtons,
  setSpecialMotion,
  setStepDuration,
} from './model';

const pack = (): CharPack => {
  const r = checkPack(
    JSON.parse(readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')),
  );
  if (!r.pack) throw new Error(r.errors.join('; '));
  return r.pack;
};

describe('hareket listesi', () => {
  const p = pack();
  const list = moveList(p);

  test('şablon yuvaları ve saldırılar; hazır olanlar', () => {
    expect(list.length).toBe(21 + 15);
    const ready = list
      .filter((m) => m.status === 'hazir')
      .map((m) => (m.ref.kind === 'slot' ? m.ref.slot : m.ref.index));
    expect(ready.sort()).toEqual(
      [0, 2, 3, 12, 'bekle', 'darbe', 'darbe_comel', 'darbe_hafif', 'kos', 'yuru_geri', 'yuru_ileri'].sort(),
    );
    expect(list[0]?.group).toBe('DURUŞ VE HAREKET');
    expect(list[0]?.label).toBe('Bekle');
    const hp = list.find((m) => m.ref.kind === 'attack' && m.ref.index === 2);
    expect(hp?.label).toBe(p.fighter.attacks[2]?.name);
    expect(hp?.group).toBe('AYAKTA');
  });

  test('kendi ve çizilen canlandırma', () => {
    expect(ownAnim(p, { kind: 'slot', slot: 'kos' })).toBe('atil');
    expect(ownAnim(p, { kind: 'slot', slot: 'comel' })).toBeNull();
    expect(drawnAnim(p, { kind: 'slot', slot: 'kos' })).toBe('atil');
    expect(drawnAnim(p, { kind: 'slot', slot: 'comel' })).toBe('bekle');
    expect(drawnAnim(p, { kind: 'attack', index: 1 })).toBe('hafif_yumruk');
    expect(drawnAnim(KUKLA_PACK, { kind: 'slot', slot: 'bekle' })).toBeNull();
  });

  test('hangi duruşun vurulma kutusu', () => {
    const d = p.fighter;
    expect(hurtKeyOf({ kind: 'slot', slot: 'comel' }, d)).toBe('crouchHurt');
    expect(hurtKeyOf({ kind: 'slot', slot: 'zipla' }, d)).toBe('airHurt');
    expect(hurtKeyOf({ kind: 'attack', index: d.normals.cr[0] }, d)).toBe('crouchHurt');
    expect(hurtKeyOf({ kind: 'attack', index: d.normals.air[0] }, d)).toBe('airHurt');
    expect(hurtKeyOf({ kind: 'slot', slot: 'bekle' }, d)).toBe('standHurt');
  });
});

describe('düzenlemeler', () => {
  test('kare verisi: yeni nesne, sınırlar, tam sayı; değişmezse aynı nesne', () => {
    const p = pack();
    const q = setAttack(p, 2, { startup: 8 });
    expect(q).not.toBe(p);
    expect(q.fighter.attacks[2]?.startup).toBe(8);
    expect(p.fighter.attacks[2]?.startup).toBe(7);
    expect(setAttack(p, 2, { startup: 0 }).fighter.attacks[2]?.startup).toBe(1);
    expect(setAttack(p, 2, { startup: 7.6 }).fighter.attacks[2]?.startup).toBe(8);
    expect(setAttack(p, 2, { recovery: 999 }).fighter.attacks[2]?.recovery).toBe(120);
    expect(setAttack(p, 2, { startup: 7 })).toBe(p);
  });

  test('kutular ve kare süreleri', () => {
    const p = pack();
    expect(setAttackBox(p, 2, { x: 1.4, y: -2.6, w: 0, h: 10 }).fighter.attacks[2]?.box).toEqual({
      x: 1,
      y: -3,
      w: 1,
      h: 10,
    });
    expect(setHurtBox(p, 'standHurt', { x: -40, y: -230, w: 80, h: 230 }).fighter.standHurt).toEqual({
      x: -40,
      y: -230,
      w: 80,
      h: 230,
    });
    expect(setStepDuration(p, 'agir_yumruk', 0, 0).art?.anims.agir_yumruk?.steps[0]?.t).toBe(1);
    expect(setActiveStep(p, 'agir_yumruk', 2).art?.anims.agir_yumruk?.active).toBe(2);
    expect(checkPack(setActiveStep(p, 'agir_yumruk', 2)).errors).toEqual([]);
  });

  test('avantaj: sersemlik − (aktif − 1 + toparlanma)', () => {
    const atk = { hitstun: 20, blockstun: 15, active: 4, recovery: 18 } as AttackDef;
    expect(advantageOf(atk)).toEqual({ hit: -1, block: -6 });
  });
});

describe('geri al / yinele', () => {
  test('sırayla ilerler, yeni düzenleme ileriyi siler, sınır en eskiyi düşürür', () => {
    const a = pack();
    const b = setAttack(a, 2, { startup: 8 });
    const c = setAttack(b, 2, { startup: 9 });
    const h = createHistory(a);
    h.push(b);
    h.push(c);
    expect(h.undo()).toBe(true);
    expect(h.current).toBe(b);
    expect(h.redo()).toBe(true);
    expect(h.current).toBe(c);
    h.undo();
    h.push(setAttack(b, 2, { startup: 10 }));
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBe(false);

    const small = createHistory(a, 2);
    small.push(b);
    small.push(c);
    expect(small.undo()).toBe(true);
    expect(small.undo()).toBe(false);
    expect(small.current).toBe(b);
  });
});

describe('kombo listesi', () => {
  test('addCombo komboyu sona ekler, paketin geri kalanı aynı kalır', () => {
    const p = pack();
    const spec = { name: 'Yeni kombo 4', hits: 2, steps: [{ button: 16 }, { button: 32 }], range: 90 };
    const q = addCombo(p, spec);
    expect(q).not.toBe(p);
    expect(q.fighter.combos).toHaveLength(p.fighter.combos.length + 1);
    expect(q.fighter.combos.at(-1)).toEqual(spec);
    expect(q.fighter.attacks).toBe(p.fighter.attacks);
    expect(p.fighter.combos).toHaveLength(3);
  });
});

describe('komutlar', () => {
  const ates = (p: CharPack): number => p.fighter.specials.findIndex((s) => s.name === 'Ateş Topu');

  test('motionPreset ön ayarları tanır; motionText okları yazar', () => {
    const p = pack();
    expect(motionPreset(p.fighter.specials[ates(p)]?.motion ?? [])).toBe('QCF');
    expect(motionPreset(p.fighter.specials[0]?.motion ?? [])).toBe('DP');
    expect(motionPreset([{ dirs: [6] }])).toBeNull();
    expect(motionText(p.fighter.specials[ates(p)]?.motion ?? [])).toBe('↓↘→');
  });

  test('setSpecialMotion komutu değiştirir; aynısında aynı nesne', () => {
    const p = pack();
    const i = ates(p);
    const q = setSpecialMotion(p, i, 'QCB');
    expect(motionPreset(q.fighter.specials[i]?.motion ?? [])).toBe('QCB');
    expect(q.fighter.specials[i]?.attack).toBe(p.fighter.specials[i]?.attack);
    expect(setSpecialMotion(p, i, 'QCF')).toBe(p);
    expect(setSpecialMotion(p, 99, 'QCB')).toBe(p);
  });

  test('setSpecialButtons yumruk / tekme grubunu yazar', () => {
    const p = pack();
    const i = ates(p);
    expect(setSpecialButtons(p, i, 'TEKME').fighter.specials[i]?.buttons).toBe(64 | 128);
    expect(setSpecialButtons(p, i, 'YUMRUK')).toBe(p);
  });

  test('adlar kırpılır; boş ya da aynı ad değişiklik değildir', () => {
    const p = pack();
    expect(renameSpecial(p, 0, '  Kartal Yumruğu ').fighter.specials[0]?.name).toBe('Kartal Yumruğu');
    expect(renameSpecial(p, 0, '   ')).toBe(p);
    expect(renameSpecial(p, 0, p.fighter.specials[0]?.name ?? '')).toBe(p);
    expect(renameTargetCombo(p, 1, 'İkili').fighter.targetCombos[1]?.name).toBe('İkili');
    expect(renameCombo(p, 2, 'Alçak').fighter.combos[2]?.name).toBe('Alçak');
    expect(renameCombo(p, 9, 'x')).toBe(p);
  });

  test('kombo ve imza kombo silinir', () => {
    const p = pack();
    const q = removeCombo(p, 0);
    expect(q.fighter.combos.map((c) => c.name)).toEqual(p.fighter.combos.slice(1).map((c) => c.name));
    expect(removeTargetCombo(p, 1).fighter.targetCombos).toHaveLength(1);
    expect(removeCombo(p, 5)).toBe(p);
  });
});
