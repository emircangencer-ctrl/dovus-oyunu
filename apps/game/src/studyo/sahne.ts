import type { Display } from '../gorunum/display';
import { el } from '../ui/dom';
import type { MoveRef } from './model';
import type { Session } from './oturum';
import type { DraftStore } from './taslak';

/** Stüdyo ekranı: 1920×1080 arayüz sahnesi; resize sahne ölçeğiyle çağrılır (kare görünümü tamponu için). `display`
 *  verilirse oyun tuvali görünür ve sığdırma onun çizim tamponunu da ayarlar (Dene). */
export type StudioScreen = {
  readonly stage: HTMLElement;
  readonly display?: Display;
  stop(): void;
  resize?(stageScale: number): void;
};
export type StudioNav = {
  karakterler(): void;
  /** `first`: açılışta seçili hareket (videodan eklenen) */
  duzenle(id: string, first?: MoveRef): void;
  /** `files`: ekran açılınca hemen okunacak videolar */
  videodan(id: string, files?: readonly File[]): void;
  komutlar(id: string): void;
  dene(id: string): void;
};
/** `session(id)`: karakterin oturumu; sayfa boyunca bir kez açılır, bütün ekranlar aynısını kullanır.
 *  `display()`: oyun tuvalinin çizicisi (Dene); ilk istendiğinde açılır. */
export type StudioCtx = {
  readonly nav: StudioNav;
  readonly store: DraftStore;
  session(id: string): Promise<Session>;
  /** taslağı ve sayfalarını siler; yeni karakter bütünüyle gider */
  remove(id: string): Promise<void>;
  display(): Display;
};

/** Ortak iskelet: arka plan, karartma, başlık; ekranın içeriği `body`'ye. */
export function studioStage(title: string): { stage: HTMLElement; body: HTMLElement } {
  const stage = el('div', { class: 'sahne studyo', 'data-testid': 'studyo' });
  stage.append(
    el('img', { class: 'scr-bg', src: '/art/menu-bg.webp', alt: '' }),
    el('div', { class: 'scr-dim' }),
    el('h1', { class: 'st-baslik' }, title),
  );
  const body = el('div', { class: 'ekran' });
  stage.append(body);
  return { stage, body };
}

/** Kapalı düğme: "YAKINDA" etiketiyle (sonraki adımlarda açılır). */
export function soonButton(label: string, secondary = true): HTMLButtonElement {
  const b = el('button', { class: `ds-button${secondary ? ' ds-button--secondary' : ''}`, disabled: '' });
  b.append(el('span', {}, label), el('span', { class: 'ds-btn__soon' }, 'YAKINDA'));
  return b;
}

export function chip(text: string, tone: 'ok' | 'warn' | 'bad' | '' = ''): HTMLElement {
  return el('span', { class: `st-cip${tone ? ` st-cip--${tone}` : ''}` }, text);
}

export function button(cls: string, label: string, aria?: string): HTMLButtonElement {
  const b = el('button', aria ? { class: cls, type: 'button', 'aria-label': aria } : { class: cls, type: 'button' });
  b.textContent = label;
  return b;
}

/** Sayı ayarı: ‹ [değer] ›; değer yazılabilir (Enter ya da odak çıkınca). */
export function stepper(
  key: string,
  label: string,
  onSet: (v: number) => void,
): { row: HTMLElement; set(v: number): void } {
  const row = el('div', { class: 'st-kv', 'data-testid': `kv-${key}` });
  const box = el('span', { class: 'st-sayac' });
  const minus = button('st-sayac__dug', '‹', `${label} azalt`);
  const plus = button('st-sayac__dug', '›', `${label} artır`);
  const input = el('input', { class: 'st-sayac__deger', type: 'text', inputmode: 'numeric', 'aria-label': label });
  let value = 0;
  const commit = (): void => {
    const n = Number.parseInt(input.value, 10);
    if (Number.isFinite(n) && n !== value) onSet(n);
    else input.value = String(value);
  };
  minus.addEventListener('click', () => onSet(value - 1));
  plus.addEventListener('click', () => onSet(value + 1));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      commit();
      input.blur();
    } else if (e.key === 'Escape') {
      input.value = String(value);
      input.blur();
    }
    e.stopPropagation();
  });
  input.addEventListener('blur', commit);
  box.append(minus, input, plus);
  row.append(el('span', {}, label), box);
  return {
    row,
    set(v) {
      value = v;
      if (document.activeElement !== input) input.value = String(v);
    },
  };
}

type StudioTab = 'hareketler' | 'komutlar' | 'video';

/** Karakter ekranlarının üstü (tasarım 19–22): geri, sekmeler, DENE / YAYINLA. */
export function characterHeader(id: string, ctx: StudioCtx, tab: StudioTab): HTMLElement[] {
  const back = button('st-geri', '‹ KARAKTERLER');
  back.addEventListener('click', () => ctx.nav.karakterler());
  const tabs = el('div', { class: 'st-sekmeler', role: 'tablist' });
  const TABS: readonly (readonly [string, StudioTab | null])[] = [
    ['HAREKETLER', 'hareketler'],
    ['KOMUTLAR VE KOMBOLAR', 'komutlar'],
    ['VİDEODAN EKLE', 'video'],
    ['SÜRÜMLER', null],
  ];
  for (const [label, key] of TABS) {
    const on = key === tab;
    const t = el('button', {
      class: `st-sekme${on ? ' is-on' : ''}`,
      type: 'button',
      role: 'tab',
      'aria-selected': String(on),
    });
    t.append(el('span', {}, label));
    if (!key) {
      t.disabled = true;
      t.append(el('span', { class: 'ds-btn__soon' }, 'YAKINDA'));
    } else if (!on) {
      const go = { hareketler: ctx.nav.duzenle, komutlar: ctx.nav.komutlar, video: ctx.nav.videodan }[key];
      t.addEventListener('click', () => go(id));
    }
    tabs.append(t);
  }
  const top = el('div', { class: 'st-ust-eylem' });
  const tryB = el('button', { class: 'ds-button ds-button--secondary', type: 'button' });
  tryB.append(el('span', {}, 'DENE'));
  tryB.addEventListener('click', () => ctx.nav.dene(id));
  top.append(chip('YALNIZ SANA AÇIK'), tryB, soonButton('YAYINLA', false));
  return [back, tabs, top];
}
