import { BODY_H, type CharPack } from '../karakter/paket';
import { el, setText } from '../ui/dom';
import { type MoveRef, moveList, ownAnim } from './model';
import type { Session } from './oturum';
import { button, characterHeader, type StudioCtx, type StudioScreen, stepper, studioStage } from './sahne';
import { applyMoves } from './video/ekle';
import type { Preview, ShotInfo, ShotRequest } from './video/ileti';
import { createVideoJob } from './video/is';

/**
 * Videodan ekle (tasarım 22): Canva videoları sürüklenir, çekimler bulunur, her çekim bir harekete verilir. Kareler
 * verildikçe arka planda işlenir; sağda işlenmeden önce ve sonra. Ekle deyince sayfalar tarayıcıya yazılır ve paket
 * tek adımda değişir (Ctrl+Z hepsini geri alır).
 */

type Item = {
  video: number;
  /** videonun kare sayısı (aralık sınırı) */
  count: number;
  fps: number;
  /** videoda ikinci, yarı saydam figür vardı ve silindi */
  ghost: boolean;
  shot: ShotInfo;
  from: number;
  to: number;
  ref: MoveRef | null;
  /** elle seçilen vuruş karesi; null: önerilen */
  active: number | null;
  flip: boolean;
  mask: boolean;
  preview: Preview | null;
  thumbUrl: string;
  beforeUrl: string;
  error: string;
  /** ayar değişti, yeniden işlenecek */
  dirty: boolean;
  card: { root: HTMLElement; move: HTMLButtonElement; name: HTMLElement; note: HTMLElement; title: HTMLElement };
};

const KIND_HINT = { dur: 'bekle', ileri: 'yuru_ileri', geri: 'yuru_geri' } as const;
const sameRef = (a: MoveRef | null, b: MoveRef | null): boolean => JSON.stringify(a) === JSON.stringify(b);
const sec = (frames: number, fps: number): string => `${(frames / fps).toFixed(1).replace('.', ',')} sn`;
const VIEW_W = 240;
const VIEW_H = 208;

export function createVideoScreen(id: string, ctx: StudioCtx, files: readonly File[] = []): StudioScreen {
  const { stage, body } = studioStage('');
  stage.classList.add('st-duzen', 'st-video');
  const title = stage.querySelector('.st-baslik') as HTMLElement;
  body.append(...characterHeader(id, ctx, 'video'));
  const job = createVideoJob();
  const items: Item[] = [];
  let session: Session | null = null;
  let stopped = false;
  let selected = -1;
  let outline = 2;
  /** yeni karakterin boyu (%); çizimi olan karakterde paketteki boy geçerli */
  let tall = 100;
  let opening = 0;
  let adding = false;
  let running: Item | null = null;
  let picker: { close(): void } | null = null;

  // ---------- bırakma alanı ----------
  const input = el('input', {
    type: 'file',
    accept: 'video/*',
    multiple: '',
    class: 'st-gizli',
    'aria-label': 'Video seç',
  });
  const drop = el('button', { class: 'st-birak', type: 'button', 'data-testid': 'birak' });
  drop.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const dropText = el('span', { class: 'st-birak__metin' });
  dropText.append(
    el('b', {}, 'Canva videolarını buraya sürükle'),
    el('span', {}, 'MP4 · yeşil fon · sabit kamera · 16:9 · birden çok video olur · tıklayınca dosya seçilir'),
  );
  drop.append(dropText);
  drop.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    addFiles([...(input.files ?? [])]);
    input.value = '';
  });
  const errors = el('div', { class: 'st-video-hatalar', role: 'alert' });
  body.append(input, drop, errors);

  // ---------- çekimler ----------
  const head = el('h2', { class: 'st-baslik-kucuk st-cekim-baslik' }, 'BULUNAN ÇEKİMLER');
  const row = el('div', { class: 'st-cekimler', 'data-testid': 'cekimler' });
  const empty = el('p', { class: 'st-not st-cekim-bos' }, 'Video ekleyince çekimler burada görünür.');
  row.append(empty);
  body.append(head, row);

  // ---------- işlem durumu ----------
  const foot = el('section', { class: 'st-islem', 'aria-label': 'İşlem durumu' });
  const footText = el('div', { class: 'st-islem__metin' });
  const status = el('span', { 'data-testid': 'islem', role: 'status' });
  const eta = el('span');
  footText.append(status, eta);
  const bar = el('div', { class: 'st-bar st-bar--kalin' });
  const fill = el('i');
  bar.append(fill);
  const footButtons = el('div', { class: 'st-islem__eylem' });
  const addB = el('button', { class: 'ds-button', type: 'button' });
  const addText = el('span', {}, 'HAREKETLERE EKLE');
  addB.append(addText);
  const cancelB = el('button', { class: 'ds-button ds-button--secondary', type: 'button' });
  cancelB.append(el('span', {}, 'VAZGEÇ'));
  const why = el('span', { class: 'st-not', 'data-testid': 'neden' });
  footButtons.append(addB, cancelB, why);
  foot.append(footText, bar, footButtons);
  body.append(foot);

  // ---------- sağ: işleme ayarları ----------
  const panel = el('section', { class: 'ds-panel st-video-panel', 'aria-label': 'İşleme ayarları' });
  const pTitle = el('h2', { class: 'ds-panel__title st-panel__baslik' }, 'İşleme');
  const before = el('img', { alt: 'İşlenmeden önce: yeşil fonlu kare' });
  const after = el('canvas', {
    class: 'chk',
    role: 'img',
    'aria-label': 'İşlendikten sonra: fonsuz, dış hatlı hareket',
  });
  const figure = (node: HTMLElement, label: string): HTMLElement => {
    const f = el('figure');
    f.append(node, el('figcaption', { class: 'st-baslik-kucuk' }, label));
    return f;
  };
  const pair = el('div', { class: 'st-once-sonra' });
  pair.append(figure(before, 'ÖNCE'), figure(after, 'SONRA'));
  const line = (label: string, value: HTMLElement): HTMLElement => {
    const r = el('div', { class: 'st-kv' });
    r.append(el('span', {}, label), value);
    return r;
  };
  const greenVal = el('b', {}, 'OTOMATİK');
  const shadowVal = el('b', { class: 'st-iyi' }, 'TEMİZLENDİ');
  const usedVal = el('b', { 'data-testid': 'kare-sayisi' });
  const flipB = button('st-mini st-mini--kucuk', '');
  const maskB = button('st-mini st-mini--kucuk', '');
  const edit = (change: (it: Item) => void): void => {
    const it = items[selected];
    if (!it || adding) return;
    change(it);
    touch(it);
  };
  const fromS = stepper('ilk', 'İlk kare', (v) =>
    edit((it) => {
      it.from = Math.max(0, Math.min(v - 1, it.to - 2));
    }),
  );
  const toS = stepper('son', 'Son kare', (v) =>
    edit((it) => {
      it.to = Math.min(it.count - 1, Math.max(v - 1, it.from + 2));
    }),
  );
  const hitS = stepper('vurus', 'Vuruş karesi', (v) =>
    edit((it) => {
      it.active = Math.max(it.from, Math.min(v - 1, it.to));
    }),
  );
  const lineS = stepper('hat', 'Dış hat (px)', (v) => {
    const n = Math.max(0, Math.min(v, 4));
    if (n === outline || adding) return render();
    outline = n;
    // karakterin bütün hareketleri aynı hatla çizilsin
    for (const it of items) if (it.ref) touch(it);
  });
  const tallS = stepper('boy', 'Karakterin boyu (%)', (v) => {
    const n = Math.max(60, Math.min(v, 115));
    if (n === tall || adding) return render();
    tall = n;
    for (const it of items) if (it.ref) touch(it);
  });
  flipB.addEventListener('click', () =>
    edit((it) => {
      // aynı videodaki karakter hep aynı yöne bakar
      const flip = !it.flip;
      for (const x of items)
        if (x.video === it.video && x.flip !== flip) {
          x.flip = flip;
          x.active = null;
          if (x !== it && x.ref) touch(x);
        }
    }),
  );
  maskB.addEventListener('click', () => {
    const it = items[selected];
    if (!it?.preview?.masked) return;
    it.mask = !it.mask;
    render();
  });
  const shadowRow = line('Yer gölgesi', shadowVal);
  const rows = el('div', { class: 'st-video-satirlar' });
  rows.append(
    line('Yeşil fon', greenVal),
    shadowRow,
    tallS.row,
    fromS.row,
    toS.row,
    hitS.row,
    line('Karakterin yönü', flipB),
    lineS.row,
    line('Kıspet maskesi', maskB),
    line('Kare sayısı', usedVal),
  );
  const pNote = el('p', { class: 'st-not st-video-not' });
  panel.append(pTitle, pair, rows, pNote);
  body.append(panel);

  const hints = el('div', { class: 'st-ipuclari st-ipuclari--duzen' });
  for (const [k, t] of [
    ['← →', 'Çekim'],
    ['Enter', 'Hareket seç'],
    ['Esc', 'Geri'],
  ]) {
    const h = el('span', { class: 'ipucu' });
    h.append(el('span', { class: 'key' }, k), el('span', {}, t));
    hints.append(h);
  }
  body.append(hints);

  // ---------- video açma ----------
  let progress: { text: string; done: number; total: number; since: number } | null = null;
  const report = (text: string) => {
    // süre ilk kareden ölçülür: işçide sıra beklemek kalan süreyi şişirmesin
    let since = 0;
    return (p: { done: number; total: number }): void => {
      since ||= performance.now();
      progress = { text, ...p, since };
      renderFoot();
    };
  };
  const fail = (text: string): void => {
    errors.append(el('p', {}, text));
    drop.classList.add('is-hatali');
  };

  function addFiles(list: readonly File[]): void {
    if (adding) return;
    errors.replaceChildren();
    drop.classList.remove('is-hatali');
    for (const f of list) void openFile(f);
  }

  async function openFile(f: File): Promise<void> {
    opening++;
    render();
    try {
      const v = await job.open(f, report(`${f.name} okunuyor`));
      if (stopped || !v) return;
      for (const s of v.shots) {
        const it: Item = {
          video: v.id,
          count: v.count,
          fps: v.fps,
          ghost: v.ghost,
          shot: s,
          from: s.from,
          to: s.to,
          ref: null,
          active: null,
          flip: false,
          mask: true,
          preview: null,
          thumbUrl: URL.createObjectURL(s.thumb),
          beforeUrl: '',
          error: '',
          dirty: false,
          card: makeCard(items.length + 1),
        };
        const n = items.push(it) - 1;
        const img = el('img', { src: it.thumbUrl, alt: '' });
        it.card.root.prepend(img);
        it.card.root.addEventListener('click', () => select(n));
        it.card.move.addEventListener('click', (e) => {
          e.stopPropagation();
          select(n);
          openPicker(it);
        });
        row.append(it.card.root);
        // duruş ve yürüyüş kendini belli eder: hareketi hazır gelir. Çizimi olan hareketin yerine kendiliğinden konmaz:
        // yalnız tekme eklemek isteyen, bekleme duruşunu fark etmeden değiştirmesin
        const pack = session?.current;
        if (s.kind !== 'hareket' && pack) {
          const ref: MoveRef = { kind: 'slot', slot: KIND_HINT[s.kind] };
          if (!ownAnim(pack, ref) && !items.some((x) => sameRef(x.ref, ref))) assign(it, ref);
        }
      }
      if (selected < 0 && items.length) select(0);
    } catch (err) {
      if (!stopped) fail(`${f.name}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      opening--;
      if (!stopped) {
        progress = null;
        render();
        void pump();
      }
    }
  }

  function makeCard(n: number): Item['card'] {
    const root = el('section', { class: 'ds-panel st-cekim', 'data-testid': `cekim-${n}` });
    const info = el('div', { class: 'st-cekim__bilgi' });
    const t = el('span');
    const move = button('st-mini st-cekim__hareket', '');
    const name = el('span');
    move.append(name, el('span', { 'aria-hidden': 'true' }, '▾'));
    const note = el('span', { class: 'st-cekim__not' });
    info.append(t, move, note);
    root.append(info);
    return { root, move, name, note, title: t };
  }

  // ---------- işleme ----------
  const requestOf = (it: Item): ShotRequest => ({
    video: it.video,
    from: it.from,
    to: it.to,
    ref: it.ref as MoveRef,
    active: it.active,
    outline,
    flip: it.flip,
    mask: it.mask,
    bodyH: bodyH(),
  });
  const bodyH = (): number =>
    session?.current.art?.bodyH ?? Math.round((BODY_H * (session?.current.art ? 100 : tall)) / 100);

  /** ayar değişti: önizleme eskidi, yeniden işlensin */
  function touch(it: Item): void {
    it.dirty = !!it.ref;
    it.error = '';
    if (running === it) job.stop();
    render();
    void pump();
  }

  function assign(it: Item, ref: MoveRef | null): void {
    // bir hareketin tek çekimi olur: önceki sahibinden alınır
    if (ref)
      for (const x of items)
        if (x !== it && sameRef(x.ref, ref)) {
          x.ref = null;
          x.dirty = false;
          clearPreview(x);
          if (running === x) job.stop();
        }
    if (sameRef(it.ref, ref)) return;
    it.ref = ref;
    clearPreview(it);
    touch(it);
  }

  function clearPreview(it: Item): void {
    for (const i of it.preview?.images ?? []) i.bitmap.close();
    it.preview = null;
  }

  /** Değişen çekimleri sırayla işler; seçili olan öne geçer. */
  async function pump(): Promise<void> {
    if (running || adding || stopped) return;
    const next = items[selected]?.dirty ? items[selected] : items.find((x) => x.dirty);
    const pack = session?.current;
    if (!next || !pack) {
      if (!opening) progress = null;
      render();
      return;
    }
    running = next;
    next.dirty = false;
    try {
      const p = await job.process(pack, requestOf(next), report('Ekran kartında işleniyor'));
      if (stopped) return;
      if (p && next.ref) {
        clearPreview(next);
        next.preview = p;
        if (next.beforeUrl) URL.revokeObjectURL(next.beforeUrl);
        next.beforeUrl = URL.createObjectURL(p.before);
      } else if (p) for (const i of p.images) i.bitmap.close();
      // yarıda kesildi ve ayar yeniden değişmediyse: bir daha dene
      else if (next.ref && !next.dirty) next.dirty = true;
    } catch (err) {
      if (!stopped) next.error = err instanceof Error ? err.message : String(err);
    } finally {
      running = null;
      if (!stopped) {
        render();
        void pump();
      }
    }
  }

  // ---------- ekleme ----------
  const chosen = (): Item[] => items.filter((x) => x.ref);
  /** Ekleme neden yapılamıyor; '' ise yapılabilir. */
  function blocker(): string {
    const list = chosen();
    if (!list.length) return items.length ? 'Önce en az bir çekime hareket ver.' : '';
    const pack = session?.current;
    if (pack && !pack.art && !list.some((x) => x.ref?.kind === 'slot' && x.ref.slot === 'bekle'))
      return 'Yeni karakterin önce Bekle hareketi olmalı.';
    if (list.some((x) => x.error)) return 'Kırmızı çekimi düzelt ya da boş bırak.';
    if (opening || running || list.some((x) => !x.preview || x.dirty)) return 'İşlenmesi bitince eklenir.';
    return '';
  }

  async function addAll(): Promise<void> {
    const s = session;
    const list = chosen();
    if (!s || adding || blocker()) return;
    adding = true;
    render();
    try {
      const pack = s.current;
      const built = await job.build(pack, list.map(requestOf), report('Sayfalar hazırlanıyor'));
      if (stopped || !built) return;
      const next = applyMoves(pack, built.moves, bodyH());
      // önce sayfalar kalıcı yazılır, sonra paket: yarıda kalırsa taslak eski hâliyle açılır
      void navigator.storage?.persist?.().catch(() => false);
      await s.addPages(built.files);
      if (stopped) return;
      if (s.current !== pack) throw new Error('Karakter bu sırada değişti; yeniden ekle.');
      s.commit(next);
      await s.flush();
      if (!stopped) ctx.nav.duzenle(id, list[0]?.ref ?? undefined);
    } catch (err) {
      if (!stopped) fail(`Eklenemedi: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      adding = false;
      if (!stopped) {
        progress = null;
        render();
      }
    }
  }
  addB.addEventListener('click', () => void addAll());
  cancelB.addEventListener('click', () => ctx.nav.duzenle(id));

  // ---------- hareket seçme ----------
  function openPicker(it: Item): void {
    const pack = session?.current;
    if (!pack || adding) return;
    picker?.close();
    const box = el('div', {
      class: 'ds-panel st-secici',
      role: 'dialog',
      'aria-label': 'Hareket seç',
      'data-testid': 'secici',
    });
    const list = el('div', { class: 'st-secici__liste' });
    const all: HTMLButtonElement[] = [];
    const add = (host: HTMLElement, label: string, ref: MoveRef | null, ready: boolean): void => {
      const b = el('button', { class: `st-hareket${sameRef(ref, it.ref) ? ' is-on' : ''}`, type: 'button' });
      b.append(
        el('span', { class: `st-nokta st-nokta--${ready ? 'ok' : 'yt'}`, 'aria-hidden': 'true' }),
        el('span', {}, label),
      );
      b.addEventListener('click', () => {
        close();
        assign(it, ref);
      });
      all.push(b);
      host.append(b);
    };
    let group: HTMLElement | null = null;
    let name = '';
    for (const m of moveList(pack)) {
      if (m.group !== name || !group) {
        name = m.group;
        group = el('div', { class: 'st-secici__grup' });
        group.append(el('h3', { class: 'st-baslik-kucuk' }, name));
        list.append(group);
      }
      add(group, m.label, m.ref, m.status === 'hazir');
    }
    const top = el('div', { class: 'st-secici__bas' });
    top.append(
      el('h2', { class: 'ds-panel__title' }, 'Bu çekim hangi hareket?'),
      el('span', { class: 'st-not' }, 'Yeşil: çizimi var, yerine koyar · Sarı: boş, doldurur'),
    );
    const none = el('div', { class: 'st-secici__alt' });
    add(none, 'BOŞ BIRAK', null, false);
    box.append(top, list, none);
    const key = (e: KeyboardEvent): void => {
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowDown') all[Math.min(all.length - 1, at + 1)]?.focus();
      else if (e.key === 'ArrowUp') all[Math.max(0, at - 1)]?.focus();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    box.addEventListener('keydown', key);
    const outside = (e: MouseEvent): void => {
      if (!box.contains(e.target as Node)) close();
    };
    function close(): void {
      box.remove();
      window.removeEventListener('mousedown', outside);
      picker = null;
      it.card.move.focus();
    }
    picker = { close };
    body.append(box);
    window.addEventListener('mousedown', outside);
    (all.find((b) => b.classList.contains('is-on')) ?? all[0])?.focus();
  }

  // ---------- görünüm ----------
  function select(n: number): void {
    selected = n;
    items[n]?.card.root.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    clock = 0;
    render();
    void pump();
  }

  function moveName(p: CharPack | undefined, ref: MoveRef | null): string {
    return (p && ref && moveList(p).find((m) => sameRef(m.ref, ref))?.label) || 'Seç…';
  }

  function renderCards(p: CharPack | undefined): void {
    empty.hidden = items.length > 0;
    setText(
      head,
      items.length ? `BULUNAN ÇEKİMLER · ${items.length} · her çekimi bir harekete ver` : 'BULUNAN ÇEKİMLER',
    );
    items.forEach((it, n) => {
      const c = it.card;
      c.root.classList.toggle('is-on', n === selected);
      setText(c.title, `Çekim ${n + 1} · ${sec(it.to - it.from + 1, it.fps)}`);
      c.root.setAttribute('aria-label', c.title.textContent ?? '');
      setText(c.name, moveName(p, it.ref));
      c.move.setAttribute('aria-label', `Çekim ${n + 1} hareketi: ${moveName(p, it.ref)}`);
      const replaces = p && it.ref && ownAnim(p, it.ref);
      const [text, cls] = it.error
        ? ['AYIKLANAMADI', 'st-kotu']
        : !it.ref
          ? ['ATANMADI', '']
          : it === running || it.dirty
            ? ['İŞLENİYOR…', '']
            : replaces
              ? ['YERİNE KOYAR', 'st-uyari']
              : ['YENİ ÇİZİM', 'st-iyi'];
      setText(c.note, text);
      c.note.className = `st-cekim__not ${cls}`;
    });
  }

  function renderFoot(): void {
    const n = chosen().length;
    const reason = blocker();
    setText(addText, n ? `HAREKETLERE EKLE (${n})` : 'HAREKETLERE EKLE');
    addB.disabled = adding || !n || !!reason;
    cancelB.disabled = adding;
    setText(why, adding ? '' : reason);
    bar.hidden = !progress;
    if (!progress) {
      setText(status, n && !reason ? 'Hazır: karelere bak, sonra ekle.' : '');
      setText(eta, '');
      return;
    }
    const { text, done, total, since } = progress;
    setText(status, `${text} · ${done} / ${total} kare`);
    fill.style.width = `${(done / Math.max(total, 1)) * 100}%`;
    const left = done > 3 ? ((performance.now() - since) / done) * (total - done) : 0;
    setText(eta, left > 1500 ? `${Math.ceil(left / 1000)} sn kaldı` : '');
  }

  function renderPanel(): void {
    const it = items[selected];
    panel.classList.toggle('is-bos', !it);
    setText(pTitle, it ? `İşleme · Çekim ${selected + 1}` : 'İşleme');
    rows.hidden = !it;
    pair.hidden = !it;
    if (!it) {
      setText(pNote, 'Bir çekim seçince işlenmeden önceki ve sonraki hâli burada görünür.');
      return;
    }
    const src = it.beforeUrl || it.thumbUrl;
    if (before.getAttribute('src') !== src) before.src = src;
    setText(greenVal, it.ghost ? 'OTOMATİK · 2. FİGÜR SİLİNDİ' : 'OTOMATİK');
    fromS.set(it.from + 1);
    toS.set(it.to + 1);
    const attack = it.ref?.kind === 'attack';
    hitS.row.hidden = !attack;
    hitS.set((it.active ?? it.preview?.hit ?? hitOf(it)) + 1);
    hitS.row.classList.toggle('is-onerilen', it.active === null);
    lineS.set(outline);
    // boy yalnız ilk eklemede seçilir: sonrakiler aynı boya gelir
    const fresh = !!session && !session.current.art;
    tallS.row.hidden = !fresh;
    shadowRow.hidden = fresh;
    tallS.set(tall);
    setText(flipB, it.flip ? 'SOLA BAKIYOR · ÇEVRİLDİ' : 'SAĞA BAKIYOR');
    flipB.classList.toggle('is-on', it.flip);
    const p = it.preview;
    maskB.disabled = !p?.masked;
    setText(maskB, !p ? '—' : !p.masked ? 'BULUNAMADI' : it.mask ? 'VAR' : 'KAPALI');
    maskB.classList.toggle('is-on', !!p?.masked && it.mask);
    setText(usedVal, p ? `${p.taken} → ${p.used}` : '—');
    setText(
      pNote,
      it.error
        ? it.error
        : !it.ref
          ? 'Hareket seçince kareler işlenir.'
          : p?.touching
            ? `${p.touching} karede figür kadrajın kenarına değiyor: el ya da ayak kesik olabilir.`
            : '',
    );
    pNote.className = `st-not st-video-not${it.error ? ' st-kotu' : p?.touching ? ' st-uyari' : ''}`;
  }
  const hitOf = (it: Item): number => Math.max(it.from, Math.min(it.shot.active, it.to));

  function render(): void {
    if (stopped) return;
    renderCards(session?.current);
    renderPanel();
    renderFoot();
  }

  // ---------- SONRA: hareket oyundaki hızıyla oynar ----------
  let clock = 0;
  let last = 0;
  let raf = 0;
  const pen = after.getContext('2d');
  let scale = 1;
  function sizeCanvas(): void {
    const k = scale * (window.devicePixelRatio || 1);
    after.width = Math.max(1, Math.round(VIEW_W * k));
    after.height = Math.max(1, Math.round(VIEW_H * k));
  }
  function play(now: number): void {
    if (stopped) return;
    raf = requestAnimationFrame(play);
    clock += last ? (now - last) / (1000 / 60) : 0;
    last = now;
    if (!pen) return;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, after.width, after.height);
    const p = items[selected]?.preview;
    if (!p) return;
    const total = p.steps.reduce((s, x) => s + x.t, 0);
    // döngüsüz hareketin sonunda yarım saniye durulur, sonra baştan
    let t = clock % (p.loop === null ? total + 30 : total);
    let step = p.steps[p.steps.length - 1];
    for (const s of p.steps) {
      if (t < s.t) {
        step = s;
        break;
      }
      t -= s.t;
    }
    const img = step && p.images[step.f];
    if (!step || !img) return;
    // bütün adımların sığdığı kutu
    const left = Math.min(...p.steps.map((s) => s.dx));
    const right = Math.max(...p.steps.map((s) => s.dx + (p.images[s.f]?.bitmap.width ?? 0)));
    const top = Math.min(...p.steps.map((s) => s.dy));
    const k = Math.min(after.width / (right - left + 20), after.height / (20 - top));
    pen.setTransform(k, 0, 0, k, (after.width - (left + right) * k) / 2, after.height - 10 * k);
    pen.drawImage(img.bitmap, step.dx, step.dy);
  }
  sizeCanvas();
  raf = requestAnimationFrame(play);

  // ---------- sürükle bırak, klavye ----------
  const isFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const onOver = (e: DragEvent): void => {
    if (!isFiles(e)) return;
    e.preventDefault();
    drop.classList.add('is-uzerinde');
  };
  const onLeave = (e: DragEvent): void => {
    if (!e.relatedTarget) drop.classList.remove('is-uzerinde');
  };
  const onDrop = (e: DragEvent): void => {
    if (!isFiles(e)) return;
    // tarayıcı videoyu sayfanın yerine açmasın
    e.preventDefault();
    drop.classList.remove('is-uzerinde');
    addFiles([...(e.dataTransfer?.files ?? [])]);
  };
  window.addEventListener('dragover', onOver);
  window.addEventListener('dragleave', onLeave);
  window.addEventListener('drop', onDrop);
  const onKey = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement | null;
    if (picker || t?.tagName === 'INPUT') return;
    const current = items[selected];
    if (e.key === 'ArrowLeft' && selected > 0) select(selected - 1);
    else if (e.key === 'ArrowRight' && selected < items.length - 1) select(selected + 1);
    else if (e.key === 'Enter' && current && (t === document.body || !t)) openPicker(current);
    else if (e.key === 'Escape') {
      if (!adding) ctx.nav.duzenle(id);
    } else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  (window as unknown as { __studyoVideo?: () => unknown }).__studyoVideo = () => ({
    cekim: items.length,
    acilan: opening,
    islenen: running ? items.indexOf(running) + 1 : 0,
    hazir: items.filter((x) => x.preview && !x.dirty).length,
    adimlar: items[selected]?.preview?.steps.length ?? 0,
  });

  void ctx.session(id).then(
    (s) => {
      if (stopped) return;
      session = s;
      setText(title, s.current.name);
      render();
      addFiles(files);
      void pump();
    },
    (err: unknown) => {
      if (!stopped) fail(`Paket açılamadı: ${String(err)}`);
    },
  );
  render();

  return {
    stage,
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      job.close();
      for (const it of items) {
        clearPreview(it);
        URL.revokeObjectURL(it.thumbUrl);
        if (it.beforeUrl) URL.revokeObjectURL(it.beforeUrl);
      }
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('keydown', onKey);
      delete (window as unknown as { __studyoVideo?: unknown }).__studyoVideo;
    },
    resize(k) {
      scale = k;
      sizeCanvas();
    },
  };
}
