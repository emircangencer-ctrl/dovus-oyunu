import { labels } from './bolge';
import { figure, type RawKey } from './kes';

/**
 * Yapay zekâ videoya bazen yarı saydam ikinci bir figür ekliyor (Pehlivan'ın yumruk ve tekme videosu). Yerinde durur
 * ama kolunu oynatabilir, dövüşçünün yumruğuna değebilir. Örnek karelerin çoğunda aynı yerde duran ve izlenen
 * dövüşçüye ait olmayan figür hayalettir. Onun tarafında anahtar sıkılaşır (`anahtar.ts`): içinden yeşil geçen her şey
 * fon sayılır, dövüşçünün oraya uzanan kolu ve ayağı kalır.
 */

/** Hayaletin bulunduğu taraf: videonun genişliğine göre [başlangıç, bitiş] (0..1). */
export type Zone = [number, number];

/** Örnekler videoya eşit aralıklı küçük ham anahtarlar. */
export function findGhost(samples: readonly RawKey[]): Zone | null {
  const first = samples[0];
  if (!first || samples.length < 4) return null;
  const { w, h } = first;
  const seen = new Uint16Array(w * h);
  const own = new Uint16Array(w * h);
  let near: number | null = null;
  let fighter = 0;
  let seenFighter = 0;
  for (const raw of samples) {
    const f = figure(raw, near);
    if (!f) continue;
    near = f.cx;
    fighter += f.cx;
    seenFighter++;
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
  // karelerin yarısından azında dövüşçünün parçası olan, en az üst gövde boyunda bölge (yer gölgesi alçaktır)
  let zone: Zone | null = null;
  for (let l = 1; l <= r.n; l++) {
    const [x0, y0, x1, y1] = r.box.subarray(l * 4, l * 4 + 4) as unknown as [number, number, number, number];
    if ((mine[l] as number) / (r.area[l] as number) >= samples.length / 2) continue;
    if (y1 - y0 < h * 0.18 || (r.area[l] as number) < w * h * 0.008) continue;
    const arm = 0.36 * h;
    const right = (r.cx[l] as number) > fighter / seenFighter;
    const z: Zone = right ? [Math.max(0, x0 - arm) / w, 1] : [0, Math.min(w, x1 + arm) / w];
    zone = zone ? [Math.min(zone[0], z[0]), Math.max(zone[1], z[1])] : z;
  }
  return zone;
}
