import type { CharPack, Slot } from '../../karakter/paket';
import type { MoveRef } from '../model';
import { type Pose, poseDiff, type Shot } from './cekim';

/**
 * Video karelerini oyunun zamanlamasına oturtur. Süreyi oyun belirler, video değil: saldırıda kare verisi, yürüyüşte
 * dövüşçünün hızı, zıplamada havada kalma süresi. Böylece çizim değişince denge değişmez, ayak kaymaz.
 */

type Solid = NonNullable<Pose>;

export type MovePlan = {
  /** adım başına video karesi (tekrar edebilir) */
  frames: number[];
  /** adım süresi (oyun karesi) */
  ticks: number[];
  /** vuruş adımı */
  active: number | null;
  loop: number | null;
  /** adım başına ayak noktası, video pikseli [x, y] */
  anchors: [number, number][];
};

export type PlanInput = {
  poses: readonly Pose[];
  shot: Shot;
  /** vuruş karesi (video sırası); yalnız saldırıda */
  active: number | null;
  fps: number;
  /** video pikseli → sprite pikseli */
  scale: number;
  /** ayak tabanı (video pikseli) */
  sole: number;
};

/** Süreli yuvalar: toplam süre (oyun karesi) ve videonun neresinde bittiği. Yazmayan yuvalar kendi kuralıyla. */
const TIMED: Partial<Record<Slot, { ticks: number; end?: 'alcak' }>> = {
  geri_sicra: { ticks: 22 },
  comel: { ticks: 8, end: 'alcak' },
  zipla_hazir: { ticks: 4, end: 'alcak' },
  inis: { ticks: 6 },
  blok: { ticks: 16 },
  blok_comel: { ticks: 16 },
  darbe_hafif: { ticks: 16 },
  darbe: { ticks: 24 },
  darbe_comel: { ticks: 20 },
  darbe_hava: { ticks: 30 },
  yere_dus: { ticks: 30, end: 'alcak' },
  kalk: { ticks: 30 },
  ko: { ticks: 50, end: 'alcak' },
};
const JUMPS: ReadonlySet<Slot> = new Set(['zipla', 'zipla_ileri', 'zipla_geri']);
const WALKS: ReadonlySet<Slot> = new Set(['yuru_ileri', 'yuru_geri', 'kos']);

/** Hareketin en çok kaç karesi olur (doku belleği): bugünkü çizimlerin akıcılığı korunur, fazlası birleşir. */
export function frameLimit(ref: MoveRef): number {
  if (ref.kind === 'attack') return 24;
  return ref.slot === 'bekle' || WALKS.has(ref.slot) ? 32 : 20;
}

/** Kareleri `total` süreye eşit yayar; en çok `max` adım. Atlanan kareler aralıklı seçilir. */
export function spread(frames: readonly number[], total: number, max: number): { f: number[]; t: number[] } {
  const n = Math.min(frames.length, total, max);
  const f: number[] = [];
  const t: number[] = [];
  for (let k = 0; k < n; k++) {
    f.push(frames[Math.floor(((k + 0.5) * frames.length) / n)] as number);
    t.push(Math.round(((k + 1) * total) / n) - Math.round((k * total) / n));
  }
  return { f, t };
}

const usable = (poses: readonly Pose[], from: number, to: number): number[] => {
  const out: number[] = [];
  for (let i = Math.max(0, from); i <= Math.min(to, poses.length - 1); i++)
    if (poses[i] && !poses[i]?.repeat) out.push(i);
  return out;
};

/** Ucun (yumruk, ayak) en uzağa ilk vardığı kare; uzaklık çekimin başındaki kalçadan ölçülür. */
export function suggestActive(poses: readonly Pose[], shot: Shot, videoH: number): number {
  const list = usable(poses, shot.from, shot.to);
  const hip = poses[list[0] ?? -1]?.hip ?? 0;
  const ext = list.map((i) => (poses[i] as Solid).reach - hip);
  const most = Math.max(...ext);
  const k = ext.findIndex((e) => e >= most - videoH * 0.02);
  return list[k] ?? shot.from;
}

/** Döngü [i, j): j, i'nin aynısı gibi görünür (sonraki kare de tutar). Periyot min..max kare. */
export function findLoop(
  poses: readonly Pose[],
  from: number,
  to: number,
  min: number,
  max: number,
): [number, number] | null {
  let best: [number, number] | null = null;
  let cost = Number.POSITIVE_INFINITY;
  const diff = (a: number, b: number): number => {
    const p = poses[a];
    const q = poses[b];
    return p && q ? poseDiff(p, q) : 1;
  };
  for (let i = from; i + min <= to; i++)
    for (let j = i + min; j <= Math.min(to, i + max); j++) {
      const next = j < to ? diff(i + 1, j + 1) : diff(i, j);
      // eşitlikte kısa tur: bir adım yeterliyse iki adım alınmaz
      const c = diff(i, j) + next + (j - i) * 1e-4;
      if (c < cost - 1e-9) {
        cost = c;
        best = [i, j];
      }
    }
  return best;
}

/** Kalça izi: döngüde düz çizgi (salınım çizimde kalır), diğerlerinde 5 karelik ortalama (ölçüm titremesi gider). */
function hipPath(poses: readonly Pose[], frames: readonly number[], straight: boolean): (f: number) => number {
  if (straight) {
    const n = frames.length;
    const mx = frames.reduce((s, f) => s + f, 0) / n;
    const my = frames.reduce((s, f) => s + (poses[f] as Solid).hip, 0) / n;
    let num = 0;
    let den = 0;
    for (const f of frames) {
      num += (f - mx) * ((poses[f] as Solid).hip - my);
      den += (f - mx) ** 2;
    }
    const k = den ? num / den : 0;
    return (f) => my + k * (f - mx);
  }
  return (f) => mean(poses, f, 2, (p) => p.hip);
}
function mean(poses: readonly Pose[], f: number, r: number, get: (p: Solid) => number): number {
  let s = 0;
  let n = 0;
  for (let i = f - r; i <= f + r; i++) {
    const p = poses[i];
    if (p) {
      s += get(p);
      n++;
    }
  }
  return n ? s / n : 0;
}

const height = (p: Solid): number => p.box[3] - p.box[1];
const EMPTY: MovePlan = { frames: [], ticks: [], active: null, loop: null, anchors: [] };

export function planMove(p: CharPack, ref: MoveRef, o: PlanInput): MovePlan {
  const { poses, shot, fps, sole } = o;
  const d = p.fighter;
  let list = usable(poses, shot.from, shot.to);
  if (!list.length) return EMPTY;
  const guard = poses[list[0] as number] as Solid;
  const max = frameLimit(ref);
  const still = (): [number, number] => [guard.hip, sole];
  /** havada: figür videoda ne kadar yükseldiyse bağlantı noktası da o kadar yükselir (yükseliş oyundan gelir) */
  const floating = (list: readonly number[]) => {
    const hip = hipPath(poses, list, false);
    return (f: number): [number, number] => [hip(f), sole + mean(poses, f, 1, (q) => q.cy) - guard.cy];
  };

  if (ref.kind === 'attack') {
    const atk = d.attacks[ref.index];
    if (!atk) return EMPTY;
    const start = atk.projectile ? atk.projectile.spawn : atk.startup;
    const rest = atk.startup + atk.active + atk.recovery - start - atk.active;
    const wanted = o.active ?? suggestActive(poses, shot, (guard.box[3] - guard.box[1]) * 1.13);
    const hit = list.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
    const before = list.filter((i) => i < hit);
    const after = list.filter((i) => i > hit);
    // vuruş çekimin ilk karesiyse başlangıç o kareyle çizilir
    const pre = spread(before.length ? before : [hit], Math.max(start, 1), Math.round(max * 0.4));
    const post = spread(after, Math.max(rest, 0), max - 1 - pre.f.length);
    const frames = [...pre.f, hit, ...post.f];
    const moving = d.normals.air.includes(ref.index)
      ? floating(list)
      : atk.move
        ? (
            (hip) =>
            (f: number): [number, number] => [hip(f), sole]
          )(hipPath(poses, list, false))
        : still;
    return {
      frames,
      ticks: [...pre.t, atk.active, ...post.t],
      active: pre.f.length,
      loop: null,
      anchors: frames.map((f) => moving(f)),
    };
  }

  const slot = ref.slot;
  if (slot === 'bekle') {
    const l = findLoop(poses, shot.from, shot.to, Math.round(1.1 * fps), Math.round(2.7 * fps));
    let cycle = l ? usable(poses, l[0], l[1] - 1) : list;
    // döngü çıkmıyorsa ileri-geri: başa sıçramaz
    if (!l) cycle = [...list, ...list.slice(1, -1).reverse()];
    const long = l ? l[1] - l[0] : 2 * (shot.to - shot.from);
    const { f, t } = spread(cycle, Math.max(1, Math.round((long * 60) / fps)), max);
    const base = poses[f[0] as number] as Solid;
    return { frames: f, ticks: t, active: null, loop: 0, anchors: f.map(() => [base.hip, sole]) };
  }
  if (WALKS.has(slot)) {
    const l = findLoop(poses, shot.from, shot.to, Math.round(0.6 * fps), Math.round(2.1 * fps));
    const cycle = l ? usable(poses, l[0], l[1] - 1) : list;
    const path = hipPath(poses, cycle, true);
    const period = l ? l[1] - l[0] : shot.to - shot.from + 1;
    const turn = path((cycle[0] as number) + period) - path(cycle[0] as number); // bir turda gidilen yol
    const speed = slot === 'kos' ? d.run : slot === 'yuru_geri' ? d.walkB : d.walkF;
    const real = (period * 60) / fps;
    const perTick = Math.abs(speed) / 256 / (p.art?.scale ?? 0.5); // sprite pikseli / oyun karesi
    // yerinde yürüyen videoda yol yok: biraz hızlandırılmış gerçek süre
    const ticks =
      Math.abs(turn) * o.scale > 40
        ? Math.min(real * 1.5, Math.max(real / 4, (Math.abs(turn) * o.scale) / perTick))
        : real / 1.8;
    const { f, t } = spread(cycle, Math.max(2, Math.round(ticks)), max);
    const back = slot === 'yuru_geri';
    if (back ? turn > 0 : turn < 0) {
      f.reverse();
      t.reverse();
    }
    return { frames: f, ticks: t, active: null, loop: 0, anchors: f.map((i) => [path(i), sole]) };
  }
  if (JUMPS.has(slot)) {
    const lift = height(guard) * 0.03;
    const air = list.filter((i) => sole - (poses[i] as Solid).sole > lift);
    if (air.length >= 3) list = usable(poses, air[0] as number, air.at(-1) as number);
    const total = Math.max(1, Math.round(Math.abs((2 * d.jump.vy) / d.jump.gravity)));
    const { f, t } = spread(list, total, max);
    const at = floating(list);
    return { frames: f, ticks: t, active: null, loop: null, anchors: f.map(at) };
  }
  const rule = TIMED[slot];
  if (rule?.end === 'alcak') {
    // en alçak poza ilk varış: videodaki yeniden kalkış oynamaz
    const low = Math.min(...list.map((i) => height(poses[i] as Solid)));
    const k = list.findIndex((i) => height(poses[i] as Solid) <= low + height(guard) * 0.02);
    list = list.slice(0, k + 1);
  }
  const { f, t } = spread(
    list,
    rule?.ticks ?? Math.max(1, Math.round((((list.at(-1) as number) - (list[0] as number) + 1) * 60) / fps)),
    max,
  );
  if (rule?.end === 'alcak' && f.length) f[f.length - 1] = list.at(-1) as number;
  const at =
    slot === 'darbe_hava'
      ? floating(list)
      : slot === 'geri_sicra'
        ? (
            (hip) =>
            (i: number): [number, number] => [hip(i), sole]
          )(hipPath(poses, list, false))
        : still;
  return { frames: f, ticks: t, active: null, loop: null, anchors: f.map((i) => at(i)) };
}
