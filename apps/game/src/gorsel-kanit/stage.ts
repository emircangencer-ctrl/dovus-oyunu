/**
 * Canlı Kapadokya arenası: paralaks katmanlar (keskin piksel), süzülen balonlar, titreyen pencere ışıkları,
 * mangal alevleri, gün batımı parıltısı, geçen kuşlar ve korkuluk arkasında tepki veren seyirciler.
 *
 * Tüm görseller ekran kartında (WebGL dokusu), bir kez yüklenir. Pencere ışıkları 4 hazır resim arasında
 * geçer; parıltılar yüklemede bir kez çizilir. Canlandırmalar kesirli kare sayısıyla çizilir: 60 Hz üstü
 * ekranlarda da akıcı.
 */
import { loadImage, type StageMeta } from './assets';
import { type Gl, hex, type Tex } from './gl';

const SW = 1920;

type Balloon = { img: Tex; x: number; y: number; par: number; ph: number; vx: number; vy: number };
type Bird = { x: number; y: number; vx: number; ph: number };

export type Stage = {
  meta: StageMeta;
  /** kamera: 0..(stageW-1920); t: kesirli sahne karesi (60 Hz) */
  draw(cam: number, t: number, ox: number, oy: number): void;
  step(frame: number): void;
  /** seyirciler sevinçle zıplar (sert vuruşlarda) */
  cheer(power: number): void;
};

function off(par: number, cam: number, stageW: number): number {
  const span = stageW - SW;
  return Math.round((span / 2) * (1 - par) + cam * par);
}

/** yumuşak radyal parıltıyı bir kez çiz (dokuya dönüştürülür) */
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

export async function loadStage(gl: Gl): Promise<Stage> {
  const res = await fetch('/gorsel-kanit/sahne.json');
  if (!res.ok) throw new Error('Sahne verisi yüklenemedi');
  const meta = (await res.json()) as StageMeta;
  const tex = async (src: string) => gl.texture(await loadImage(src), { nearest: true });
  const [man, zemin] = await Promise.all([tex('sahne_manzara.png'), tex('sahne_zemin.png')]);
  const ortaStates = await Promise.all(meta.ortaStates.map(tex));
  const pars = Object.fromEntries(meta.layers.map((l) => [l.img, l.par]));
  const pMan = pars['sahne_manzara.png'] ?? 0.4;
  const pOrta = pars['sahne_orta.png'] ?? 0.75;
  const pZem = pars['sahne_zemin.png'] ?? 1;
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
  const crowd = await Promise.all(
    meta.crowd.map(async (c) => ({ ...c, im: await tex(c.img), jump: 0, vj: 0, delay: 0, power: 0 })),
  );
  const sun = gl.texture(
    glowCanvas(260, [
      [0, 'rgba(255,220,140,1)'],
      [1, 'rgba(255,160,90,0)'],
    ]),
  );
  const halo = gl.texture(
    glowCanvas(90, [
      [0, 'rgba(255,170,60,1)'],
      [1, 'rgba(255,120,40,0)'],
    ]),
  );
  const birds: Bird[] = [];
  let nextBirds = 240;
  let lightState = 0;
  let nextLight = 0;
  const G = meta.grid;
  const FLAME = ['#fff6c8', '#ffd04a', '#ff8a1e', '#d8401a'].map(hex);
  const BIRD = hex('#2a1426');

  /** piksel ızgarasına oturan küçük alev (her "piksel" G×G) */
  function flame(x: number, y: number, t: number, seed: number): void {
    const rows = 9;
    const tt = Math.floor(t);
    for (let r = 0; r < rows; r++) {
      const q = tt * 0.35 + seed + r * 0.9;
      const wob = Math.round(Math.sin(q) * (r / rows) * 1.6);
      const half = Math.max(0, Math.round((rows - r) * 0.45 + Math.sin(q * 1.7) * 0.6));
      for (let c = -half; c <= half; c++) {
        const edge = Math.abs(c) / (half + 0.01);
        const col =
          (r < 3 && edge < 0.5 ? FLAME[0] : edge < 0.45 ? FLAME[1] : edge < 0.8 ? FLAME[2] : FLAME[3]) ?? BIRD;
        gl.rect(x + (c + wob) * G, y - r * G, G, G, col[0], col[1], col[2]);
      }
    }
  }

  return {
    meta,
    cheer(power) {
      for (const [i, c] of crowd.entries()) {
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
        for (let i = 0; i < n; i++) {
          birds.push({
            x: -60 - i * 38 - (i % 2) * 20,
            y: 120 + (frame % 140) + (i % 3) * 18,
            vx: 2.2 + (i % 3) * 0.2,
            ph: i,
          });
        }
        nextBirds = frame + 900 + ((frame * 7) % 600);
      }
      for (const b of birds) b.x += b.vx;
      while (birds.length && (birds[0]?.x ?? 0) > meta.stageW + 100) birds.shift();
      // pencere ışıkları: düzensiz aralıklarla hazır durumlar arasında geçiş
      if (frame >= nextLight && ortaStates.length) {
        lightState = (lightState + 1 + (frame % 3)) % ortaStates.length;
        nextLight = frame + 7 + ((frame * 13) % 11);
      }
    },
    draw(cam, t, ox, oy) {
      const frac = t - Math.floor(t);
      gl.image(man, -off(pMan, cam, meta.stageW) + ox, oy);
      // gün batımı parıltısı (hazır doku, yavaş nabız)
      const so = off(pMan, cam, meta.stageW);
      gl.image(sun, 1530 - so + ox - 260, 165 + oy - 260, { add: true, alpha: 0.16 + Math.sin(t / 90) * 0.05 });
      for (const b of balloons) {
        const bx = Math.round(b.x + b.vx * frac - off(b.par, cam, meta.stageW) + Math.sin(t / 70 + b.ph) * 4 + ox);
        const by = Math.round(b.y + b.vy * frac + Math.sin(t / 55 + b.ph) * 3 + oy);
        gl.image(b.img, bx, by);
      }
      for (const b of birds) {
        const bx = Math.round(b.x + b.vx * frac - off(0.5, cam, meta.stageW) + ox);
        const by = Math.round(b.y + Math.sin(t / 12 + b.ph) * 4 + oy);
        const up = Math.floor(t / 8 + b.ph) % 2 === 0;
        const [r, g, bl] = BIRD;
        gl.rect(bx, by, G, G, r, g, bl);
        gl.rect(bx - G, by + (up ? -G : G), G, G, r, g, bl);
        gl.rect(bx + G, by + (up ? -G : G), G, G, r, g, bl);
        gl.rect(bx - 2 * G, by + (up ? -2 * G : G), G, G, r, g, bl);
        gl.rect(bx + 2 * G, by + (up ? -2 * G : G), G, G, r, g, bl);
      }
      const orta = ortaStates[lightState];
      if (orta) gl.image(orta, -off(pOrta, cam, meta.stageW) + ox, oy);
      for (const [i, f] of meta.fires.entries()) {
        const fx = Math.round((f.x - off(f.par, cam, meta.stageW) + ox) / G) * G;
        const fy = Math.round((f.y + oy) / G) * G;
        if (fx < -100 || fx > SW + 100) continue;
        gl.image(halo, fx - 90, fy - 102, { add: true, alpha: 0.35 + Math.sin(t / 6 + i) * 0.08 });
        flame(fx, fy, t, i * 3.1);
      }
      // seyirciler korkuluk duvarının arkasında: zeminden önce çizilir, duvar bellerini örter
      const zo = off(pZem, cam, meta.stageW);
      for (const c of crowd) {
        const x = Math.round(c.x - zo + ox);
        const bob = Math.round((Math.sin(t / 34 + c.ph) + 1) * 0.5) * G;
        const jy = Math.round(c.jump / G) * G;
        gl.image(c.im, x, c.y - c.h + bob + jy + oy, { flip: c.flip });
      }
      gl.image(zemin, -zo + ox, oy);
    },
  };
}
