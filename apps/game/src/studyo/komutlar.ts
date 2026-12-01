import type { AttackDef, ComboInput, ComboSpec, SpecialDef, TargetCombo } from '@dovus/fight';
import type { CharPack } from '../karakter/paket';
import { el, setText } from '../ui/dom';
import { createValidator, type Verdict } from './dogrula';
import {
  BUTTON_GROUPS,
  type ButtonGroup,
  type MotionPreset,
  motionPreset,
  motionText,
  moveList,
  PRESET_ORDER,
  removeCombo,
  removeTargetCombo,
  renameCombo,
  renameSpecial,
  renameTargetCombo,
  setSpecialButtons,
  setSpecialMotion,
} from './model';
import type { Session } from './oturum';
import { button, characterHeader, type StudioCtx, type StudioScreen, soonButton, studioStage } from './sahne';

/**
 * Komutlar ve kombolar (tasarım 20): özel hareketlerin komutu ve tuş grubu, imza kombolar, kombo listesi. Doğrulayıcı
 * her değişiklikte arka planda sınar; komut değişince onu kullanan kombo kırmızıya döner ve nedenini söyler.
 * Düğmeler yalnız liste uzunluğu değişince yeniden kurulur (tıklanan düğme altından kaybolmasın).
 */

const KEY_OF: Readonly<Record<number, string>> = { 16: 'U', 32: 'I', 64: 'J', 128: 'K' };
const GROUP_KEYS: Readonly<Record<ButtonGroup, string>> = { YUMRUK: 'U I', TEKME: 'J K' };
const groupOf = (buttons: number): ButtonGroup | null =>
  buttons === BUTTON_GROUPS.YUMRUK ? 'YUMRUK' : buttons === BUTTON_GROUPS.TEKME ? 'TEKME' : null;
const ARM_MS = 3000;

/** Ad kutusu: Enter ya da odak çıkınca yazılır; Esc eski adı geri getirir. */
function nameInput(label: string, onSet: (v: string) => void): { input: HTMLInputElement; set(v: string): void } {
  const input = el('input', { class: 'st-ad-girdi', type: 'text', 'aria-label': label, spellcheck: 'false' });
  let value = '';
  const commit = (): void => {
    if (input.value.trim() && input.value !== value) onSet(input.value);
    else input.value = value;
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      commit();
      input.blur();
    } else if (e.key === 'Escape') {
      input.value = value;
      input.blur();
    }
    e.stopPropagation();
  });
  input.addEventListener('blur', commit);
  return {
    input,
    set(v) {
      value = v;
      if (document.activeElement !== input) input.value = v;
    },
  };
}

/** İki tıkla silme: ilk tık "EMİN MİSİN?" der, 3 sn içinde ikinci tık siler. */
function deleteButton(onDelete: () => void): HTMLButtonElement {
  const b = button('st-mini st-sil', 'SİL');
  let armed = 0;
  b.addEventListener('click', () => {
    if (!armed) {
      setText(b, 'EMİN MİSİN?');
      armed = window.setTimeout(() => {
        armed = 0;
        setText(b, 'SİL');
      }, ARM_MS);
      return;
    }
    clearTimeout(armed);
    armed = 0;
    onDelete();
  });
  return b;
}

const keyChip = (text: string): HTMLElement => el('span', { class: 'key st-tus' }, text);

/** Kombo adımları: komut okları, tutulan aşağı, tuş harfi. */
function comboKeys(steps: readonly ComboInput[]): HTMLElement[] {
  return steps.map((st) => {
    const dir = st.motion ? motionText(st.motion) : st.dir === 2 ? '↓' : '';
    return keyChip(`${dir}${dir ? ' ' : ''}${KEY_OF[st.button] ?? '?'}`);
  });
}

function attackNote(a: AttackDef | undefined): string {
  if (!a) return 'Saldırısı yok';
  const parts = [a.projectile ? `Mermi · ${a.projectile.spawn}. karede çıkar` : `${a.startup}. karede vurur`];
  if (a.invuln) parts.push(`${a.invuln.from}–${a.invuln.to}. kare dokunulmaz`);
  if (a.move) parts.push('ileri kayar');
  if (a.guard === 'low') parts.push('alçak');
  return parts.join(' · ');
}

export function createCommands(id: string, ctx: StudioCtx): StudioScreen {
  const { stage, body } = studioStage('');
  stage.classList.add('st-komut');
  const title = stage.querySelector('.st-baslik') as HTMLElement;
  body.append(...characterHeader(id, ctx, 'komutlar'));
  let stopped = false;
  let session: Session | null = null;
  let off: (() => void) | null = null;
  const validator = createValidator();
  let verdicts: { pack: CharPack; list: Verdict[] } | null = null;
  const commit = (f: (p: CharPack) => CharPack): void => {
    const p = session?.current;
    if (p) session?.commit(f(p));
  };

  // ---------- sütunlar ----------
  const column = (cap: string, cls: string, testid: string): { root: HTMLElement; list: HTMLElement } => {
    const root = el('div', { class: `st-sutun ${cls}` });
    const list = el('div', { class: 'st-sutun__liste', 'data-testid': testid });
    root.append(el('h2', { class: 'st-baslik-kucuk st-sutun__baslik' }, cap), list);
    return { root, list };
  };
  const specialsCol = column('ÖZEL HAREKETLER · tuşlardan biri yeter', 'st-sutun--sol', 'ozeller');
  const targetsCol = column('İMZA KOMBOLAR · her adım temas edince bağlanır', 'st-sutun--orta', 'imzalar');
  specialsCol.root.append(soonButton('+ ÖZEL HAREKET'));
  targetsCol.root.append(soonButton('+ İMZA KOMBO'));
  const combosRoot = el('div', { class: 'st-sutun st-sutun--sag' });
  const comboPanel = el('section', { class: 'ds-panel st-kombo-listesi', 'aria-label': 'Kombo listesi' });
  const comboList = el('div', { class: 'st-sutun__liste', 'data-testid': 'kombolar' });
  const tryB = el('button', { class: 'ds-button ds-button--secondary st-tam-genis', type: 'button' });
  tryB.append(el('span', {}, "DENE'DE OYNA, KOMBO OLARAK KAYDET"));
  tryB.addEventListener('click', () => ctx.nav.dene(id));
  const tryRow = el('div', { class: 'st-kombo-dene' });
  tryRow.append(tryB);
  comboPanel.append(comboList, tryRow);
  combosRoot.append(
    el('h2', { class: 'st-baslik-kucuk st-sutun__baslik' }, 'KOMBO LİSTESİ · doğrulayıcı her değişiklikte sınar'),
    comboPanel,
  );
  const hints = el('div', { class: 'st-ipuclari st-ipuclari--komut' });
  hints.innerHTML =
    '<span><span class="key">Enter</span>Adı yaz</span><span><span class="key">Ctrl+Z</span>Geri al</span><span><span class="key">Esc</span>Geri</span>';
  body.append(specialsCol.root, targetsCol.root, combosRoot, hints);

  // ---------- kartlar (uzunluk değişince kurulur, değer değişince güncellenir) ----------
  type Card<T> = { root: HTMLElement; update(item: T, i: number, p: CharPack): void };

  function specialCard(i: number): Card<SpecialDef> {
    const root = el('section', { class: 'ds-panel st-komut-kart', 'data-testid': `ozel-${i}` });
    const dot = el('span', { class: 'st-nokta' });
    const name = nameInput('Özel hareket adı', (v) => commit((p) => renameSpecial(p, i, v)));
    const head = el('div', { class: 'st-komut-kart__bas' });
    head.append(dot, name.input);
    const prev = button('st-sayac__dug', '‹', 'Önceki komut');
    const next = button('st-sayac__dug', '›', 'Sonraki komut');
    const arrows = el('span', { class: 'st-komut-oklar', 'data-testid': 'komut' });
    const keys = el('span', { class: 'st-komut-tuslar' });
    const cmd = el('div', { class: 'st-komut-satir' });
    cmd.append(prev, arrows, next, el('span', { class: 'st-komut-arti' }, '+'), keys);
    const groups = el('div', { class: 'st-komut-grup' });
    const groupBs = (Object.keys(BUTTON_GROUPS) as ButtonGroup[]).map((g) => {
      const b = button('st-mini st-mini--kucuk', g);
      b.addEventListener('click', () => commit((p) => setSpecialButtons(p, i, g)));
      groups.append(b);
      return [g, b] as const;
    });
    cmd.append(groups);
    const note = el('span', { class: 'st-komut-not' });
    root.append(head, cmd, note);
    let preset: MotionPreset | null = null;
    const turn = (d: number): void => {
      const k = preset ? PRESET_ORDER.indexOf(preset) : d > 0 ? -1 : 0;
      const n = PRESET_ORDER[(k + d + PRESET_ORDER.length) % PRESET_ORDER.length] as MotionPreset;
      commit((p) => setSpecialMotion(p, i, n));
    };
    prev.addEventListener('click', () => turn(-1));
    next.addEventListener('click', () => turn(1));
    return {
      root,
      update(sp, _i, p) {
        root.setAttribute('aria-label', sp.name);
        name.set(sp.name);
        preset = motionPreset(sp.motion);
        setText(arrows, motionText(sp.motion));
        const g = groupOf(sp.buttons);
        setText(keys, g ? GROUP_KEYS[g] : '?');
        for (const [k, b] of groupBs) b.classList.toggle('is-on', k === g);
        const ready = moveList(p).find((m) => m.ref.kind === 'attack' && m.ref.index === sp.attack)?.status === 'hazir';
        dot.className = `st-nokta ${ready ? 'st-nokta--ok' : 'st-nokta--yt'}`;
        dot.title = ready ? 'çizimi hazır' : 'yer tutucu çizim';
        setText(note, attackNote(p.fighter.attacks[sp.attack]));
      },
    };
  }

  function targetCard(i: number): Card<TargetCombo> {
    const root = el('section', { class: 'ds-panel st-komut-kart', 'data-testid': `imza-${i}` });
    const name = nameInput('İmza kombo adı', (v) => commit((p) => renameTargetCombo(p, i, v)));
    const head = el('div', { class: 'st-komut-kart__bas' });
    head.append(
      el('span', { class: 'st-nokta st-nokta--ok' }),
      name.input,
      deleteButton(() => commit((p) => removeTargetCombo(p, i))),
    );
    const seq = el('div', { class: 'st-komut-satir' });
    const note = el('span', { class: 'st-komut-not' });
    root.append(head, seq, note);
    return {
      root,
      update(tc, _i, p) {
        root.setAttribute('aria-label', tc.name);
        name.set(tc.name);
        seq.replaceChildren(
          ...tc.seq.flatMap((s, k) =>
            k
              ? [el('span', { class: 'st-ok' }, '→'), keyChip(KEY_OF[s.button] ?? '?')]
              : [keyChip(KEY_OF[s.button] ?? '?')],
          ),
        );
        setText(note, tc.seq.map((s) => p.fighter.attacks[s.attack]?.name ?? '?').join(' → '));
      },
    };
  }

  function comboRow(i: number): Card<ComboSpec> {
    const root = el('div', { class: 'st-kombo', 'data-testid': `kombo-${i}` });
    const icon = el('span', { class: 'st-kombo__simge' });
    const name = nameInput('Kombo adı', (v) => commit((p) => renameCombo(p, i, v)));
    const hits = el('span', { class: 'st-kombo__vurus' });
    const head = el('div', { class: 'st-kombo__bas' });
    head.append(
      icon,
      name.input,
      hits,
      deleteButton(() => commit((p) => removeCombo(p, i))),
    );
    const seq = el('div', { class: 'st-komut-satir st-komut-satir--sik' });
    const verdict = el('span', { class: 'st-kombo__karar' });
    const advice = el('p', { class: 'st-kombo__oneri' });
    root.append(head, seq, verdict, advice);
    return {
      root,
      update(spec, k, p) {
        name.set(spec.name);
        setText(hits, `${spec.hits} vuruş`);
        seq.replaceChildren(...comboKeys(spec.steps));
        const v = verdicts?.pack === p ? verdicts.list[k] : undefined;
        setText(icon, v ? (v.ok ? '✓' : '✗') : '…');
        icon.className = `st-kombo__simge${v ? (v.ok ? ' st-iyi' : ' st-kotu') : ''}`;
        setText(verdict, v ? (v.ok ? 'gerçek kombo · 6 kaçış denemesi kapalı' : 'kaçılabilir') : 'sınanıyor…');
        verdict.className = `st-kombo__karar${v ? (v.ok ? ' st-iyi' : ' st-kotu') : ''}`;
        setText(advice, v && !v.ok ? v.advice : '');
        advice.hidden = !v || v.ok || !v.advice;
      },
    };
  }

  function sync<T>(
    host: HTMLElement,
    cards: Card<T>[],
    items: readonly T[],
    make: (i: number) => Card<T>,
    p: CharPack,
  ): void {
    if (cards.length !== items.length) {
      cards.length = 0;
      for (let i = 0; i < items.length; i++) cards.push(make(i));
      host.replaceChildren(...cards.map((c) => c.root));
    }
    items.forEach((item, i) => {
      cards[i]?.update(item, i, p);
    });
  }
  const specialCards: Card<SpecialDef>[] = [];
  const targetCards: Card<TargetCombo>[] = [];
  const comboCards: Card<ComboSpec>[] = [];

  function render(): void {
    const p = session?.current;
    if (!p) return;
    setText(title, p.name);
    sync(specialsCol.list, specialCards, p.fighter.specials, specialCard, p);
    sync(targetsCol.list, targetCards, p.fighter.targetCombos, targetCard, p);
    sync(comboList, comboCards, p.fighter.combos, comboRow, p);
    if (!p.fighter.combos.length)
      comboList.replaceChildren(el('p', { class: 'st-not' }, "Kombo yok: Dene'de oyna, kaydet."));
  }

  let checkTimer = 0;
  function changed(): void {
    render();
    clearTimeout(checkTimer);
    const p = session?.current;
    if (!p) return;
    checkTimer = window.setTimeout(() => {
      void validator.run(p).then((list) => {
        if (stopped || session?.current !== p) return;
        verdicts = { pack: p, list };
        render();
      });
    }, 300);
  }

  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) session?.redo();
      else session?.undo();
    } else if (e.key === 'Escape') ctx.nav.karakterler();
  };
  window.addEventListener('keydown', onKey);

  void (async () => {
    const s = await ctx.session(id);
    if (stopped) return;
    session = s;
    off = s.subscribe(changed);
    changed();
  })().catch((err: unknown) => {
    body.append(el('p', { class: 'st-kotu st-hata', role: 'alert' }, `Paket açılamadı: ${String(err)}`));
  });

  return {
    stage,
    stop() {
      stopped = true;
      off?.();
      clearTimeout(checkTimer);
      validator.stop();
      window.removeEventListener('keydown', onKey);
      void session?.flush();
    },
  };
}
