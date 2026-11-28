/**
 * Görsel kanıt (deneme sayfası, /gorsel-kanit): 3D'den üretilmiş pehlivan + hareketli Kapadokya sahnesi.
 * Amaç görüntüyü değerlendirmek; dövüş kuralları burada basitleştirilmiştir (gerçek simülasyon değil).
 */
import { keepFitted } from '../viewport/fit';
import { type FighterSet, loadFighter, loadImage, loadJson, type StageMeta } from './assets';
import { burst, drawEffect, type Effect, stepEffects } from './effects';

const SW = 960;
const SH = 540;
const SIZES = ['kucuk', 'xiii', 'buyuk'] as const;
type Size = (typeof SIZES)[number];
const SIZE_LABEL: Record<Size, string> = {
  kucuk: 'Boy: KÜÇÜK (şimdiki, ekranın ~%30u)',
  xiii: 'Boy: KOF XIII (ekranın ~%37si) — önerilen',
  buyuk: 'Boy: BÜYÜK (ekranın ~%44ü)',
};
const SIZE_K: Record<Size, number> = { kucuk: 0.8, xiii: 1, buyuk: 1.2 };

type Attack = { anim: string; active: number; reach: number; heavy: boolean; special?: boolean };
const ATTACKS: Record<string, Attack> = {
  KeyU: { anim: 'hafif_yumruk', active: 2, reach: 150, heavy: false },
  KeyK: { anim: 'agir_tekme', active: 3, reach: 175, heavy: true },
  KeyI: { anim: 'ozel', active: 2, reach: 260, heavy: true, special: true },
};

type F = {
  x: number;
  dir: 1 | -1;
  anim: string;
  step: number;
  tick: number;
  pal: string;
  attack?: Attack;
  hitDone?: boolean;
  push: number;
};

function must<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`Eksik veri: ${what}`);
  return v;
}

type Balloon = { img: HTMLImageElement; x: number; y: number; par: number; vy: number; ph: number; layer: number };
type Cloud = { img: HTMLImageElement; x: number; y: number; v: number };

export async function startShowcase(canvas: HTMLCanvasElement, ui: HTMLElement): Promise<void> {
  document.body.dataset.ekran = 'gorsel-kanit';
  const stageEl = document.createElement('div');
  stageEl.className = 'sahne kanit-sahne';
  stageEl.innerHTML = `<div class="kanit-bilgi" data-kanit-bilgi></div>
    <div class="kanit-yardim">← → yürü · U hafif yumruk · K ağır tekme · I özel hareket · 1 2 3 karakter boyu · P renk seçeneği</div>`;
  ui.appendChild(stageEl);
  keepFitted(canvas, ui, stageEl);
  const info = stageEl.querySelector<HTMLElement>('[data-kanit-bilgi]');

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D bağlam yok');
  const g: CanvasRenderingContext2D = ctx;
  g.imageSmoothingEnabled = false;

  const stage = await loadJson<StageMeta>('sahne.json');
  const layers = await Promise.all(stage.layers.map(async (l) => ({ img: await loadImage(l.img), par: l.par })));
  const cloudImgs = await Promise.all(stage.clouds.map((c) => loadImage(c)));
  const balloonImgs: Record<string, HTMLImageElement[]> = {};
  for (const [size, list] of Object.entries(stage.balloons))
    balloonImgs[size] = await Promise.all(list.map((b) => loadImage(b)));
  const fighters = {} as Record<Size, FighterSet>;
  for (const s of SIZES) fighters[s] = await loadFighter(s);

  let size: Size = 'xiii';
  const palNames = Object.keys(fighters.xiii.meta.palettes);
  const p1: F = {
    x: stage.stageW / 2 - 150,
    dir: 1,
    anim: 'bekle',
    step: 0,
    tick: 0,
    pal: must(palNames[0], 'palet'),
    push: 0,
  };
  const p2: F = {
    x: stage.stageW / 2 + 150,
    dir: -1,
    anim: 'bekle',
    step: 0,
    tick: 0,
    pal: must(palNames[1], 'palet'),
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
  [
    ['26', 0.15, 4],
    ['44', 0.35, 3],
    ['72', 0.6, 2],
  ].forEach(([key, par, n], li) => {
    for (let i = 0; i < (n as number); i++)
      balloons.push({
        img: bl(key as string, i + li),
        x: 80 + ((i * 397 + li * 211) % 1100),
        y: 40 + ((i * 131 + li * 59) % 220),
        par: par as number,
        vy: -0.05 - li * 0.03,
        ph: i * 1.7 + li,
        layer: li,
      });
  });
  const clouds: Cloud[] = cloudImgs.map((img, i) => ({ img, x: i * 380 + 60, y: 40 + i * 50, v: 0.06 + i * 0.03 }));

  const keys = new Set<string>();
  const pressed = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  const meta = () => fighters[size].meta;
  const k = () => SIZE_K[size];

  function setAnim(f: F, anim: string): void {
    if (f.anim === anim) return;
    f.anim = anim;
    f.step = 0;
    f.tick = 0;
    f.hitDone = false;
  }

  function advance(f: F): boolean {
    const a = must(meta().anims[f.anim], f.anim);
    f.tick++;
    if (f.tick >= must(a.seq[f.step], `${f.anim} adım`).t) {
      f.tick = 0;
      f.step++;
      if (f.step >= a.seq.length) {
        if (a.loop) f.step = 0;
        else return true;
      }
    }
    return false;
  }

  function update(): void {
    frame++;
    for (const c of clouds) {
      c.x -= c.v;
      if (c.x < -c.img.width) c.x = SW + 40;
    }
    for (const b of balloons) {
      b.y += b.vy;
      if (b.y < -100) b.y = 300;
    }
    if (pressed.has('Digit1')) size = 'kucuk';
    if (pressed.has('Digit2')) size = 'xiii';
    if (pressed.has('Digit3')) size = 'buyuk';
    if (pressed.has('KeyP')) p1.pal = must(palNames[(palNames.indexOf(p1.pal) + 1) % palNames.length], 'palet');

    if (hitstop > 0) {
      hitstop--;
      pressed.clear();
      return;
    }
    // oyuncu 1
    const busy = !!p1.attack;
    if (!busy) {
      for (const [code, atk] of Object.entries(ATTACKS)) {
        if (pressed.has(code)) {
          p1.attack = atk;
          setAnim(p1, atk.anim);
          p1.hitDone = false;
          if (atk.special) {
            flash = 6;
            effects.push({ kind: 'toz', x: p1.x - 30 * p1.dir, y: stage.floorY, dir: p1.dir, t: 0, life: 14 });
          }
          break;
        }
      }
    }
    if (!p1.attack) {
      const fwd = keys.has('ArrowRight') || keys.has('KeyD');
      const back = keys.has('ArrowLeft') || keys.has('KeyA');
      const w = meta().walk;
      if (fwd && !back) {
        setAnim(p1, 'yuru_ileri');
        p1.x += w.ileri;
      } else if (back && !fwd) {
        setAnim(p1, 'yuru_geri');
        p1.x -= w.geri;
      } else setAnim(p1, 'bekle');
    }
    const done = advance(p1);
    if (p1.attack) {
      const atk = p1.attack;
      if (!p1.hitDone && p1.step === atk.active && p1.tick === 0) {
        p1.hitDone = true;
        if (atk.special) {
          effects.push({
            kind: 'dalga',
            x: p1.x + 120 * k() * p1.dir,
            y: stage.floorY - 150 * k(),
            dir: p1.dir,
            t: 0,
            life: 14,
          });
          burst(effects, p1.x + 120 * k() * p1.dir, stage.floorY - 150 * k(), 14, frame);
          shake = 6;
        }
        if (Math.abs(p2.x - p1.x) < atk.reach * k()) {
          hits++;
          const hx = p2.x - 38 * k() * p1.dir;
          const hy = stage.floorY - (atk.anim === 'agir_tekme' ? 120 : 165) * k();
          effects.push({
            kind: atk.heavy ? 'kivilcim_agir' : 'kivilcim_hafif',
            x: hx,
            y: hy,
            dir: p1.dir,
            t: 0,
            life: atk.heavy ? 8 : 6,
          });
          burst(effects, hx, hy, atk.heavy ? 10 : 5, frame + hits);
          hitstop = atk.heavy ? 12 : 8;
          shake = Math.max(shake, atk.heavy ? 8 : 3);
          setAnim(p2, 'darbe');
          p2.push = atk.heavy ? 26 : 14;
        }
      }
      if (done) {
        p1.attack = undefined;
        setAnim(p1, 'bekle');
      }
    } else if (done) setAnim(p1, 'bekle');
    // kukla (oyuncu 2)
    if (advance(p2)) setAnim(p2, 'bekle');
    if (p2.push > 0) {
      p2.x += p2.dir * -1 * Math.max(1, p2.push / 6);
      p2.push -= 2;
      if (frame % 6 === 0) effects.push({ kind: 'toz', x: p2.x, y: stage.floorY, dir: p2.dir, t: 0, life: 12 });
    }
    // sınırlar ve yüz yüze bakma
    const minGap = 118 * k();
    p1.x = Math.max(60, Math.min(stage.stageW - 60, p1.x));
    p2.x = Math.max(60, Math.min(stage.stageW - 60, p2.x));
    if (Math.abs(p2.x - p1.x) < minGap) p1.x = p2.x - minGap * Math.sign(p2.x - p1.x || 1);
    p1.dir = p2.x >= p1.x ? 1 : -1;
    p2.dir = p1.x >= p2.x ? 1 : -1;
    effects.splice(0, effects.length, ...stepEffects(effects));
    if (shake > 0) shake--;
    if (flash > 0) flash--;
    pressed.clear();
  }

  function drawFighter(f: F, cam: number, ox: number, oy: number): void {
    const set = fighters[size];
    const step = must(must(set.meta.anims[f.anim], f.anim).seq[f.step], 'adım');
    const fr = must(set.meta.frames[step.f], 'kare');
    const atlas = must(set.atlas[f.pal], f.pal);
    const x = Math.round(f.x - cam) + ox;
    // gölge
    g.fillStyle = 'rgba(70,30,50,0.35)';
    const sw = Math.round(46 * k());
    for (let yy = -4; yy <= 4; yy++) {
      const w = Math.round(sw * Math.sqrt(1 - (yy / 5) ** 2));
      g.fillRect(x - w, stage.floorY + yy + oy, w * 2, 1);
    }
    g.save();
    g.translate(x, stage.floorY + oy);
    if (f.dir < 0) g.scale(-1, 1);
    g.drawImage(atlas, fr.x, fr.y, fr.w, fr.h, fr.ox, fr.oy, fr.w, fr.h);
    g.restore();
  }

  function draw(): void {
    const mid = (p1.x + p2.x) / 2;
    const cam = Math.round(Math.max(0, Math.min(stage.stageW - SW, mid - SW / 2)));
    const ox = shake > 0 ? (shake % 2 === 0 ? 3 : -3) : 0;
    const oy = shake > 0 ? (shake % 4 < 2 ? 2 : -1) : 0;
    const maxCam = stage.stageW - SW;
    layers.forEach((l, i) => {
      const off = l.img.width > SW ? -Math.round((cam * (l.img.width - SW)) / maxCam) : 0;
      g.drawImage(l.img, off + ox, oy);
      if (i === 0) for (const c of clouds) g.drawImage(c.img, Math.round(c.x) + ox, c.y + oy);
      for (const b of balloons) {
        if (b.layer !== i) continue;
        const bx = Math.round(b.x - cam * b.par) + ox;
        const by = Math.round(b.y + Math.sin(frame / 50 + b.ph) * 3) + oy;
        g.drawImage(b.img, (((bx % 1300) + 1300) % 1300) - 170, by);
      }
    });
    const order = p1.attack ? [p2, p1] : [p1, p2];
    for (const f of order) drawFighter(f, cam - ox, 0, oy);
    for (const e of effects) drawEffect(g, e, cam - ox);
    // basit can barları: oranı ekranla birlikte görmek için
    g.fillStyle = '#1a1020';
    g.fillRect(40, 28, 380, 22);
    g.fillRect(SW - 420, 28, 380, 22);
    g.fillStyle = '#f2c14a';
    g.fillRect(43, 31, 374, 16);
    g.fillRect(SW - 417, 31, 374, 16);
    if (flash > 0) {
      g.fillStyle = `rgba(255,248,220,${flash / 10})`;
      g.fillRect(0, 0, SW, SH);
    }
    if (info) info.textContent = `${SIZE_LABEL[size]} · Renk: ${p1.pal.replace('_', ' ')}`;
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
