import './studyo.css';
import { createDisplay, type Display } from '../gorunum/display';
import { BUILTIN } from '../karakter/kadro';
import { newPack } from '../karakter/sablon';
import { fetchPack } from '../karakter/yukle';
import { fitToWindow } from '../viewport/fit';
import { createDene } from './dene';
import { createEditor } from './duzenleyici';
import { createGate } from './giris';
import { createCharacters } from './karakterler';
import { createCommands } from './komutlar';
import { openSession, type Session } from './oturum';
import type { StudioCtx, StudioNav, StudioScreen } from './sahne';
import { idbPages } from './sayfalar';
import { idbStore } from './taslak';
import { createVideoScreen } from './videodan';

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
    fitToWindow(canvas, ui, current.stage, current.display);
    current.resize?.(Number.parseFloat(ui.style.width) / 1920 || 1);
  };
  const show = (s: StudioScreen): void => {
    current?.stop();
    ui.replaceChildren(s.stage);
    // oyun tuvali yalnız dövüş çizen ekranda (Dene) görünür
    canvas.hidden = !s.display;
    current = s;
    fit();
  };
  window.addEventListener('resize', fit);
  /** Dene'den dönülecek ekran: açıldığı yer (karakterler ya da düzenleyici) */
  let here: () => void = () => nav.karakterler();
  const nav: StudioNav = {
    karakterler: () => {
      here = () => nav.karakterler();
      show(createCharacters(ctx));
    },
    duzenle: (id, first) => {
      here = () => nav.duzenle(id);
      show(createEditor(id, ctx, first));
    },
    videodan: (id, files) => {
      here = () => nav.videodan(id);
      show(createVideoScreen(id, ctx, files));
    },
    komutlar: (id) => {
      here = () => nav.komutlar(id);
      show(createCommands(id, ctx));
    },
    dene: (id) => show(createDene(id, ctx, here)),
  };
  let display: Display | null = null;
  const force2d = new URLSearchParams(location.search).get('cizim') === '2d';
  const store = idbStore();
  const pages = idbPages();
  const sessions = new Map<string, Promise<Session>>();
  const opened: Session[] = [];
  const session = (id: string): Promise<Session> => {
    let s = sessions.get(id);
    if (!s) {
      const builtin = (BUILTIN as readonly string[]).includes(id);
      // yeni karakterin yerleşik hâli boş şablondur; kendisi yalnız taslakta durur
      const blank = async () => {
        const d = await store.load(id);
        if (!d) throw new Error('Bu karakter bu tarayıcıda yok.');
        return newPack(id, d.name);
      };
      s = openSession(id, store, builtin ? fetchPack : blank, pages);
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
  const remove = async (id: string): Promise<void> => {
    await (await session(id)).reset();
    sessions.delete(id);
    await pages.removeAll(id);
  };
  const ctx: StudioCtx = {
    nav,
    store,
    session,
    remove,
    display: () => (display ??= createDisplay(canvas, { force2d })),
  };
  show(createGate(() => nav.karakterler()));
}
