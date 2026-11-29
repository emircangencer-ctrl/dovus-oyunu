/**
 * Canlı Kapadokya arenası: paralaks katmanlar (keskin piksel), süzülen balonlar, titreyen pencere ışıkları,
 * mangal alevleri, gün batımı parıltısı ve ara sıra geçen kuş sürüsü.
 */
import { loadImage, type StageMeta } from './assets';

const SW = 1920;

type Balloon = { img: HTMLImageElement; x: number; y: number; par: number; ph: number; vx: number; vy: number };
type Bird = { x: number; y: number; vx: number; ph: number };

export type Stage = {
  meta: StageMeta;
  /** kamera: 0..(stageW-1920) */
  draw(g: CanvasRenderingContext2D, cam: number, frame: number, ox: number, oy: number): void;
  step(frame: number): void;
  /** seyirciler sevinçle zıplar (sert vuruşlarda) */
  cheer(power: number): void;
};

function off(par: number, cam: number, stageW: number): number {
  const span = stageW - SW;
  return Math.round((span / 2) * (1 - par) + cam * par);
}

export async function loadStage(): Promise<Stage> {
  const res = await fetch('/gorsel-kanit/sahne.json');
  if (!res.ok) throw new Error('Sahne verisi yüklenemedi');
  const meta = (await res.json()) as StageMeta;
  const layers = await Promise.all(meta.layers.map(async (l) => ({ ...l, im: await loadImage(l.img) })));
  const glows = await Promise.all(meta.glow.map(async (l) => ({ ...l, im: await loadImage(l.img) })));
  const balloons: Balloon[] = await Promise.all(
    meta.balloons.map(async (b, i) => ({
      img: await loadImage(b.img),
      x: b.x,
      y: b.y + 150,
      par: b.par,
      ph: i * 1.37,
      vx: 0.05 + (i % 4) * 0.02,
      vy: -0.04 - (i % 3) * 0.015,
    })),
  );
  const crowd = await Promise.all(
    (meta.crowd ?? []).map(async (c) => ({ ...c, im: await loadImage(c.img), jump: 0, vj: 0, delay: 0, power: 0 })),
  );
  const birds: Bird[] = [];
  let nextBirds = 240;
  const G = meta.grid;

  /** piksel ızgarasına oturan küçük alev (her "piksel" G×G) */
  function flame(g: CanvasRenderingContext2D, x: number, y: number, frame: number, seed: number): void {
    const rows = 9;
    for (let r = 0; r < rows; r++) {
      const t = frame * 0.35 + seed + r * 0.9;
      const wob = Math.round(Math.sin(t) * (r / rows) * 1.6);
      const half = Math.max(0, Math.round((rows - r) * 0.45 + Math.sin(t * 1.7) * 0.6));
      for (let c = -half; c <= half; c++) {
        const edge = Math.abs(c) / (half + 0.01);
        const hot = r < 3 && edge < 0.5 ? '#fff6c8' : edge < 0.45 ? '#ffd04a' : edge < 0.8 ? '#ff8a1e' : '#d8401a';
        g.fillStyle = hot;
        g.fillRect(x + (c + wob) * G, y - r * G, G, G);
      }
    }
  }

  return {
    meta,
    cheer(power) {
      for (const [i, c] of crowd.entries()) {
        if (c.jump === 0 && c.vj === 0) c.delay = 2 + i * 3 + (i % 2) * 4;
        c.power = power;
      }
    },
    step(frame) {
      for (const c of crowd) {
        if (c.delay > 0) {
          c.delay--;
          if (c.delay === 0) c.vj = -(6 + c.power * 4);
        }
        if (c.vj !== 0 || c.jump < 0) {
          c.jump += c.vj;
          c.vj += 1.2;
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
    },
    draw(g, cam, frame, ox, oy) {
      g.imageSmoothingEnabled = false;
      const [man, orta, zemin] = layers;
      if (man) g.drawImage(man.im, -off(man.par, cam, meta.stageW) + ox, oy);
      // gün batımı parıltısı (güneşin üstünde yavaş nabız)
      const so = off(0.4, cam, meta.stageW);
      const sun = g.createRadialGradient(1530 - so + ox, 165 + oy, 10, 1530 - so + ox, 165 + oy, 260);
      const p = 0.16 + Math.sin(frame / 90) * 0.05;
      sun.addColorStop(0, `rgba(255,220,140,${p})`);
      sun.addColorStop(1, 'rgba(255,160,90,0)');
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = sun;
      g.fillRect(0, 0, SW, 520);
      g.globalCompositeOperation = 'source-over';
      // balonlar (uzaklığa göre paralaks, hafif salınım)
      for (const b of balloons) {
        const bx = Math.round(b.x - off(b.par, cam, meta.stageW) + Math.sin(frame / 70 + b.ph) * 4 + ox);
        const by = Math.round(b.y + Math.sin(frame / 55 + b.ph) * 3 + oy);
        g.drawImage(b.img, bx, by);
      }
      // kuşlar: 2 karelik kanat çırpma
      g.fillStyle = '#2a1426';
      for (const b of birds) {
        const bx = Math.round(b.x - off(0.5, cam, meta.stageW) + ox);
        const by = Math.round(b.y + Math.sin(frame / 12 + b.ph) * 4 + oy);
        const up = Math.floor(frame / 8 + b.ph) % 2 === 0;
        g.fillRect(bx, by, G, G);
        g.fillRect(bx - G, by + (up ? -G : G), G, G);
        g.fillRect(bx + G, by + (up ? -G : G), G, G);
        g.fillRect(bx - 2 * G, by + (up ? -2 * G : G), G, G);
        g.fillRect(bx + 2 * G, by + (up ? -2 * G : G), G, G);
      }
      if (orta) {
        const o = off(orta.par, cam, meta.stageW);
        g.drawImage(orta.im, -o + ox, oy);
        // pencere ışıkları: 3 grup, farklı titreme
        g.globalCompositeOperation = 'lighter';
        for (const l of glows) {
          const t = frame / 60;
          g.globalAlpha = Math.max(
            0,
            0.45 + 0.25 * Math.sin(t * 2.3 + l.phase) + 0.15 * Math.sin(t * 7.1 + l.phase * 3),
          );
          g.drawImage(l.im, -off(l.par, cam, meta.stageW) + ox, oy);
        }
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        // mangal alevleri + sıcak hale
        for (const [i, f] of meta.fires.entries()) {
          const fx = Math.round((f.x - off(f.par, cam, meta.stageW) + ox) / G) * G;
          const fy = Math.round((f.y + oy) / G) * G;
          g.globalCompositeOperation = 'lighter';
          const h = g.createRadialGradient(fx, fy - 12, 4, fx, fy - 12, 90);
          h.addColorStop(0, `rgba(255,170,60,${0.35 + Math.sin(frame / 6 + i) * 0.08})`);
          h.addColorStop(1, 'rgba(255,120,40,0)');
          g.fillStyle = h;
          g.fillRect(fx - 90, fy - 102, 180, 180);
          g.globalCompositeOperation = 'source-over';
          flame(g, fx, fy, frame, i * 3.1);
        }
      }
      if (zemin) g.drawImage(zemin.im, -off(zemin.par, cam, meta.stageW) + ox, oy);
      // seyirciler: hafif nefes salınımı (1 piksel), vuruşlarda zıplama
      const zo = zemin ? off(zemin.par, cam, meta.stageW) : 0;
      for (const c of crowd) {
        const bob = Math.round((Math.sin(frame / 34 + c.ph) + 1) * 0.5) * G;
        const jy = Math.round(c.jump / G) * G;
        const x = Math.round(c.x - zo + ox);
        const y = c.y - c.h + bob + jy + oy;
        if (c.flip) {
          g.save();
          g.translate(x + c.w, y);
          g.scale(-1, 1);
          g.drawImage(c.im, 0, 0);
          g.restore();
        } else g.drawImage(c.im, x, y);
      }
      g.imageSmoothingEnabled = true;
    },
  };
}
