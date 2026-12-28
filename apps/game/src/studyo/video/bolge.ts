/**
 * İkili maske işlemleri (0/1, satır satır): bağlı bölgeler, genişletme/aşındırma, delik doldurma. Ekran kartının iyi
 * yapamadığı "bağlı mı" soruları burada, işlemcide; ağır piksel hesabı `anahtar.ts` ve `bitir.ts`'te.
 *
 * Hepsi satır parçaları üzerinden çalışır (bir satırdaki kesintisiz dolu aralık): figürün satırında birkaç parça vardır,
 * parça bulma ve doldurma tarayıcının kendi hızlı dizi işlemleridir. Piksel piksel yürümekten ~20 kat hızlı.
 */

type Bytes = Uint8Array<ArrayBuffer>;

/** `v` değerli parçalar: satır `row[y]..row[y+1]`, uçlar [s, e). */
type Runs = { row: Int32Array; s: number[]; e: number[] };

function runsOf(m: Uint8Array, w: number, h: number, v: 0 | 1): Runs {
  const row = new Int32Array(h + 1);
  const s: number[] = [];
  const e: number[] = [];
  const not = v ? 0 : 1;
  const total = w * h;
  let done = 0; // row[] yazılmış satır
  let i = m.indexOf(v, 0);
  while (i >= 0 && i < total) {
    const y = Math.floor(i / w);
    while (done < y) row[++done] = s.length;
    const base = y * w;
    let end = m.indexOf(not, i);
    if (end < 0 || end > base + w) end = base + w;
    s.push(i - base);
    e.push(end - base);
    i = m.indexOf(v, end);
  }
  while (done < h) row[++done] = s.length;
  return { row, s, e };
}

export type Labels = {
  /** piksel başına bölge no (0 boş) */
  lab: Int32Array;
  /** bölge sayısı; numaralar 1..n */
  n: number;
  area: Int32Array;
  /** [x0, y0, x1, y1) × (n + 1) */
  box: Int32Array;
  cx: Float32Array;
  cy: Float32Array;
};

/** Parçaları komşu satırlarla birleştirir; `touch` 1 çapraz komşuyu da sayar. Parça başına kök sırası. */
function join(r: Runs, h: number, touch: 0 | 1): Int32Array {
  const parent = Int32Array.from(r.s, (_, i) => i);
  const find = (a: number): number => {
    let x = a;
    while (parent[x] !== x) {
      parent[x] = parent[parent[x] as number] as number;
      x = parent[x] as number;
    }
    return x;
  };
  for (let y = 1; y < h; y++) {
    let p = r.row[y - 1] as number;
    const pEnd = r.row[y] as number;
    const cEnd = r.row[y + 1] as number;
    for (let c = pEnd; c < cEnd; c++) {
      const from = (r.s[c] as number) - touch;
      const to = (r.e[c] as number) + touch;
      while (p < pEnd && (r.e[p] as number) <= from) p++;
      for (let q = p; q < pEnd && (r.s[q] as number) < to; q++) {
        const a = find(c);
        const b = find(q);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
  }
  for (let i = 0; i < parent.length; i++) parent[i] = find(i);
  return parent;
}

/** Sekiz komşulukla bağlı bölgeler. */
export function labels(m: Uint8Array, w: number, h: number): Labels {
  const r = runsOf(m, w, h, 1);
  const root = join(r, h, 1);
  const id = new Int32Array(root.length);
  let n = 0;
  for (let i = 0; i < root.length; i++) if (root[i] === i) id[i] = ++n;
  const lab = new Int32Array(w * h);
  const area = new Int32Array(n + 1);
  const box = new Int32Array((n + 1) * 4);
  for (let l = 0; l <= n; l++) box.set([w, h, 0, 0], l * 4);
  const sx = new Float64Array(n + 1);
  const sy = new Float64Array(n + 1);
  for (let y = 0; y < h; y++)
    for (let i = r.row[y] as number; i < (r.row[y + 1] as number); i++) {
      const s = r.s[i] as number;
      const e = r.e[i] as number;
      const l = id[root[i] as number] as number;
      lab.fill(l, y * w + s, y * w + e);
      area[l] = (area[l] as number) + e - s;
      sx[l] = (sx[l] as number) + ((s + e - 1) * (e - s)) / 2;
      sy[l] = (sy[l] as number) + y * (e - s);
      const b = l * 4;
      if (s < (box[b] as number)) box[b] = s;
      if (y < (box[b + 1] as number)) box[b + 1] = y;
      if (e > (box[b + 2] as number)) box[b + 2] = e;
      box[b + 3] = y + 1;
    }
  const cx = Float32Array.from(sx, (v, l) => v / Math.max(area[l] as number, 1));
  const cy = Float32Array.from(sy, (v, l) => v / Math.max(area[l] as number, 1));
  return { lab, n, area, box, cx, cy };
}

/** En büyük bölgenin numarası (yoksa 0). */
export function largest(r: Labels): number {
  let best = 0;
  for (let l = 1; l <= r.n; l++) if (!best || (r.area[l] as number) > (r.area[best] as number)) best = l;
  return best;
}

export function keepLabel(lab: Int32Array, l: number): Bytes {
  const out = new Uint8Array(lab.length);
  for (let i = 0; i < lab.length; i++) out[i] = lab[i] === l ? 1 : 0;
  return out;
}

/** `v` değerli pikselleri şekil kadar yayar: `half[k]`, k - r satır ötede yarı genişlik. Resmin dışı yayılmaz. */
function spread(m: Uint8Array, w: number, h: number, half: readonly number[], v: 0 | 1): Bytes {
  const out = new Uint8Array(w * h);
  if (!v) out.fill(1);
  const r = runsOf(m, w, h, v);
  const ry = (half.length - 1) / 2;
  for (let y = 0; y < h; y++)
    for (let i = r.row[y] as number; i < (r.row[y + 1] as number); i++) {
      const s = r.s[i] as number;
      const e = r.e[i] as number;
      for (let k = Math.max(0, ry - y); k < half.length && y + k - ry < h; k++) {
        const hw = half[k] as number;
        const base = (y + k - ry) * w;
        out.fill(v, base + Math.max(0, s - hw), base + Math.min(w, e + hw));
      }
    }
  return out;
}
const rect = (rx: number, ry: number): number[] => new Array<number>(2 * ry + 1).fill(rx);
/** r yarıçaplı daire */
const disc = (r: number): number[] =>
  Array.from({ length: 2 * r + 1 }, (_, i) => Math.round(Math.sqrt(r * r - (i - r) * (i - r))));

/** (2rx+1)×(2ry+1) dikdörtgenle genişletme. */
export const dilate = (m: Uint8Array, w: number, h: number, rx: number, ry: number): Bytes =>
  spread(m, w, h, rect(rx, ry), 1);
/** Aşındırma; resmin dışı dolu sayılır. */
export const erode = (m: Uint8Array, w: number, h: number, rx: number, ry: number): Bytes =>
  spread(m, w, h, rect(rx, ry), 0);
export const open = (m: Uint8Array, w: number, h: number, rx: number, ry: number): Bytes =>
  dilate(erode(m, w, h, rx, ry), w, h, rx, ry);
export const close = (m: Uint8Array, w: number, h: number, rx: number, ry: number): Bytes =>
  erode(dilate(m, w, h, rx, ry), w, h, rx, ry);
/** Daireyle kapama: ince çentikler kapanır. */
export const closeRound = (m: Uint8Array, w: number, h: number, r: number): Bytes =>
  spread(spread(m, w, h, disc(r), 1), w, h, disc(r), 0);

/** Resmin kenarına (dört komşulukla) ulaşamayan boşlukları doldurur. */
export function fillHoles(m: Uint8Array, w: number, h: number): Bytes {
  const r = runsOf(m, w, h, 0);
  const root = join(r, h, 0);
  const outside = new Uint8Array(root.length);
  for (let y = 0; y < h; y++)
    for (let i = r.row[y] as number; i < (r.row[y + 1] as number); i++)
      if (y === 0 || y === h - 1 || r.s[i] === 0 || r.e[i] === w) outside[root[i] as number] = 1;
  const out = new Uint8Array(m);
  for (let y = 0; y < h; y++)
    for (let i = r.row[y] as number; i < (r.row[y + 1] as number); i++)
      if (!outside[root[i] as number]) out.fill(1, y * w + (r.s[i] as number), y * w + (r.e[i] as number));
  return out;
}

/** 3×3 yumuşatma (1-2-1); kenarda en yakın piksel. */
export function blur3(a: Uint8Array, w: number, h: number): Bytes {
  const t = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) {
    const from = y * w;
    const last = from + w - 1;
    for (let i = from + 1; i < last; i++) t[i] = (a[i - 1] as number) + 2 * (a[i] as number) + (a[i + 1] as number);
    t[from] = 3 * (a[from] as number) + (a[Math.min(from + 1, last)] as number);
    t[last] = 3 * (a[last] as number) + (a[Math.max(last - 1, from)] as number);
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const up = y > 0 ? -w : 0;
    const down = y < h - 1 ? w : 0;
    for (let i = y * w; i < (y + 1) * w; i++)
      out[i] = ((t[i + up] as number) + 2 * (t[i] as number) + (t[i + down] as number) + 8) >> 4;
  }
  return out;
}
