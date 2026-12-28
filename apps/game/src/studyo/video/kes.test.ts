import { describe, expect, test } from 'vitest';
import { type Cut, cut, type RawKey, soleKind } from './kes';

const W = 200;
const H = 240;

/** Boş ham anahtar; `paint` dikdörtgen doldurur (alfa, ten, fonumsu 0..255). */
function raw(): RawKey & {
  paint(x0: number, y0: number, x1: number, y1: number, a: number, skin?: number, bg?: number): void;
} {
  const px = new Uint8Array(W * H * 4);
  return {
    w: W,
    h: H,
    px,
    paint(x0, y0, x1, y1, a, skin = 0, bg = 0) {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([a, skin, bg, 255], (y * W + x) * 4);
    },
  };
}
/** Gövde (100×200): üstü kumaş, ayakları ten; ayak tabanı satır 220. */
function body(): ReturnType<typeof raw> {
  const r = raw();
  r.paint(60, 20, 140, 180, 255);
  r.paint(60, 180, 90, 220, 255, 255);
  r.paint(110, 180, 140, 220, 255, 255);
  return r;
}
const at = (c: Cut | null, x: number, y: number): number =>
  c && x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h ? (c.alpha[(y - c.y) * c.w + (x - c.x)] as number) : 0;
const opts = { near: null, sole: 'ten' as const };

describe('kesme', () => {
  test('gövde kutusu, kalça ve merkez; küçük uzak leke atılır, içteki delik kapanır', () => {
    const r = body();
    r.paint(90, 60, 93, 63, 0); // gövdede küçük delik
    r.paint(5, 5, 12, 12, 255); // uzak leke
    const c = cut(r, opts);
    expect(c && [c.x, c.y, c.x + c.w, c.y + c.h]).toEqual([59, 19, 141, 221]);
    expect(at(c, 91, 61)).toBe(255);
    expect(at(c, 8, 8)).toBe(0);
    expect(c?.hip).toBeCloseTo(99.5, 0);
    expect(c?.touch).toBe(false);
  });

  test('kol ile gövde arasındaki gerçek boşluk (fon görünen) açık kalır; küçük delik ve kumaş yansıması kapanır', () => {
    const r = body();
    r.paint(80, 40, 110, 70, 0); // geniş, fonla aynı: gerçek boşluk
    r.paint(100, 100, 103, 103, 0); // küçücük delik
    r.paint(80, 120, 110, 150, 100, 0, 255); // kumaşta yeşilimsi yansıma: fondan farklı ama eşiğin altında
    const c = cut(r, opts);
    expect(at(c, 95, 55)).toBe(0);
    expect(at(c, 101, 101)).toBe(255);
    expect(at(c, 95, 135)).toBe(255);
  });

  test('ayakların arasındaki yer gölgesi temizlenir, ayak kalır', () => {
    const r = body();
    r.paint(90, 205, 110, 222, 255, 0, 255); // iki ayak arasında koyu yeşil gölge
    r.paint(140, 212, 190, 222, 255, 0, 255); // sağa uzanan gölge
    const c = cut(r, opts);
    expect(at(c, 100, 214)).toBe(0);
    expect(at(c, 170, 216)).toBe(0);
    expect(at(c, 75, 214)).toBe(255);
    expect(c && c.x + c.w).toBeLessThan(145);
  });

  test('ayakkabılı karakter: siyah ayakkabı kalır, yeşilimsi gölge gider', () => {
    const r = raw();
    r.paint(60, 20, 140, 180, 255);
    r.paint(60, 180, 90, 220, 255); // siyah ayakkabı: ten değil, fonumsu değil
    r.paint(110, 180, 140, 220, 255);
    r.paint(90, 205, 110, 222, 255, 0, 255);
    expect(soleKind([r])).toBe('genel');
    expect(soleKind([body()])).toBe('ten');
    const c = cut(r, { near: null, sole: 'genel' });
    expect(at(c, 75, 214)).toBe(255);
    expect(at(c, 100, 214)).toBe(0);
  });

  test('iki figür: önceki karedekine yakın olan izlenir', () => {
    const r = raw();
    r.paint(10, 20, 70, 220, 255, 255);
    r.paint(120, 20, 190, 220, 255, 255);
    const left = cut(r, { near: 45, sole: 'ten' });
    expect(left && left.x + left.w).toBeLessThan(80);
    const right = cut(r, { near: 150, sole: 'ten' });
    expect(right?.x).toBeGreaterThan(110);
  });

  test('boş kare null; kenara değen figür işaretlenir', () => {
    expect(cut(raw(), opts)).toBeNull();
    const r = raw();
    r.paint(140, 20, 200, 220, 255, 255);
    expect(cut(r, opts)?.touch).toBe(true);
  });
});
