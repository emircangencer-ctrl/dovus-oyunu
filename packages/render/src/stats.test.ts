import { describe, expect, it } from 'vitest';
import { FrameStats } from './stats';

describe('FrameStats', () => {
  it('örnek yokken sıfır verir', () => {
    const s = new FrameStats();
    expect(s.fps).toBe(0);
    expect(s.p50).toBe(0);
    expect(s.p99).toBe(0);
  });

  it('sabit 10 ms karede 100 FPS, ortanca ve %99 10 ms', () => {
    const s = new FrameStats();
    for (let i = 0; i < 50; i++) s.push(10);
    expect(s.fps).toBeCloseTo(100, 5);
    expect(s.p50).toBe(10);
    expect(s.p99).toBe(10);
  });

  it('%99 tek bir uzun kareyi yakalar, ortanca etkilenmez', () => {
    const s = new FrameStats(100);
    for (let i = 0; i < 99; i++) s.push(8);
    s.push(40);
    expect(s.p50).toBe(8);
    expect(s.p99).toBe(40);
  });

  it('pencere dolunca eski örnekler düşer', () => {
    const s = new FrameStats(10);
    for (let i = 0; i < 10; i++) s.push(50);
    for (let i = 0; i < 10; i++) s.push(5);
    expect(s.p99).toBe(5);
    expect(s.fps).toBeCloseTo(200, 5);
  });
});
