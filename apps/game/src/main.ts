import './ui/kit.css';
import './style.css';
import { createFightScreen } from './dovus/screen';
import { createDisplay } from './gorunum/display';
import { installBench, installTexCheck } from './gorunum/olcum';
import { preloadRoster } from './karakter/kadro';
import { createMenuScreen } from './menu/start';
import { kapadokya } from './sahne/kaynak';
import { createApp } from './screens/manager';

const canvas = document.querySelector<HTMLCanvasElement>('#oyun');
const ui = document.querySelector<HTMLElement>('#arayuz');
if (!canvas || !ui) throw new Error('Sayfa iskeleti eksik: #oyun veya #arayuz bulunamadı');

// /hiz-testi: Aşama 1a teknik kanıt sayfası (ayrı yüklenir); diğer her adres başlık ekranı ve ana menü.
const path = location.pathname.replace(/\/+$/, '');
if (path === '/hiz-testi') {
  void import('./hiz-testi/index').then((m) => m.startSpeedTest(canvas, ui));
} else if (path === '/studyo') {
  // Karakter Stüdyosu: yalnız yönetici (anahtarla); oyundan ayrı yüklenir
  void import('./studyo/index').then((m) => m.startStudio(canvas, ui));
} else if (path === '/gorsel-kanit') {
  // Görsel kanıt denemesi: 3D destekli piksel dövüşçü + hareketli sahne (geçici sayfa)
  void import('./gorsel-kanit/index').then((m) => m.startShowcase(canvas, ui));
} else {
  // tek çizici: ekran kartı (WebGL2), olmazsa yedek 2D; ?cizim=2d yedeği zorlar (deneme için)
  const force2d = new URLSearchParams(location.search).get('cizim') === '2d';
  const display = createDisplay(canvas, { force2d });
  // ilk sahne menüdeyken arka planda yüklensin: dövüşe girince bekleme olmasın
  void kapadokya(display.renderer).catch(() => {});
  // karakter paketleri de: kare verisi kadroya, dokular ekran kartına
  preloadRoster(display.renderer, location.search);
  installBench(display.renderer);
  installTexCheck();
  const app = createApp(display, ui, (route, ctx) =>
    route.name === 'menu' ? createMenuScreen(ctx, route.at) : createFightScreen(ctx, route.name),
  );
  app.go({ name: 'menu' });
}
