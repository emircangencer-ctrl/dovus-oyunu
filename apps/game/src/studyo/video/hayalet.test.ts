import { describe, expect, test } from 'vitest';
import { findGhost } from './hayalet';
import type { RawKey } from './kes';

const W = 336;
const H = 192;
type R = [number, number, number, number, number]; // x0 y0 x1 y1 katılık (84×48 ızgarada)

function frame(...rects: R[]): RawKey {
  const px = new Uint8Array(W * H * 4);
  for (const [x0, y0, x1, y1, solid] of rects)
    for (let y = y0 * 4; y < y1 * 4; y++)
      for (let x = x0 * 4; x < x1 * 4; x++) px.set([255, 0, 0, solid], (y * W + x) * 4);
  return { w: W, h: H, px };
}
const ghost: R = [55, 6, 70, 46, 90];
const times = (n: number, f: (i: number) => RawKey): RawKey[] => Array.from({ length: n }, (_, i) => f(i));

describe('hayalet figür', () => {
  test('sabit, yarı saydam ikinci figür bulunur; bölge dövüşçü tarafına kol boyu uzanır', () => {
    const z = findGhost(
      times(12, (i) =>
        // dövüşçü solda; iki karede ayağı hayalete uzanıyor
        i === 5 || i === 6
          ? frame([15, 6, 30, 46, 255], [30, 14, 60, 18, 255], ghost)
          : frame([15 + (i % 3), 6, 30 + (i % 3), 46, 255], ghost),
      ),
    );
    // hayalet 55/84'te başlar; kolu için 0,36 boy pay, sağda kenara kadar
    expect(z?.[0]).toBeCloseTo(55 / 84 - (0.36 * H) / W, 2);
    expect(z?.[1]).toBe(1);
  });

  test('hayalet solda ise bölge sol kenardan başlar', () => {
    const z = findGhost(times(8, () => frame([55, 6, 70, 46, 255], [10, 6, 25, 46, 90])));
    expect(z?.[0]).toBe(0);
    expect(z?.[1]).toBeCloseTo(25 / 84 + (0.36 * H) / W, 2);
  });

  test('hayaletin yalnız üst gövdesi sürekli görünse de bulunur (bacakları kıpırdıyor, kıspeti yeşile karışıyor)', () => {
    const z = findGhost(
      times(12, (i) =>
        frame([15, 6, 30, 46, 255], [55, 6, 68, 18, 200], [54 + (i % 4) * 3, 30, 57 + (i % 4) * 3, 46, 90]),
      ),
    );
    expect(z?.[1]).toBe(1);
  });

  test('tek dövüşçü hiç kıpırdamasa da hayalet sayılmaz', () => {
    expect(findGhost(times(12, () => frame([15, 6, 30, 46, 255])))).toBeNull();
  });

  test('ilk karede hayalet daha geniş olsa da dövüşçü katı olandır', () => {
    const z = findGhost(times(8, () => frame([15, 6, 28, 46, 255], [50, 4, 72, 46, 90])));
    expect(z?.[1]).toBe(1);
    expect(z?.[0]).toBeGreaterThan(0.3);
  });

  test('sahneden geçen leke ve figür boyunda olmayan sabit iz (yer gölgesi) hayalet sayılmaz', () => {
    expect(findGhost(times(12, (i) => frame([15, 6, 30, 46, 255], [40 + i * 3, 6, 48 + i * 3, 30, 90])))).toBeNull();
    expect(findGhost(times(12, (i) => frame([15 + i * 3, 6, 30 + i * 3, 38, 255], [5, 42, 80, 47, 90])))).toBeNull();
  });
});
