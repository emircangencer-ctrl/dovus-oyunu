import type { Cut } from './kes';

/**
 * Videodaki çekimleri bulur. Canva videoları çoğu kez kesintisizdir: dövüşçü duruştan çıkar, hareketi yapar, duruşa
 * döner. Bu yüzden sınır ya kesmedir (yerin ya da pozun birden değişmesi) ya da duruşa dönüştür. Yürüyüş, kalçanın
 * düzenli kaymasından anlaşılır.
 */

/** Kalçaya hizalı küçük silüet (poz karşılaştırması). */
export const SIL_W = 84;
export const SIL_H = 48;

export type Pose = {
  /** video pikseli [x0, y0, x1, y1) */
  box: [number, number, number, number];
  hip: number;
  cx: number;
  cy: number;
  sole: number;
  /** en öndeki nokta (sağa bakarken) */
  reach: number;
  sil: Uint8Array;
  touch: boolean;
  /** önceki karenin kopyası: video daha düşük kare hızından çevrilmiş (24 → 30) */
  repeat?: boolean;
} | null;
type Solid = NonNullable<Pose>;

export type ShotKind = 'dur' | 'ileri' | 'geri' | 'hareket';
/** from, to: kare sırası (ikisi de dahil) */
export type Shot = { from: number; to: number; kind: ShotKind };

/** Kesilmiş figürden poz; `k`: kesmenin pikseli → video pikseli (çözümleme çeyrek boyda yapılır). */
export function poseOf(c: Cut | null, videoW: number, videoH: number, k = 1): Pose {
  if (!c) return null;
  const sil = new Uint8Array(SIL_W * SIL_H);
  const cell = videoH / SIL_H / k; // silüet hücresi, kesme pikseli
  const left = c.hip - (SIL_W / 2) * cell;
  const sum = new Float64Array(SIL_W * SIL_H);
  for (let y = 0; y < c.h; y++) {
    const sy = Math.floor((c.y + y) / cell);
    if (sy < 0 || sy >= SIL_H) continue;
    for (let x = 0; x < c.w; x++) {
      const sx = Math.floor((c.x + x - left) / cell);
      if (sx >= 0 && sx < SIL_W)
        sum[sy * SIL_W + sx] = (sum[sy * SIL_W + sx] as number) + (c.alpha[y * c.w + x] as number);
    }
  }
  for (let i = 0; i < sil.length; i++) sil[i] = Math.min(255, (sum[i] as number) / (cell * cell));
  return {
    box: [c.x * k, c.y * k, (c.x + c.w) * k, (c.y + c.h) * k],
    hip: c.hip * k,
    cx: c.cx * k,
    cy: c.cy * k,
    sole: c.sole * k,
    reach: (c.x + c.w) * k,
    sil,
    touch: c.touch && videoW > 0,
  };
}

/** İki pozun farkı: değişen alan / figürün alanı (yerden bağımsız). */
export function poseDiff(a: Solid, b: Solid): number {
  let d = 0;
  let n = 0;
  for (let i = 0; i < a.sil.length; i++) {
    const x = a.sil[i] as number;
    const y = b.sil[i] as number;
    d += Math.abs(x - y);
    n += x + y;
  }
  return n ? (2 * d) / n : 0;
}

/** Duruştan uzaklık: poz farkı ve öne uzanma (ince kol az alan değiştirir ama ucu uzağa gider). */
const awayFrom = (p: Solid, guard: Solid, videoH: number): number =>
  poseDiff(p, guard) + Math.abs(p.reach - p.hip - (guard.reach - guard.hip)) / videoH / 2;

const quantile = (v: readonly number[], q: number): number => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0;
};

/**
 * Kopya kareleri işaretler: Canva 24 karelik videoyu 30 kareyle dışa aktarırken her dört kareden birini tekrarlar.
 * Çizime girerlerse hareket tekler. Kopya, çevresi hareketliyken kıpırdamayan karedir.
 */
export function markRepeats(poses: readonly Pose[], videoH: number): Pose[] {
  const step = poses.map((p, i) => {
    const q = poses[i - 1];
    return p && q ? poseDiff(p, q) + Math.abs(p.hip - q.hip) / videoH : 1;
  });
  const still = step.flatMap((d, i) => {
    const usual = quantile(step.slice(Math.max(1, i - 4), i + 5), 0.5);
    return i > 0 && poses[i] && usual > 0.008 && d < usual * 0.25 ? [i] : [];
  });
  // çevrilmiş videoda kopyalar eşit aralıklıdır; tek tük duraksama (tekmenin en uç anı) kopya değildir
  const gaps = new Map<number, number>();
  for (let k = 1; k < still.length; k++) {
    const g = (still[k] as number) - (still[k - 1] as number);
    gaps.set(g, (gaps.get(g) ?? 0) + 1);
  }
  const [gap, count] = [...gaps].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  if (count < 6 || count * 2 < still.length - 1) return [...poses];
  const set = new Set(still);
  return poses.map((p, i) => (p && set.has(i) && (set.has(i - gap) || set.has(i + gap)) ? { ...p, repeat: true } : p));
}

/** Kesintisiz bölümler: figürün olmadığı kareler ve ani sıçramalar böler. */
function sections(poses: readonly Pose[], videoH: number): [number, number][] {
  const out: [number, number][] = [];
  let from = -1;
  const step: number[] = [];
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    const q = poses[i - 1];
    if (p && q) {
      const d = poseDiff(p, q);
      const usual = quantile(step.slice(-10), 0.5);
      const jump = Math.abs(p.cx - q.cx) / videoH;
      if (jump > 0.2 || (jump > 0.05 && d > Math.max(0.6, 5 * usual))) {
        out.push([from, i - 1]);
        from = i;
        step.length = 0;
      } else step.push(d);
    } else if (p) {
      from = i;
      step.length = 0;
    } else if (q) out.push([from, i - 1]);
  }
  if (poses.at(-1)) out.push([from, poses.length - 1]);
  return out;
}

/** Doğru olan aralıklar; `gap` kareye kadar boşluk birleşir, `min` kareden kısalar atılır. */
function spans(flag: readonly boolean[], gap: number, min: number): [number, number][] {
  const out: [number, number][] = [];
  flag.forEach((on, i) => {
    if (!on) return;
    const last = out.at(-1);
    if (last && i - last[1] <= gap + 1) last[1] = i;
    else out.push([i, i]);
  });
  return out.filter(([a, b]) => b - a + 1 >= min);
}

/**
 * Bölümün duruşu ve hareket eşiği. Bölüm aynı pozda başlayıp bitiyorsa duruş odur (Canva videosu duruş görselinden
 * başlar); değilse dövüşçünün en çok durduğu poz.
 */
function stance(list: readonly Solid[], videoH: number): { guard: Solid; still: number } {
  const first = list[0] as Solid;
  const last = list.at(-1) as Solid;
  let pick = list.filter((_, i) => i % Math.max(1, Math.floor(list.length / 40)) === 0);
  if (awayFrom(first, last, videoH) < 0.2) {
    const most = Math.max(...pick.map((p) => awayFrom(first, p, videoH)));
    pick = pick.filter((p) => awayFrom(first, p, videoH) <= 0.35 * most);
  }
  let guard = first;
  let cost = Number.POSITIVE_INFINITY;
  for (const a of pick) {
    // karelerin %40'ına uzaklık: hareketin aşırı pozları duruşu kaydırmasın
    const c = quantile(
      pick.map((b) => awayFrom(a, b, videoH)),
      0.4,
    );
    if (c < cost) {
      cost = c;
      guard = a;
    }
  }
  const reach = quantile(
    list.map((p) => awayFrom(p, guard, videoH)),
    0.98,
  );
  // nefes ve duruş salınımı hareket sayılmaz
  return { guard, still: Math.max(0.12, Math.min(Math.max(2 * cost, 0.3 * reach), 0.35)) };
}

export function findShots(poses: readonly Pose[], videoH: number, fps: number): Shot[] {
  const shots: Shot[] = [];
  const sec = (s: number): number => Math.max(1, Math.round(s * fps));
  for (const [a, b] of sections(poses, videoH)) {
    if (b - a + 1 < sec(0.2)) continue;
    const list = poses.slice(a, b + 1) as Solid[];
    const n = list.length;

    const usual = stance(list, videoH).guard;

    // yürüyüş: kalça, yarım saniyelik pencerede aynı yöne düzenli kayar
    const r = sec(0.25);
    const speed = list.map((_, i) => {
      const lo = Math.max(0, i - r);
      const hi = Math.min(n - 1, i + r);
      return (((list[hi] as Solid).hip - (list[lo] as Solid).hip) / Math.max(hi - lo, 1) / videoH) * fps;
    });
    const taken = new Array<boolean>(n).fill(false);
    for (const [sign, kind] of [
      [1, 'ileri'],
      [-1, 'geri'],
    ] as const)
      for (const [f, t] of spans(
        speed.map((v) => v * sign > 0.1),
        sec(0.1),
        sec(0.6),
      )) {
        if ((((list[t] as Solid).hip - (list[f] as Solid).hip) * sign) / videoH < 0.2) continue;
        // yürürken gövde duruşa yakın kalır; tekmenin geri çekilişi de kalçayı kaydırır ama poz çok uzaktır
        const far = list.slice(f, t + 1).map((p) => poseDiff(p, usual));
        if (quantile(far, 0.5) > 0.6 || quantile(far, 0.9) > 0.9) continue;
        shots.push({ from: a + f, to: a + t, kind });
        for (let i = f; i <= t; i++) taken[i] = true;
      }

    // kalanında duruştan uzaklaşma
    const rest = list.filter((_, i) => !taken[i]);
    if (rest.length < sec(0.2)) continue;
    const { guard, still } = stance(rest, videoH);
    const away = list.map((p, i) => (taken[i] ? 0 : awayFrom(p, guard, videoH)));
    const moving = spans(
      away.map((d, i) => !taken[i] && d > still),
      sec(0.2),
      sec(0.17),
    );
    for (const [f, t] of moving) {
      // duruşa bağlanan ucu da al: hareket duruştan başlayıp duruşta bitsin
      let from = f;
      let to = t;
      const edge = still * 0.4;
      while (from > 0 && f - from < sec(0.25) && !taken[from - 1] && (away[from - 1] as number) > edge) from--;
      while (to < n - 1 && to - t < sec(0.35) && !taken[to + 1] && (away[to + 1] as number) > edge) to++;
      if (from > 0 && !taken[from - 1]) from--;
      if (to < n - 1 && !taken[to + 1]) to++;
      shots.push({ from: a + from, to: a + to, kind: 'hareket' });
      for (let i = from; i <= to; i++) taken[i] = true;
    }
    for (const [f, t] of spans(
      taken.map((x) => !x),
      0,
      sec(1),
    ))
      shots.push({ from: a + f, to: a + t, kind: 'dur' });
  }
  // dönüş ve toparlanma adımları: yürüyüşe bitişik kısa parçalar kendi başına hareket değildir
  const walks = shots.filter((s) => s.kind === 'ileri' || s.kind === 'geri');
  const step = (s: Shot): boolean =>
    s.kind === 'hareket' &&
    s.to - s.from + 1 < sec(0.8) &&
    walks.some((w) => (s.from >= w.to && s.from - w.to <= sec(0.6)) || (w.from >= s.to && w.from - s.to <= sec(0.6)));
  return shots.filter((s) => !step(s)).sort((x, y) => x.from - y.from);
}
