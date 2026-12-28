import { describe, expect, test } from 'vitest';
import { findGhost, ghostPlate } from './hayalet';
import type { RawKey } from './kes';

const W = 84;
const H = 48;
type R = [number, number, number, number, number]; // x0 y0 x1 y1 katılık

function frame(...rects: R[]): RawKey {
  const px = new Uint8Array(W * H * 4);
  for (const [x0, y0, x1, y1, solid] of rects)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([255, 0, 0, solid], (y * W + x) * 4);
  return { w: W, h: H, px };
}
const ghost: R = [55, 6, 70, 46, 90];
const cover = (m: Uint8Array | null, x: number, y: number): number => m?.[y * W + x] ?? -1;

describe('hayalet figür', () => {
  test('sabit, yarı saydam ikinci figür bulunur; dövüşçü ona arada değse de', () => {
    const samples = Array.from({ length: 12 }, (_, i) =>
      // dövüşçü solda; iki karede ayağı hayalete uzanıyor
      i === 5 || i === 6
        ? frame([15, 6, 30, 46, 255], [30, 14, 60, 18, 255], ghost)
        : frame([15 + (i % 3), 6, 30 + (i % 3), 46, 255], ghost),
    );
    const g = findGhost(samples);
    expect(cover(g, 62, 25)).toBe(1);
    expect(cover(g, 22, 25)).toBe(0);
    // sınırı da kapsar (kenarı iz bırakmasın)
    expect(cover(g, 54, 25)).toBe(1);
  });

  test('hayaletin gövdesinden kopuk küçük parçası (yumruk) da bölgeye girer', () => {
    const g = findGhost(Array.from({ length: 12 }, () => frame([15, 6, 30, 46, 255], ghost, [44, 14, 48, 18, 90])));
    expect(cover(g, 46, 16)).toBe(1);
  });

  test('tek dövüşçü hiç kıpırdamasa da hayalet sayılmaz', () => {
    expect(findGhost(Array.from({ length: 12 }, () => frame([15, 6, 30, 46, 255])))).toBeNull();
  });

  test('ilk karede hayalet daha geniş olsa da dövüşçü katı olandır', () => {
    const g = findGhost(Array.from({ length: 8 }, () => frame([15, 6, 28, 46, 255], [50, 4, 72, 46, 90])));
    expect(cover(g, 60, 25)).toBe(1);
    expect(cover(g, 20, 25)).toBe(0);
  });

  test('sahneden geçen leke (sabit değil) hayalet sayılmaz', () => {
    const g = findGhost(
      Array.from({ length: 12 }, (_, i) => frame([15, 6, 30, 46, 255], [40 + i * 3, 6, 48 + i * 3, 30, 90])),
    );
    expect(g).toBeNull();
  });

  test('bölgenin ortancası: arada geçen kol plakada iz bırakmaz', () => {
    const px = (v: number): Uint8Array => new Uint8Array(4 * 4).fill(v);
    const plate = ghostPlate([px(10), px(10), px(200), px(11), px(10)]);
    expect([...plate.subarray(0, 4)]).toEqual([10, 10, 10, 255]);
  });
});
