import './studyo.css';
import { el } from '../ui/dom';
import { fitToWindow } from '../viewport/fit';
import { createGate } from './giris';
import { createCharacters } from './karakterler';
import { type StudioCtx, type StudioNav, type StudioScreen, studioStage } from './sahne';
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
    duzenle: () => {
      const { stage, body } = studioStage('DÜZENLEYİCİ');
      body.append(el('p', { class: 'st-giris-metni' }, 'Düzenleyici hazırlanıyor.'));
      show({ stage, stop() {} });
    },
  };
  const ctx: StudioCtx = { nav, store: idbStore() };
  show(createGate(() => nav.karakterler()));
}
