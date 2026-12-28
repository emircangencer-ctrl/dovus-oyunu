import { expect, test } from 'vitest';
import type { RawKey } from './kes';
import { floorStains } from './zemin';

const W = 40;
const H = 30;
type R = [number, number, number, number];
type C = [number, number, number];
const FLOOR: C = [70, 66, 44];

/** alfa ve renk: `stain` sabit zemin lekesi, `foot` ten ayak, `body` her karede başka yerde */
function sample(i: number, noise = 0): { raw: RawKey; rgb: Uint8Array } {
  const px = new Uint8Array(W * H * 4);
  const rgb = new Uint8Array(W * H * 4);
  const put = ([x0, y0, x1, y1]: R, c: C, skin: number): void => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        px.set([255, skin, 0, 255], (y * W + x) * 4);
        rgb.set([...c.map((v) => v + noise), 255], (y * W + x) * 4);
      }
  };
  put([2, 22, 18, 28], FLOOR, 60);
  put([18, 22, 22, 28], [190, 120, 70], 255); // ayak hiç kıpırdamıyor
  put([20 + (i % 5) * 2, 4, 26 + (i % 5) * 2, 24], [20, 20, 24], 0); // gövde sallanıyor
  return { raw: { w: W, h: H, px }, rgb };
}

test('sabit, ten olmayan zemin lekesi bulunur; duran ayak ve kıpırdayan gövde girmez', () => {
  const p = floorStains(
    Array.from({ length: 10 }, (_, i) => sample(i, i % 3)),
    20,
  );
  const at = (x: number, y: number): number[] => [...(p?.subarray((y * W + x) * 4, (y * W + x) * 4 + 4) ?? [])];
  expect(at(8, 25)).toEqual([71, 67, 45, 255]);
  expect(at(20, 25)[3]).toBe(0);
  expect(at(30, 10)[3]).toBe(0);
  // gövdenin üst bölümü zemin bandının dışında
  expect(at(8, 10)[3]).toBe(0);
});

test('leke yoksa null', () => {
  const blank = { raw: { w: W, h: H, px: new Uint8Array(W * H * 4) }, rgb: new Uint8Array(W * H * 4) };
  expect(floorStains([blank, blank, blank, blank], 20)).toBeNull();
});
