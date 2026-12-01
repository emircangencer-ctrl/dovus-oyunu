import { BUILTIN } from '../karakter/kadro';
import { type CharPack, KUKLA_PACK, TEX_BUDGET, textureBytes } from '../karakter/paket';
import { fetchPack } from '../karakter/yukle';
import { el, setText } from '../ui/dom';
import { createValidator } from './dogrula';
import { moveList } from './model';
import { chip, type StudioCtx, type StudioScreen, soonButton, studioStage } from './sahne';

const MB = 1024 * 1024;

/** Paketin bekleme karesi: sayfa görüntüsünden CSS kırpmayla (doku yüklemeden). */
export function framePreview(p: CharPack, base: string, height: number): HTMLElement | null {
  const art = p.art;
  const name = art?.states.bekle;
  const step = name ? art?.anims[name]?.steps[0] : undefined;
  const fr = step ? art?.frames[step.f] : undefined;
  const size = fr ? art?.pageSizes[fr.p] : undefined;
  if (!art || !fr || !size) return null;
  const s = height / fr.h;
  const node = el('div', { class: 'st-kare', role: 'img', 'aria-label': `${p.name} bekleme duruşu` });
  node.style.width = `${fr.w * s}px`;
  node.style.height = `${height}px`;
  node.style.backgroundImage = `url(${base}sayfa_${fr.p}.webp)`;
  node.style.backgroundSize = `${size[0] * s}px ${size[1] * s}px`;
  node.style.backgroundPosition = `${-fr.x * s}px ${-fr.y * s}px`;
  return node;
}

function row(label: string, value: HTMLElement | string): HTMLElement {
  const r = el('div', { class: 'st-satir' });
  r.append(el('span', {}, label), typeof value === 'string' ? el('b', {}, value) : value);
  return r;
}

/** Karakterler: yerleşik paketler (taslağı varsa taslak), kukla ve yeni karakter kartı. */
export function createCharacters(ctx: StudioCtx): StudioScreen {
  const { stage, body } = studioStage('KARAKTER STÜDYOSU');
  let stopped = false;
  const validator = createValidator();
  body.append(
    el('span', { class: 'st-cip st-sag-ust' }, 'YALNIZ SANA AÇIK · YÖNETİCİ'),
    el(
      'p',
      { class: 'st-giris-metni' },
      'Karakterleri burada hazırlarsın: videodan hareket ekle, kareleri ve kutuları ayarla, dene, yayınla.',
    ),
  );
  const cards = el('div', { class: 'st-kartlar' });
  body.append(cards);

  // doğrulayıcı tek işçi: kartların kombo sınamaları sırayla
  let chain: Promise<void> = Promise.resolve();
  const enqueue = (job: () => Promise<void>): void => {
    chain = chain.then(() => (stopped ? undefined : job())).catch(() => {});
  };

  const comboRow = (p: CharPack): HTMLElement => {
    const value = el('b', {}, 'sınanıyor…');
    enqueue(async () => {
      const v = await validator.run(p);
      if (stopped) return;
      const ok = v.filter((x) => x.ok).length;
      setText(value, `${ok} / ${v.length} gerçek`);
      value.className = ok === v.length ? 'st-iyi' : 'st-kotu';
    });
    return row('Kombolar', value);
  };

  for (const id of BUILTIN) {
    const base = `/karakterler/${id}/`;
    const card = el('section', { class: 'ds-panel st-kart', 'data-testid': `kart-${id}`, 'aria-label': id });
    cards.append(card);
    void (async () => {
      const builtin = await fetchPack(base);
      const draft = await ctx.store.load(id);
      if (stopped) return;
      const p = draft ?? builtin;
      const view = el('div', { class: 'st-kart__gorsel chk' });
      const img = framePreview(p, base, 310);
      if (img) view.append(img);
      view.append(chip(draft ? 'TASLAK' : `OYUNDA · SÜRÜM ${p.version}`, draft ? 'warn' : 'ok'));
      const list = moveList(p);
      const ready = list.filter((m) => m.status === 'hazir').length;
      const bar = el('div', { class: 'st-bar' });
      const fill = el('i');
      fill.style.width = `${(ready / list.length) * 100}%`;
      bar.append(fill);
      const tex = p.art ? textureBytes(p.art) : 0;
      const texVal = el(
        'b',
        { class: tex > TEX_BUDGET ? 'st-uyari' : '' },
        `${Math.round(tex / MB)} MB · sınır ${TEX_BUDGET / MB}`,
      );
      const edit = el('button', { class: 'ds-button' });
      edit.append(el('span', {}, 'DÜZENLE'));
      edit.addEventListener('click', () => ctx.nav.duzenle(id));
      const actions = el('div', { class: 'st-kart__eylem' });
      actions.append(edit, soonButton('DENE'));
      const info = el('div', { class: 'st-kart__bilgi' });
      info.append(
        el('span', { class: 'ds-plate st-ad st-ad--p1' }, p.name),
        row('Hareketler', `${ready} / ${list.length} hazır`),
        bar,
        comboRow(p),
        row('Doku belleği', texVal),
        actions,
      );
      card.append(view, info);
    })().catch((err: unknown) => {
      card.append(el('p', { class: 'st-kotu', role: 'alert' }, `Paket açılamadı: ${String(err)}`));
    });
  }

  // kukla: dokusuz, kutu çizimli; yeni karaktere taban olur
  const kukla = el('section', { class: 'ds-panel st-kart', 'data-testid': 'kart-kukla', 'aria-label': 'kukla' });
  const kView = el('div', { class: 'st-kart__gorsel chk', role: 'img', 'aria-label': 'Kukla: kutu çizimli dövüşçü' });
  kView.append(el('div', { class: 'st-kukla' }), chip('YERLEŞİK · KUTU ÇİZİM'));
  const kInfo = el('div', { class: 'st-kart__bilgi' });
  const kActions = el('div', { class: 'st-kart__eylem' });
  kActions.append(soonButton('KOPYALA → YENİ'));
  kInfo.append(
    el('span', { class: 'ds-plate st-ad st-ad--p2' }, KUKLA_PACK.name),
    row('Kare verisi', `tam · ${KUKLA_PACK.fighter.attacks.length} saldırı`),
    comboRow(KUKLA_PACK),
    row('Çizim', 'yok (kutular)'),
    el('p', { class: 'st-not' }, 'Yeni karaktere taban olur: kare verisini kopyala, üstüne çizim ekle.'),
    kActions,
  );
  kukla.append(kView, kInfo);
  cards.append(kukla);

  // yeni karakter (S3: videodan)
  const fresh = el('section', { class: 'st-kart st-kart--yeni', 'aria-label': 'Yeni karakter' });
  const steps = el('ol', { class: 'st-adimlar' });
  for (const s of [
    'Videoları ekle',
    'Çekimleri hareketlere dağıt',
    'Kareleri ve kutuları ayarla',
    'Dene, sonra yayınla',
  ])
    steps.append(el('li', {}, s));
  fresh.append(
    el('span', { class: 'st-arti', 'aria-hidden': 'true' }, '+'),
    el('h2', { class: 'ds-plate st-ad' }, 'YENİ KARAKTER'),
    el(
      'p',
      { class: 'st-not st-not--buyuk' },
      'Canva videolarını buraya sürükle ya da kuklanın kare verisinden başla.',
    ),
    steps,
    soonButton('VİDEO SEÇ', false),
  );
  cards.append(fresh);

  const hints = el('div', { class: 'alt-serit st-ipuclari' });
  const hint = (k: string, t: string): HTMLElement => {
    const h = el('span', { class: 'ipucu' });
    h.append(el('span', { class: 'key' }, k), el('span', {}, t));
    return h;
  };
  hints.append(hint('Fare', 'Seç'), hint('Esc', 'Oyuna dön'));
  body.append(hints);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') location.assign('/');
  };
  window.addEventListener('keydown', onKey);

  return {
    stage,
    stop() {
      stopped = true;
      validator.stop();
      window.removeEventListener('keydown', onKey);
    },
  };
}
