import type { RawKey } from './kes';

/**
 * Zemin lekesi: ışığın sarardığı ya da karardığı zemin yeşil görünmez ve ayağa yapışır. Kamera sabit olduğu için leke
 * bütün videoda aynı yerde ve aynı renktedir. Ten rengi ayrı tutulur (hiç kıpırdamayan çıplak ayak leke değildir).
 */

/**
 * Örnekler: küçük ham anahtar ve aynı boyda RGBA kare. `from`: bandın başladığı satır (ayak bileği hizası).
 * Dönen RGBA plaka: rgb lekenin ortanca rengi, a leke mi (0/255). Leke yoksa null.
 */
export function floorStains(
  samples: readonly { raw: RawKey; rgb: Uint8Array }[],
  from: number,
): Uint8Array<ArrayBuffer> | null {
  const first = samples[0];
  if (!first || samples.length < 4) return null;
  const { w, h } = first.raw;
  const n = samples.length;
  const out = new Uint8Array(w * h * 4);
  const v: number[] = new Array(n);
  let found = 0;
  for (let i = Math.max(0, Math.round(from)) * w; i < w * h; i++) {
    let seen = 0;
    let skin = 0;
    for (const s of samples) {
      if ((s.raw.px[i * 4] as number) >= 96) seen++;
      if ((s.raw.px[i * 4 + 1] as number) >= 128) skin++;
    }
    if (seen < n * 0.6 || skin > n * 0.25) continue;
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < n; k++) v[k] = samples[k]?.rgb[i * 4 + c] as number;
      v.sort((a, b) => a - b);
      out[i * 4 + c] = v[n >> 1] as number;
    }
    out[i * 4 + 3] = 255;
    found++;
  }
  return found > w * h * 0.0005 ? out : null;
}
