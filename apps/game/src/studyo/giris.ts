import { el, setText } from '../ui/dom';
import type { StudioScreen } from './sahne';
import { studioStage } from './sahne';

/**
 * Stüdyo girişi: yönetici anahtarı sunucudaki gizli değişkenle (STUDYO_ANAHTARI) karşılaştırılır. Anahtar başlıkta
 * gider; doğrulanınca bu tarayıcıda saklanır, sonraki açılışta sorulmaz.
 */

export const KEY_STORAGE = 'studyo:anahtar';
export type GateResult = 'ok' | 'yanlis' | 'tanimsiz' | 'ag';

export async function verifyKey(key: string, f: typeof fetch = fetch): Promise<GateResult> {
  try {
    const res = await f('/api/studyo/oturum', { method: 'POST', headers: { 'x-studyo-anahtari': key } });
    if (res.status === 204) return 'ok';
    if (res.status === 503) return 'tanimsiz';
    return 'yanlis';
  } catch {
    return 'ag';
  }
}

export function gateMessage(r: GateResult): string {
  switch (r) {
    case 'ok':
      return '';
    case 'yanlis':
      return 'Anahtar yanlış.';
    case 'tanimsiz':
      return "Anahtar sunucuda tanımlı değil. Cloudflare'da STUDYO_ANAHTARI gizli değişkenini ekle.";
    case 'ag':
      return 'Sunucuya ulaşılamadı. Bağlantını denetle.';
  }
}

const readKey = (): string | null => {
  try {
    return localStorage.getItem(KEY_STORAGE);
  } catch {
    return null;
  }
};
const writeKey = (k: string | null): void => {
  try {
    if (k === null) localStorage.removeItem(KEY_STORAGE);
    else localStorage.setItem(KEY_STORAGE, k);
  } catch {
    /* gizli pencere: her açılışta sorulur */
  }
};

export function createGate(onPass: () => void): StudioScreen {
  const { stage, body } = studioStage('KARAKTER STÜDYOSU');
  let stopped = false;
  const panel = el('section', { class: 'ds-panel st-giris', 'aria-label': 'Yönetici girişi' });
  const form = el('form', { class: 'st-giris__form' });
  const label = el('label', { for: 'st-anahtar' }, 'Yönetici anahtarı');
  const input = el('input', {
    id: 'st-anahtar',
    class: 'st-girdi',
    type: 'password',
    autocomplete: 'current-password',
  });
  const button = el('button', { class: 'ds-button', type: 'submit' });
  button.append(el('span', {}, 'GİR'));
  const msg = el('p', { class: 'st-giris__ileti', role: 'alert' });
  form.append(label, input, button);
  panel.append(
    el('h2', { class: 'ds-panel__title' }, 'Yönetici girişi'),
    el('p', { class: 'st-not' }, 'Stüdyo yalnız sana açık. Anahtarını bir kez gir; bu tarayıcı hatırlar.'),
    form,
    msg,
  );
  body.append(panel);

  const check = async (key: string, remember: boolean): Promise<void> => {
    button.disabled = true;
    setText(msg, 'Denetleniyor…');
    const r = await verifyKey(key);
    if (stopped) return;
    button.disabled = false;
    if (r === 'ok') {
      if (remember) writeKey(key);
      onPass();
      return;
    }
    if (r === 'yanlis') writeKey(null);
    setText(msg, gateMessage(r));
    input.focus();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void check(input.value, true);
  });
  const saved = readKey();
  if (saved) void check(saved, false);
  else setTimeout(() => input.focus(), 0);

  return {
    stage,
    stop() {
      stopped = true;
    },
  };
}
