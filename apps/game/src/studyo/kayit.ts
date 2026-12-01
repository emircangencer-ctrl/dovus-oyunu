import { DOWN, HK, HP, LK, LP } from '@dovus/engine';
import { type ComboInput, type ComboSpec, type FighterDef, type FightState, ST } from '@dovus/fight';

/**
 * Kombo kaydı (Dene ekranı): dövüşte yapılan bir diziyi kombo listesine eklenecek girdilere çevirir. Kayıt saldırı
 * sırası üzerinden yapılır (tuş zamanlaması değil): doğrulayıcı komboyu kusursuz zamanlamayla yeniden oynatır.
 */

/** normal tablosu sırası [A, B, C, D] = [Hafif Yumruk, Hafif Tekme, Ağır Yumruk, Ağır Tekme] */
const NORMAL_BUTTONS = [LP, LK, HP, HK] as const;

const lowestBit = (mask: number): number => mask & -mask;

/** Saldırıyı başlatan girdi; `prev` dizideki bir önceki saldırı. Havada saldırı ya da bilinmeyen saldırı: null. */
export function inputFor(d: FighterDef, attack: number, prev: number | null): ComboInput | null {
  const sp = d.specials.find((s) => s.attack === attack);
  if (sp) return { motion: sp.motion, button: lowestBit(sp.buttons) };
  if (prev !== null)
    for (const tc of d.targetCombos)
      for (let k = 1; k < tc.seq.length; k++) {
        const cur = tc.seq[k];
        if (cur?.attack === attack && tc.seq[k - 1]?.attack === prev) return { button: cur.button };
      }
  const st = d.normals.st.indexOf(attack);
  if (st >= 0) return { button: NORMAL_BUTTONS[st] as number };
  const cr = d.normals.cr.indexOf(attack);
  if (cr >= 0) return { dir: DOWN, button: NORMAL_BUTTONS[cr] as number };
  return null;
}

/** Saldırı dizisinden kombo; dizide havada (ya da girdisi bulunamayan) saldırı varsa kaydedilemez: null. */
export function comboFromAttacks(
  d: FighterDef,
  attacks: readonly number[],
  hits: number,
  range: number,
  name: string,
): ComboSpec | null {
  const steps: ComboInput[] = [];
  let prev: number | null = null;
  for (const a of attacks) {
    const input = inputFor(d, a, prev);
    if (!input) return null;
    steps.push(input);
    prev = a;
  }
  return steps.length ? { name, hits, steps, range: Math.round(range) } : null;
}

/** Son tamamlanan dizi: P1'in saldırıları, P2'nin yediği vuruş, ilk saldırı başlarkenki mesafe (taban pikseli). */
export type LastCombo = { attacks: number[]; hits: number; range: number };

export type Recorder = {
  /** her oyun adımından sonra */
  step(s: FightState): void;
  /** en son biten (en az 2 vuruşluk) dizi */
  readonly current: LastCombo | null;
  /** P2 şu an kombo yiyor */
  readonly inCombo: boolean;
};

const attacking = (state: number): boolean => state === ST.ATTACK || state === ST.AIR_ATTACK;

/** P1 saldırır, P2 yer: P2'nin kombo sayacı açılınca dizi başlar, düşünce biter. */
export function createRecorder(): Recorder {
  let current: LastCombo | null = null;
  let open: LastCombo | null = null;
  let last = { state: -1, attack: -1, frame: 0 };
  /** P1'in en son başlattığı saldırı ve o andaki mesafe */
  let started: { attack: number; range: number } | null = null;
  return {
    step(s) {
      const [a, b] = s.fighters;
      const fresh =
        attacking(a.state) && (!attacking(last.state) || a.attack !== last.attack || a.stateFrame < last.frame);
      last = { state: a.state, attack: a.attack, frame: a.stateFrame };
      if (fresh) {
        started = { attack: a.attack, range: Math.abs(a.x - b.x) / 256 };
        if (open) open.attacks.push(a.attack);
      }
      if (b.combo > 0) {
        if (!open && started) open = { attacks: [started.attack], hits: 0, range: Math.round(started.range) };
        if (open) open.hits = Math.max(open.hits, b.combo);
      } else if (open) {
        if (open.hits >= 2) current = open;
        open = null;
      }
    },
    get current() {
      return current;
    },
    get inCombo() {
      return open !== null;
    },
  };
}
