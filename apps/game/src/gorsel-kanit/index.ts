/**
 * Görsel kanıt (deneme sayfası, /gorsel-kanit).
 * Dövüşçü: Canva pehlivan görselinden üretilen hareket videolarından kesilmiş HD kareler.
 * Sahne: Emir'in Canva Kapadokya arenası, HD piksel art, paralaks ve canlandırmalı.
 * Tuval 1920×1080; dövüş kuralları burada basitleştirilmiştir (asıl motor ayrı).
 */
import { type Anim, COLORS, type FighterSet, loadFighter } from './assets';
import { burst, drawEffect, type Effect, stepEffects } from './effects';
import { loadStage } from './stage';

const SW = 1920;
const SH = 1080;
const SIZES = ['kucuk', 'orta', 'buyuk'] as const;
type Size = (typeof SIZES)[number];
const SIZE_LABEL: Record<Size, string> = {
  kucuk: 'Boy 1: KÜÇÜK (ekranın ~%36sı)',
  orta: 'Boy 2: ORTA (ekranın ~%40ı)',
  buyuk: 'Boy 3: BÜYÜK (ekranın ~%44ü) — seçtiğin',
};
const SIZE_K: Record<Size, number> = { kucuk: 0.82, orta: 0.91, buyuk: 1 };
/** Oyun hızı: dövüş bu kadar kat hızlı akar (sahne canlandırmaları gerçek zamanda kalır). H ile değişir. */
const SPEEDS = [1, 1.3, 1.6, 2] as const;
const COLOR_LABEL: Record<string, string> = {
  siyah: 'siyah kıspet',
  kizil: 'kızıl kıspet',
  lacivert: 'lacivert kıspet',
};

type Attack = { anim: string; heavy: boolean; special?: boolean; react: string };
const ATTACKS: Record<string, Attack> = {
  KeyU: { anim: 'hafif_yumruk', heavy: false, react: 'darbe_hafif' },
  KeyI: { anim: 'agir_yumruk', heavy: true, react: 'darbe' },
  KeyK: { anim: 'agir_tekme', heavy: true, react: 'darbe' },
  KeyL: { anim: 'ozel', heavy: true, special: true, react: 'darbe_govde' },
};
const WALKS = new Set(['yuru_ileri', 'yuru_geri']);
/** kalça kayması dünyaya aktarılan hareketler (ayak kaymaz) */
const ROOT = new Set(['yuru_ileri', 'yuru_geri', 'atil']);
const HURT = new Set(['darbe', 'darbe_hafif', 'darbe_govde']);
const WARM = ['#fffdf2', '#ffd75a', '#ff8a2a'];
const BLUE = ['#ffffff', '#bfe8ff', '#5aa8ff'];

type F = {
  x: number;
  dir: 1 | -1;
  anim: string;
  step: number;
  tick: number;
  color: string;
  attack?: Attack;
  hitDone?: boolean;
  push: number;
};

function must<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`Eksik veri: ${what}`);
  return v;
}

/** Tuvali pencereye sığdır; yazı katmanı da tuvalin tam üstünde dursun. */
function fit(canvas: HTMLCanvasElement, overlay: HTMLElement): void {
  const s = Math.min(window.innerWidth / SW, window.innerHeight / SH);
  const box = {
    width: `${Math.floor(SW * s)}px`,
    height: `${Math.floor(SH * s)}px`,
    left: `${Math.floor((window.innerWidth - SW * s) / 2)}px`,
    top: `${Math.floor((window.innerHeight - SH * s) / 2)}px`,
  };
  Object.assign(canvas.style, box, { position: 'fixed', imageRendering: 'auto' });
  Object.assign(overlay.style, box, { fontSize: `${Math.max(10, Math.round(22 * s))}px` });
}

export async function startShowcase(canvas: HTMLCanvasElement, _ui: HTMLElement): Promise<void> {
  document.body.dataset.ekran = 'gorsel-kanit';
  canvas.width = SW;
  canvas.height = SH;
  const overlay = document.createElement('div');
  overlay.className = 'kanit-katman';
  overlay.innerHTML = `<div class="kanit-bilgi" data-kanit-bilgi></div>
    <div class="kanit-yardim">← → yürü · →→ atıl · U hafif yumruk · I ağır yumruk · K ağır tekme · L özel hareket · 1 2 3 boy · H oyun hızı · P renk · G çizim (HD / piksel)</div>`;
  document.body.appendChild(overlay);
  fit(canvas, overlay);
  window.addEventListener('resize', () => fit(canvas, overlay));
  const info = overlay.querySelector<HTMLElement>('[data-kanit-bilgi]');

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D bağlam yok');
  const g: CanvasRenderingContext2D = ctx;

  const [stage, fs] = await Promise.all([loadStage(), loadFighter(['kizil'])]);
  const fighters: FighterSet = fs;
  const meta = fighters.meta;
  const floorY = stage.meta.floorY;
  const stageW = stage.meta.stageW;
  const colors = Object.keys(COLORS);

  let size: Size = 'buyuk';
  let pixelMode = false;
  const k = () => SIZE_K[size];
  const p1: F = { x: stageW / 2 - 330, dir: 1, anim: 'bekle', step: 0, tick: 0, color: 'siyah', push: 0 };
  const p2: F = { x: stageW / 2 + 330, dir: -1, anim: 'bekle', step: 23, tick: 0, color: 'kizil', push: 0 };
  const effects: Effect[] = [];
  let speedIdx = SPEEDS.length - 1;
  const speed = () => SPEEDS[speedIdx] ?? 2;
  let stageFrame = 0;
  let hitstop = 0;
  let shake = 0;
  let flash = 0;
  let frame = 0;
  let hits = 0;
  let lastFwdTap = -100;
  let dashing = false;

  const keys = new Set<string>();
  const pressed = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  const animOf = (f: F): Anim => must(meta.anims[f.anim], f.anim);
  const stepOf = (f: F) => must(animOf(f).seq[f.step], `${f.anim} adım ${f.step}`);

  function setAnim(f: F, name: string, force = false): void {
    if (f.anim === name && !force) return;
    f.anim = name;
    f.step = 0;
    f.tick = 0;
    f.hitDone = false;
  }

  /** Bir tik ilerlet; yürüyüşte kalça kaymasını dünyaya aktar (ayak yere basılı kalsın). Bittiyse true. */
  function advance(f: F): boolean {
    const a = animOf(f);
    f.tick++;
    if (f.tick < stepOf(f).t) return false;
    f.tick = 0;
    const prev = stepOf(f);
    f.step++;
    if (f.step >= a.seq.length) {
      if (!a.loop) {
        f.step = a.seq.length - 1;
        return true;
      }
      f.step = 0;
      if (WALKS.has(f.anim)) f.x += ((a.cycle_dx ?? 0) - prev.hx) * k() * f.dir;
      return false;
    }
    if (ROOT.has(f.anim)) f.x += (stepOf(f).hx - prev.hx) * k() * f.dir;
    return false;
  }

  function hitP2(hx: number, hy: number, atk: Attack, dir: 1 | -1, cols: string[]): void {
    hits++;
    effects.push({
      kind: atk.heavy ? 'kivilcim_agir' : 'kivilcim_hafif',
      x: hx,
      y: hy,
      dir,
      t: 0,
      life: atk.heavy ? 9 : 7,
    });
    burst(effects, hx, hy, atk.heavy ? 14 : 7, frame + hits, cols);
    hitstop = Math.round((atk.heavy ? 9 : 6) * speed());
    shake = Math.max(shake, Math.round((atk.heavy ? 10 : 4) * speed()));
    setAnim(p2, atk.react, true);
    p2.push = atk.heavy ? 42 : 24;
    if (atk.heavy) stage.cheer(atk.special ? 1 : 0.5);
  }

  function update(): void {
    frame++;
    if (pressed.has('KeyH')) speedIdx = (speedIdx + 1) % SPEEDS.length;
    if (pressed.has('Digit1')) size = 'kucuk';
    if (pressed.has('Digit2')) size = 'orta';
    if (pressed.has('Digit3')) size = 'buyuk';
    if (pressed.has('KeyG')) pixelMode = !pixelMode;
    if (pressed.has('KeyP')) {
      const next = (c: string) => must(colors[(colors.indexOf(c) + 1) % colors.length], 'renk');
      p1.color = next(p1.color);
      if (p2.color === p1.color) p2.color = next(p2.color);
      fighters.keep([p1.color, p2.color]);
    }
    if (hitstop > 0) {
      hitstop--;
      pressed.clear();
      return;
    }
    if (!p1.attack) {
      for (const [code, atk] of Object.entries(ATTACKS)) {
        if (!pressed.has(code)) continue;
        p1.attack = atk;
        setAnim(p1, atk.anim, true);
        if (atk.special) flash = Math.round(4 * speed());
        dashing = false;
        break;
      }
    }
    // ileri yöne iki kez hızlıca basınca atılma
    const fwdCode = p1.dir > 0 ? ['ArrowRight', 'KeyD'] : ['ArrowLeft', 'KeyA'];
    if (!p1.attack && !dashing && fwdCode.some((c) => pressed.has(c))) {
      if (frame - lastFwdTap < 14 * speed()) {
        dashing = true;
        setAnim(p1, 'atil', true);
      }
      lastFwdTap = frame;
    }
    if (!p1.attack && !dashing) {
      const fwd = keys.has('ArrowRight') || keys.has('KeyD');
      const back = keys.has('ArrowLeft') || keys.has('KeyA');
      if (fwd && !back) setAnim(p1, p1.dir > 0 ? 'yuru_ileri' : 'yuru_geri');
      else if (back && !fwd) setAnim(p1, p1.dir > 0 ? 'yuru_geri' : 'yuru_ileri');
      else setAnim(p1, 'bekle');
    }
    const done = advance(p1);
    if (dashing && done) {
      dashing = false;
      setAnim(p1, 'bekle');
    }
    if (p1.attack) {
      const atk = p1.attack;
      const a = animOf(p1);
      const tip = a.tip ?? [200, -380];
      if (!p1.hitDone && p1.step === (a.active ?? 0) && p1.tick === 0) {
        p1.hitDone = true;
        const tx = p1.x + tip[0] * k() * p1.dir;
        const ty = floorY + tip[1] * k();
        if (atk.special) {
          // enerji topu avuçlardan çıkar, yol alır, değince vurur
          effects.push({ kind: 'ates_topu', x: tx, y: ty, dir: p1.dir, t: 0, life: 160, r: 58 * k() });
          burst(effects, tx, ty, 10, frame, BLUE);
        } else if (Math.abs(p2.x - p1.x) < (tip[0] + 75) * k()) {
          hitP2(p2.x - 70 * k() * p1.dir, ty, atk, p1.dir, WARM);
        }
      }
      if (done) {
        p1.attack = undefined;
        setAnim(p1, 'bekle');
      }
    }
    for (const e of effects) {
      if (e.kind !== 'ates_topu' || e.t >= e.life) continue;
      if (Math.abs(e.x - p2.x) < 80 * k()) {
        e.t = e.life;
        const sp = must(ATTACKS.KeyL, 'özel');
        hitP2(p2.x - 50 * k() * e.dir, e.y, sp, e.dir, BLUE);
      } else if (e.x < -200 || e.x > stageW + 200) e.t = e.life;
    }
    if (advance(p2) && HURT.has(p2.anim)) setAnim(p2, 'bekle');
    if (p2.push > 0) {
      p2.x -= p2.dir * Math.max(2, p2.push / 4);
      p2.push -= 3;
      if (frame % 5 === 0) effects.push({ kind: 'toz', x: p2.x, y: floorY, dir: p2.dir, t: 0, life: 16, r: 28 });
    }
    // sahne ve ekran sınırları; iki dövüşçü aynı ekranda kalır
    const minGap = 250 * k();
    const lim = 150;
    p1.x = Math.max(lim, Math.min(stageW - lim, p1.x));
    p2.x = Math.max(lim, Math.min(stageW - lim, p2.x));
    if (Math.abs(p2.x - p1.x) < minGap) p1.x = p2.x - minGap * Math.sign(p2.x - p1.x || 1);
    const maxGap = SW - 2 * lim;
    if (Math.abs(p2.x - p1.x) > maxGap) p1.x = p2.x - maxGap * Math.sign(p2.x - p1.x);
    p1.dir = p2.x >= p1.x ? 1 : -1;
    p2.dir = p1.x >= p2.x ? 1 : -1;
    effects.splice(0, effects.length, ...stepEffects(effects));
    if (shake > 0) shake--;
    if (flash > 0) flash--;
    pressed.clear();
  }

  // dövüşçü gölgesi: bir kez çizilir, her karede hazır resim olarak kullanılır
  const shadow = document.createElement('canvas');
  shadow.width = 300;
  shadow.height = 300;
  {
    const sg = shadow.getContext('2d');
    if (sg) {
      const gr = sg.createRadialGradient(150, 150, 4, 150, 150, 150);
      gr.addColorStop(0, 'rgba(40,14,28,0.62)');
      gr.addColorStop(0.6, 'rgba(40,14,28,0.35)');
      gr.addColorStop(1, 'rgba(40,14,28,0)');
      sg.fillStyle = gr;
      sg.fillRect(0, 0, 300, 300);
    }
  }

  // piksel kipi için ara tuval (dövüşçüyü 1/3 çözünürlükte çizip keskin büyütür)
  const pix = document.createElement('canvas');
  const pg = pix.getContext('2d');

  function drawFighter(f: F, cam: number, ox: number, oy: number): void {
    const st = stepOf(f);
    const fr = must(meta.frames[st.f], 'kare');
    const sheet = must(fighters.sheetsFor(f.color)[fr.p], 'sayfa');
    const kk = k();
    const x = Math.round(f.x - cam + ox);
    const y = floorY + oy;
    // yumuşak gölge (kalçanın altında)
    const sw = 150 * kk;
    g.drawImage(shadow, x - sw, y - 24 * kk, sw * 2, 48 * kk);
    const dx = (st.ox - st.hx) * kk;
    const dy = st.oy * kk;
    const dw = fr.w * kk;
    const dh = fr.h * kk;
    g.save();
    g.translate(x, y);
    if (f.dir < 0) g.scale(-1, 1);
    if (pixelMode && pg) {
      const P = stage.meta.grid;
      const pw = Math.ceil(dw / P);
      const ph = Math.ceil(dh / P);
      if (pix.width < pw || pix.height < ph) {
        pix.width = Math.max(pix.width, pw, 256);
        pix.height = Math.max(pix.height, ph, 256);
      }
      pg.imageSmoothingEnabled = true;
      pg.imageSmoothingQuality = 'high';
      pg.clearRect(0, 0, pw, ph);
      pg.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, 0, 0, pw, ph);
      g.imageSmoothingEnabled = false;
      g.drawImage(pix, 0, 0, pw, ph, Math.round(dx), Math.round(dy), pw * P, ph * P);
    } else {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, dx, dy, dw, dh);
    }
    g.restore();
  }

  function drawHud(): void {
    for (const [i, side] of [0, 1].entries()) {
      const x = side === 0 ? 80 : SW - 840;
      g.fillStyle = 'rgba(20,12,28,0.88)';
      g.fillRect(x, 50, 760, 46);
      const bar = g.createLinearGradient(0, 56, 0, 90);
      bar.addColorStop(0, '#ffe7a0');
      bar.addColorStop(0.5, '#f4b23a');
      bar.addColorStop(1, '#c46a16');
      g.fillStyle = bar;
      g.fillRect(x + 6, 56, 748, 34);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      g.fillRect(x + 6, 56, 748, 6);
      g.fillStyle = '#fff3dc';
      g.font = 'bold 26px system-ui, "Segoe UI", sans-serif';
      g.textAlign = i === 0 ? 'left' : 'right';
      g.fillText('PEHLİVAN', i === 0 ? x : x + 760, 128);
    }
  }

  function draw(): void {
    const mid = (p1.x + p2.x) / 2;
    const cam = Math.max(0, Math.min(stageW - SW, mid - SW / 2));
    const sh = Math.ceil(shake / speed());
    const ox = sh > 0 ? (sh % 2 === 0 ? 6 : -6) : 0;
    const oy = sh > 0 ? (sh % 4 < 2 ? 4 : -2) : 0;
    stage.draw(g, cam, stageFrame, ox, oy);
    const order = p1.attack ? [p2, p1] : [p1, p2];
    for (const f of order) drawFighter(f, cam, ox, oy);
    for (const e of effects) drawEffect(g, e, cam - ox);
    drawHud();
    if (flash > 0) {
      g.fillStyle = `rgba(255,248,220,${flash / (14 * speed())})`;
      g.fillRect(0, 0, SW, SH);
    }
    // yazı yalnızca değişince güncellenir (her karede sayfa yeniden dizilmesin)
    const pct = Math.round((speed() - 1) * 100);
    const text = `${SIZE_LABEL[size]} · ${COLOR_LABEL[p1.color] ?? p1.color} · Çizim: ${pixelMode ? 'HD piksel' : 'HD'} · Oyun hızı: ${pct ? `%${pct} hızlı` : 'normal'} · ${fpsShown} FPS`;
    if (info && text !== infoText) {
      info.textContent = text;
      infoText = text;
    }
  }

  let acc = 0;
  let last = performance.now();
  let stageAcc = 0;
  let lastStage = last;
  let infoText = '';
  let fpsShown = 60;
  let fpsFrames = 0;
  let fpsT0 = last;
  const loop = (now: number) => {
    acc += Math.min(250, now - last);
    last = now;
    fpsFrames++;
    if (now - fpsT0 >= 1000) {
      fpsShown = Math.round((fpsFrames * 1000) / (now - fpsT0));
      fpsFrames = 0;
      fpsT0 = now;
    }
    // sahne 60 Hz'de, dövüş 60 × hız Hz'de ilerler
    stageAcc += Math.min(250, now - lastStage);
    lastStage = now;
    while (stageAcc >= 1000 / 60) {
      stageFrame++;
      stage.step(stageFrame);
      stageAcc -= 1000 / 60;
    }
    const dt = 1000 / (60 * speed());
    while (acc >= dt) {
      update();
      acc -= dt;
    }
    draw();
    requestAnimationFrame(loop);
  };
  (window as unknown as { __kanit: unknown }).__kanit = {
    get hits() {
      return hits;
    },
    get size() {
      return size;
    },
    get anim() {
      return p1.anim;
    },
    get pixel() {
      return pixelMode;
    },
    get x() {
      return [Math.round(p1.x), Math.round(p2.x)];
    },
    get fps() {
      return fpsShown;
    },
    get speed() {
      return speed();
    },
  };
  requestAnimationFrame(loop);
}
