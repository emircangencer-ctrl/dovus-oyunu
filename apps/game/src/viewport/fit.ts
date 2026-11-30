import type { Display } from '../gorunum/display';
import { computeIntegerScale, computeScale } from './scale';

const UI_WIDTH = 1920;

/** Tuvali ve arayüz katmanını pencereyi dolduran 16:9 alana yerleştirir; arayüz sahnesi (1920×1080) aynı kata
 *  ölçeklenir. Hesap cihaz pikseliyle yapılır (Windows %125/%150 için); çizim tamponu ekrana bildirilir. */
export function fitToWindow(
  canvas: HTMLElement,
  ui: HTMLElement,
  stage: HTMLElement,
  display?: Display,
  integer = false,
): void {
  const dpr = window.devicePixelRatio || 1;
  const vw = Math.floor(window.innerWidth * dpr);
  const vh = Math.floor(window.innerHeight * dpr);
  const fit = integer ? computeIntegerScale(vw, vh) : computeScale(vw, vh);
  for (const node of [canvas, ui]) {
    node.style.width = `${fit.width / dpr}px`;
    node.style.height = `${fit.height / dpr}px`;
    node.style.left = `${fit.offsetX / dpr}px`;
    node.style.top = `${fit.offsetY / dpr}px`;
  }
  stage.style.transform = `scale(${fit.width / dpr / UI_WIDTH})`;
  display?.setDeviceSize(fit.width, fit.height);
}

/** Ölçüm sayfaları (960×540 2D tuval): tam sayı kat ve keskin büyütme, ölçüm eski koşullarda kalsın. */
export function keepFitted(canvas: HTMLElement, ui: HTMLElement, stage: HTMLElement): void {
  canvas.style.imageRendering = 'pixelated';
  fitToWindow(canvas, ui, stage, undefined, true);
  window.addEventListener('resize', () => fitToWindow(canvas, ui, stage, undefined, true));
}
