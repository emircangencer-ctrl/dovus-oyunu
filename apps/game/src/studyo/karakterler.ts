import { BUILTIN } from '../karakter/kadro';
import { type CharPack, KUKLA_PACK, TEX_BUDGET, textureBytes } from '../karakter/paket';
import { newPack, packId } from '../karakter/sablon';
import type { PageSource } from '../karakter/yukle';
import { el, setText } from '../ui/dom';
import { createValidator } from './dogrula';
import { frameThumb } from './kirp';
import { moveList } from './model';
import { chip, type StudioCtx, type StudioScreen, studioStage } from './sahne';

const MB = 1024 * 1024;

/** Paketin bekleme karesi (CSS kırpma). */
export function framePreview(p: CharPack, src: PageSource, height: number): HTMLElement | null {
  const art = p.art;
  const name = art?.states.bekle;
  const step = name ? art?.anims[name]?.steps[0] : undefined;
  return art && step ? frameThumb(art, src, step.f, height, `${p.name} bekleme duruşu`) : null;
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

  const packCard = (id: string, custom: boolean): HTMLElement => {
    const card = el('section', { class: 'ds-panel st-kart', 'data-testid': `kart-${id}`, 'aria-label': id });
    void (async () => {
      const s = await ctx.session(id);
      if (stopped) return;
      const p = s.current;
      const draft = p !== s.builtin;
      const view = el('div', { class: 'st-kart__gorsel chk' });
      const img = framePreview(p, s.pageUrl, 310);
      view.append(img ?? el('div', { class: 'st-kukla' }));
      view.append(
        custom
          ? chip('YENİ · BU TARAYICIDA', 'warn')
          : chip(draft ? 'TASLAK' : `OYUNDA · SÜRÜM ${p.version}`, draft ? 'warn' : 'ok'),
      );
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
      const tryB = el('button', { class: 'ds-button ds-button--secondary', type: 'button' });
      tryB.append(el('span', {}, 'DENE'));
      tryB.addEventListener('click', () => ctx.nav.dene(id));
      actions.append(edit, tryB);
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
    return card;
  };
  for (const id of BUILTIN) cards.append(packCard(id, false));

  /** Yeni karakter: kuklanın kare verisiyle taslak açılır; videolar verildiyse doğrudan okunur. */
  const create = async (files: readonly File[]): Promise<void> => {
    const name = nameIn.value.trim().toLocaleUpperCase('tr') || 'YENİ KARAKTER';
    const id = packId(name, [...BUILTIN, KUKLA_PACK.id, ...(await ctx.store.list())]);
    await ctx.store.save(newPack(id, name));
    if (stopped) return;
    if (files.length) ctx.nav.videodan(id, files);
    else ctx.nav.duzenle(id);
  };

  // kukla: dokusuz, kutu çizimli; yeni karaktere taban olur
  const kukla = el('section', { class: 'ds-panel st-kart', 'data-testid': 'kart-kukla', 'aria-label': 'kukla' });
  const kView = el('div', { class: 'st-kart__gorsel chk', role: 'img', 'aria-label': 'Kukla: kutu çizimli dövüşçü' });
  kView.append(el('div', { class: 'st-kukla' }), chip('YERLEŞİK · KUTU ÇİZİM'));
  const kInfo = el('div', { class: 'st-kart__bilgi' });
  const kActions = el('div', { class: 'st-kart__eylem' });
  const copyB = el('button', { class: 'ds-button ds-button--secondary', type: 'button' });
  copyB.append(el('span', {}, 'KOPYALA → YENİ'));
  copyB.addEventListener('click', () => void create([]));
  kActions.append(copyB);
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

  // yeni karakter: ad ve videolar
  const fresh = el('section', { class: 'st-kart st-kart--yeni', 'aria-label': 'Yeni karakter' });
  const steps = el('ol', { class: 'st-adimlar' });
  for (const s of [
    'Adını yaz, videoları ekle',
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
  );
  const nameIn = el('input', {
    class: 'st-girdi',
    type: 'text',
    maxlength: '14',
    placeholder: 'Adı',
    'aria-label': 'Yeni karakterin adı',
    spellcheck: 'false',
  });
  nameIn.addEventListener('keydown', (e) => e.stopPropagation());
  const fileIn = el('input', {
    type: 'file',
    accept: 'video/*',
    multiple: '',
    class: 'st-gizli',
    'aria-label': 'Yeni karakterin videoları',
  });
  fileIn.addEventListener('change', () => {
    const files = [...(fileIn.files ?? [])];
    if (files.length) void create(files);
  });
  const pickB = el('button', { class: 'ds-button', type: 'button' });
  pickB.append(el('span', {}, 'VİDEO SEÇ'));
  pickB.addEventListener('click', () => fileIn.click());
  fresh.append(nameIn, fileIn, pickB);
  cards.append(fresh);
  // bu tarayıcıda açılmış yeni karakterler, yerleşiklerden sonra
  void ctx.store.list().then((ids) => {
    if (stopped) return;
    for (const id of ids) if (!(BUILTIN as readonly string[]).includes(id)) kukla.before(packCard(id, true));
  });
  const isFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const onOver = (e: DragEvent): void => {
    if (!isFiles(e)) return;
    e.preventDefault();
    fresh.classList.add('is-uzerinde');
  };
  const onLeave = (e: DragEvent): void => {
    if (!e.relatedTarget) fresh.classList.remove('is-uzerinde');
  };
  const onDrop = (e: DragEvent): void => {
    if (!isFiles(e)) return;
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void create(files);
  };
  window.addEventListener('dragover', onOver);
  window.addEventListener('dragleave', onLeave);
  window.addEventListener('drop', onDrop);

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
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    },
  };
}
