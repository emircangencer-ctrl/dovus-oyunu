import { describe, expect, test } from 'vitest';
import { shelf } from './yerlestir';

const sizes = (n: number, f: (i: number) => [number, number]): [number, number][] =>
  Array.from({ length: n }, (_, i) => f(i));

describe('sayfaya yerleştirme', () => {
  test('kareler çakışmaz, sayfada kalır, 8 piksele oturur', () => {
    const s = sizes(40, (i) => [200 + ((i * 37) % 260), 440 + ((i * 13) % 60)]);
    const r = shelf(s);
    expect(r.at.length).toBe(40);
    r.at.forEach((a, i) => {
      const [w, h] = s[i] as [number, number];
      const [W, H] = r.pages[a.p] as [number, number];
      expect(a.x % 8 === 0 && a.y % 8 === 0).toBe(true);
      expect(a.x + w <= W && a.y + h <= H).toBe(true);
      for (let j = 0; j < i; j++) {
        const b = r.at[j] as (typeof r.at)[number];
        const [bw, bh] = s[j] as [number, number];
        const apart = a.p !== b.p || a.x >= b.x + bw || b.x >= a.x + w || a.y >= b.y + bh || b.y >= a.y + h;
        expect(apart).toBe(true);
      }
    });
    for (const [W, H] of r.pages) expect(W <= 4096 && H <= 4096 && W % 16 === 0 && H % 8 === 0).toBe(true);
  });

  test('sığmayınca yeni sayfa; alan boşa gitmez', () => {
    const s = sizes(120, () => [400, 500]);
    const r = shelf(s);
    expect(r.pages.length).toBe(2);
    const few = shelf(sizes(6, () => [400, 500]));
    const [W, H] = few.pages[0] as [number, number];
    expect(W * H).toBeLessThan(6 * 400 * 500 * 1.15);
  });

  test('boş liste: sayfa yok', () => expect(shelf([])).toEqual({ pages: [], at: [] }));
});
