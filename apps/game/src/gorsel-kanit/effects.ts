/** Kodla çizilen piksel efektler: vuruş kıvılcımı, şok dalgası, toz, parçacık, ekran flaşı. Hepsi tam sayı koordinatta. */

type Px = CanvasRenderingContext2D;

export type Effect = {
  kind: 'kivilcim_hafif' | 'kivilcim_agir' | 'dalga' | 'toz' | 'parca';
  x: number;
  y: number;
  dir: 1 | -1;
  t: number;
  life: number;
  vx?: number;
  vy?: number;
  col?: string;
};

const WHITE = '#fffdf2';
const GOLD = '#ffd75a';
const ORANGE = '#ff8a2a';
const RED = '#d8382a';
const DUST = ['#f4dcb4', '#dcbc90', '#b8946e'];

function block(g: Px, x: number, y: number, s: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), s, s);
}

/** Merkezden ışınlar: 2 piksellik bloklarla tırtıklı, el çizimi hissi. */
function rays(g: Px, cx: number, cy: number, n: number, len: number, inner: number, c: string, rot: number): void {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const l = i % 2 === 0 ? len : len * 0.6;
    for (let r = inner; r < l; r += 2) block(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2, c);
  }
}

function diamond(g: Px, cx: number, cy: number, r: number, c: string): void {
  g.fillStyle = c;
  for (let y = -r; y <= r; y++) {
    const w = r - Math.abs(y);
    g.fillRect(Math.round(cx - w), Math.round(cy + y), w * 2 + 1, 1);
  }
}

export function drawEffect(g: Px, e: Effect, cam: number): void {
  const x = Math.round(e.x - cam);
  const y = Math.round(e.y);
  const k = e.t / e.life;
  switch (e.kind) {
    case 'kivilcim_hafif': {
      const r = [5, 9, 11, 8, 5, 3][e.t] ?? 2;
      rays(g, x, y, 8, r * 2.2, r * 0.6, ORANGE, 0.3);
      diamond(g, x, y, r, GOLD);
      diamond(g, x, y, Math.max(1, r - 4), WHITE);
      break;
    }
    case 'kivilcim_agir': {
      const r = [8, 14, 18, 16, 12, 8, 5, 3][e.t] ?? 2;
      rays(g, x, y, 12, r * 2.8, r * 0.7, RED, 0.1);
      rays(g, x, y, 12, r * 2.1, r * 0.5, ORANGE, 0.1 + Math.PI / 12);
      diamond(g, x, y, r, GOLD);
      diamond(g, x, y, Math.max(1, r - 6), WHITE);
      break;
    }
    case 'dalga': {
      // ileri giden yay biçimli şok dalgası
      const rad = 18 + k * 70;
      const thick = Math.max(2, Math.round(10 * (1 - k)));
      for (let a = -1.05; a <= 1.05; a += 0.035) {
        const cx = x + e.dir * Math.cos(a) * rad;
        const cy = y + Math.sin(a) * rad * 1.25;
        for (let s = 0; s < thick; s += 2) {
          const c = s < 2 ? WHITE : s < 6 ? GOLD : ORANGE;
          block(g, cx - e.dir * s, cy, 2, c);
        }
      }
      if (e.t < 4) diamond(g, x, y, 14 - e.t * 3, WHITE);
      break;
    }
    case 'toz': {
      const r = 3 + k * 9;
      const c = DUST[Math.min(2, Math.floor(k * 3))] ?? '#dcbc90';
      g.fillStyle = c;
      for (let yy = -r; yy <= r * 0.5; yy++) {
        const w = Math.sqrt(Math.max(0, r * r - yy * yy)) * 1.6;
        for (let xx = -w; xx <= w; xx++) {
          // dama titreşimi ile sönme
          if (k > 0.5 && (Math.round(xx) + Math.round(yy)) % 2 !== 0) continue;
          g.fillRect(Math.round(x + xx), Math.round(y + yy), 1, 1);
        }
      }
      break;
    }
    case 'parca': {
      block(g, x, y, e.t < e.life / 2 ? 3 : 2, e.col ?? GOLD);
      break;
    }
  }
}

export function stepEffects(list: Effect[]): Effect[] {
  for (const e of list) {
    e.t++;
    if (e.kind === 'dalga') e.x += e.dir * 9;
    if (e.kind === 'parca') {
      e.x += e.vx ?? 0;
      e.y += e.vy ?? 0;
      e.vy = (e.vy ?? 0) + 0.35;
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
  cols = [WHITE, GOLD, ORANGE],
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
    const v = 2 + rnd() * 5;
    list.push({
      kind: 'parca',
      x,
      y,
      dir: 1,
      t: 0,
      life: 14 + Math.floor(rnd() * 10),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 3,
      col: cols[i % cols.length],
    });
  }
}
