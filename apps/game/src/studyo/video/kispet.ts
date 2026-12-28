import { blur3, labels, open } from './bolge';

/**
 * Boya maskesi: kıspet (siyah parlak alt giysi ve kemer). Oyunda ikinci oyuncunun rengi bu maskeyle boyanır. En büyük
 * koyu, renksiz bölge seçilir; saç gövdenin üstünde kaldığı için ayrılır (`build_sprites.py pants_mask`).
 * Alt giysisi koyu olmayan karakterde null.
 */
export function kispetMask(rgba: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> | null {
  const n = w * h;
  const skin = new Uint8Array(n);
  const dark = new Uint8Array(n);
  const cand = new Uint8Array(n);
  let body = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if ((rgba[p + 3] as number) <= 127) continue;
    body++;
    const r = (rgba[p] as number) / 255;
    const g = (rgba[p + 1] as number) / 255;
    const b = (rgba[p + 2] as number) / 255;
    const v = Math.max(r, g, b);
    const d = v - Math.min(r, g, b);
    const s = v ? d / v : 0;
    // ten tonu: kırmızı en güçlü kanal, renk açısı 340°–45°
    const hue = d === 0 ? 0 : v === r ? ((g - b) / d) * 60 : 180;
    skin[i] = s > 0.42 && v > 0.18 && v === r && hue < 45 && hue > -20 ? 1 : 0;
    if (skin[i]) continue;
    if ((v < 0.4 && s < 0.42) || v < 0.16) dark[i] = 1;
    if (s < 0.4 || v < 0.16) cand[i] = 1;
  }
  const r = labels(open(dark, w, h, 1, 1), w, h);
  // saç ve bıyık üstte kalır: alt giysinin merkezi gövdenin üst %40'ının altındadır
  let main = 0;
  for (let l = 1; l <= r.n; l++)
    if ((r.cy[l] as number) > h * 0.4 && (!main || (r.area[l] as number) > (r.area[main] as number))) main = l;
  if (!main || (r.area[main] as number) < body * 0.04) return null;
  const m = new Uint8Array(n);
  let edge: number[] = [];
  for (let i = 0; i < n; i++) {
    const l = r.lab[i] as number;
    if (
      l &&
      (l === main || ((r.area[l] as number) > (r.area[main] as number) * 0.2 && (r.cy[l] as number) > h * 0.4))
    ) {
      m[i] = 1;
      edge.push(i);
    }
  }
  // kumaştaki gri/beyaz parlamalara doğru en çok 40 adım büyür (tene girmez)
  for (let k = 0; k < 40 && edge.length; k++) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % w;
      for (let dy = -w; dy <= w; dy += w)
        for (let dx = x > 0 ? -1 : 0; dx <= (x < w - 1 ? 1 : 0); dx++) {
          const j = i + dy + dx;
          if (j >= 0 && j < n && cand[j] && !m[j]) {
            m[j] = 1;
            next.push(j);
          }
        }
    }
    edge = next;
  }
  // kumaşın içinde kalan küçük parlamalar dolar; içinden ten görünen ya da büyük boşluk dolmaz
  const holes = labels(
    m.map((v) => 1 - v),
    w,
    h,
  );
  const skinIn = new Int32Array(holes.n + 1);
  for (let i = 0; i < n; i++)
    if (skin[i]) skinIn[holes.lab[i] as number] = (skinIn[holes.lab[i] as number] as number) + 1;
  const fill = Array.from(holes.area, (a, l) => {
    const b = l * 4;
    const inside =
      (holes.box[b] as number) > 0 &&
      (holes.box[b + 1] as number) > 0 &&
      (holes.box[b + 2] as number) < w &&
      (holes.box[b + 3] as number) < h;
    return l > 0 && inside && a < 2500 && (skinIn[l] as number) < a * 0.3;
  });
  for (let i = 0; i < n; i++) if (fill[holes.lab[i] as number]) m[i] = 1;
  // dış hatlara tırmanan kıl payı çizgiler boyanmaz
  const soft = blur3(
    open(m, w, h, 1, 1).map((v) => v * 255),
    w,
    h,
  );
  for (let i = 0; i < n; i++) soft[i] = Math.round(((soft[i] as number) * (rgba[i * 4 + 3] as number)) / 255);
  return soft;
}

/** Kaç karede maske bulunduysa: karakterin alt giysisi boyanabilir mi. */
export const mostlyMasked = (masks: readonly (Uint8Array | null)[]): boolean =>
  masks.filter(Boolean).length * 2 > masks.length;
