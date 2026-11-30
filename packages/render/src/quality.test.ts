import { describe, expect, it } from 'vitest';
import { QualityController } from './quality';

const BUDGET = 10;

/** n kare boyunca aynı süreyi bildir; son kalite katını döndür. */
function feed(q: QualityController, n: number, ms: number): number {
  let s = q.scale;
  for (let i = 0; i < n; i++) s = q.push(ms, BUDGET);
  return s;
}

/** Bütçe aşan kareleri kalite düşene kadar bildir (düşünce durur). */
function untilDrop(q: QualityController): number {
  const start = q.scale;
  for (let i = 0; i < 1000 && q.scale === start; i++) q.push(14, BUDGET);
  return q.scale;
}

describe('QualityController', () => {
  it('tam kaliteyle başlar', () => {
    expect(new QualityController().scale).toBe(1);
  });

  it('bütçe sürekli aşılırsa 1 saniye (60 kare) içinde bir kademe düşer', () => {
    const q = new QualityController();
    expect(feed(q, 60, 14)).toBe(0.85);
  });

  it('ara sıra bir kare aşmak (≤ %10) kaliteyi düşürmez', () => {
    const q = new QualityController();
    for (let i = 0; i < 600; i++) q.push(i % 20 === 0 ? 14 : 6, BUDGET);
    expect(q.scale).toBe(1);
  });

  it('en alt kademenin altına inmez', () => {
    const q = new QualityController();
    expect(feed(q, 2000, 40)).toBe(0.55);
  });

  it('düşürdükten sonra uzun süre bol pay varsa bir kademe yükselir, en çok 1', () => {
    const q = new QualityController();
    feed(q, 60, 14);
    expect(q.scale).toBe(0.85);
    expect(feed(q, 200, 4)).toBe(0.85); // hemen yükselmez
    expect(feed(q, 200, 4)).toBe(1);
    expect(feed(q, 2000, 4)).toBe(1);
  });

  it('sekme gizlenip dönünce gelen uzun kare aralıkları yok sayılır', () => {
    const q = new QualityController();
    expect(feed(q, 300, 400)).toBe(1);
    expect(feed(q, 300, 0)).toBe(1);
  });

  it('yükseltince yine aşılıyorsa düşer ve bir sonraki yükseltmeyi daha uzun bekler (titreşmez)', () => {
    const q = new QualityController();
    feed(q, 60, 14); // 0.85
    feed(q, 400, 4); // 1
    expect(q.scale).toBe(1);
    expect(untilDrop(q)).toBe(0.85); // geri 0.85
    // ilk bekleme ~5 sn idi; şimdi iki katı: 400 karede yükselmemeli
    expect(feed(q, 400, 4)).toBe(0.85);
    expect(feed(q, 400, 4)).toBe(1);
  });

  it('istenirse düşük kademeden başlar (yazılımla çizen cihaz) ve oradan yükselebilir', () => {
    const q = new QualityController({ startLevel: 3 });
    expect(q.scale).toBe(0.55);
    expect(feed(q, 400, 4)).toBe(0.7);
  });

  it('reset tam kaliteye döner', () => {
    const q = new QualityController();
    feed(q, 200, 30);
    q.reset();
    expect(q.scale).toBe(1);
  });
});
