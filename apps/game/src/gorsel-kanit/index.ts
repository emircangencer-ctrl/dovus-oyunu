/**
 * Görsel kanıt (deneme sayfası, /gorsel-kanit): Canva görselinden üretilmiş 3D pehlivan (Meshy + Mixamo hareketleri),
 * HD çizgi film render ve hareketli Kapadokya sahnesi. Tuval 1920×1080; dövüş kuralları burada basitleştirilmiştir.
 */
import { type FighterSet, loadFighter, loadImage, loadJson, type StageMeta } from './assets';
import { burst, drawEffect, type Effect, stepEffects } from './effects';

const SW = 1920;
const SH = 1080;
const SIZES = ['kucuk', 'xiii', 'buyuk'] as const;
type Size = (typeof SIZES)[number];
const SIZE_LABEL: Record<Size, string> = {
  kucuk: 'Boy: KÜÇÜK (ekranın ~%30u)',
  xiii: 'Boy: KOF XIII (ekranın ~%37si) — önerilen',
  buyuk: 'Boy: BÜYÜK (ekranın ~%44ü)',
};
const SIZE_K: Record<Size, number> = { kucuk: 0.8, xiii: 1, buyuk: 1.18 };
const COLOR_LABEL: Record<string, string> = {
  siyah: 'siyah kıspet',
  kizil: 'kızıl kıspet',
  lacivert: 'lacivert kıspet',
};

type Attack = { anim: string; reach: number; heavy: boolean; special?: boolean; hy: number };
const ATTACKS: Record<string, Attack> = {
  KeyU: { anim: 'hafif_yumruk', reach: 340, heavy: false, hy: 330 },
  KeyK: { anim: 'agir_tekme', reach: 330, heavy: true, hy: 240 },
  KeyI: { anim: 'ozel', reach: 0, heavy: true, special: true, hy: 268 },
};
const WALKS = new Set(['yuru_ileri', 'yuru_geri']);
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
type Balloon = { img: HTMLImageElement; x: number; y: number; par: number; vy: number; ph: number; layer: number };
type Cloud = { img: HTMLImageElement; x: number; y: number; v: number };

function must<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`Eksik veri: ${what}`);
  return v;
}

/** Tuvali pencereye sığdır; yazı katmanı da tuvalin tam üstünde dursun (dar pencerede taşmasın). */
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
    <div class="kanit-yardim">← → yürü · U hafif yumruk · K ağır tekme · I özel hareket · 1 2 3 karakter boyu · P renk seçeneği</div>`;
  document.body.appendChild(overlay);
  fit(canvas, overlay);
  window.addEventListener('resize', () => fit(canvas, overlay));
  const info = overlay.querySelector<HTMLElement>('[data-kanit-bilgi]');

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D bağlam yok');
  const g: CanvasRenderingContext2D = ctx;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  const stage = await loadJson<StageMeta>('sahne.json');
  const layers = await Promise.all(stage.layers.map(async (l) => ({ img: await loadImage(l.img), par: l.par })));
  const cloudImgs = await Promise.all(stage.clouds.map((c) => loadImage(c)));
  const balloonImgs: Record<string, HTMLImageElement[]> = {};
  for (const [size, list] of Object.entries(stage.balloons))
    balloonImgs[size] = await Promise.all(list.map((b) => loadImage(b)));
  const fs: FighterSet = await loadFighter();
  const meta = fs.meta;
  const colors = meta.colors;

  let size: Size = 'xiii';
  const k = () => SIZE_K[size];
  const p1: F = {
    x: stage.stageW / 2 - 300,
    dir: 1,
    anim: 'bekle',
    step: 0,
    tick: 0,
    color: must(colors[0], 'renk'),
    push: 0,
  };
  const p2: F = {
    x: stage.stageW / 2 + 300,
    dir: -1,
    anim: 'bekle',
    step: 11,
    tick: 0,
    color: must(colors[1], 'renk'),
    push: 0,
  };
  const effects: Effect[] = [];
  let hitstop = 0;
  let shake = 0;
  let flash = 0;
  let frame = 0;
  let hits = 0;

  const balloons: Balloon[] = [];
  const bl = (key: string, i: number) => {
    const list = must(balloonImgs[key], `balon ${key}`);
    return must(list[i % list.length], `balon ${key}/${i}`);
  };
  const tiers: [string, number, number][] = [
    ['26', 0.15, 4],
    ['44', 0.35, 3],
    ['72', 0.6, 2],
  ];
  tiers.forEach(([key, par, n], li) => {
    for (let i = 0; i < n; i++)
      balloons.push({
        img: bl(key, i + li),
        x: 160 + ((i * 794 + li * 422) % 2200),
        y: 80 + ((i * 262 + li * 118) % 440),
        par,
        vy: -0.1 - li * 0.06,
        ph: i * 1.7 + li,
        layer: li,
      });
  });
  const clouds: Cloud[] = cloudImgs.map((img, i) => ({ img, x: i * 760 + 120, y: 80 + i * 100, v: 0.12 + i * 0.06 }));

  const keys = new Set<string>();
  const pressed = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  const anim = (f: F) => must(meta.anims[f.anim], f.anim);
  const stepOf = (f: F) => must(anim(f).seq[f.step], `${f.anim} adım`);

  function setAnim(f: F, name: string): void {
    if (f.anim === name) return;
    f.anim = name;
    f.step = 0;
    f.tick = 0;
    f.hitDone = false;
  }

  /** Bir tik ilerlet; yürüyüşte kalça kaymasını dünyaya aktar (ayak yere basılı kalsın). Bittiyse true. */
  function advance(f: F): boolean {
    const a = anim(f);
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
      if (WALKS.has(f.anim)) {
        const first = must(a.seq[0], 'ilk');
        const last = must(a.seq[a.seq.length - 1], 'son');
        f.x += ((last.hx - first.hx) / (a.seq.length - 1)) * k() * f.dir;
      }
      return false;
    }
    if (WALKS.has(f.anim)) f.x += (stepOf(f).hx - prev.hx) * k() * f.dir;
    return false;
  }

  function hitP2(hx: number, hy: number, heavy: boolean, dir: 1 | -1, cols: string[]): void {
    hits++;
    effects.push({ kind: heavy ? 'kivilcim_agir' : 'kivilcim_hafif', x: hx, y: hy, dir, t: 0, life: heavy ? 9 : 7 });
    burst(effects, hx, hy, heavy ? 14 : 7, frame + hits, cols);
    hitstop = heavy ? 12 : 8;
    shake = Math.max(shake, heavy ? 10 : 4);
    p2.anim = '';
    setAnim(p2, 'darbe');
    p2.push = heavy ? 40 : 22;
  }

  function update(): void {
    frame++;
    for (const c of clouds) {
      c.x -= c.v;
      if (c.x < -c.img.width) c.x = SW + 80;
    }
    for (const b of balloons) {
      b.y += b.vy;
      if (b.y < -200) b.y = 600;
    }
    if (pressed.has('Digit1')) size = 'kucuk';
    if (pressed.has('Digit2')) size = 'xiii';
    if (pressed.has('Digit3')) size = 'buyuk';
    if (pressed.has('KeyP')) {
      const next = (c: string) => must(colors[(colors.indexOf(c) + 1) % colors.length], 'renk');
      p1.color = next(p1.color);
      if (p2.color === p1.color) p2.color = next(p2.color);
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
        setAnim(p1, atk.anim);
        if (atk.special) flash = 5;
        break;
      }
    }
    if (!p1.attack) {
      const fwd = keys.has('ArrowRight') || keys.has('KeyD');
      const back = keys.has('ArrowLeft') || keys.has('KeyA');
      if (fwd && !back) setAnim(p1, p1.dir > 0 ? 'yuru_ileri' : 'yuru_geri');
      else if (back && !fwd) setAnim(p1, p1.dir > 0 ? 'yuru_geri' : 'yuru_ileri');
      else setAnim(p1, 'bekle');
    }
    const done = advance(p1);
    if (p1.attack) {
      const atk = p1.attack;
      const active = anim(p1).active ?? 0;
      if (!p1.hitDone && p1.step === active && p1.tick === 0) {
        p1.hitDone = true;
        if (atk.special) {
          // enerji topu ellerden çıkar, yol alır, değince vurur
          const bx = p1.x + 190 * k() * p1.dir;
          const by = stage.floorY - atk.hy * k();
          effects.push({ kind: 'ates_topu', x: bx, y: by, dir: p1.dir, t: 0, life: 150, r: 58 * k() });
          burst(effects, bx, by, 10, frame, BLUE);
        } else if (Math.abs(p2.x - p1.x) < atk.reach * k()) {
          hitP2(p2.x - 80 * k() * p1.dir, stage.floorY - atk.hy * k(), atk.heavy, p1.dir, WARM);
        }
      }
      if (done) {
        p1.attack = undefined;
        setAnim(p1, 'bekle');
      }
    }
    for (const e of effects) {
      if (e.kind !== 'ates_topu' || e.t >= e.life) continue;
      if (Math.abs(e.x - p2.x) < 70 * k()) {
        e.t = e.life;
        hitP2(p2.x - 50 * k() * e.dir, e.y, true, e.dir, BLUE);
      } else if (e.x < -200 || e.x > stage.stageW + 200) e.t = e.life;
    }
    if (advance(p2)) setAnim(p2, 'bekle');
    if (p2.push > 0) {
      p2.x -= p2.dir * Math.max(2, p2.push / 4);
      p2.push -= 3;
      if (frame % 5 === 0) effects.push({ kind: 'toz', x: p2.x, y: stage.floorY, dir: p2.dir, t: 0, life: 16, r: 26 });
    }
    const minGap = 210 * k();
    p1.x = Math.max(120, Math.min(stage.stageW - 120, p1.x));
    p2.x = Math.max(120, Math.min(stage.stageW - 120, p2.x));
    if (Math.abs(p2.x - p1.x) < minGap) p1.x = p2.x - minGap * Math.sign(p2.x - p1.x || 1);
    p1.dir = p2.x >= p1.x ? 1 : -1;
    p2.dir = p1.x >= p2.x ? 1 : -1;
    effects.splice(0, effects.length, ...stepEffects(effects));
    if (shake > 0) shake--;
    if (flash > 0) flash--;
    pressed.clear();
  }

  function drawFighter(f: F, cam: number, oy: number): void {
    const st = stepOf(f);
    const fr = must(meta.frames[st.f], 'kare');
    const sheet = must(must(fs.sheets[f.color], f.color)[fr.p], 'sayfa');
    const kk = k();
    // yürüyüşte kalça dünyada sabit: sprite'ı kalça kaymasının tersine kaydır
    const hx = WALKS.has(f.anim) ? st.hx * kk : 0;
    const x = f.x - cam - hx * f.dir;
    // yumuşak gölge
    const grd = g.createRadialGradient(
      x + hx * f.dir,
      stage.floorY + oy,
      4,
      x + hx * f.dir,
      stage.floorY + oy,
      120 * kk,
    );
    grd.addColorStop(0, 'rgba(60,25,45,0.45)');
    grd.addColorStop(1, 'rgba(60,25,45,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x + hx * f.dir, stage.floorY + oy, 120 * kk, 22 * kk, 0, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(x, stage.floorY + oy);
    if (f.dir < 0) g.scale(-1, 1);
    g.drawImage(sheet, fr.x, fr.y, fr.w, fr.h, fr.ox * kk, fr.oy * kk, fr.w * kk, fr.h * kk);
    g.restore();
  }

  function draw(): void {
    const mid = (p1.x + p2.x) / 2;
    const cam = Math.max(0, Math.min(stage.stageW - SW, mid - SW / 2));
    const ox = shake > 0 ? (shake % 2 === 0 ? 6 : -6) : 0;
    const oy = shake > 0 ? (shake % 4 < 2 ? 4 : -2) : 0;
    const maxCam = stage.stageW - SW;
    layers.forEach((l, i) => {
      const off = l.img.width > SW ? -(cam * (l.img.width - SW)) / maxCam : 0;
      g.drawImage(l.img, off + ox, oy);
      if (i === 0) for (const c of clouds) g.drawImage(c.img, c.x + ox, c.y + oy);
      for (const b of balloons) {
        if (b.layer !== i) continue;
        const bx = b.x - cam * b.par + ox;
        const by = b.y + Math.sin(frame / 50 + b.ph) * 6 + oy;
        g.drawImage(b.img, (((bx % 2600) + 2600) % 2600) - 340, by);
      }
    });
    const order = p1.attack ? [p2, p1] : [p1, p2];
    for (const f of order) drawFighter(f, cam - ox, oy);
    for (const e of effects) drawEffect(g, e, cam - ox);
    // basit can barları: oranı ekranla birlikte görmek için
    g.fillStyle = 'rgba(20,12,28,0.9)';
    g.fillRect(80, 56, 760, 44);
    g.fillRect(SW - 840, 56, 760, 44);
    const bar = g.createLinearGradient(0, 62, 0, 94);
    bar.addColorStop(0, '#ffe08a');
    bar.addColorStop(1, '#e09a2a');
    g.fillStyle = bar;
    g.fillRect(86, 62, 748, 32);
    g.fillRect(SW - 834, 62, 748, 32);
    if (flash > 0) {
      g.fillStyle = `rgba(255,248,220,${flash / 14})`;
      g.fillRect(0, 0, SW, SH);
    }
    if (info) info.textContent = `${SIZE_LABEL[size]} · Renk: ${COLOR_LABEL[p1.color] ?? p1.color}`;
  }

  let acc = 0;
  let last = performance.now();
  const loop = (now: number) => {
    acc += Math.min(250, now - last);
    last = now;
    while (acc >= 1000 / 60) {
      update();
      acc -= 1000 / 60;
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
  };
  requestAnimationFrame(loop);
}
