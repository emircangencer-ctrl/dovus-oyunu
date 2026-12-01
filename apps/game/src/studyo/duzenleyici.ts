import type { AttackDef, Box } from '@dovus/fight';
import { stepAt, stepAttack } from '../karakter/kare';
import { type CharPack, type PackAnim, TEX_BUDGET, textureBytes } from '../karakter/paket';
import { fetchPack, loadArt } from '../karakter/yukle';
import { el, setText } from '../ui/dom';
import { createValidator, type Verdict } from './dogrula';
import { createFrameView } from './kare-gorunum';
import { frameThumb } from './kirp';
import { type BoxRole, createBoxLayer } from './kutular';
import {
  advantageOf,
  createHistory,
  drawnAnim,
  type History,
  hurtKeyOf,
  type MoveEntry,
  type MoveRef,
  moveList,
  ownAnim,
  setActiveStep,
  setAttack,
  setAttackBox,
  setHurtBox,
  setStepDuration,
  type TimingPatch,
} from './model';
import { chip, type StudioCtx, type StudioScreen, soonButton, studioStage } from './sahne';
import { exportPack } from './taslak';

const MB = 1024 * 1024;
const FIELDS: readonly [keyof TimingPatch, string][] = [
  ['startup', 'Başlangıç'],
  ['active', 'Vuruş'],
  ['recovery', 'Toparlanma'],
  ['damage', 'Hasar'],
  ['hitstun', 'Sersemletme'],
  ['blockstun', 'Blokta sersem'],
  ['hitstop', 'Donma'],
  ['push', 'İtme'],
];
const GUARD: Record<AttackDef['guard'], string> = { mid: 'ORTA', low: 'ALÇAK', over: 'YÜKSEK' };
const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>';
const PAUSE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/></svg>';
const LOOP_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a7 7 0 0 1 12-5l3 3M20 12a7 7 0 0 1-12 5l-3-3M19 4v6h-6M5 20v-6h6" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';

const sameRef = (a: MoveRef, b: MoveRef): boolean =>
  a.kind === 'slot' ? b.kind === 'slot' && a.slot === b.slot : b.kind === 'attack' && a.index === b.index;

function button(cls: string, label: string, aria?: string): HTMLButtonElement {
  const b = el('button', aria ? { class: cls, type: 'button', 'aria-label': aria } : { class: cls, type: 'button' });
  b.textContent = label;
  return b;
}

/** Sayı ayarı: ‹ [değer] ›; değer yazılabilir (Enter ya da odak çıkınca). */
function stepper(key: string, label: string, onSet: (v: number) => void): { row: HTMLElement; set(v: number): void } {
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

/** Hareket düzenleyici (tasarım 19): liste, kare görünümü ve kutular, zaman çizelgesi, kare verisi. */
export function createEditor(id: string, ctx: StudioCtx): StudioScreen {
  const base = `/karakterler/${id}/`;
  const { stage, body } = studioStage('');
  stage.classList.add('st-duzen');
  let stopped = false;
  let hist: History | null = null;
  let builtin: CharPack | null = null;
  let preview: CharPack | null = null;
  let sel: MoveRef = { kind: 'slot', slot: 'bekle' };
  let step = 0;
  let shown = 0;
  let playing = false;
  let loop = true;
  let speed = 1;
  let t = 0;
  let lastNow = 0;
  let raf = 0;
  let boxRole: BoxRole = 'hurt';
  let verdicts: Verdict[] | null = null;
  const validator = createValidator();
  const pack = (): CharPack | null => preview ?? hist?.current ?? null;

  // ---------- üst ----------
  const title = stage.querySelector('.st-baslik') as HTMLElement;
  const back = button('st-geri', '‹ KARAKTERLER');
  back.addEventListener('click', () => ctx.nav.karakterler());
  const tabs = el('div', { class: 'st-sekmeler', role: 'tablist' });
  for (const [label, on] of [
    ['HAREKETLER', true],
    ['KOMUTLAR VE KOMBOLAR', false],
    ['VİDEODAN EKLE', false],
    ['SÜRÜMLER', false],
  ] as const) {
    const tab = el('span', { class: `st-sekme${on ? ' is-on' : ''}`, role: 'tab', 'aria-selected': String(on) }, label);
    if (!on) tab.setAttribute('aria-disabled', 'true');
    tabs.append(tab);
  }
  const top = el('div', { class: 'st-ust-eylem' });
  top.append(chip('YALNIZ SANA AÇIK'), soonButton('DENE'), soonButton('YAYINLA', false));
  body.append(back, tabs, top);

  // ---------- sol: hareket listesi ----------
  const listPanel = el('section', {
    class: 'ds-panel st-liste',
    'aria-label': 'Hareketler',
    'data-testid': 'hareketler',
  });
  const listHead = el('div', { class: 'st-liste__bas' });
  const listBody = el('div', { class: 'st-liste__icerik' });
  listPanel.append(listHead, listBody);
  body.append(listPanel);

  // ---------- orta: kare görünümü, araç çubuğu, zaman çizelgesi ----------
  const viewHost = el('section', { class: 'st-gorunum', 'aria-label': 'Kare görünümü' });
  const plateL = el('span', { class: 'st-levha st-levha--sol' });
  const plateR = el('span', { class: 'st-levha st-levha--sag' }, '%90');
  body.append(viewHost);
  const view = createFrameView(viewHost);
  const boxes = createBoxLayer(
    viewHost,
    (role, b) => {
      const p = hist?.current;
      if (p) preview = applyBox(p, role, b);
    },
    (role, b) => {
      const p = hist?.current;
      preview = null;
      if (p) commit(applyBox(p, role, b));
    },
  );
  viewHost.append(plateL, plateR);
  const yt = el('p', { class: 'st-yer-tutucu', 'data-testid': 'yer-tutucu', hidden: '' });
  viewHost.append(yt);

  const bar = el('div', { class: 'st-arac' });
  const prev = button('st-mini', '‹', 'Önceki kare');
  const play = button('st-mini', '', 'Oynat');
  const next = button('st-mini', '›', 'Sonraki kare');
  const loopB = button('st-mini is-on', '', 'Döngü');
  loopB.innerHTML = LOOP_SVG;
  const sp1 = button('st-mini is-on', '1×');
  const sp4 = button('st-mini', '¼');
  const hurtB = button('st-mini is-on', '');
  hurtB.append(el('span', { class: 'st-renk st-renk--yesil' }), document.createTextNode('VURULMA'));
  const hitB = button('st-mini', '');
  hitB.append(el('span', { class: 'st-renk st-renk--kirmizi' }), document.createTextNode('VURUŞ'));
  bar.append(prev, play, next, loopB, sp1, sp4, el('span', { class: 'st-bosluk' }), hurtB, hitB);
  body.append(bar);

  const timeline = el('section', { class: 'st-zaman', 'aria-label': 'Zaman çizelgesi', 'data-testid': 'zaman' });
  const tlHead = el('h2', { class: 'st-baslik-kucuk' });
  const tlPhases = el('div', { class: 'st-evreler' });
  const tlCells = el('div', { class: 'st-hucreler' });
  timeline.append(tlHead, tlPhases, tlCells);
  body.append(timeline);

  // ---------- sağ: kare verisi ----------
  const panel = el('section', { class: 'ds-panel st-panel', 'aria-label': 'Kare verisi' });
  const pTitle = el('h2', { class: 'ds-panel__title st-panel__baslik' });
  const pCap = el('p', { class: 'st-baslik-kucuk' });
  const attackRows = el('div');
  const steppers = new Map<keyof TimingPatch, ReturnType<typeof stepper>>();
  for (const [key, label] of FIELDS) {
    const s = stepper(key, label, (v) => {
      const p = hist?.current;
      if (p && sel.kind === 'attack') commit(setAttack(p, sel.index, { [key]: v }));
    });
    steppers.set(key, s);
    attackRows.append(s.row);
  }
  const guardRow = el('div', { class: 'st-kv' });
  const guardVal = el('b');
  guardRow.append(el('span', {}, 'Blok'), guardVal);
  const cancelRow = el('div', { class: 'st-kv' });
  const cancelVal = el('b');
  cancelRow.append(el('span', {}, 'İptal'), cancelVal);
  const advHead = el('h3', { class: 'st-baslik-kucuk' }, 'AVANTAJ (HESAPLANIR)');
  const advHit = el('b');
  const advBlock = el('b');
  const advHitRow = el('div', { class: 'st-kv' });
  advHitRow.append(el('span', {}, 'Vuruşta'), advHit);
  const advBlockRow = el('div', { class: 'st-kv' });
  advBlockRow.append(el('span', {}, 'Blokta'), advBlock);
  attackRows.append(guardRow, cancelRow, advHead, advHitRow, advBlockRow);
  const slotRows = el('div');
  const slotSteps = el('b');
  const slotDur = el('b');
  const slotLoop = el('b');
  for (const [label, val] of [
    ['Adım', slotSteps],
    ['Süre', slotDur],
    ['Döngü', slotLoop],
  ] as const) {
    const r = el('div', { class: 'st-kv' });
    r.append(el('span', {}, label), val);
    slotRows.append(r);
  }
  const stepHead = el('h3', { class: 'st-baslik-kucuk' });
  const durStepper = stepper('sure', 'Kare süresi', (v) => {
    const p = hist?.current;
    const name = p ? ownAnim(p, sel) : null;
    if (p && name) commit(setStepDuration(p, name, step, v));
  });
  const activeB = button('st-mini st-tam', 'VURUŞ KARESİ YAP');
  activeB.addEventListener('click', () => {
    const p = hist?.current;
    const name = p ? ownAnim(p, sel) : null;
    if (p && name) commit(setActiveStep(p, name, step));
  });
  const stepRows = el('div');
  stepRows.append(stepHead, durStepper.row, activeB);
  panel.append(pTitle, pCap, attackRows, slotRows, stepRows);
  body.append(panel);

  // ---------- alt: durum ----------
  const status = el('div', { class: 'st-durum' });
  const vChip = el('span', { class: 'st-cip', 'data-testid': 'dogrulayici' }, 'kombolar sınanıyor…');
  const texChip = el('span', { class: 'st-cip' });
  const saved = el('span', { class: 'st-kayit', 'data-testid': 'kayit' });
  const exportB = button('st-mini', 'DIŞA AKTAR');
  const resetB = button('st-mini', 'TASLAĞI SİL');
  status.append(vChip, texChip, saved, exportB, resetB);
  const hints = el('div', { class: 'st-ipuclari st-ipuclari--duzen' });
  for (const [k, txt] of [
    ['Boşluk', 'Oynat'],
    ['← →', 'Kare'],
    ['Ctrl+Z', 'Geri al'],
  ]) {
    const h = el('span', { class: 'ipucu' });
    h.append(el('span', { class: 'key' }, k), el('span', {}, txt));
    hints.append(h);
  }
  body.append(status, hints);

  // ---------- durumdan görünüme ----------
  function applyBox(p: CharPack, role: BoxRole, b: Box): CharPack {
    if (role === 'hit') return sel.kind === 'attack' ? setAttackBox(p, sel.index, b) : p;
    return setHurtBox(p, hurtKeyOf(sel, p.fighter), b);
  }

  const animOf = (p: CharPack): PackAnim | null => {
    const name = drawnAnim(p, sel);
    return name ? (p.art?.anims[name] ?? null) : null;
  };

  /** Oynarken gösterilen adım: saldırı kare verisine oturur, diğerleri kendi süresiyle (döngü açıksa başa sarar). */
  function playStep(p: CharPack, a: PackAnim): number {
    const frames = Math.floor(t);
    if (sel.kind === 'attack') {
      const atk = p.fighter.attacks[sel.index];
      if (!atk) return 0;
      const total = atk.startup + atk.active + atk.recovery;
      return stepAttack(a, loop ? frames % total : Math.min(frames, total), atk, false);
    }
    let dur = 0;
    for (const s of a.steps) dur += s.t;
    return stepAt(a, loop && a.loop === null && dur > 0 ? frames % dur : frames);
  }

  function drawFrame(): void {
    const p = pack();
    const a = p ? animOf(p) : null;
    shown = a ? (playing && p ? playStep(p, a) : Math.min(step, a.steps.length - 1)) : 0;
    // çömelik hareket çizimsizse oyundaki gibi ayakta karesi basık çizilir
    const squash =
      p && a && !ownAnim(p, sel) && hurtKeyOf(sel, p.fighter) === 'crouchHurt'
        ? p.fighter.crouchHurt.h / p.fighter.standHurt.h
        : 1;
    view.draw(a, shown, squash);
    setText(
      plateL,
      a ? `KARE ${shown + 1} / ${a.steps.length}${phaseOf(a, shown) === 'vur' ? ' · VURUŞ' : ''}` : 'KARE —',
    );
    plateL.classList.toggle('is-vurus', !!a && phaseOf(a, shown) === 'vur');
    for (const [i, c] of [...tlCells.children].entries()) c.classList.toggle('is-on', i === shown);
    if (p) {
      const atk = sel.kind === 'attack' ? p.fighter.attacks[sel.index] : undefined;
      boxes.show(
        p.fighter[hurtKeyOf(sel, p.fighter)],
        atk?.box ?? null,
        sel.kind === 'attack' && boxRole === 'hit' && atk?.box ? 'hit' : 'hurt',
      );
    }
  }

  function phaseOf(a: PackAnim, i: number): 'bas' | 'vur' | 'top' | '' {
    if (sel.kind !== 'attack' || a.active === null) return '';
    const end = a.activeEnd ?? a.active + 1;
    return i < a.active ? 'bas' : i < end ? 'vur' : 'top';
  }

  function renderList(p: CharPack): void {
    const list = moveList(p);
    const ready = list.filter((m) => m.status === 'hazir').length;
    listHead.replaceChildren(el('span', {}, `${list.length} hareket`), el('b', { class: 'st-iyi' }, `${ready} hazır`));
    listBody.replaceChildren();
    let group = '';
    for (const m of list) {
      if (m.group !== group) {
        group = m.group;
        listBody.append(el('h3', { class: 'st-baslik-kucuk' }, group));
      }
      listBody.append(moveButton(m));
    }
  }

  function moveButton(m: MoveEntry): HTMLButtonElement {
    const b = el('button', { class: `st-hareket${sameRef(m.ref, sel) ? ' is-on' : ''}`, type: 'button' });
    b.append(
      el('span', { class: `st-nokta st-nokta--${m.status === 'hazir' ? 'ok' : 'yt'}`, 'aria-hidden': 'true' }),
      el('span', {}, m.label),
    );
    b.title = m.status === 'hazir' ? 'Hazır' : 'Yer tutucu: çizimi yok';
    b.addEventListener('click', () => select(m.ref));
    return b;
  }

  function renderTimeline(p: CharPack): void {
    const own = ownAnim(p, sel);
    const name = drawnAnim(p, sel);
    const a = name ? (p.art?.anims[name] ?? null) : null;
    const atk = sel.kind === 'attack' ? p.fighter.attacks[sel.index] : undefined;
    timeline.setAttribute('aria-disabled', String(!own));
    yt.hidden = !!own;
    setText(
      yt,
      own ? '' : `Yer tutucu: bu hareketin çizimi yok, oyunda «${name ?? 'kutu'}» çiziliyor. Videodan ekleyince gelir.`,
    );
    if (atk) {
      const total = atk.startup + atk.active + atk.recovery;
      setText(
        tlHead,
        `ZAMAN ÇİZELGESİ · oyunda ${total} kare = ${atk.startup} başlangıç + ${atk.active} vuruş + ${atk.recovery} toparlanma`,
      );
      tlPhases.replaceChildren();
      for (const [n, cls] of [
        [atk.startup, 'bas'],
        [atk.active, 'vur'],
        [atk.recovery, 'top'],
      ] as const) {
        const seg = el('span', { class: `st-evre st-evre--${cls}` });
        seg.style.flex = String(n);
        tlPhases.append(seg);
      }
      tlPhases.hidden = false;
    } else {
      let dur = 0;
      for (const s of a?.steps ?? []) dur += s.t;
      setText(
        tlHead,
        `ZAMAN ÇİZELGESİ · ${a?.steps.length ?? 0} adım, ${dur} kare${a?.loop !== null ? ' · döngü' : ''}`,
      );
      tlPhases.hidden = true;
    }
    tlCells.replaceChildren();
    const art = p.art;
    if (!a || !art) return;
    a.steps.forEach((s, i) => {
      const cell = el('button', { class: `st-hucre st-hucre--${phaseOf(a, i) || 'yok'}`, type: 'button' });
      const thumb = frameThumb(art, base, s.f, 62);
      if (thumb) cell.append(thumb);
      cell.append(el('span', {}, String(s.t)));
      cell.setAttribute('aria-label', `Kare ${i + 1}, ${s.t} kare sürer`);
      if (own)
        cell.addEventListener('click', () => {
          stopPlay();
          step = i;
          renderPanel(p);
          drawFrame();
        });
      else cell.disabled = true;
      tlCells.append(cell);
    });
  }

  function renderPanel(p: CharPack): void {
    const entry = moveList(p).find((m) => sameRef(m.ref, sel));
    setText(pTitle, entry?.label ?? '');
    setText(pCap, entry ? `${entry.group}${entry.status === 'hazir' ? '' : ' · YER TUTUCU'}` : '');
    const atk = sel.kind === 'attack' ? p.fighter.attacks[sel.index] : undefined;
    attackRows.hidden = !atk;
    slotRows.hidden = !!atk;
    if (atk) {
      for (const [key] of FIELDS) steppers.get(key)?.set(atk[key]);
      setText(guardVal, GUARD[atk.guard]);
      const c = atk.cancels;
      const rights = [
        c?.chain && 'ZİNCİR',
        c?.heavy && 'AĞIR',
        c?.special !== false && atk.kind !== 'special' && 'ÖZEL',
      ]
        .filter(Boolean)
        .join(' · ');
      setText(cancelVal, rights || 'YOK');
      const adv = advantageOf(atk);
      const fmt = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
      setText(advHit, fmt(adv.hit));
      advHit.className = adv.hit >= 0 ? 'st-iyi' : 'st-kotu';
      setText(advBlock, fmt(adv.block));
      advBlock.className = adv.block >= 0 ? 'st-iyi' : 'st-kotu';
    }
    const name = ownAnim(p, sel);
    const a = name ? p.art?.anims[name] : undefined;
    if (!atk) {
      let dur = 0;
      for (const s of a?.steps ?? []) dur += s.t;
      setText(slotSteps, a ? String(a.steps.length) : '—');
      setText(slotDur, a ? `${dur} kare` : '—');
      setText(slotLoop, a ? (a.loop !== null ? 'VAR' : 'YOK') : '—');
    }
    stepRows.hidden = !a;
    if (a) {
      const i = Math.min(step, a.steps.length - 1);
      setText(stepHead, `SEÇİLİ KARE · ${i + 1} / ${a.steps.length}`);
      durStepper.set(a.steps[i]?.t ?? 1);
      activeB.hidden = !atk;
      activeB.disabled = a.active === i;
    }
    hitB.disabled = !atk?.box;
    if (hitB.disabled && boxRole === 'hit') setRole('hurt');
  }

  function renderStatus(p: CharPack): void {
    const tex = p.art ? textureBytes(p.art) : 0;
    setText(texChip, `Doku ${Math.round(tex / MB)} / ${TEX_BUDGET / MB} MB`);
    texChip.className = `st-cip${tex > TEX_BUDGET ? ' st-cip--warn' : ''}`;
    if (verdicts) {
      const ok = verdicts.filter((v) => v.ok).length;
      setText(vChip, `${ok} / ${verdicts.length} kombo gerçek`);
      vChip.className = `st-cip st-cip--${ok === verdicts.length ? 'ok' : 'bad'}`;
      vChip.title = verdicts
        .filter((v) => !v.ok)
        .map((v) => `${v.name}: ${v.error ?? (v.escapes.join(', ') || `${v.hits}/${v.expected} vuruş`)}`)
        .join('\n');
    }
  }

  function renderAll(): void {
    const p = hist?.current;
    if (!p) return;
    setText(title, p.name);
    renderList(p);
    renderTimeline(p);
    renderPanel(p);
    renderStatus(p);
    drawFrame();
  }

  // ---------- düzenleme, kayıt, doğrulama ----------
  let saveTimer = 0;
  /** yazılmamış düzenleme var (kayıt bekliyor ya da sürüyor) */
  let dirty = false;
  /** her düzenlemede artar; yalnız en son düzenlemenin kaydı "kaydedildi" der */
  let edits = 0;
  /** bekleyen düzenlemeyi hemen yazar (sayfadan çıkarken, ekran kapanırken) */
  const flush = (): void => {
    const p = hist?.current;
    if (!p || !dirty) return;
    clearTimeout(saveTimer);
    const mine = edits;
    void ctx.store.save(p).then(() => {
      if (mine !== edits) return;
      dirty = false;
      if (!stopped) setText(saved, `Kaydedildi · ${clock()}`);
    });
  };
  let checkTimer = 0;
  const clock = (): string => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  /** Durum değişti: yeniden çiz, (düzenlemeyse) taslağa yaz, kombolari yeniden sına. */
  function changed(save = true): void {
    renderAll();
    const p = hist?.current;
    if (!p) return;
    clearTimeout(saveTimer);
    if (save) {
      dirty = true;
      edits++;
      saveTimer = window.setTimeout(flush, 250);
    }
    clearTimeout(checkTimer);
    checkTimer = window.setTimeout(() => {
      setText(vChip, 'kombolar sınanıyor…');
      vChip.className = 'st-cip';
      void validator.run(p).then((v) => {
        if (stopped || hist?.current !== p) return;
        verdicts = v;
        renderStatus(p);
      });
    }, 300);
  }
  function commit(p: CharPack): void {
    if (!hist || p === hist.current) {
      drawFrame();
      return;
    }
    hist.push(p);
    changed();
  }
  function select(ref: MoveRef): void {
    sel = ref;
    step = 0;
    t = 0;
    setRole(ref.kind === 'attack' && hist?.current.fighter.attacks[ref.index]?.box ? 'hit' : 'hurt');
    renderAll();
  }
  function setRole(r: BoxRole): void {
    boxRole = r;
    hurtB.classList.toggle('is-on', r === 'hurt');
    hitB.classList.toggle('is-on', r === 'hit');
    drawFrame();
  }

  // ---------- oynatma ----------
  function frame(now: number): void {
    if (!playing || stopped) return;
    if (lastNow) t += ((now - lastNow) / (1000 / 60)) * speed;
    lastNow = now;
    drawFrame();
    raf = requestAnimationFrame(frame);
  }
  function startPlay(): void {
    if (playing) return;
    playing = true;
    lastNow = 0;
    play.innerHTML = PAUSE_SVG;
    play.setAttribute('aria-label', 'Durdur');
    play.classList.add('is-on');
    raf = requestAnimationFrame(frame);
  }
  function stopPlay(): void {
    if (!playing) return;
    playing = false;
    cancelAnimationFrame(raf);
    step = shown;
    play.innerHTML = PLAY_SVG;
    play.setAttribute('aria-label', 'Oynat');
    play.classList.remove('is-on');
    const p = hist?.current;
    if (p) renderPanel(p);
    drawFrame();
  }
  function nudge(d: number): void {
    stopPlay();
    const p = hist?.current;
    const a = p ? animOf(p) : null;
    if (!p || !a) return;
    step = (step + d + a.steps.length) % a.steps.length;
    renderPanel(p);
    drawFrame();
  }
  play.innerHTML = PLAY_SVG;
  play.addEventListener('click', () => (playing ? stopPlay() : startPlay()));
  prev.addEventListener('click', () => nudge(-1));
  next.addEventListener('click', () => nudge(1));
  loopB.addEventListener('click', () => {
    loop = !loop;
    loopB.classList.toggle('is-on', loop);
  });
  for (const [b, v] of [
    [sp1, 1],
    [sp4, 0.25],
  ] as const)
    b.addEventListener('click', () => {
      speed = v;
      sp1.classList.toggle('is-on', v === 1);
      sp4.classList.toggle('is-on', v !== 1);
    });
  hurtB.addEventListener('click', () => setRole('hurt'));
  hitB.addEventListener('click', () => setRole('hit'));

  // ---------- dosya ve taslak ----------
  exportB.addEventListener('click', () => {
    const p = hist?.current;
    if (!p) return;
    const url = URL.createObjectURL(new Blob([exportPack(p)], { type: 'application/json' }));
    const a = el('a', { href: url, download: `${id}.pack.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  let armed = 0;
  resetB.addEventListener('click', () => {
    if (!armed) {
      setText(resetB, 'EMİN MİSİN? SİL');
      armed = window.setTimeout(() => {
        armed = 0;
        setText(resetB, 'TASLAĞI SİL');
      }, 3000);
      return;
    }
    clearTimeout(armed);
    armed = 0;
    setText(resetB, 'TASLAĞI SİL');
    void ctx.store.remove(id).then(() => {
      if (stopped || !builtin) return;
      hist = createHistory(builtin);
      dirty = false;
      edits++;
      setText(saved, 'Yerleşik paket');
      changed(false);
    });
  });

  // ---------- klavye ----------
  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      const redo = k === 'y' || e.shiftKey;
      if (hist && (redo ? hist.redo() : hist.undo())) changed();
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      if (playing) stopPlay();
      else startPlay();
    } else if (e.key === 'ArrowLeft') nudge(-1);
    else if (e.key === 'ArrowRight') nudge(1);
    else if (e.key === 'Escape') ctx.nav.karakterler();
  };
  window.addEventListener('keydown', onKey);
  // sayfa kapanır/yenilenir ya da sekme gizlenirse bekleyen düzenleme kaybolmasın
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') flush();
  };
  // sayfa kapanırken IndexedDB'nin bitmesi beklenemez: eşzamanlı yazılır
  const onLeave = (): void => {
    const p = hist?.current;
    if (p && dirty) ctx.store.saveNow(p);
  };
  window.addEventListener('pagehide', onLeave);
  document.addEventListener('visibilitychange', onHide);

  (window as unknown as { __studyo?: () => unknown }).__studyo = () => ({
    hareket: pTitle.textContent,
    adim: shown,
    oynuyor: playing,
    cizici: view.kind,
    kombolar: vChip.textContent,
    kayitli: !dirty,
  });

  // ---------- yükleme ----------
  void (async () => {
    builtin = await fetchPack(base);
    const draft = await ctx.store.load(id);
    if (stopped) return;
    hist = createHistory(draft ?? builtin);
    setText(saved, draft ? 'Taslak açıldı' : 'Yerleşik paket');
    changed(false);
    const art = await loadArt(view.renderer, base, builtin);
    if (stopped) {
      for (const tex of art.pages) view.renderer.release(tex);
      return;
    }
    view.setArt(art);
  })().catch((err: unknown) => {
    body.append(el('p', { class: 'st-kotu st-hata', role: 'alert' }, `Paket açılamadı: ${String(err)}`));
  });

  return {
    stage,
    stop() {
      stopped = true;
      playing = false;
      cancelAnimationFrame(raf);
      // bekleyen kayıt varsa hemen yaz
      flush();
      clearTimeout(checkTimer);
      validator.stop();
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onHide);
      view.release();
      window.removeEventListener('keydown', onKey);
    },
    resize(scale) {
      view.resize(scale);
      boxes.setScale(scale);
    },
  };
}
