import type { Box } from '@dovus/fight';
import { el } from '../ui/dom';
import { BASE_K, FOOT_X, FOOT_Y } from './kare-gorunum';

export type BoxRole = 'hurt' | 'hit';
type Corner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Kutu katmanı: vurulma (yeşil) ve vuruş (kırmızı) kutuları kare görünümünün üstünde, taban pikseliyle. Düzenlenebilen
 * kutu sürüklenir (taşı) ya da köşeden boyutlanır. Sürüklerken önizleme (`onPreview`), bırakınca tek kayıt (`onCommit`).
 */
export function createBoxLayer(
  host: HTMLElement,
  onPreview: (role: BoxRole, box: Box) => void,
  onCommit: (role: BoxRole, box: Box) => void,
): { show(hurt: Box | null, hit: Box | null, editable: BoxRole | null): void; setScale(stageScale: number): void } {
  const layer = el('div', { class: 'st-kutular' });
  host.append(layer);
  const make = (role: BoxRole): HTMLElement => {
    const node = el('div', { class: `st-kutu st-kutu--${role}`, 'data-testid': `kutu-${role}` });
    for (const c of ['nw', 'ne', 'sw', 'se'] as const)
      node.append(el('span', { class: `st-tutamak st-tutamak--${c}`, 'data-kose': c }));
    layer.append(node);
    return node;
  };
  const nodes: Record<BoxRole, HTMLElement> = { hurt: make('hurt'), hit: make('hit') };
  const boxes: Record<BoxRole, Box | null> = { hurt: null, hit: null };
  let editable: BoxRole | null = null;
  let scale = 1;

  const place = (role: BoxRole, b: Box | null): void => {
    const n = nodes[role];
    n.hidden = !b;
    if (!b) return;
    n.style.left = `${FOOT_X + b.x * BASE_K}px`;
    n.style.top = `${FOOT_Y + b.y * BASE_K}px`;
    n.style.width = `${b.w * BASE_K}px`;
    n.style.height = `${b.h * BASE_K}px`;
  };

  for (const role of ['hurt', 'hit'] as const) {
    const n = nodes[role];
    n.addEventListener('pointerdown', (e) => {
      const start = boxes[role];
      if (role !== editable || !start || e.button !== 0) return;
      e.preventDefault();
      n.setPointerCapture(e.pointerId);
      const corner = (e.target as HTMLElement).dataset.kose as Corner | undefined;
      const x0 = e.clientX;
      const y0 = e.clientY;
      let cur = start;
      const move = (ev: PointerEvent): void => {
        // ekran pikseli → sahne pikseli → taban pikseli
        const dx = Math.round((ev.clientX - x0) / scale / BASE_K);
        const dy = Math.round((ev.clientY - y0) / scale / BASE_K);
        cur = corner ? resize(start, corner, dx, dy) : { ...start, x: start.x + dx, y: start.y + dy };
        place(role, cur);
        onPreview(role, cur);
      };
      const up = (): void => {
        n.removeEventListener('pointermove', move);
        n.removeEventListener('pointerup', up);
        n.removeEventListener('pointercancel', up);
        if (cur !== start) onCommit(role, cur);
      };
      n.addEventListener('pointermove', move);
      n.addEventListener('pointerup', up);
      n.addEventListener('pointercancel', up);
    });
  }

  return {
    show(hurt, hit, ed) {
      boxes.hurt = hurt;
      boxes.hit = hit;
      editable = ed;
      for (const role of ['hurt', 'hit'] as const) {
        place(role, boxes[role]);
        nodes[role].classList.toggle('is-duzenlenir', role === ed);
      }
    },
    setScale(s) {
      scale = s;
    },
  };
}

/** Köşeden boyutlama: karşı köşe sabit; en küçük 1 taban pikseli. */
function resize(b: Box, c: Corner, dx: number, dy: number): Box {
  let { x, y, w, h } = b;
  if (c === 'nw' || c === 'sw') {
    const nx = Math.min(x + dx, x + w - 1);
    w += x - nx;
    x = nx;
  } else w = Math.max(1, w + dx);
  if (c === 'nw' || c === 'ne') {
    const ny = Math.min(y + dy, y + h - 1);
    h += y - ny;
    y = ny;
  } else h = Math.max(1, h + dy);
  return { x, y, w, h };
}
