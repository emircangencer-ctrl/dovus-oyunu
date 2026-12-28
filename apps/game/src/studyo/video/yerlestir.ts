/**
 * Kareleri doku sayfasına dizer. Konumlar 8 piksele oturur: ekran kartındaki sıkıştırma 4×4 bloklarla (maske yarı
 * çözünürlükte) çalıştığı için iki kare aynı bloğa düşmez, renkleri birbirine karışmaz.
 */
const GRID = 8;
export const PAGE = 4096;
const up = (n: number, k: number): number => Math.ceil(n / k) * k;

export type Placed = { pages: [number, number][]; at: { p: number; x: number; y: number }[] };

function pack(sizes: readonly (readonly [number, number])[], width: number, max: number): Placed {
  const order = sizes.map((_, i) => i).sort((a, b) => (sizes[b]?.[1] ?? 0) - (sizes[a]?.[1] ?? 0));
  const at: Placed['at'] = new Array(sizes.length);
  const pages: [number, number][] = [];
  let [x, y, row] = [0, 0, 0];
  for (const i of order) {
    const [w, h] = (sizes[i] as [number, number]).map((n) => up(n, GRID)) as [number, number];
    if (x + w > width) [x, y, row] = [0, y + row, 0];
    if (!pages.length || y + h > max) {
      pages.push([0, 0]);
      [x, y, row] = [0, 0, 0];
    }
    const page = pages.at(-1) as [number, number];
    at[i] = { p: pages.length - 1, x, y };
    x += w;
    row = Math.max(row, h);
    page[0] = Math.max(page[0], up(x, 2 * GRID));
    page[1] = Math.max(page[1], y + row);
  }
  return { pages, at };
}

/** En az alan tutan genişliği dener. */
export function shelf(sizes: readonly (readonly [number, number])[], max = PAGE): Placed {
  if (!sizes.length) return { pages: [], at: [] };
  const widest = up(Math.max(...sizes.map((s) => s[0])), 2 * GRID);
  if (widest > max || sizes.some((s) => s[1] > max)) throw new Error('Kare sayfaya sığmıyor.');
  let best: Placed | null = null;
  let cost = Number.POSITIVE_INFINITY;
  for (let w = widest; w <= max; w = w === max ? max + 1 : Math.min(max, w + 256)) {
    const r = pack(sizes, w, max);
    const area = r.pages.reduce((s, [a, b]) => s + a * b, 0);
    // eşitlikte kareye yakın sayfa: uzun ince doku sürücüyü zorlar
    const c = area * (1 + 0.02 * r.pages.length) + Math.max(...r.pages.map(([a, b]) => Math.abs(a - b)));
    if (c < cost) {
      cost = c;
      best = r;
    }
  }
  return best as Placed;
}
