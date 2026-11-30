import { DOWN, LEFT, RIGHT, UP } from '@dovus/engine';

/**
 * Komut ayırıcı: yön geçmişinden özel hareket komutlarını tanır (↓↘→, ↓↙←, →↓↘).
 *
 * Yönler numpad düzeninde ve dövüşçünün baktığı yöne göredir: 6 rakibe doğru, 4 geri, 2 aşağı, 3 aşağı-ileri…
 * Geçmiş yalnız yön değiştiğinde yazılır: `zaman * 16 + yön`, en çok 8 kayıt. Zaman oyun saatidir (vuruş donmasında
 * ilerlemez): donmada girilen komut donma bitince hâlâ tazedir.
 */

export const HIST_MAX = 8;
/** Son yönden sonra tuşa basmak için en çok kare. */
export const BUTTON_WINDOW = 10;
/** Komutun ilk adımından sonraki her yön en çok bu kadar tutulabilir (ilk adım istendiği kadar). */
export const STEP_WINDOW = 10;

export interface MotionStep {
  /** bu adımda kabul edilen yönler (numpad) */
  readonly dirs: readonly number[];
  /** atlanabilir (çapraz): yalnız doğrudan geçişte, arada bırakılmadan */
  readonly optional?: boolean;
}
export type Motion = readonly MotionStep[];

/** ↓↘→ */
export const QCF: Motion = [{ dirs: [2] }, { dirs: [3], optional: true }, { dirs: [6] }];
/** ↓↙← */
export const QCB: Motion = [{ dirs: [2] }, { dirs: [1], optional: true }, { dirs: [4] }];
/** →↓↘ (↘↓↘ kısayoluyla) */
export const DP: Motion = [{ dirs: [6, 3] }, { dirs: [2, 1] }, { dirs: [3] }];

/** Göreli girdiden numpad yönü (5 = yön yok). */
export function numpad(rel: number): number {
  const x = rel & RIGHT ? 1 : rel & LEFT ? -1 : 0;
  const y = rel & UP ? 3 : rel & DOWN ? -3 : 0;
  return 5 + x + y;
}

const dirOf = (e: number): number => e & 15;
const timeOf = (e: number): number => e >> 4;

/** Yön değiştiyse geçmişe ekle (değişmediyse aynı dizi döner). */
export function pushDir(hist: readonly number[], dir: number, t: number): readonly number[] {
  const last = hist[hist.length - 1];
  if (last !== undefined && dirOf(last) === dir) return hist;
  const entry = t * 16 + dir;
  return hist.length >= HIST_MAX ? [...hist.slice(1), entry] : [...hist, entry];
}

/** Komut `now` anında basılan tuşla tamamlanıyor mu? */
export function matchMotion(hist: readonly number[], motion: Motion, now: number): boolean {
  const n = hist.length;
  const last = motion[motion.length - 1];
  if (!last) return false;
  // son adım en yeni iki kayıttan birinde olmalı ve tuş ondan sonra çabuk basılmalı
  for (let fi = n - 1; fi >= Math.max(0, n - 2); fi--) {
    const fe = hist[fi] as number;
    if (!last.dirs.includes(dirOf(fe)) || now - timeOf(fe) > BUTTON_WINDOW) continue;
    if (matchBack(hist, motion, fi)) return true;
  }
  return false;
}

/** Son adım `fi` kaydında: önceki adımları geriye doğru, arka arkaya kayıtlarla eşle. */
function matchBack(hist: readonly number[], motion: Motion, fi: number): boolean {
  let e = fi - 1;
  let next = hist[fi] as number;
  for (let si = motion.length - 2; si >= 0; si--) {
    const step = motion[si] as MotionStep;
    const entry = hist[e];
    if (entry !== undefined && step.dirs.includes(dirOf(entry))) {
      // ilk adım dışındaki yönler uzun tutulamaz
      if (si > 0 && timeOf(next) - timeOf(entry) > STEP_WINDOW) return false;
      next = entry;
      e--;
      continue;
    }
    if (step.optional) continue;
    return false;
  }
  return true;
}
