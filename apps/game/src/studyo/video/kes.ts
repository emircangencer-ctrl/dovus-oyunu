import { blur3, closeRound, dilate, erode, fillHoles, keepLabel, type Labels, labels, largest, open } from './bolge';

/**
 * Ham anahtardan dövüşçüyü keser (`tools/sprite-hatti/video/extract2.py`): ana figürü izler, yer gölgesini ayak
 * tabanından ayırır, kopuk parmak ucu gibi parçaları geri alır, kenar çentiklerini ve delikleri kapatır.
 */

/** Ekran kartının ham çıktısı, piksel başına 4 bayt: alfa, ten, fonumsu (yeşil/turkuaz koyuluk), katılık (saydam
 *  figürün içinden yeşil geçer: düşük). */
export type RawKey = { w: number; h: number; px: Uint8Array };

/** Ayak tabanı bandında neyin ön plan sayılacağı: çıplak ayakta yalnız ten; ayakkabıda fona benzemeyen her şey. */
export type SoleKind = 'ten' | 'genel';

export type Cut = {
  /** kırpma kutusunun videodaki yeri */
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: Uint8Array<ArrayBuffer>;
  /** kalça bandının (boyun %45–60'ı) ve bütün figürün ağırlık merkezi, video pikseli */
  hip: number;
  cx: number;
  cy: number;
  /** en alttaki dolu satır + 1 */
  sole: number;
  /** videonun kenarına değiyor (kol ya da ayak kadraj dışında kalmış olabilir) */
  touch: boolean;
};

const HALF = 128;

type Roi = { x: number; y: number; w: number; h: number };

/** Büyük bölgelerin (ve çevresinin) kutusu: ağır işler yalnız burada yapılır. */
function roiOf(r: Labels, w: number, h: number, minArea: number, pad: number): Roi | null {
  let [x0, y0, x1, y1] = [w, h, 0, 0];
  const top = largest(r);
  for (let l = 1; l <= r.n; l++) {
    if (l !== top && (r.area[l] as number) < minArea) continue;
    x0 = Math.min(x0, r.box[l * 4] as number);
    y0 = Math.min(y0, r.box[l * 4 + 1] as number);
    x1 = Math.max(x1, r.box[l * 4 + 2] as number);
    y1 = Math.max(y1, r.box[l * 4 + 3] as number);
  }
  if (x1 <= x0) return null;
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  return { x: x0, y: y0, w: Math.min(w, x1 + pad) - x0, h: Math.min(h, y1 + pad) - y0 };
}

/** ham kanalın bir bölümü */
function channel(raw: RawKey, c: 0 | 1 | 2 | 3, r: Roi): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(r.w * r.h);
  for (let y = 0, o = 0; y < r.h; y++) {
    let i = ((r.y + y) * raw.w + r.x) * 4 + c;
    for (let x = 0; x < r.w; x++, i += 4, o++) out[o] = raw.px[i] as number;
  }
  return out;
}
const over = (a: Uint8Array, t: number): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] as number) >= t ? 1 : 0;
  return out;
};

const full = (raw: RawKey): Roi => ({ x: 0, y: 0, w: raw.w, h: raw.h });

/**
 * Gövdedeki delikleri doldurur; ama fonun kendisi görünen geniş boşluk (kol ile gövde arası) açık kalır, yoksa yeşil
 * parça karaktere yapışırdı. Kumaştaki yeşil yansıma fondan biraz farklıdır (ham alfası sıfır değildir): dolar.
 */
function fillFalseHoles(
  body: Uint8Array<ArrayBuffer>,
  a: Uint8Array,
  w: number,
  h: number,
  small: number,
): Uint8Array<ArrayBuffer> {
  const filled = fillHoles(body, w, h);
  const holes = labels(
    filled.map((v, i) => (v && !body[i] ? 1 : 0)),
    w,
    h,
  );
  const sum = new Float64Array(holes.n + 1);
  for (let i = 0; i < holes.lab.length; i++)
    if (holes.lab[i]) sum[holes.lab[i] as number] = (sum[holes.lab[i] as number] as number) + (a[i] as number);
  for (let i = 0; i < holes.lab.length; i++) {
    const l = holes.lab[i] as number;
    if (l && (holes.area[l] as number) > small && (sum[l] as number) / (holes.area[l] as number) < 64) filled[i] = 0;
  }
  return filled;
}

/** Ana figürün alt %10'unda ten çoğunluktaysa (çıplak ayak) 'ten'. */
export function soleKind(raws: readonly RawKey[]): SoleKind {
  let skin = 0;
  let all = 0;
  for (const raw of raws) {
    const a = channel(raw, 0, full(raw));
    const r = labels(over(a, HALF), raw.w, raw.h);
    const top = largest(r);
    if (!top) continue;
    const y1 = r.box[top * 4 + 3] as number;
    const from = Math.round(y1 - (y1 - (r.box[top * 4 + 1] as number)) * 0.1);
    for (let i = from * raw.w; i < y1 * raw.w; i++) {
      // gölge sayılmasın: yalnız fona benzemeyen pikseller
      if (r.lab[i] !== top || (raw.px[i * 4 + 2] as number) >= HALF) continue;
      all++;
      if ((raw.px[i * 4 + 1] as number) >= HALF) skin++;
    }
  }
  return skin * 2 > all ? 'ten' : 'genel';
}

export function cut(raw: RawKey, o: { near: number | null; sole: SoleKind }): Cut | null {
  const { w: W, h: H } = raw;
  const scale = H / 768; // eşikler 768 satırlık videoya göre
  const px2 = (n: number): number => Math.max(1, Math.round(n * scale));
  const first = labels(over(channel(raw, 0, full(raw)), HALF), W, H);
  const minArea = 3000 * scale * scale;
  const roi = roiOf(first, W, H, minArea, px2(16));
  if (!roi) return null;
  const { w, h } = roi;
  const a = channel(raw, 0, roi);
  const skin = channel(raw, 1, roi);
  const bg = channel(raw, 2, roi);

  // yer gölgesi: en alt bantta (bilek altı) yalnız ayağın kendisi ön plandır
  const r0 = labels(over(a, HALF), w, h);
  const solid = channel(raw, 3, roi);
  const nearX = o.near === null ? null : o.near - roi.x;
  const k0 = pick(r0, solid, nearX, scale);
  const y0 = r0.box[k0 * 4 + 1] as number;
  const bottom = r0.box[k0 * 4 + 3] as number;
  const foot = (i: number): number => (o.sole === 'ten' ? (skin[i] as number) : 255 - (bg[i] as number));
  let sole = bottom - 1;
  for (; sole > y0; sole--) {
    let n = 0;
    for (let i = sole * w; i < (sole + 1) * w; i++) if (r0.lab[i] === k0) n += foot(i);
    if (n > 3 * 255) break;
  }
  const band = Math.max(0, sole - Math.round((bottom - y0) * 0.1));
  for (let i = band * w; i < w * h; i++)
    a[i] = i >= (sole + px2(3)) * w ? 0 : Math.round(((a[i] as number) * foot(i)) / 255);

  const m = open(over(a, HALF), w, h, 1, 1);
  const r = labels(m, w, h);
  const k = pick(r, solid, nearX, scale);
  if (!k) return null;
  let body = keepLabel(r.lab, k);
  // gövdeye çok yakın küçük kopuk parçalar (parmak ucu, saç)
  const near = dilate(body, w, h, px2(7), px2(7));
  const hit = new Int32Array(r.n + 1);
  for (let i = 0; i < r.lab.length; i++)
    if (r.lab[i] && near[i]) hit[r.lab[i] as number] = (hit[r.lab[i] as number] as number) + 1;
  for (let i = 0; i < r.lab.length; i++) {
    const l = r.lab[i] as number;
    if (l && l !== k && (r.area[l] as number) > 30 * scale * scale && (hit[l] as number) * 2 > (r.area[l] as number))
      body[i] = 1;
  }
  // fonun yansıması ve hayalet teması: ten/siyah olmayan yeşilimsi lekeler
  const stain = open(over(bg, 200), w, h, 1, 1);
  for (let i = 0; i < body.length; i++) if (stain[i]) body[i] = 0;
  // parlak kumaştaki fon yansımalarının açtığı kenar çentikleri
  body = closeRound(body, w, h, px2(6));
  const parts = labels(body, w, h);
  body = fillFalseHoles(keepLabel(parts.lab, largest(parts)), a, w, h, 120 * scale * scale);

  const outer = dilate(body, w, h, 1, 1);
  const inner = erode(body, w, h, 1, 1);
  for (let i = 0; i < a.length; i++) a[i] = inner[i] ? 255 : outer[i] ? (a[i] as number) : 0;
  const soft = blur3(a, w, h);

  // sonuç kutusu ve merkezler
  let [x0, yy0, x1, y1] = [w, h, 0, 0];
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sum = 0;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const v = soft[i] as number;
      if (v <= 24) continue;
      n++;
      sum += v;
      sx += x * v;
      sy += y * v;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < yy0) yy0 = y;
      if (y >= y1) y1 = y + 1;
    }
  if (n < 500 * scale * scale) return null;
  const cw = x1 - x0;
  const ch = y1 - yy0;
  const alpha = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) alpha.set(soft.subarray((yy0 + y) * w + x0, (yy0 + y) * w + x1), y * cw);
  let hs = 0;
  let hn = 0;
  for (let y = Math.floor(ch * 0.45); y < Math.floor(ch * 0.6); y++)
    for (let x = 0; x < cw; x++) {
      const v = alpha[y * cw + x] as number;
      hs += v * x;
      hn += v;
    }
  const X = roi.x + x0;
  const Y = roi.y + yy0;
  return {
    x: X,
    y: Y,
    w: cw,
    h: ch,
    alpha,
    hip: X + hs / Math.max(hn, 1),
    cx: roi.x + sx / sum,
    cy: roi.y + sy / sum,
    sole: Y + ch,
    touch: X <= 1 || Y <= 1 || X + cw >= W - 1 || Y + ch >= H - 1,
  };
}

/** İzlenen figür: önceki karedekine en yakın büyük bölge; ilk karede en katı olanı (yarı saydam hayalet değil). */
function pick(r: Labels, solid: Uint8Array, near: number | null, scale: number): number {
  const top = largest(r);
  if (r.n < 2) return top;
  const minArea = 3000 * scale * scale;
  let best = top;
  if (near === null) {
    const sum = new Float64Array(r.n + 1);
    for (let i = 0; i < r.lab.length; i++) {
      const v = solid[i] as number;
      sum[r.lab[i] as number] = (sum[r.lab[i] as number] as number) + v * v;
    }
    for (let l = 1; l <= r.n; l++) if ((sum[l] as number) > (sum[best] as number)) best = l;
    return best;
  }
  let cost = Number.POSITIVE_INFINITY;
  for (let l = 1; l <= r.n; l++) {
    const area = r.area[l] as number;
    if (area < minArea && l !== top) continue;
    const c = Math.abs((r.cx[l] as number) - near) / scale - area / (4000 * scale * scale);
    if (c < cost) {
      cost = c;
      best = l;
    }
  }
  return best;
}

/** İzlenen figürün kaba bölgesi (kesmeden); figür yoksa null. */
export function figure(raw: RawKey, near: number | null): { lab: Int32Array; label: number; cx: number } | null {
  const r = labels(over(channel(raw, 0, full(raw)), HALF), raw.w, raw.h);
  const label = pick(r, channel(raw, 3, full(raw)), near, raw.h / 768);
  return label ? { lab: r.lab, label, cx: r.cx[label] as number } : null;
}
