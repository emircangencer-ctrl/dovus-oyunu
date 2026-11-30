/**
 * Katmanlı HD piksel art sahne (ilk sahne: Kapadokya arenası): paralaks katmanlar, süzülen balonlar, titreyen pencere
 * ışıkları, mangal alevleri, gün batımı parıltısı, geçen kuşlar, korkuluk arkasında tepki veren seyirciler.
 *
 * Sahne sanatı 1080 satırlık uzayda (sahne pikseli) çizilmiştir; `k` ile arka tampon pikseline ölçeklenir. Piksel
 * art dokuları doğrusal süzgeçle yüklenir ve gölgelendiricide keskin örneklenir: her ölçekte net, kayarken titremez.
 * Dokular bir kez yüklenir; çizimde bellek ayrılmaz.
 */
import { hex, loadBitmap, type SpriteRenderer, type Tex } from '@dovus/render';

/** Sahne sanatının ekran genişliği (sahne pikseli). */
export const STAGE_SCREEN_W = 1920;

export type StageMeta = {
  floorY: number;
  stageW: number;
  grid: number;
  layers: { img: string; par: number; w: number }[];
  balloons: { img: string; x: number; y: number; par: number; w: number; h: number }[];
  /** pencere ışıklarının hazır durumları (orta katmanın sürümleri) */
  ortaStates: string[];
  fires: { x: number; y: number; par: number; s: number }[];
  crowd: { img: string; x: number; y: number; flip: boolean; w: number; h: number; ph: number }[];
};

export interface StageView {
  readonly meta: StageMeta;
  /**
   * camPx: kamera (sahne pikseli, 0..stageW-1920); t: kesirli sahne karesi (60 Hz);
   * k: arka tampon pikseli / sahne pikseli; ox, oy: sarsıntı (sahne pikseli).
   */
  draw(camPx: number, t: number, k: number, ox: number, oy: number): void;
  /** 60 Hz adım: canlandırmalar */
  step(frame: number): void;
  /** seyirciler sevinçle zıplar (sert vuruşlarda); power 0..1 */
  cheer(power: number): void;
  /** dokuları bırak */
  release(): void;
}

/** sabit çizim seçenekleri (karede nesne üretilmesin) */
const PIX = { pixel: true } as const;
const PIX_FLIP = { pixel: true, flip: true } as const;
const GLOW_OPT: { add: boolean; alpha: number } = { add: true, alpha: 1 };

type Balloon = { img: Tex; x: number; y: number; par: number; ph: number; vx: number; vy: number };
type Bird = { x: number; y: number; vx: number; ph: number };
type Crowd = StageMeta['crowd'][number] & { im: Tex; jump: number; vj: number; delay: number; power: number };

function off(par: number, cam: number, stageW: number): number {
  const span = stageW - STAGE_SCREEN_W;
  return (span / 2) * (1 - par) + cam * par;
}

/** Yumuşak radyal parıltıyı bir kez çiz (dokuya dönüştürülür). */
export function glowCanvas(r: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = r * 2;
  c.height = r * 2;
  const g = c.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [at, col] of stops) gr.addColorStop(at, col);
    g.fillStyle = gr;
    g.fillRect(0, 0, r * 2, r * 2);
  }
  return c;
}

/** base: sahne klasörü, sonunda "/" ile (ör. "/sahneler/kapadokya/"). */
export async function loadStage(r: SpriteRenderer, base: string): Promise<StageView> {
  const res = await fetch(`${base}sahne.json`);
  if (!res.ok) throw new Error('Sahne verisi yüklenemedi');
  const meta = (await res.json()) as StageMeta;
  const owned: Tex[] = [];
  const tex = async (src: string): Promise<Tex> => {
    const t = r.texture(await loadBitmap(base + src));
    owned.push(t);
    return t;
  };
  const layerImg = (name: string) => meta.layers.find((l) => l.img.startsWith(name));
  const [man, zemin, ortaStates] = await Promise.all([
    tex(layerImg('sahne_manzara')?.img ?? 'sahne_manzara.webp'),
    tex(layerImg('sahne_zemin')?.img ?? 'sahne_zemin.webp'),
    Promise.all(meta.ortaStates.map(tex)),
  ]);
  const pMan = layerImg('sahne_manzara')?.par ?? 0.4;
  const pOrta = layerImg('sahne_orta')?.par ?? 0.75;
  const pZem = layerImg('sahne_zemin')?.par ?? 1;
  const balloons: Balloon[] = await Promise.all(
    meta.balloons.map(async (b, i) => ({
      img: await tex(b.img),
      x: b.x,
      y: b.y + 150,
      par: b.par,
      ph: i * 1.37,
      vx: 0.05 + (i % 4) * 0.02,
      vy: -0.04 - (i % 3) * 0.015,
    })),
  );
  const crowd: Crowd[] = await Promise.all(
    meta.crowd.map(async (c) => ({ ...c, im: await tex(c.img), jump: 0, vj: 0, delay: 0, power: 0 })),
  );
  const sun = r.texture(
    glowCanvas(260, [
      [0, 'rgba(255,220,140,1)'],
      [1, 'rgba(255,160,90,0)'],
    ]),
  );
  const halo = r.texture(
    glowCanvas(90, [
      [0, 'rgba(255,170,60,1)'],
      [1, 'rgba(255,120,40,0)'],
    ]),
  );
  owned.push(sun, halo);
  // kuş havuzu: önceden ayrılır, karede nesne üretilmez
  const birds: Bird[] = Array.from({ length: 12 }, () => ({ x: Number.POSITIVE_INFINITY, y: 0, vx: 0, ph: 0 }));
  let nextBirds = 240;
  let lightState = 0;
  let nextLight = 0;
  const G = meta.grid;
  const F0 = hex('#fff6c8');
  const F1 = hex('#ffd04a');
  const F2 = hex('#ff8a1e');
  const F3 = hex('#d8401a');
  const BIRD = hex('#2a1426');

  /** piksel ızgarasına oturan küçük alev (her "piksel" G×G sahne pikseli) */
  function flame(x: number, y: number, t: number, seed: number, k: number): void {
    const rows = 9;
    const tt = Math.floor(t);
    for (let row = 0; row < rows; row++) {
      const q = tt * 0.35 + seed + row * 0.9;
      const wob = Math.round(Math.sin(q) * (row / rows) * 1.6);
      const half = Math.max(0, Math.round((rows - row) * 0.45 + Math.sin(q * 1.7) * 0.6));
      for (let c = -half; c <= half; c++) {
        const edge = Math.abs(c) / (half + 0.01);
        const col = row < 3 && edge < 0.5 ? F0 : edge < 0.45 ? F1 : edge < 0.8 ? F2 : F3;
        r.rect((x + (c + wob) * G) * k, (y - row * G) * k, G * k, G * k, col[0], col[1], col[2]);
      }
    }
  }

  function img(t: Tex, x: number, y: number, k: number, flip = false): void {
    r.quad(t, 0, 0, t.w, t.h, x * k, y * k, t.w * k, t.h * k, flip ? PIX_FLIP : PIX);
  }

  return {
    meta,
    release() {
      for (const t of owned) r.release(t);
      owned.length = 0;
    },
    cheer(power) {
      for (let i = 0; i < crowd.length; i++) {
        const c = crowd[i];
        if (!c) continue;
        if (c.jump === 0 && c.vj === 0) c.delay = 2 + ((i * 5) % 11);
        c.power = power;
      }
    },
    step(frame) {
      for (const c of crowd) {
        if (c.delay > 0) {
          c.delay--;
          if (c.delay === 0) c.vj = -(7 + c.power * 5);
        }
        if (c.vj !== 0 || c.jump < 0) {
          c.jump += c.vj;
          c.vj += 1.3;
          if (c.jump >= 0) {
            c.jump = 0;
            c.vj = 0;
          }
        }
      }
      for (const b of balloons) {
        b.x += b.vx;
        b.y += b.vy;
        if (b.y < -260) b.y = 420 + (b.ph % 1) * 120;
        if (b.x > meta.stageW + 200) b.x = -200;
      }
      if (frame >= nextBirds) {
        const n = 5 + (frame % 4);
        for (let i = 0; i < n && i < birds.length; i++) {
          const b = birds[i];
          if (!b) continue;
          b.x = -60 - i * 38 - (i % 2) * 20;
          b.y = 120 + (frame % 140) + (i % 3) * 18;
          b.vx = 2.2 + (i % 3) * 0.2;
          b.ph = i;
        }
        nextBirds = frame + 900 + ((frame * 7) % 600);
      }
      for (const b of birds) if (b.x < meta.stageW + 100) b.x += b.vx;
      // pencere ışıkları: düzensiz aralıklarla hazır durumlar arasında geçiş
      if (frame >= nextLight && ortaStates.length) {
        lightState = (lightState + 1 + (frame % 3)) % ortaStates.length;
        nextLight = frame + 7 + ((frame * 13) % 11);
      }
    },
    draw(cam, t, k, ox, oy) {
      const frac = t - Math.floor(t);
      const W = meta.stageW;
      const so = off(pMan, cam, W);
      img(man, -so + ox, oy, k);
      // gün batımı parıltısı (hazır doku, yavaş nabız)
      GLOW_OPT.alpha = 0.16 + Math.sin(t / 90) * 0.05;
      r.quad(sun, 0, 0, sun.w, sun.h, (1530 - so + ox - 260) * k, (165 + oy - 260) * k, sun.w * k, sun.h * k, GLOW_OPT);
      for (const b of balloons) {
        const bx = b.x + b.vx * frac - off(b.par, cam, W) + Math.sin(t / 70 + b.ph) * 4 + ox;
        const by = b.y + b.vy * frac + Math.sin(t / 55 + b.ph) * 3 + oy;
        img(b.img, bx, by, k);
      }
      const bo = off(0.5, cam, W);
      const gk = G * k;
      for (const b of birds) {
        if (b.x >= W + 100) continue;
        const bx = (b.x + b.vx * frac - bo + ox) * k;
        const by = (b.y + Math.sin(t / 12 + b.ph) * 4 + oy) * k;
        const up = Math.floor(t / 8 + b.ph) % 2 === 0;
        const c0 = BIRD[0];
        const c1 = BIRD[1];
        const c2 = BIRD[2];
        r.rect(bx, by, gk, gk, c0, c1, c2);
        r.rect(bx - gk, by + (up ? -gk : gk), gk, gk, c0, c1, c2);
        r.rect(bx + gk, by + (up ? -gk : gk), gk, gk, c0, c1, c2);
        r.rect(bx - 2 * gk, by + (up ? -2 * gk : gk), gk, gk, c0, c1, c2);
        r.rect(bx + 2 * gk, by + (up ? -2 * gk : gk), gk, gk, c0, c1, c2);
      }
      const orta = ortaStates[lightState];
      if (orta) img(orta, -off(pOrta, cam, W) + ox, oy, k);
      for (let i = 0; i < meta.fires.length; i++) {
        const f = meta.fires[i];
        if (!f) continue;
        const fx = Math.round((f.x - off(f.par, cam, W) + ox) / G) * G;
        const fy = Math.round((f.y + oy) / G) * G;
        if (fx < -100 || fx > STAGE_SCREEN_W + 100) continue;
        GLOW_OPT.alpha = 0.35 + Math.sin(t / 6 + i) * 0.08;
        r.quad(halo, 0, 0, halo.w, halo.h, (fx - 90) * k, (fy - 102) * k, halo.w * k, halo.h * k, GLOW_OPT);
        flame(fx, fy, t, i * 3.1, k);
      }
      // seyirciler korkuluk duvarının arkasında: zeminden önce çizilir, duvar bellerini örter
      const zo = off(pZem, cam, W);
      for (const c of crowd) {
        const x = c.x - zo + ox;
        const bob = Math.round((Math.sin(t / 34 + c.ph) + 1) * 0.5) * G;
        const jy = Math.round(c.jump / G) * G;
        img(c.im, x, c.y - c.h + bob + jy + oy, k, c.flip);
      }
      img(zemin, -zo + ox, oy, k);
    },
  };
}
