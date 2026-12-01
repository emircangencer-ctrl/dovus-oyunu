import { LK, LP } from '@dovus/engine';
import { describe, expect, test } from 'vitest';
import { KUKLA, registerFighter } from './kukla';
import { QCF } from './motion';
import { playCombo, proveCombo } from './validator';

describe('kombo doğrulayıcı: kuklanın kombo listesi', () => {
  for (const spec of KUKLA.combos) {
    test(`${spec.name}: ${spec.hits} vuruş oturur ve hiçbir kaçış denemesi araya giremez`, () => {
      const proof = proveCombo(spec);
      expect(proof.hits).toBe(spec.hits);
      expect(proof.escapes).toEqual([]);
      expect(proof.ok).toBe(true);
    });
  }

  test('kaçılabilir dizi yakalanır: uzaktan hafif tekme → ateş topu arasında boşluk var', () => {
    // ikisi de isabet eder ama arada savunan serbest kalır: kombo sayacı 2'ye çıkmaz, kanıt düşer
    const fake = { name: 'sahte', hits: 2, range: 118, steps: [{ button: LK }, { motion: QCF, button: LP }] };
    const proof = proveCombo(fake);
    expect(proof.hits).toBe(1);
    expect(proof.ok).toBe(false);
  });

  test('kusursuz oynatma vuruşları sayar', () => {
    const spec = KUKLA.combos[0];
    if (!spec) throw new Error('kombo yok');
    expect(playCombo(spec).maxCombo).toBe(spec.hits);
  });
});

describe('kombo doğrulayıcı: boşluk ölçümü', () => {
  test('gerçek kombolarda vuruşlar arası boşluk yok', () => {
    for (const spec of KUKLA.combos) {
      const run = playCombo(spec);
      expect(run.hitFrames.length).toBe(run.maxCombo);
      expect(run.hitAttacks.length).toBe(run.hitFrames.length);
      expect(run.gaps).toEqual(new Array(run.hitFrames.length - 1).fill(0));
    }
  });

  test('sersemletmesi kısalan hafif yumruktan sonra savunan serbest kalır: boşluk ölçülür', () => {
    const attacks = KUKLA.attacks.slice();
    attacks[0] = { ...(attacks[0] as (typeof attacks)[number]), hitstun: 1 };
    const i = registerFighter({ ...KUKLA, id: 'bozuk-kukla', attacks });
    const spec = KUKLA.combos[0];
    if (!spec) throw new Error('kombo yok');
    const run = playCombo(spec, [i, i]);
    expect(run.hitAttacks[0]).toBe(0);
    expect(run.gaps[0]).toBeGreaterThan(0);
  });
});
