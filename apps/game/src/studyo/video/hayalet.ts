import { dilate, labels } from './bolge';
import { figure, type RawKey } from './kes';

/**
 * Yapay zekâ videoya bazen sabit, yarı saydam ikinci bir figür ekliyor (Pehlivan'ın yumruk ve tekme videosu). Örnek
 * karelerin çoğunda aynı yerde duran ve izlenen dövüşçüye ait olmayan bölge hayalettir: orada fon, bölgenin kendi
 * zaman ortancası sayılır. Böylece üstüne uzanan kol ya da ayak kesilmeden kalır.
 */

/** Örnekler videoya eşit aralıklı küçük ham anahtarlar. Bölge maskesi (kenar payıyla) ya da null. */
export function findGhost(samples: readonly RawKey[]): Uint8Array<ArrayBuffer> | null {
  const first = samples[0];
  if (!first || samples.length < 4) return null;
  const { w, h } = first;
  const seen = new Uint16Array(w * h);
  const own = new Uint16Array(w * h);
  let near: number | null = null;
  for (const raw of samples) {
    const f = figure(raw, near);
    if (!f) continue;
    near = f.cx;
    for (let i = 0; i < w * h; i++) {
      if ((raw.px[i * 4] as number) >= 128) seen[i] = (seen[i] as number) + 1;
      if (f.lab[i] === f.label) own[i] = (own[i] as number) + 1;
    }
  }
  const still = new Uint8Array(w * h);
  for (let i = 0; i < still.length; i++) still[i] = (seen[i] as number) >= samples.length * 0.85 ? 1 : 0;
  const r = labels(still, w, h);
  const mine = new Float64Array(r.n + 1);
  for (let i = 0; i < r.lab.length; i++) {
    const l = r.lab[i] as number;
    if (l) mine[l] = (mine[l] as number) + (own[i] as number);
  }
  // karelerin yarısından azında dövüşçünün parçası olan bölgeler; en az biri figür büyüklüğündeyse küçükleri de katılır
  const alien = Array.from(r.area, (area, l) => l > 0 && (mine[l] as number) / area < samples.length / 2);
  const found = alien.some((yes, l) => yes && (r.area[l] as number) >= w * h * 0.004);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) if (alien[r.lab[i] as number]) out[i] = 1;
  const pad = Math.max(1, Math.round(w / 56));
  return found ? dilate(out, w, h, pad, pad) : null;
}

/** Aynı bölgenin RGBA örneklerinden piksel piksel ortanca. */
export function ghostPlate(samples: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const n = samples.length;
  const out = new Uint8Array(samples[0]?.length ?? 0);
  const v = new Uint8Array(n);
  for (let i = 0; i < out.length; i++) {
    if ((i & 3) === 3) {
      out[i] = 255;
      continue;
    }
    for (let k = 0; k < n; k++) {
      const x = (samples[k] as Uint8Array)[i] as number;
      let j = k;
      while (j > 0 && (v[j - 1] as number) > x) {
        v[j] = v[j - 1] as number;
        j--;
      }
      v[j] = x;
    }
    out[i] = v[n >> 1] as number;
  }
  return out;
}
