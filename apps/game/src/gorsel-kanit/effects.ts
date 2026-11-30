/** HD efektler (1920×1080 tuval): parlayan vuruş kıvılcımı, enerji topu, toz, kıvılcım parçacıkları. */

import { type Gl, hex, type Rgb, type SpriteOpts, type Tex } from './gl';

export type Effect = {
  kind: 'kivilcim_hafif' | 'kivilcim_agir' | 'ates_topu' | 'toz' | 'parca';
  x: number;
  y: number;
  dir: 1 | -1;
  t: number;
  life: number;
  vx?: number;
  vy?: number;
  col?: string;
  r?: number;
};

/**
 * Bütün efekt şekilleri açılışta tek bir dokuya (atlas) bir kez çizilir; oyun sırasında
 * ekran kartı bunları döndürüp boyutlandırarak tek çağrıda basar (her karede degrade hesabı yok).
 */
type Cell = { x: number; y: number; w: number; h: number; fit: number };
type CellName =
  | 'isikSari'
  | 'isikTuruncu'
  | 'isikMavi'
  | 'isikCekirdek'
  | 'yildiz6'
  | 'yildiz8a'
  | 'yildiz8b'
  | 'top'
  | 'iz'
  | 'yay'
  | 'toz'
  | 'nokta';
export type FxAtlas = { t: Tex; cells: Record<CellName, Cell> };

const C = 256;
const R = C / 2;
const STAR_FIT = 0.98;
const ARC_RX = 0.82;
const ARC_RY = 0.55;
const ARC_LW = 0.08;
/** ışık parçalarının örtme oranı: 0 tam ışık, 1 normal boya */
const GLOW = 0.55;

type G = CanvasRenderingContext2D;

function disc(g: G, cx: number, cy: number, r: number, stops: [number, string][]): void {
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [o, c] of stops) grd.addColorStop(o, c);
  g.fillStyle = grd;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
}

function glowStops(inner: string, outer: string): [number, string][] {
  return [
    [0, inner],
    [0.35, outer],
    [1, outer.replace(/[\d.]+\)$/, '0)')],
  ];
}

function star(g: G, x: number, y: number, n: number, rOut: number, rIn: number, rot: number, fill: string): void {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut * (i % 4 === 0 ? 1 : 0.7) : rIn;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

export function bakeFx(gl: Gl): FxAtlas {
  const cv = document.createElement('canvas');
  cv.width = 4 * C;
  cv.height = 3 * C;
  const g = cv.getContext('2d');
  if (!g) throw new Error('2D bağlam yok');
  const cell = (col: number, row: number, w = C, h = C, fit = 1): Cell => ({ x: col * C, y: row * C, w, h, fit });
  const cells: Record<CellName, Cell> = {
    isikSari: cell(0, 0),
    isikTuruncu: cell(1, 0),
    isikMavi: cell(2, 0),
    isikCekirdek: cell(3, 0),
    yildiz6: cell(0, 1, C, C, STAR_FIT),
    yildiz8a: cell(1, 1, C, C, STAR_FIT),
    yildiz8b: cell(2, 1, C, C, STAR_FIT),
    top: cell(3, 1),
    iz: cell(0, 2, 252, Math.round((252 / 3.2) * 1.84)),
    yay: cell(1, 2, Math.ceil(2 * R * (ARC_RX + ARC_LW)) + 4, Math.ceil(2 * R * (ARC_RY + ARC_LW)) + 4),
    toz: cell(2, 2),
    nokta: cell(3, 2, 32, 32, 15 / 16),
  };
  const mid = (c: Cell) => [c.x + c.w / 2, c.y + c.h / 2] as const;
  const glow = (c: Cell, inner: string, outer: string) => disc(g, ...mid(c), R, glowStops(inner, outer));
  glow(cells.isikSari, 'rgba(255,255,240,1)', 'rgba(255,200,80,0.8)');
  glow(cells.isikTuruncu, 'rgba(255,255,255,1)', 'rgba(255,150,40,0.85)');
  glow(cells.isikMavi, 'rgba(160,215,255,0.55)', 'rgba(60,140,255,0.3)');
  glow(cells.isikCekirdek, 'rgba(255,255,255,1)', 'rgba(210,240,255,0.8)');
  const ro = R * STAR_FIT;
  star(g, ...mid(cells.yildiz6), 6, ro, ro * (14 / 64), 0, 'rgba(255,240,200,0.95)');
  star(g, ...mid(cells.yildiz8a), 8, ro, ro * (22 / 120), 0.1, 'rgba(255,120,40,0.9)');
  star(g, ...mid(cells.yildiz8b), 8, ro, ro * (16 / 86), 0.1 + Math.PI / 8, 'rgba(255,245,210,0.95)');
  {
    // enerji topu gövdesi (sağa giden top için; sola giderken aynalanır)
    const [x, y] = mid(cells.top);
    const body = g.createRadialGradient(x + R * 0.15, y - R * 0.1, R * 0.1, x, y, R);
    body.addColorStop(0, 'rgba(255,255,255,1)');
    body.addColorStop(0.35, 'rgba(170,225,255,1)');
    body.addColorStop(0.75, 'rgba(50,130,255,0.95)');
    body.addColorStop(1, 'rgba(25,70,200,0)');
    g.fillStyle = body;
    g.beginPath();
    g.arc(x, y, R, 0, Math.PI * 2);
    g.fill();
  }
  {
    // alev izi: topun merkezi hücrenin sağ kenarında, iz sola doğru incelir
    const c = cells.iz;
    const r = c.w / 3.2;
    const x = c.x + c.w;
    const y = c.y + c.h / 2;
    const tail = g.createLinearGradient(x, y, c.x, y);
    tail.addColorStop(0, 'rgba(60,140,255,0.75)');
    tail.addColorStop(1, 'rgba(60,140,255,0)');
    g.fillStyle = tail;
    g.beginPath();
    g.moveTo(x, y - r * 0.92);
    g.quadraticCurveTo(x - r * 1.6, y - r * 0.75, c.x, y);
    g.quadraticCurveTo(x - r * 1.6, y + r * 0.75, x, y + r * 0.92);
    g.closePath();
    g.fill();
  }
  {
    const [x, y] = mid(cells.yay);
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(235,250,255,0.9)';
    g.lineWidth = R * ARC_LW;
    g.beginPath();
    g.ellipse(x, y, R * ARC_RX, R * ARC_RY, 0, 0, 1.6);
    g.stroke();
  }
  {
    const [x, y] = mid(cells.toz);
    disc(g, x, y, R, [
      [0, 'rgba(244,222,184,1)'],
      [1, 'rgba(220,188,144,0)'],
    ]);
  }
  {
    const c = cells.nokta;
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(c.x + 16, c.y + 16, 15, 0, Math.PI * 2);
    g.fill();
  }
  return { t: gl.texture(cv), cells };
}

const rgbCache = new Map<string, Rgb>();
function rgbOf(col: string): Rgb {
  let c = rgbCache.get(col);
  if (!c) {
    c = hex(col);
    rgbCache.set(col, c);
  }
  return c;
}

/** Hücreyi (cx,cy) merkezli, r yarıçapında çiz (hücrenin en-boy oranı korunur). */
function put(gl: Gl, A: FxAtlas, name: CellName, cx: number, cy: number, r: number, o: SpriteOpts = {}): void {
  const c = A.cells[name];
  const s = r / ((Math.max(c.w, c.h) / 2) * c.fit);
  gl.sprite(A.t, c.x, c.y, c.w, c.h, cx, cy, c.w * s, c.h * s, o);
}

/** Bir efekti çiz. a: son oyun adımından bu yana geçen kesir (hareketli parçalar yumuşak kaysın). */
export function drawEffect(gl: Gl, A: FxAtlas, e: Effect, cam: number, a: number): void {
  const x = e.x - cam;
  const y = e.y;
  const k = e.t / e.life;
  const back = 1 - a;
  switch (e.kind) {
    case 'kivilcim_hafif': {
      const s = e.t < 2 ? 0.7 + e.t * 0.3 : 1.3 - k;
      put(gl, A, 'isikSari', x, y, 70 * s, { alpha: 1 - k * 0.6, cover: GLOW });
      put(gl, A, 'yildiz6', x, y, 64 * s, { rot: 0.3 + e.t * 0.05, cover: GLOW });
      break;
    }
    case 'kivilcim_agir': {
      const s = e.t < 2 ? 0.8 + e.t * 0.35 : 1.5 - k;
      put(gl, A, 'isikTuruncu', x, y, 130 * s, { alpha: 1 - k * 0.5, cover: GLOW });
      put(gl, A, 'yildiz8a', x, y, 120 * s, { cover: GLOW });
      put(gl, A, 'yildiz8b', x, y, 86 * s, { cover: GLOW });
      break;
    }
    case 'ates_topu': {
      const d = e.dir;
      const bx = x - d * 17 * back;
      const fl = 1 + 0.07 * Math.sin(e.t * 1.9);
      const grow = Math.min(1, 0.45 + e.t * 0.14);
      const r = (e.r ?? 60) * fl * grow;
      const flip = d < 0;
      const wob = Math.sin(e.t * 0.9) * r * 0.06;
      const iz = A.cells.iz;
      gl.sprite(A.t, iz.x, iz.y, iz.w, iz.h, bx - d * r * 1.6, y + wob, r * 3.2, r * 1.84, { flip });
      put(gl, A, 'top', bx, y, r, { flip });
      for (let i = 0; i < 3; i++) {
        put(gl, A, 'yay', bx, y, (r * Math.max(A.cells.yay.w, A.cells.yay.h)) / C, {
          rot: e.t * 0.5 + (i * Math.PI * 2) / 3,
        });
      }
      put(gl, A, 'isikMavi', bx, y, r * 1.9, { alpha: 0.8, cover: GLOW });
      put(gl, A, 'isikCekirdek', bx, y, r * 0.55, { cover: GLOW });
      break;
    }
    case 'toz': {
      const r = (e.r ?? 24) * (0.6 + k * 1.4);
      put(gl, A, 'toz', x, y - r * 0.3, r, { alpha: 0.55 * (1 - k) });
      break;
    }
    case 'parca': {
      const px = x - (e.vx ?? 0) * back;
      const py = y - ((e.vy ?? 0) - 0.7) * back;
      put(gl, A, 'nokta', px, py, e.t < e.life / 2 ? 5 : 3, {
        alpha: 1 - k,
        rgb: rgbOf(e.col ?? '#ffd75a'),
        cover: GLOW,
      });
      break;
    }
  }
}

export function stepEffects(list: Effect[]): Effect[] {
  for (const e of list) {
    e.t++;
    if (e.kind === 'ates_topu') e.x += e.dir * 17;
    if (e.kind === 'parca') {
      e.x += e.vx ?? 0;
      e.y += e.vy ?? 0;
      e.vy = (e.vy ?? 0) + 0.7;
    }
  }
  return list.filter((e) => e.t < e.life);
}

export function burst(
  list: Effect[],
  x: number,
  y: number,
  n: number,
  seed: number,
  cols = ['#fffdf2', '#ffd75a', '#ff8a2a'],
): void {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1000) / 1000;
  };
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const v = 4 + rnd() * 10;
    list.push({
      kind: 'parca',
      x,
      y,
      dir: 1,
      t: 0,
      life: 14 + Math.floor(rnd() * 10),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 6,
      col: cols[i % cols.length],
    });
  }
}
