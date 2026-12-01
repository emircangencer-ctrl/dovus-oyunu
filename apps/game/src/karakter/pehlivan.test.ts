import { readFileSync } from 'node:fs';
import { proveCombo, registerFighter } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { checkPack, missingSlots, TEX_BUDGET, textureBytes } from './paket';

const raw: unknown = JSON.parse(
  readFileSync(new URL('../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8'),
);

describe('pehlivan paketi', () => {
  const r = checkPack(raw);
  const pack = r.pack;

  test('doğrulamadan hatasız geçer', () => {
    expect(r.errors).toEqual([]);
    expect(pack?.fighter.id).toBe('pehlivan');
    expect(pack?.name).toBe('PEHLİVAN');
  });

  test('hazır hareketler eksik listesinde değil', () => {
    if (!pack) throw new Error('paket yok');
    const missing = missingSlots(pack);
    for (const s of ['bekle', 'yuru_ileri', 'yuru_geri', 'kos', 'darbe', 'darbe_hafif', 'darbe_comel'] as const)
      expect(missing).not.toContain(s);
  });

  test('sıkıştırmasız dokular bütçeyi aşar: uyarı verir (S3 sıkıştırana dek)', () => {
    if (!pack?.art) throw new Error('çizim yok');
    expect(textureBytes(pack.art)).toBeGreaterThan(TEX_BUDGET);
    expect(r.warnings.some((w) => /doku belleği/.test(w))).toBe(true);
  });

  test('kombo listesindeki her kombo gerçek: oturur ve kaçılamaz', () => {
    if (!pack) throw new Error('paket yok');
    const i = registerFighter(pack.fighter);
    for (const spec of pack.fighter.combos) {
      const proof = proveCombo(spec, [i, i]);
      expect({ name: spec.name, hits: proof.hits, escapes: proof.escapes, ok: proof.ok }).toEqual({
        name: spec.name,
        hits: spec.hits,
        escapes: [],
        ok: true,
      });
    }
  }, 120_000);
});
