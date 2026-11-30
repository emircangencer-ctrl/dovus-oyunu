/** Genel çizim katmanı: dövüşe özgü kod içermez. */

import { CanvasRenderer } from './canvas';
import { type GlOptions, GlRenderer } from './gl';
import type { SpriteRenderer } from './types';

export { CanvasRenderer } from './canvas';
export { GlRenderer } from './gl';
export { loadBitmap } from './load';
export { QualityController, type QualityOpts } from './quality';
export { FrameStats } from './stats';
export * from './types';

export interface CreateOptions extends GlOptions {
  /** WebGL2'yi denemeden yedek çiziciyi aç (test ve hata ayıklama) */
  readonly force2d?: boolean;
}

/**
 * Tuval için çizici aç: önce WebGL2 (ekran kartı), olmazsa Canvas 2D yedek. Bir tuvalde tek bağlam türü olabildiği
 * için uygulama bunu bir kez çağırır ve bütün ekranlar aynı çiziciyi kullanır.
 */
export function createRenderer(canvas: HTMLCanvasElement, opts: CreateOptions = {}): SpriteRenderer {
  if (!opts.force2d) {
    try {
      return new GlRenderer(canvas, opts);
    } catch {
      // WebGL2 yok ya da sürücü engelli: yedeğe geç
    }
  }
  try {
    return new CanvasRenderer(canvas);
  } catch {
    // tuvalde yarım kalmış bir WebGL bağlamı var: aynı özellikte yeni tuvalle değiştir
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    return new CanvasRenderer(fresh);
  }
}
