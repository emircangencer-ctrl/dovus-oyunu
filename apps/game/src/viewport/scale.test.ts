import { describe, expect, it } from 'vitest';
import { backingSize, computeIntegerScale, computeScale } from './scale';

describe('computeScale: pencereyi dolduran en büyük 16:9 alan', () => {
  it('1920×1080: tam ekran, 2 kat', () => {
    expect(computeScale(1920, 1080)).toEqual({ scale: 2, width: 1920, height: 1080, offsetX: 0, offsetY: 0 });
  });
  it('3840×2160: 4 kat', () => expect(computeScale(3840, 2160).scale).toBe(4));
  it('2560×1440: tam ekran (artık tam sayı kata küçülmez)', () => {
    expect(computeScale(2560, 1440)).toEqual({ scale: 2560 / 960, width: 2560, height: 1440, offsetX: 0, offsetY: 0 });
  });
  it('1366×768: pencereyi doldurur, 1 piksellik kenar ortalanır', () => {
    expect(computeScale(1366, 768)).toEqual({ scale: 768 / 540, width: 1365, height: 768, offsetX: 0, offsetY: 0 });
  });
  it('1080×1920 dikey: genişliğe göre, dikeyde ortalı', () => {
    expect(computeScale(1080, 1920)).toEqual({ scale: 1080 / 960, width: 1080, height: 608, offsetX: 0, offsetY: 656 });
  });
  it('800×600: genişliğe göre, dikeyde ortalı', () => {
    expect(computeScale(800, 600)).toEqual({ scale: 800 / 960, width: 800, height: 450, offsetX: 0, offsetY: 75 });
  });
  it('21:9 geniş ekran 2560×1080: yüksekliğe göre, yatayda ortalı', () => {
    expect(computeScale(2560, 1080)).toEqual({ scale: 2, width: 1920, height: 1080, offsetX: 320, offsetY: 0 });
  });
});

describe('backingSize: tuvalin çizim tamponu', () => {
  it('tam kalitede görünen alanın cihaz pikseli kadar', () => {
    expect(backingSize(1920, 1080, 1)).toEqual({ width: 1920, height: 1080 });
  });
  it('kalite katı tamponu küçültür', () => {
    expect(backingSize(1920, 1080, 0.7)).toEqual({ width: 1344, height: 756 });
  });
  it('en çok 2560×1440 (4K ekranda boşuna piksel doldurulmaz)', () => {
    expect(backingSize(3840, 2160, 1)).toEqual({ width: 2560, height: 1440 });
  });
  it('en az 1 piksel', () => {
    expect(backingSize(0, 0, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe('computeIntegerScale: ölçüm sayfaları için tam sayı kat (eski davranış)', () => {
  it('1366×768: 1 kat, ortalı', () => {
    expect(computeIntegerScale(1366, 768)).toEqual({ scale: 1, width: 960, height: 540, offsetX: 203, offsetY: 114 });
  });
  it('1920×1080: 2 kat', () => expect(computeIntegerScale(1920, 1080).scale).toBe(2));
  it('800×600: tabandan küçükse oranlı küçültür', () => {
    expect(computeIntegerScale(800, 600)).toEqual({
      scale: 800 / 960,
      width: 800,
      height: 450,
      offsetX: 0,
      offsetY: 75,
    });
  });
});
