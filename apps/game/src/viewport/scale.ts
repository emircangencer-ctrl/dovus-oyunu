export const BASE_WIDTH = 960;
export const BASE_HEIGHT = 540;
/** Çizim tamponunun üst sınırı: bunun üstünde HD sahnede görünür kazanç yok, yalnızca doldurma yükü var. */
export const MAX_BACKING_H = 1440;

export type ScaleResult = {
  scale: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
};

/**
 * Oyun alanını pencereye sığdırır: pencereyi dolduran en büyük 16:9 dikdörtgen, ortalı. Çizim ekran kartında ve
 * yerel çözünürlükte yapıldığı için tam sayı kat şartı yok (HD sahne her ölçekte keskin).
 */
export function computeScale(
  viewportWidth: number,
  viewportHeight: number,
  baseWidth: number = BASE_WIDTH,
  baseHeight: number = BASE_HEIGHT,
): ScaleResult {
  const scale = Math.min(viewportWidth / baseWidth, viewportHeight / baseHeight);
  const width = Math.round(baseWidth * scale);
  const height = Math.round(baseHeight * scale);
  return {
    scale,
    width,
    height,
    offsetX: Math.floor((viewportWidth - width) / 2),
    offsetY: Math.floor((viewportHeight - height) / 2),
  };
}

/**
 * Tam sayı kat (piksel keskin, 2D tuvalli ölçüm sayfaları için): pencere taban çözünürlükten küçükse oranlı küçültür.
 */
export function computeIntegerScale(viewportWidth: number, viewportHeight: number): ScaleResult {
  const fit = Math.min(viewportWidth / BASE_WIDTH, viewportHeight / BASE_HEIGHT);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const width = Math.round(BASE_WIDTH * scale);
  const height = Math.round(BASE_HEIGHT * scale);
  return {
    scale,
    width,
    height,
    offsetX: Math.floor((viewportWidth - width) / 2),
    offsetY: Math.floor((viewportHeight - height) / 2),
  };
}

/**
 * Tuvalin çizim tamponu (cihaz pikseli): görünen alan × kalite katı, en çok 2560×1440. Kalite düşünce yalnızca
 * tampon küçülür; tarayıcı birleştirirken büyütür (ek çizim geçişi yok).
 */
export function backingSize(
  deviceWidth: number,
  deviceHeight: number,
  quality: number,
): { width: number; height: number } {
  let w = deviceWidth * quality;
  let h = deviceHeight * quality;
  if (h > MAX_BACKING_H) {
    w = (w * MAX_BACKING_H) / h;
    h = MAX_BACKING_H;
  }
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
}
