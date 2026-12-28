import { describe, expect, test } from 'vitest';
import { blur3, close, closeRound, dilate, erode, fillHoles, keepLabel, labels, open } from './bolge';

/** '#' dolu, '.' boş */
const parse = (rows: string[]): [Uint8Array, number, number] => {
  const w = rows[0]?.length ?? 0;
  return [Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0)), w, rows.length];
};
const show = (m: Uint8Array, w: number): string[] =>
  Array.from({ length: m.length / w }, (_, y) =>
    Array.from(m.subarray(y * w, (y + 1) * w), (v) => (v ? '#' : '.')).join(''),
  );

describe('bölgeler', () => {
  test('bağlı bölgeler (çapraz komşu dahil): alan, kutu, merkez', () => {
    const [m, w, h] = parse(['##...#', '#...#.', '..#...', '.....#', '.....#']);
    const r = labels(m, w, h);
    expect(r.n).toBe(4);
    const l = r.lab[0] as number;
    expect(l).toBeGreaterThan(0);
    expect(r.lab[6]).toBe(l);
    expect(r.area[l]).toBe(3);
    expect([...r.box.subarray(l * 4, l * 4 + 4)]).toEqual([0, 0, 2, 2]);
    expect(r.cx[l]).toBeCloseTo(1 / 3, 5);
    // sağ üstteki çapraz çift tek bölge
    expect(r.lab[5]).toBe(r.lab[10]);
    expect(r.lab[2]).toBe(0);
  });

  test('U biçimi sonradan birleşir: tek bölge', () => {
    const [m, w, h] = parse(['#...#', '#...#', '#####']);
    const r = labels(m, w, h);
    expect(r.n).toBe(1);
    expect(r.area[1]).toBe(9);
    expect(show(keepLabel(r.lab, 1), w)).toEqual(['#...#', '#...#', '#####']);
  });

  test('genişlet, aşındır, aç, kapa', () => {
    const [m, w, h] = parse(['.....', '..#..', '.....', '....#']);
    expect(show(dilate(m, w, h, 1, 1), w)).toEqual(['.###.', '.###.', '.####', '...##']);
    expect(show(dilate(m, w, h, 0, 1), w)).toEqual(['..#..', '..#..', '..#.#', '....#']);
    const [b, bw, bh] = parse(['####.', '####.', '####.', '....#']);
    // resmin dışı dolu sayılır (OpenCV gibi): kenara yaslı bölge kenardan aşınmaz
    expect(show(erode(b, bw, bh, 1, 1), bw)).toEqual(['###..', '###..', '.....', '.....']);
    expect(show(open(b, bw, bh, 1, 1), bw)).toEqual(['####.', '####.', '####.', '.....']);
    const [g, gw, gh] = parse(['##.##', '##.##', '##.##']);
    expect(show(close(g, gw, gh, 1, 1), gw)).toEqual(['#####', '#####', '#####']);
  });

  test('yuvarlak kapama ince çentiği kapatır, köşeyi kare gibi doldurmaz', () => {
    const w = 40;
    const h = 40;
    const m = new Uint8Array(w * h);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) m[y * w + x] = x > 18 && x < 22 && y < 20 ? 0 : 1;
    const out = closeRound(m, w, h, 6);
    expect(out[15 * w + 20]).toBe(1);
    expect(out[9 * w + 20]).toBe(0);
    // çentiğin ağzında dairenin yayı kadar pay kalır, dışarı taşma yok
    const n = out.reduce((s, v) => s + v, 0);
    expect(n).toBeGreaterThan(394);
    expect(n).toBeLessThanOrEqual(400);
  });

  test('delik doldurma: dışarıyla bağı olmayan boşluk dolar, açık koy dolmaz', () => {
    const [m, w, h] = parse(['.####.', '.#..#.', '.####.', '.#..#.']);
    expect(show(fillHoles(m, w, h), w)).toEqual(['.####.', '.####.', '.####.', '.#..#.']);
  });

  test('3×3 yumuşatma ağırlıkları 1-2-1', () => {
    const a = new Uint8Array(25);
    a[12] = 160;
    const b = blur3(a, 5, 5);
    expect([b[6], b[7], b[12]]).toEqual([10, 20, 40]);
  });
});
