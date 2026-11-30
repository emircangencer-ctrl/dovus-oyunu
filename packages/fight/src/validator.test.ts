import { LK, LP } from '@dovus/engine';
import { describe, expect, test } from 'vitest';
import { KUKLA } from './kukla';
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
