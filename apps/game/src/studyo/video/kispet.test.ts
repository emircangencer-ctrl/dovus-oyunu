import { expect, test } from 'vitest';
import { kispetMask } from './kispet';

const W = 60;
const H = 120;
type C = [number, number, number];
const SKIN: C = [190, 120, 70];
const BLACK: C = [22, 22, 26];
const SHINE: C = [150, 150, 158];

function figure(...rects: [number, number, number, number, C][]): Uint8Array {
  const px = new Uint8Array(W * H * 4);
  for (const [x0, y0, x1, y1, c] of rects)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...c, 255], (y * W + x) * 4);
  return px;
}
const at = (m: Uint8Array | null, x: number, y: number): number => m?.[y * W + x] ?? -1;

test('kıspet: koyu alt giysi boyanır, saç ve ten boyanmaz; parlama da boyanır', () => {
  const m = kispetMask(
    figure([15, 5, 45, 115, SKIN], [18, 5, 42, 15, BLACK], [15, 55, 45, 95, BLACK], [22, 65, 26, 85, SHINE]),
    W,
    H,
  );
  expect(at(m, 30, 75)).toBe(255);
  expect(at(m, 24, 75)).toBe(255);
  expect(at(m, 30, 10)).toBe(0);
  expect(at(m, 30, 40)).toBe(0);
  expect(at(m, 30, 105)).toBe(0);
  expect(at(m, 2, 75)).toBe(0);
});

test('koyu alt giysi yoksa maske yok', () => {
  expect(kispetMask(figure([15, 5, 45, 115, SKIN], [18, 5, 42, 15, BLACK]), W, H)).toBeNull();
  expect(kispetMask(figure(), W, H)).toBeNull();
});
