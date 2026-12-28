import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack, type Slot } from '../../karakter/paket';
import { type Pose, SIL_H, SIL_W } from './cekim';
import { findLoop, frameLimit, planMove, spread, suggestActive } from './zaman';

const pack = checkPack(
  JSON.parse(readFileSync(new URL('../../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')),
).pack as CharPack;
const sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);
type Solid = NonNullable<Pose>;

/** faz: silüetteki işaret (0..11 arası döner); y: zeminden yükseklik */
function pose(o: { hip?: number; reach?: number; phase?: number; up?: number; tall?: number }): Solid {
  const hip = o.hip ?? 500;
  const up = o.up ?? 0;
  const tall = o.tall ?? 660;
  const sil = new Uint8Array(SIL_W * SIL_H);
  sil.fill(255, 400, 700);
  sil.fill(255, 1000 + (o.phase ?? 0) * 8, 1008 + (o.phase ?? 0) * 8);
  return {
    box: [hip - 100, 740 - up - tall, hip + (o.reach ?? 100), 740 - up],
    hip,
    cx: hip,
    cy: 740 - up - tall / 2,
    sole: 740 - up,
    reach: hip + (o.reach ?? 100),
    sil,
    touch: false,
  };
}
const many = (n: number, f: (i: number) => Solid): Solid[] => Array.from({ length: n }, (_, i) => f(i));
const plan = (ref: { slot: Slot } | { index: number }, poses: Pose[], active: number | null = null) =>
  planMove(pack, 'slot' in ref ? { kind: 'slot', slot: ref.slot } : { kind: 'attack', index: ref.index }, {
    poses,
    shot: { from: 0, to: poses.length - 1, kind: 'hareket' },
    active,
    fps: 24,
    scale: 0.7,
    sole: 740,
  });

describe('dağıtma', () => {
  test('toplam süre tutar, sıra bozulmaz, sınır aşılmaz', () => {
    const f = Array.from({ length: 30 }, (_, i) => i);
    for (const [total, max] of [
      [20, 24],
      [7, 24],
      [60, 16],
      [1, 5],
    ] as const) {
      const r = spread(f, total, max);
      expect(sum(r.t)).toBe(total);
      expect(r.f.length).toBeLessThanOrEqual(Math.min(total, max));
      expect(r.f.length).toBe(r.t.length);
      expect(r.f).toEqual([...r.f].sort((a, b) => a - b));
      expect(Math.min(...r.t)).toBeGreaterThanOrEqual(1);
    }
    expect(spread([], 5, 5)).toEqual({ f: [], t: [] });
    expect(spread([7], 4, 9)).toEqual({ f: [7], t: [4] });
  });
});

test('sınır yüzünden seyreltilen döngü eşit aralıklıdır (tekleme olmaz)', () => {
  const r = spread(
    Array.from({ length: 48 }, (_, i) => i),
    120,
    32,
  );
  expect(new Set(r.f.slice(1).map((f, i) => f - (r.f[i] as number)))).toEqual(new Set([2]));
  expect(new Set(r.t)).toEqual(new Set([5]));
});

describe('vuruş karesi', () => {
  test('uç en uzağa ilk vardığında', () => {
    const p = many(30, (i) => pose({ reach: 100 + 300 * Math.min(1, Math.max(0, (i - 5) / 8)) * (i > 20 ? 0.3 : 1) }));
    expect(suggestActive(p, { from: 0, to: 29, kind: 'hareket' }, 768)).toBe(13);
  });
});

describe('art arda vuruşlar', () => {
  // gerçek video gibi: duruş, kısa yumruk, gövdeyi döndüren yumruk, bir kısa yumruk daha, duruş
  const curve = [
    ...[0, 0, 0.2, 0.5, 0.9, 0.9, 0.9, 0.6, 0.4], // 0-8
    ...[0.6, 1, 1, 1, 0.7, 0.4], // 9-14: asıl vuruş
    ...[0.6, 0.95, 0.95, 0.95, 0.7, 0.4, 0.2, 0, 0], // 15-23
  ];
  const p = curve.map((e, i) => pose({ reach: 100 + 300 * e, phase: i >= 9 && i <= 14 ? 9 : 0 }));
  const shot = { from: 0, to: p.length - 1, kind: 'hareket' } as const;

  test('gövdeyi en çok değiştiren vuruş önerilir', () => {
    expect(suggestActive(p, shot, 768)).toBe(10);
  });

  test('öteki vuruşlar çizime girmez: kol bir kez uzanır, bir kez toplanır', () => {
    const m = plan({ index: 2 }, p);
    const a = m.active as number;
    expect(m.frames[a]).toBe(10);
    const ext = m.frames.map((f) => curve[f] as number);
    for (let i = 1; i <= a; i++) expect(ext[i] as number).toBeGreaterThanOrEqual((ext[i - 1] as number) - 0.01);
    for (let i = a + 1; i < ext.length; i++)
      expect(ext[i] as number).toBeLessThanOrEqual((ext[i - 1] as number) + 0.01);
    expect(ext[0]).toBeLessThan(0.3);
    expect(ext.at(-1)).toBeLessThan(0.3);
  });

  test('vuruş karesi elle seçilirse o vuruş ayıklanır', () => {
    const m = plan({ index: 2 }, p, 4);
    expect(m.frames[m.active as number]).toBe(4);
    expect(m.frames.some((f) => f >= 9 && f <= 13)).toBe(false);
  });

  test('tek vuruşta hiçbir kare atlanmaz', () => {
    const one = many(24, (i) => pose({ reach: 100 + 300 * Math.sin((Math.PI * i) / 23) }));
    const m = plan({ index: 3 }, one);
    expect(m.frames[0]).toBeLessThan(3);
    expect(m.frames.at(-1)).toBeGreaterThan(20);
  });
});

describe('döngü', () => {
  test('tekrarlayan pozda doğru periyot', () => {
    const p = many(60, (i) => pose({ phase: i % 20 }));
    const l = findLoop(p, 0, 59, 14, 34);
    expect(l && l[1] - l[0]).toBe(20);
  });
  test('kısa aralıkta null', () => {
    expect(
      findLoop(
        many(10, () => pose({})),
        0,
        9,
        14,
        34,
      ),
    ).toBeNull();
  });
});

describe('hareket planı', () => {
  const punch = many(40, (i) =>
    pose({ reach: 100 + (i >= 12 && i <= 18 ? 300 : Math.min(i, 12) * 10), phase: i % 12 }),
  );

  test('saldırı kare verisine oturur: başlangıç, vuruş, toparlanma', () => {
    // Hafif Yumruk 4 + 3 + 7
    const atk = pack.fighter.attacks[0];
    const m = plan({ index: 0 }, punch, 12);
    if (!atk) throw new Error('saldırı yok');
    expect(m.active).not.toBeNull();
    const a = m.active as number;
    expect(m.frames[a]).toBe(12);
    expect(m.ticks[a]).toBe(atk.active);
    expect(sum(m.ticks.slice(0, a))).toBe(atk.startup);
    expect(sum(m.ticks.slice(a + 1))).toBe(atk.recovery);
    expect(m.loop).toBeNull();
    // yerinde: bağlantı noktası duruşun kalçası, taban zemin
    expect(m.anchors.every(([x, y]) => x === 500 && y === 740)).toBe(true);
  });

  test('mermide vuruş karesi merminin doğduğu kareye oturur', () => {
    const atk = pack.fighter.attacks[12];
    const m = plan({ index: 12 }, punch, 12);
    expect(sum(m.ticks.slice(0, m.active as number))).toBe(atk?.projectile?.spawn);
  });

  test('vuruş karesi çekimin başındaysa da başlangıç karesi vardır', () => {
    const m = plan({ index: 0 }, punch, 0);
    expect(m.active).toBe(1);
    expect(m.frames[1]).toBe(0);
  });

  test('uzun video kare sınırına iner', () => {
    const m = plan(
      { index: 3 },
      many(200, (i) => pose({ reach: i === 90 ? 500 : 100 })),
      90,
    );
    expect(m.frames.length).toBeLessThanOrEqual(frameLimit({ kind: 'attack', index: 3 }));
  });

  test('yürüyüşte ayak kaymaz: tur süresi dövüşçünün hızından; kalça payı çıkar', () => {
    const v = 9; // video pikseli / kare
    const m = plan(
      { slot: 'yuru_ileri' },
      many(70, (i) => pose({ hip: 200 + v * i, phase: i % 24 })),
    );
    const first = m.frames[0] as number;
    const dist = (v * 24 * 0.7 * 0.5) / (pack.fighter.walkF / 256);
    expect(m.loop).toBe(0);
    expect(Math.abs(sum(m.ticks) - dist)).toBeLessThanOrEqual(1);
    for (const [i, f] of m.frames.entries()) expect(m.anchors[i]?.[0]).toBeCloseTo(200 + v * f, 0);
    expect(first).toBeGreaterThanOrEqual(0);
  });

  test('ileri giden video "Yürü geri"ye verilirse tersten oynar', () => {
    const m = plan(
      { slot: 'yuru_geri' },
      many(70, (i) => pose({ hip: 200 + 9 * i, phase: i % 24 })),
    );
    expect((m.frames[0] as number) > (m.frames[1] as number)).toBe(true);
  });

  test('bekle: gerçek hızda döngü; kısa çekim ileri-geri oynar', () => {
    const m = plan(
      { slot: 'bekle' },
      many(90, (i) => pose({ phase: i % 40 })),
    );
    expect(m.loop).toBe(0);
    expect(sum(m.ticks)).toBe(100); // 40 kare / 24 fps = 100 tik
    const short = plan(
      { slot: 'bekle' },
      many(14, (i) => pose({ phase: i % 12 })),
    );
    expect(short.frames[0]).toBe(0);
    expect(short.frames.at(-1)).toBeLessThan(4);
    expect(Math.max(...short.frames)).toBeGreaterThanOrEqual(12);
  });

  test('çömel: en alçak pozda biter ve orada kalır (videodaki kalkış oynamaz)', () => {
    const m = plan(
      { slot: 'comel' },
      many(40, (i) => pose({ tall: i < 12 ? 660 - i * 20 : i < 28 ? 420 : 420 + (i - 28) * 20 })),
    );
    expect(m.loop).toBeNull();
    expect(m.frames.at(-1)).toBeGreaterThanOrEqual(11);
    expect(m.frames.at(-1)).toBeLessThanOrEqual(14);
  });

  test('zıpla: yalnız havadaki kareler, videonun yükselişi oyununkine eklenmez', () => {
    const up = (i: number): number => (i > 10 && i < 30 ? 200 * Math.sin((Math.PI * (i - 10)) / 20) : 0);
    const m = plan(
      { slot: 'zipla' },
      many(40, (i) => pose({ up: up(i) })),
    );
    expect(m.frames[0]).toBeGreaterThanOrEqual(10);
    expect(m.frames.at(-1)).toBeLessThanOrEqual(30);
    // bağlantı noktası figürle birlikte yükselir: çizimde ayak hep aynı yerde
    for (const [i, f] of m.frames.entries())
      expect(Math.abs((m.anchors[i]?.[1] as number) - (740 - up(f)))).toBeLessThan(12);
    const air = Math.abs((2 * pack.fighter.jump.vy) / pack.fighter.jump.gravity);
    expect(Math.abs(sum(m.ticks) - air)).toBeLessThanOrEqual(1);
  });

  test('figürsüz kareler atlanır', () => {
    const p: Pose[] = [...punch];
    p[5] = null;
    p[20] = null;
    const m = plan({ index: 0 }, p, 12);
    expect(m.frames).not.toContain(5);
    expect(m.frames).not.toContain(20);
  });

  test('tekrar eden kareler çizime girmez, süre videonun gerçek süresinden', () => {
    // 40 karelik döngü, 30 karelik videoda 50 kare sürer (her beşinci kopya)
    const p = many(110, (i) => {
      const k = Math.floor(i / 5) * 4 + Math.min(i % 5, 3);
      return { ...pose({ phase: k % 40 }), ...(i % 5 === 4 ? { repeat: true } : {}) };
    });
    const m = planMove(
      pack,
      { kind: 'slot', slot: 'bekle' },
      {
        poses: p,
        shot: { from: 0, to: 109, kind: 'dur' },
        active: null,
        fps: 30,
        scale: 0.7,
        sole: 740,
      },
    );
    expect(m.frames.some((f) => f % 5 === 4)).toBe(false);
    expect(sum(m.ticks)).toBe(100); // 50 kare / 30 fps
  });
});
