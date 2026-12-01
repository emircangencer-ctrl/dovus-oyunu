import './studyo.css';
import { fitToWindow } from '../viewport/fit';
import { createEditor } from './duzenleyici';
import { createGate } from './giris';
import { createCharacters } from './karakterler';
import { openSession, type Session } from './oturum';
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
  const store = idbStore();
  const sessions = new Map<string, Promise<Session>>();
  const opened: Session[] = [];
  const session = (id: string): Promise<Session> => {
    let s = sessions.get(id);
    if (!s) {
      s = openSession(id, store);
      sessions.set(id, s);
      s.then(
        (o) => opened.push(o),
        () => sessions.delete(id), // açılamadıysa sonra yeniden denenebilsin
      );
    }
    return s;
  };
  // sekme gizlenirse bekleyen düzenleme yazılır; sayfa kapanırken IndexedDB beklenemez, eşzamanlı yazılır
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') for (const o of opened) void o.flush();
  });
  window.addEventListener('pagehide', () => {
    for (const o of opened) o.leave();
  });
  const ctx: StudioCtx = { nav, store, session };
  show(createGate(() => nav.karakterler()));
}
