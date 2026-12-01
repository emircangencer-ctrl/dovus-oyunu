import type { PackArt } from '../karakter/paket';
import { el } from '../ui/dom';

/**
 * Doku sayfasından bir kare, CSS kırpmayla (ekran kartına yükleme yok, tarayıcı sayfayı bir kez çözer): yükseklik
 * verilir, genişlik oranla. Küçük resimler ve kart görselleri için.
 */
export function frameThumb(art: PackArt, base: string, f: number, height: number, label = ''): HTMLElement | null {
  const fr = art.frames[f];
  const size = fr ? art.pageSizes[fr.p] : undefined;
  if (!fr || !size) return null;
  const s = height / fr.h;
  const node = el(
    'div',
    label ? { class: 'st-kare', role: 'img', 'aria-label': label } : { class: 'st-kare', 'aria-hidden': 'true' },
  );
  node.style.width = `${fr.w * s}px`;
  node.style.height = `${height}px`;
  node.style.backgroundImage = `url(${base}sayfa_${fr.p}.webp)`;
  node.style.backgroundSize = `${size[0] * s}px ${size[1] * s}px`;
  node.style.backgroundPosition = `${-fr.x * s}px ${-fr.y * s}px`;
  return node;
}
