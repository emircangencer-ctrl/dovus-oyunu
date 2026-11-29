/** HD efektler (1920×1080 tuval): parlayan vuruş kıvılcımı, enerji topu, toz, kıvılcım parçacıkları. */

type G = CanvasRenderingContext2D;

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

function glowDisc(g: G, x: number, y: number, r: number, inner: string, outer: string, alpha: number): void {
  const grd = g.createRadialGradient(x, y, 0, x, y, r);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, outer);
  grd.addColorStop(1, outer.replace(/[\d.]+\)$/, '0)'));
  g.globalAlpha = alpha;
  g.fillStyle = grd;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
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

export function drawEffect(g: G, e: Effect, cam: number): void {
  const x = e.x - cam;
  const y = e.y;
  const k = e.t / e.life;
  g.save();
  g.globalCompositeOperation = e.kind === 'toz' ? 'source-over' : 'lighter';
  switch (e.kind) {
    case 'kivilcim_hafif': {
      const s = e.t < 2 ? 0.7 + e.t * 0.3 : 1.3 - k;
      glowDisc(g, x, y, 70 * s, 'rgba(255,255,240,1)', 'rgba(255,200,80,0.8)', 1 - k * 0.6);
      star(g, x, y, 6, 64 * s, 14 * s, 0.3 + e.t * 0.05, 'rgba(255,240,200,0.95)');
      break;
    }
    case 'kivilcim_agir': {
      const s = e.t < 2 ? 0.8 + e.t * 0.35 : 1.5 - k;
      glowDisc(g, x, y, 130 * s, 'rgba(255,255,255,1)', 'rgba(255,150,40,0.85)', 1 - k * 0.5);
      star(g, x, y, 8, 120 * s, 22 * s, 0.1, 'rgba(255,120,40,0.9)');
      star(g, x, y, 8, 86 * s, 16 * s, 0.1 + Math.PI / 8, 'rgba(255,245,210,0.95)');
      break;
    }
    case 'ates_topu': {
      // enerji topu: belirgin mavi gövde + arkaya uzanan alev izi (normal karışım), üstüne parlak çekirdek (ışık karışımı)
      const fl = 1 + 0.07 * Math.sin(e.t * 1.9);
      const grow = Math.min(1, 0.45 + e.t * 0.14);
      const r = (e.r ?? 60) * fl * grow;
      const d = e.dir;
      g.globalCompositeOperation = 'source-over';
      // alev izi: topun arkasında incelen damla
      const tail = g.createLinearGradient(x, y, x - d * r * 3.2, y);
      tail.addColorStop(0, 'rgba(60,140,255,0.75)');
      tail.addColorStop(1, 'rgba(60,140,255,0)');
      g.fillStyle = tail;
      const wob = Math.sin(e.t * 0.9) * r * 0.12;
      g.beginPath();
      g.moveTo(x, y - r * 0.92);
      g.quadraticCurveTo(x - d * r * 1.6, y - r * 0.75 + wob, x - d * r * 3.2, y + wob);
      g.quadraticCurveTo(x - d * r * 1.6, y + r * 0.75 + wob, x, y + r * 0.92);
      g.closePath();
      g.fill();
      // gövde
      const body = g.createRadialGradient(x + d * r * 0.15, y - r * 0.1, r * 0.1, x, y, r);
      body.addColorStop(0, 'rgba(255,255,255,1)');
      body.addColorStop(0.35, 'rgba(170,225,255,1)');
      body.addColorStop(0.75, 'rgba(50,130,255,0.95)');
      body.addColorStop(1, 'rgba(25,70,200,0)');
      g.fillStyle = body;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      // dönen beyaz yaylar
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(235,250,255,0.9)';
      g.lineWidth = Math.max(3, r * 0.08);
      for (let i = 0; i < 3; i++) {
        const a = e.t * 0.5 + (i * Math.PI * 2) / 3;
        g.beginPath();
        g.ellipse(x, y, r * 0.82, r * 0.55, a, 0, 1.6);
        g.stroke();
      }
      g.globalCompositeOperation = 'lighter';
      glowDisc(g, x, y, r * 1.9, 'rgba(160,215,255,0.55)', 'rgba(60,140,255,0.3)', 0.8);
      glowDisc(g, x, y, r * 0.55, 'rgba(255,255,255,1)', 'rgba(210,240,255,0.8)', 1);
      break;
    }
    case 'toz': {
      const r = (e.r ?? 24) * (0.6 + k * 1.4);
      g.globalAlpha = 0.55 * (1 - k);
      const grd = g.createRadialGradient(x, y - r * 0.3, 0, x, y - r * 0.3, r);
      grd.addColorStop(0, 'rgba(244,222,184,1)');
      grd.addColorStop(1, 'rgba(220,188,144,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(x, y - r * 0.3, r * 1.6, r, 0, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'parca': {
      g.fillStyle = e.col ?? '#ffd75a';
      g.globalAlpha = 1 - k;
      g.beginPath();
      g.arc(x, y, e.t < e.life / 2 ? 5 : 3, 0, Math.PI * 2);
      g.fill();
      break;
    }
  }
  g.restore();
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
