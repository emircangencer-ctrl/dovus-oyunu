import { DOWN, LEFT, RIGHT, toFx, UP } from '@dovus/engine';
import { initialState, step } from './sim';
import type { Fighter, FightState } from './types';

/** Testler için ortak yardımcılar (oyuna girmez). */

/** Girişsiz dövüş başı; P1 ve P2 verilen x'te (taban pikseli), yüz yüze. */
export function startAt(ax = 600, bx = 670, training = false): FightState {
  const s = initialState({ seed: 1, intro: false, training });
  const [a, b] = s.fighters;
  return {
    ...s,
    fighters: [
      { ...a, x: toFx(ax), facing: ax <= bx ? 1 : -1 },
      { ...b, x: toFx(bx), facing: ax <= bx ? -1 : 1 },
    ],
  };
}

/** Numpad yönü (6 = baktığı yöne) → mutlak girdi bitleri. */
export function dirBits(n: number, facing: 1 | -1): number {
  const fwd = facing === 1 ? RIGHT : LEFT;
  const back = facing === 1 ? LEFT : RIGHT;
  const x = (n - 1) % 3; // 0 geri, 1 orta, 2 ileri
  const y = Math.floor((n - 1) / 3); // 0 aşağı, 1 orta, 2 yukarı
  return (x === 0 ? back : x === 2 ? fwd : 0) | (y === 0 ? DOWN : y === 2 ? UP : 0);
}

/** Komut: her kare bir yön, son yönle birlikte tuş. */
export function motion(dirs: readonly number[], button: number, facing: 1 | -1): number[] {
  return dirs.map((d, i) => dirBits(d, facing) | (i === dirs.length - 1 ? button : 0));
}

export const p1 = (s: FightState): Fighter => s.fighters[0];
export const p2 = (s: FightState): Fighter => s.fighters[1];

/**
 * Senaryo oynat: her karede `input(k, cur)` P1 ve P2 girdisini verir. Bütün kareleri döndürür.
 */
export function play(
  s: FightState,
  frames: number,
  input: (k: number, cur: FightState) => readonly [number, number],
): FightState[] {
  const out: FightState[] = [];
  let cur = s;
  for (let k = 0; k < frames; k++) {
    cur = step(cur, input(k, cur) as [number, number]);
    out.push(cur);
  }
  return out;
}

/**
 * Sıra: P1 için girdi kuyruğu. Kuyruktaki her eleman bir kare; `wait(f)` koşul sağlanana kadar bekler (girdi 0).
 */
export type Cue = number | ((cur: FightState) => boolean);

export function script(s: FightState, cues: readonly Cue[], frames: number, p2Input = 0): FightState[] {
  let i = 0;
  return play(s, frames, (_k, cur) => {
    while (i < cues.length) {
      const c = cues[i] as Cue;
      if (typeof c === 'number') {
        i++;
        return [c, p2Input];
      }
      if (c(cur)) i++;
      else return [0, p2Input];
    }
    return [0, p2Input];
  });
}

/** P1'in saldırısı temas etti mi (isabet ya da blok). */
export const contacted = (cur: FightState): boolean => p1(cur).contact !== 0;
/** Kuyruğu bir sonraki karede sürdürmek için: koşul her zaman doğru. */
export const now = (): boolean => true;

/** Bu karelerde P1 hangi saldırıları başlattı (sıra). */
export function attacksOf(frames: readonly FightState[]): number[] {
  const out: number[] = [];
  let last = -1;
  let lastFrame = -1;
  for (const s of frames) {
    const f = p1(s);
    if (f.attack >= 0 && (f.attack !== last || f.stateFrame < lastFrame) && f.stateFrame === 0) out.push(f.attack);
    last = f.attack;
    lastFrame = f.stateFrame;
  }
  return out;
}
