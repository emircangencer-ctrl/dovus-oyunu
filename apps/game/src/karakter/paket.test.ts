import { KUKLA } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import {
  type CharPack,
  checkPack,
  FALLBACK,
  KUKLA_PACK,
  missingSlots,
  pageFiles,
  pruneArt,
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

  test('doku belleği (sıkıştırılmış): renk 1 bayt, yarı çözünürlükte maske 1/8 bayt; bütçe aşımı uyarıdır, hata değil', () => {
    const p = pack();
    if (!p.art) throw new Error('art yok');
    expect(textureBytes(p.art)).toBe(5100 + 638);
    expect(textureBytes({ ...p.art, masks: false })).toBe(5100);
    const big = {
      ...p,
      art: { ...p.art, pageSizes: [[16384, 8192] as [number, number], [10, 10] as [number, number]] },
    };
    const r = checkPack(big);
    expect(r.errors).toEqual([]);
    expect(textureBytes(big.art)).toBeGreaterThan(TEX_BUDGET);
    expect(r.warnings.some((w) => /doku belleği/.test(w))).toBe(true);
  });

  test('sayfa adları: verilmezse eski düzen, verilirse paketteki ad', () => {
    const p = pack();
    if (!p.art) throw new Error('art yok');
    expect(pageFiles(p.art, 1)).toEqual(['sayfa_1.webp', 'maske_1.webp']);
    expect(pageFiles({ ...p.art, masks: false }, 1)).toEqual(['sayfa_1.webp', null]);
    const named = {
      ...p.art,
      files: [['sayfa_0.webp', 'maske_0.webp'] as [string, string], ['h-1f.webp', null] as [string, null]],
    };
    expect(pageFiles(named, 1)).toEqual(['h-1f.webp', null]);
    expect(checkPack({ ...p, art: named }).errors).toEqual([]);
    // maskesiz sayfa maske belleği tutmaz
    expect(textureBytes(named)).toBe(5100 + 625);
  });

  // biome-ignore lint/suspicious/noExplicitAny: bozma yardımcısı paketi serbestçe değiştirir
  test.each<[string, (p: any) => void]>([
    ['sayısı sayfa sayısından farklı', (p) => (p.art.files = [['a.webp', null]])],
    [
      'klasör dışına çıkıyor',
      (p) =>
        (p.art.files = [
          ['../a.webp', null],
          ['b.webp', null],
        ]),
    ],
    [
      'adres',
      (p) =>
        (p.art.files = [
          ['https://x/a.webp', null],
          ['b.webp', null],
        ]),
    ],
    [
      'maske adı',
      (p) =>
        (p.art.files = [
          ['a.webp', 'b.js'],
          ['b.webp', null],
        ]),
    ],
  ])('sayfa adları geçersiz: %s', (_, edit) => {
    expect(broken(edit).some((e) => /art\.files/.test(e))).toBe(true);
  });

  test('budama: kullanılmayan kare ve sayfa gider, sıralar düzelir; gereksizse aynı nesne', () => {
    const p = pack();
    if (!p.art) throw new Error('art yok');
    const f = (page: number, x: number) => ({ p: page, x, y: 0, w: 5, h: 5 });
    const step = (i: number) => ({ f: i, t: 1, dx: 0, dy: 0 });
    const art = {
      ...p.art,
      files: [['a.webp', 'a.m.webp'] as [string, string], ['b.webp', null] as [string, null]],
      frames: [f(0, 0), f(1, 0), f(1, 5)],
      anims: {
        bekle: { loop: 0, active: null, steps: [step(2), step(1)] },
        kos: { loop: 0, active: null, steps: [step(0)] },
      },
      states: { bekle: 'bekle', kos: 'kos' },
    };
    expect(pruneArt(art)).toBe(art);
    // koşu artık bağlı değil: canlandırması, karesi ve sayfası gider
    const out = pruneArt({ ...art, states: { bekle: 'bekle' } });
    expect(Object.keys(out.anims)).toEqual(['bekle']);
    expect(out.pages).toBe(1);
    expect(out.files).toEqual([['b.webp', null]]);
    expect(out.pageSizes).toEqual([[10, 10]]);
    expect(out.frames).toEqual([f(0, 0), f(0, 5)]);
    expect(out.anims.bekle?.steps.map((s) => s.f)).toEqual([1, 0]);
    expect(checkPack({ ...p, art: out }).errors).toEqual([]);
  });

  test('budama: adsız sayfalarda sıra kayınca eski adlar yazılır', () => {
    const p = pack();
    if (!p.art) throw new Error('art yok');
    const art = { ...p.art, frames: [{ p: 1, x: 0, y: 0, w: 5, h: 5 }] };
    const out = pruneArt(art);
    expect(out.files).toEqual([['sayfa_1.webp', 'maske_1.webp']]);
    expect(out.frames[0]?.p).toBe(0);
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
