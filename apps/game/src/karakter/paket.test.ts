import { KUKLA } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import {
  type CharPack,
  checkPack,
  FALLBACK,
  KUKLA_PACK,
  missingSlots,
  SLOTS,
  type Slot,
  TEX_BUDGET,
  textureBytes,
} from './paket';

/** Küçük, geçerli bir paket: tek sayfa, tek kare, yalnız bekle. */
function pack(): CharPack {
  return {
    v: 1,
    id: 'deneme',
    name: 'DENEME',
    version: 1,
    fighter: { ...KUKLA, id: 'deneme' },
    art: {
      scale: 0.5,
      pages: 2,
      pageSizes: [
        [100, 50],
        [10, 10],
      ],
      masks: true,
      frames: [{ p: 0, x: 0, y: 0, w: 10, h: 20 }],
      anims: { bekle: { loop: 0, active: null, steps: [{ f: 0, t: 2, dx: -5, dy: -20 }] } },
      states: { bekle: 'bekle' },
      attacks: KUKLA.attacks.map(() => null),
      colors: [{ name: 'siyah', rgb: null }],
      shadow: 40,
    },
  };
}

/** paketi kopyalayıp bozar; hata listesini döndürür */
function broken(edit: (p: CharPack & { [k: string]: unknown }) => void): string[] {
  const p = JSON.parse(JSON.stringify(pack()));
  edit(p);
  const r = checkPack(p);
  expect(r.pack).toBeNull();
  return r.errors;
}

describe('paket doğrulama', () => {
  test('geçerli paket ve kukla paketi hatasız', () => {
    const r = checkPack(pack());
    expect(r.errors).toEqual([]);
    expect(r.pack?.id).toBe('deneme');
    expect(checkPack(KUKLA_PACK).errors).toEqual([]);
  });

  // biome-ignore lint/suspicious/noExplicitAny: bozma yardımcısı paketi serbestçe değiştirir
  test.each<[string, (p: any) => void, RegExp]>([
    ['sürüm', (p) => (p.v = 2), /sürüm/],
    ['kimlik', (p) => (p.fighter.id = 'baska'), /kimliği/],
    ['tam sayı', (p) => (p.fighter.walkF = 1.5), /walkF.*tam sayı/],
    ['normal', (p) => (p.fighter.normals.st[0] = 99), /normals\.st/],
    ['özel', (p) => (p.fighter.specials[0].attack = 99), /specials\[0\]/],
    ['imza kombo', (p) => (p.fighter.targetCombos[0].seq[1].attack = -1), /targetCombos\[0\]/],
    ['sayfa', (p) => (p.art.frames[0].p = 2), /frames\[0\].*sayfa/],
    ['kare', (p) => (p.art.anims.bekle.steps[0].f = 5), /bekle.*kare/],
    ['süre', (p) => (p.art.anims.bekle.steps[0].t = 0), /bekle.*süre/],
    ['döngü', (p) => (p.art.anims.bekle.loop = 3), /bekle.*döngü/],
    ['vuruş adımı', (p) => (p.art.anims.bekle.active = 1), /bekle.*vuruş/],
    ['bekle zorunlu', (p) => delete p.art.states.bekle, /bekle/],
    ['yuva canlandırması', (p) => (p.art.states.kos = 'yok'), /kos/],
    ['saldırı listesi', (p) => p.art.attacks.pop(), /attacks/],
  ])('%s hatası yakalanır', (_, edit, msg) => {
    const errors = broken(edit);
    expect(errors.some((e) => msg.test(e))).toBe(true);
  });

  test('doku belleği: renk 4 bayt, maske 1 bayt; bütçe aşımı uyarıdır, hata değil', () => {
    const p = pack();
    if (!p.art) throw new Error('art yok');
    expect(textureBytes(p.art)).toBe((5000 + 100) * 4 + 5100);
    const big = {
      ...p,
      art: { ...p.art, pageSizes: [[8192, 8192] as [number, number], [10, 10] as [number, number]] },
    };
    const r = checkPack(big);
    expect(r.errors).toEqual([]);
    expect(textureBytes(big.art)).toBeGreaterThan(TEX_BUDGET);
    expect(r.warnings.some((w) => /doku belleği/.test(w))).toBe(true);
  });

  test('eksik yuvalar: yalnız bekle tanımlıysa geri kalan hepsi', () => {
    expect(missingSlots(pack()).length).toBe(SLOTS.length - 1);
    expect(missingSlots(pack())).not.toContain('bekle');
  });

  test('her yuvanın yer tutucu zinciri döngüsüz bekle ile biter', () => {
    for (const s of SLOTS) {
      let cur: Slot | null = s;
      const seen = new Set<Slot>();
      while (cur && cur !== 'bekle') {
        expect(seen.has(cur)).toBe(false);
        seen.add(cur);
        cur = FALLBACK[cur];
      }
      expect(cur).toBe('bekle');
    }
  });
});
