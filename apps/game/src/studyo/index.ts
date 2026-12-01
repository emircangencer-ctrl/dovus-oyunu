import './studyo.css';
import { fitToWindow } from '../viewport/fit';
import { createEditor } from './duzenleyici';
import { createGate } from './giris';
import { createCharacters } from './karakterler';
import type { StudioCtx, StudioNav, StudioScreen } from './sahne';
import { idbStore } from './taslak';

/**
 * Karakter Stüdyosu (`/studyo`): yalnız yönetici. Oyundan ayrı yüklenir; oyun tuvali kullanılmaz (kare görünümü
 * kendi tuvalini açar). Ekranlar: giriş → karakterler → düzenleyici.
 */
export function startStudio(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  canvas.hidden = true;
  document.body.dataset.ekran = 'studyo';
  let current: StudioScreen | null = null;
  const fit = (): void => {
    if (!current) return;
    fitToWindow(canvas, ui, current.stage);
    current.resize?.(Number.parseFloat(ui.style.width) / 1920 || 1);
  };
  const show = (s: StudioScreen): void => {
    current?.stop();
    ui.replaceChildren(s.stage);
    current = s;
    fit();
  };
  window.addEventListener('resize', fit);
  const nav: StudioNav = {
    karakterler: () => show(createCharacters(ctx)),
    duzenle: (id) => show(createEditor(id, ctx)),
  };
  const ctx: StudioCtx = { nav, store: idbStore() };
  show(createGate(() => nav.karakterler()));
}
