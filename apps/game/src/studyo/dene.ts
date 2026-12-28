import { DOWN, HK, HP, LK, LP } from '@dovus/engine';
import { type ComboSpec, type FightState, registerFighter, ST } from '@dovus/fight';
import type { SpriteRenderer } from '@dovus/render';
import { createFightScreen, type FightScreen, type Tempo } from '../dovus/screen';
import { type ArtCache, type CharArt, createArtCache } from '../karakter/yukle';
import { el, setText } from '../ui/dom';
import { comboFromAttacks, createRecorder } from './kayit';
import { addCombo, advantageOf, motionText, setAttack, type TimingPatch } from './model';
import type { Session } from './oturum';
import { button, type StudioCtx, type StudioScreen, stepper } from './sahne';

/**
 * Dene (tasarım 21): taslak karakter gerçek dövüş ekranında (Antrenman), karşısında kendisi. Yapılan son saldırının
 * kare verisi panelde değiştirilir ve bir sonraki oyun adımında geçerlidir; yapılan kombo kaydedilip listeye eklenir.
 * Değişiklikler oturuma yazılır: düzenleyicide görünür, Ctrl+Z ile geri alınır.
 */

const FIELDS: readonly (readonly [keyof TimingPatch, string, string])[] = [
  ['startup', 'Başlangıç', 'başlangıcı'],
  ['active', 'Vuruş', 'vuruş süresi'],
  ['recovery', 'Toparlanma', 'toparlanması'],
  ['hitstun', 'Sersemletme', 'sersemletmesi'],
];
const SPEEDS: readonly (readonly [string, number])[] = [
  ['1×', 1],
  ['½', 0.5],
  ['¼', 0.25],
];
const KEY_OF: Readonly<Record<number, string>> = { [LP]: 'U', [HP]: 'I', [LK]: 'J', [HK]: 'K' };
const TOAST_MS = 2500;

/** Çizimler bir kez yüklenir (aynı çizicide Dene her açıldığında dokular yeniden gönderilmez). */
const arts = new WeakMap<SpriteRenderer, Map<string, ArtCache>>();
function artsFor(r: SpriteRenderer, s: Session): ArtCache {
  let byId = arts.get(r);
  if (!byId) {
    byId = new Map();
    arts.set(r, byId);
  }
  let a = byId.get(s.id);
  if (!a) {
    a = createArtCache(r, s.pageUrl);
    byId.set(s.id, a);
  }
  return a;
}

/** Kombo girdisinin yazılışı: komut okları, tutulan yön, tuş harfi (klavye düzeni). */
function keysOf(spec: ComboSpec): string[] {
  return spec.steps.map((st) => {
    const dirs = st.motion ? motionText(st.motion) : '';
    const held = st.dir === DOWN ? '↓' : '';
    return `${dirs || held}${dirs || held ? ' ' : ''}${KEY_OF[st.button] ?? '?'}`;
  });
}

const attacking = (state: number): boolean => state === ST.ATTACK || state === ST.AIR_ATTACK;
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function createDene(id: string, ctx: StudioCtx, back: () => void): StudioScreen {
  const display = ctx.display();
  const stage = el('div', { class: 'sahne st-dene-sahne' });
  const loading = el('p', { class: 'st-not st-not--buyuk st-dene-yukleniyor' }, 'Dövüş hazırlanıyor…');
  stage.append(loading);
  let stopped = false;
  let fight: FightScreen | null = null;
  let session: Session | null = null;
  let cache: ArtCache | null = null;
  const offs: (() => void)[] = [];
  const tempo: Tempo = { scale: 1, frozen: false, advance: 0, boxes: true };
  const recorder = createRecorder();
  /** P1'in en son başlattığı saldırı (panelde gösterilen) */
  let move = -1;
  let frameNo = 0;
  let lastP1 = { state: -1, attack: -1, frame: 0 };
  let comboShown: unknown;
  let added: unknown = null;

  // ---------- panel ----------
  const overlay = el('div', { class: 'st-dene' });
  const toast = el('div', {
    class: 'ds-toast ds-toast--success st-dene-bildirim',
    role: 'status',
    'data-testid': 'dene-bildirim',
  });
  const toastText = el('span');
  toast.append(el('span', { class: 'ds-toast__dot' }), toastText);
  toast.hidden = true;
  let toastTimer = 0;
  const say = (text: string): void => {
    setText(toastText, text);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, TOAST_MS);
  };

  const panel = el('section', {
    class: 'ds-panel st-dene-panel',
    'aria-label': 'Stüdyo deneme paneli',
    'data-testid': 'dene-panel',
  });
  const moveCap = el('h2', { class: 'st-baslik-kucuk' });
  moveCap.append('SON HAREKET · ');
  const moveName = el('span', { 'data-testid': 'dene-son' });
  moveCap.append(moveName);
  const moveNote = el('p', { class: 'st-not' }, 'Bir saldırı yap: kare verisi burada açılır.');
  const moveRows = el('div');
  const steppers = new Map<keyof TimingPatch, ReturnType<typeof stepper>>();
  for (const [key, label, word] of FIELDS) {
    const s = stepper(key, label, (v) => {
      const p = session?.current;
      const atk = p?.fighter.attacks[move];
      if (!p || !session || !atk) return;
      const q = setAttack(p, move, { [key]: v });
      if (session.commit(q))
        say(`Anında uygulandı: ${atk.name} ${word} ${atk[key]} → ${q.fighter.attacks[move]?.[key]}`);
    });
    steppers.set(key, s);
    moveRows.append(s.row);
  }
  const advHit = el('b');
  const advBlock = el('b');
  const advRow = (label: string, v: HTMLElement): HTMLElement => {
    const r = el('div', { class: 'st-kv' });
    r.append(el('span', {}, label), v);
    return r;
  };
  moveRows.append(advRow('Vuruşta', advHit), advRow('Blokta', advBlock));

  const viewCap = el('h2', { class: 'st-baslik-kucuk' }, 'GÖRÜNÜM');
  const viewRow = el('div', { class: 'st-dene-dugmeler' });
  const noFocus = (b: HTMLButtonElement): HTMLButtonElement => {
    // tıklanan düğme odak almasın: Boşluk/Enter dövüşte düğmeye basmasın
    b.addEventListener('mousedown', (e) => e.preventDefault());
    return b;
  };
  const boxesB = noFocus(button('st-mini st-mini--kucuk is-on', 'KUTULAR'));
  boxesB.addEventListener('click', () => {
    tempo.boxes = !tempo.boxes;
    boxesB.classList.toggle('is-on', tempo.boxes);
  });
  const speedBs = SPEEDS.map(([label, v]) => {
    const b = noFocus(button(`st-mini st-mini--kucuk${v === 1 ? ' is-on' : ''}`, label));
    b.addEventListener('click', () => setSpeed(v));
    return b;
  });
  const stepB = noFocus(button('st-mini st-mini--kucuk', 'KARE KARE'));
  stepB.addEventListener('click', () => setSpeed(0));
  viewRow.append(boxesB, ...speedBs, stepB);
  const stepHint = el('p', { class: 'st-not st-dene-ipucu' });
  stepHint.innerHTML = '<span class="key">P</span> bir kare ilerlet';
  stepHint.hidden = true;
  function setSpeed(v: number): void {
    tempo.frozen = v === 0;
    tempo.advance = 0;
    if (v) tempo.scale = v;
    SPEEDS.forEach(([, s], i) => {
      speedBs[i]?.classList.toggle('is-on', !tempo.frozen && s === tempo.scale);
    });
    stepB.classList.toggle('is-on', tempo.frozen);
    stepHint.hidden = !tempo.frozen;
  }

  const comboCap = el('h2', { class: 'st-baslik-kucuk' }, 'SON KOMBO');
  const comboBox = el('div', { class: 'st-dene-kombo', 'data-testid': 'dene-kombo' });
  const addB = noFocus(el('button', { class: 'ds-button ds-button--secondary st-dene-genis', type: 'button' }));
  addB.append(el('span', {}, 'KOMBO OLARAK EKLE'));
  addB.disabled = true;
  const backB = noFocus(el('button', { class: 'ds-button st-dene-genis', type: 'button' }));
  backB.append(el('span', {}, "STÜDYO'YA DÖN"));
  backB.addEventListener('click', () => back());
  const actions = el('div', { class: 'st-dene-eylem' });
  actions.append(addB, backB);
  panel.append(
    el('span', { class: 'ds-ribbon st-dene-serit' }, 'STÜDYO · DENE'),
    moveCap,
    moveNote,
    moveRows,
    viewCap,
    viewRow,
    stepHint,
    comboCap,
    comboBox,
    actions,
  );
  overlay.append(toast, panel);

  function renderMove(): void {
    const atk = session?.current.fighter.attacks[move];
    moveNote.hidden = !!atk;
    moveRows.hidden = !atk;
    setText(moveName, atk ? atk.name : '—');
    if (!atk) return;
    for (const [key] of FIELDS) steppers.get(key)?.set(atk[key]);
    const adv = advantageOf(atk);
    setText(advHit, signed(adv.hit));
    setText(advBlock, signed(adv.block));
    advHit.className = adv.hit >= 0 ? 'st-iyi' : 'st-kotu';
    advBlock.className = adv.block >= 0 ? 'st-iyi' : 'st-kotu';
  }

  /** son kombonun ComboSpec'i (kaydedilebiliyorsa) */
  let lastSpec: ComboSpec | null = null;
  function renderCombo(): void {
    const c = recorder.inCombo ? 'sürüyor' : recorder.current;
    if (c === comboShown) return;
    comboShown = c;
    const p = session?.current;
    lastSpec = null;
    if (recorder.inCombo) comboBox.replaceChildren(el('span', { class: 'st-not' }, 'Kombo sürüyor…'));
    else if (!recorder.current || !p) comboBox.replaceChildren(el('span', { class: 'st-not' }, 'Henüz kombo yok.'));
    else {
      const rec = recorder.current;
      const name = `Yeni kombo ${p.fighter.combos.length + 1}`;
      lastSpec = comboFromAttacks(p.fighter, rec.attacks, rec.hits, rec.range, name);
      const head = el('b', { class: 'st-dene-vurus' }, `${rec.hits} vuruş`);
      if (!lastSpec)
        comboBox.replaceChildren(head, el('span', { class: 'st-kotu' }, 'Havada saldırı var: kaydedilemez.'));
      else comboBox.replaceChildren(head, ...keysOf(lastSpec).map((k) => el('span', { class: 'key st-dene-tus' }, k)));
    }
    addB.disabled = !lastSpec || added === recorder.current;
  }
  addB.addEventListener('click', () => {
    const p = session?.current;
    if (!p || !session || !lastSpec) return;
    const spec = lastSpec;
    if (session.commit(addCombo(p, spec))) {
      added = recorder.current;
      addB.disabled = true;
      say(`Kombo eklendi: ${spec.name} (${spec.hits} vuruş)`);
    }
  });

  // ---------- oyun adımı ----------
  function onStep(s: FightState): void {
    frameNo = s.frame;
    recorder.step(s);
    const a = s.fighters[0];
    const fresh =
      attacking(a.state) && (!attacking(lastP1.state) || a.attack !== lastP1.attack || a.stateFrame < lastP1.frame);
    lastP1 = { state: a.state, attack: a.attack, frame: a.stateFrame };
    if (fresh && a.attack !== move) {
      move = a.attack;
      renderMove();
    }
    renderCombo();
  }

  function show(a: CharArt): void {
    fight?.setArt(0, a);
    fight?.setArt(1, a);
  }

  /** paket değişti (burada, düzenleyicide ya da geri almada): kadro ve çizim bir sonraki adımda yenisini kullanır */
  function apply(): void {
    const p = session?.current;
    if (!p) return;
    registerFighter(p.fighter);
    const drawn = p.art ? cache?.peek(p) : null;
    if (drawn) show(drawn);
    else if (p.art)
      void cache?.get(p).then(
        (a) => {
          // beklerken paket yine değiştiyse sonraki çağrı çizer
          if (!stopped && session?.current === p) show(a);
        },
        (err: unknown) => say(`Çizim yüklenemedi: ${String(err)}`),
      );
    renderMove();
    comboShown = undefined;
    renderCombo();
  }

  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (e.code === 'KeyP' && tempo.frozen) {
      tempo.advance++;
      return;
    }
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
      e.preventDefault();
      const redo = k === 'y' || e.shiftKey;
      if (redo ? session?.redo() : session?.undo()) say(redo ? 'Yinelendi' : 'Geri alındı');
    }
  };
  window.addEventListener('keydown', onKey);

  (window as unknown as { __studyoDene?: () => unknown }).__studyoDene = () => ({
    son: moveName.textContent === '—' ? '' : moveName.textContent,
    kare: frameNo,
    hiz: tempo.frozen ? 'kare' : (SPEEDS.find(([, v]) => v === tempo.scale)?.[0] ?? ''),
    kombo: recorder.current ? `${recorder.current.hits} vuruş` : null,
  });

  void (async () => {
    const s = await ctx.session(id);
    if (stopped) return;
    session = s;
    const i = registerFighter(s.current.fighter);
    fight = createFightScreen({ canvas: display.renderer.canvas, ui: stage, display, go: () => back() }, 'antrenman', {
      chars: [i, i],
      arts: [null, null],
      tempo,
      onStep,
      overlay,
      exitLabel: "STÜDYO'YA DÖN",
      seat: 'klavye',
      onExit: back,
    });
    loading.remove();
    offs.push(s.subscribe(apply));
    renderMove();
    renderCombo();
    cache = artsFor(display.renderer, s);
    if (s.current.art) await cache.get(s.current);
    if (!stopped) apply();
  })().catch((err: unknown) => {
    setText(loading, `Dövüş açılamadı: ${String(err)}`);
    loading.classList.add('st-kotu');
  });

  return {
    stage,
    display,
    stop() {
      stopped = true;
      fight?.stop();
      for (const off of offs) off();
      clearTimeout(toastTimer);
      window.removeEventListener('keydown', onKey);
      delete (window as unknown as { __studyoDene?: unknown }).__studyoDene;
    },
  };
}
