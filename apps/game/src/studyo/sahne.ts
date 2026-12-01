import { el } from '../ui/dom';
import type { Session } from './oturum';
import type { DraftStore } from './taslak';

/** Stüdyo ekranı: 1920×1080 arayüz sahnesi; resize sahne ölçeğiyle çağrılır (kare görünümü tamponu için). */
export type StudioScreen = { readonly stage: HTMLElement; stop(): void; resize?(stageScale: number): void };
export type StudioNav = { karakterler(): void; duzenle(id: string): void };
/** `session(id)`: karakterin oturumu; sayfa boyunca bir kez açılır, bütün ekranlar aynısını kullanır. */
export type StudioCtx = { readonly nav: StudioNav; readonly store: DraftStore; session(id: string): Promise<Session> };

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
