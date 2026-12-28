import { describe, expect, test } from 'vitest';
import { findShots, type Pose, poseDiff, SIL_H, SIL_W } from './cekim';

const FPS = 24;
/** Gövde + öne uzanan kol (0..1) + bacak salınımı; kalça silüetin ortasında. */
function pose(x: number, arm = 0, leg = 0, breath = 0): Pose {
  const sil = new Uint8Array(SIL_W * SIL_H);
  const rect = (x0: number, y0: number, x1: number, y1: number): void => {
    for (let y = y0; y < y1; y++) for (let k = x0; k < x1; k++) sil[y * SIL_W + k] = 255;
  };
  const c = SIL_W / 2;
  rect(c - 6, 6, c + 6 + breath, 28);
  rect(c - 6 - leg, 28, c - 2 - leg, 46);
  rect(c + 2 + leg, 28, c + 6 + leg, 46);
  rect(c + 6, 12, c + 6 + Math.round(arm * 20), 15);
  const reach = x + 100 + arm * 300;
  return { box: [x - 100, 80, reach, 740], hip: x, cx: x, cy: 400, sole: 740, reach, sil, touch: false };
}
const idle = (n: number, x = 480): Pose[] => Array.from({ length: n }, (_, i) => pose(x, 0, 0, i % 12 < 6 ? 0 : 1));
const punch = (n: number, x = 480): Pose[] =>
  Array.from({ length: n }, (_, i) => pose(x, Math.sin((Math.PI * i) / (n - 1))));
const walk = (n: number, x: number, v: number): Pose[] =>
  Array.from({ length: n }, (_, i) => pose(x + v * i, 0, Math.round(2 + 2 * Math.sin(i / 2))));
const kinds = (p: Pose[]) => findShots(p, 768, FPS).map((s) => s.kind);

describe('çekim bulma', () => {
  test('duruş, vuruş, duruş, vuruş: iki hareket, sınırları vuruşu kapsar', () => {
    const list = findShots([...idle(30), ...punch(20), ...idle(12), ...punch(26), ...idle(10)], 768, FPS);
    expect(list.map((s) => s.kind)).toEqual(['dur', 'hareket', 'hareket']);
    const [, a, b] = list;
    expect(a?.from).toBeGreaterThanOrEqual(26);
    expect(a?.from).toBeLessThanOrEqual(33);
    expect(a?.to).toBeGreaterThanOrEqual(46);
    expect(a?.to).toBeLessThanOrEqual(53);
    expect(b?.from).toBeGreaterThanOrEqual(58);
    expect(b?.to).toBeLessThanOrEqual(92);
  });

  test('yerinden sıçrama kesmedir: iki çekim birbirine karışmaz', () => {
    const p = [...idle(30, 300), ...idle(30, 900)];
    expect(findShots(p, 768, FPS).map((s) => [s.from, s.to, s.kind])).toEqual([
      [0, 29, 'dur'],
      [30, 59, 'dur'],
    ]);
  });

  test('kayan kalça: ileri ve geri yürüyüş', () => {
    expect(kinds([...walk(40, 200, 8), ...walk(40, 900, -8)])).toEqual(['ileri', 'geri']);
  });

  test('duruştan yürüyüşe kesmesiz geçiş ayrılır', () => {
    const list = findShots([...idle(36, 200), ...walk(48, 200, 8)], 768, FPS);
    expect(list.map((s) => s.kind)).toEqual(['dur', 'ileri']);
    expect(Math.abs((list[1]?.from ?? 0) - 36)).toBeLessThan(8);
  });

  test('hiç hareket yoksa tek duruş; figür yoksa boş; çok kısa parça atılır', () => {
    expect(kinds(idle(40))).toEqual(['dur']);
    expect(kinds([])).toEqual([]);
    expect(kinds([null, null, null])).toEqual([]);
    expect(findShots([null, ...idle(40), null, pose(480), null], 768, FPS).map((s) => [s.from, s.to])).toEqual([
      [1, 40],
    ]);
  });

  test('duruş hiç yokken baştan sona hareket tek çekim', () => {
    const list = findShots(punch(30), 768, FPS);
    expect(list.length).toBe(1);
    expect(list[0]?.kind).toBe('hareket');
    expect(list[0]?.from).toBeLessThanOrEqual(3);
    expect(list[0]?.to).toBeGreaterThanOrEqual(26);
  });

  test('duruş farkı: aynı poz 0, kol uzadıkça büyür', () => {
    const a = pose(1) as NonNullable<Pose>;
    const b = pose(900, 0.5) as NonNullable<Pose>;
    const c = pose(5, 1) as NonNullable<Pose>;
    expect(poseDiff(a, pose(700) as NonNullable<Pose>)).toBe(0);
    expect(poseDiff(a, c)).toBeGreaterThan(poseDiff(a, b));
  });
});
