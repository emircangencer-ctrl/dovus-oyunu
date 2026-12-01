import { DOWN, LEFT, LP, RIGHT, toFx, UP } from '@dovus/engine';
import { DP, type Motion } from './motion';
import { initialState, step } from './sim';
import { type ComboSpec, type Fighter, type FightState, ST } from './types';

/**
 * Kombo doğrulayıcı (kombo tasarımı 5.7): bir kombo kusursuz zamanlamayla oynatılır, sonra ilk isabetten sonraki her
 * karede savunan kaçmayı dener (blok, alçak blok, zıplama, geri sıçrama, vuruş, ejder yumruğu). Hiçbiri sonraki vuruşu
 * engelleyemezse kombo gerçektir. Emir kombo tasarlar, bilgisayar kanıtlar.
 */

export type Escape = 'blok' | 'alçak blok' | 'zıplama' | 'geri sıçrama' | 'vuruş' | 'ejder yumruğu';
export const ESCAPES: readonly Escape[] = ['blok', 'alçak blok', 'zıplama', 'geri sıçrama', 'vuruş', 'ejder yumruğu'];

const MAX_FRAMES = 300;
const ATTACKER_X = 500;

/** Numpad yönü → mutlak bitler (dövüşçünün bakışına göre). */
function dirBits(n: number, facing: 1 | -1): number {
  const fwd = facing === 1 ? RIGHT : LEFT;
  const back = facing === 1 ? LEFT : RIGHT;
  const x = (n - 1) % 3;
  const y = Math.floor((n - 1) / 3);
  return (x === 0 ? back : x === 2 ? fwd : 0) | (y === 0 ? DOWN : y === 2 ? UP : 0);
}

/** Komutun yön dizisi (her adımın ilk yönü). */
const motionDirs = (m: Motion): number[] => m.map((s) => s.dirs[0] as number);

/** Göreli (ileri = RIGHT) bitleri dövüşçünün bakışına çevir. */
const abs = (relBits: number, facing: 1 | -1): number =>
  facing === 1 ? relBits : (relBits & ~(LEFT | RIGHT)) | (relBits & LEFT ? RIGHT : 0) | (relBits & RIGHT ? LEFT : 0);

/** Savunanın kaçış girdisi (k: kaçışın başından beri geçen kare). */
function escapeInput(e: Escape, k: number, facing: 1 | -1): number {
  const back = facing === 1 ? LEFT : RIGHT;
  switch (e) {
    case 'blok':
      return back;
    case 'alçak blok':
      return back | DOWN;
    case 'zıplama':
      return UP;
    case 'geri sıçrama':
      return k % 2 === 0 ? back : 0;
    case 'vuruş':
      return k % 2 === 0 ? LP : 0;
    case 'ejder yumruğu': {
      const dirs = motionDirs(DP);
      const i = k % dirs.length;
      return dirBits(dirs[i] as number, facing) | (i === dirs.length - 1 ? LP : 0);
    }
  }
}

export interface ComboRun {
  /** savunanın kombo sayacının ulaştığı en büyük değer */
  readonly maxCombo: number;
  /** ilk ve son isabet kareleri (oynatma içi sıra); isabet yoksa -1 */
  readonly firstHit: number;
  readonly lastHit: number;
  /** her isabetin karesi ve o karede saldıranın saldırı sırası */
  readonly hitFrames: readonly number[];
  readonly hitAttacks: readonly number[];
  /** isabet i ile i+1 arasında savunanın serbest kaldığı kare sayısı (gerçek komboda hep 0) */
  readonly gaps: readonly number[];
}

/** Savunan bu durumlarda serbesttir: blok yapabilir, zıplayabilir, vurabilir. */
const FREE: ReadonlySet<number> = new Set([ST.IDLE, ST.WALK_F, ST.WALK_B, ST.CROUCH]);

/**
 * Komboyu kusursuz zamanlamayla oynat. Her adım, önceki adımın saldırısı temas edince (donma sırasında) girilir;
 * komutlu adımın yönleri kare kare, tuş son yönle birlikte. İstenirse savunan `attempt.from` karesinden kaçmayı dener.
 */
export function playCombo(
  spec: ComboSpec,
  chars: readonly [number, number] = [0, 0],
  attempt?: { readonly kind: Escape; readonly from: number },
): ComboRun {
  const base = initialState({ seed: 1, intro: false, chars });
  const range = spec.range ?? 70;
  let s: FightState = {
    ...base,
    fighters: [
      { ...base.fighters[0], x: toFx(ATTACKER_X), facing: 1 },
      { ...base.fighters[1], x: toFx(ATTACKER_X + range), facing: -1 },
    ],
  };
  let stepI = 0;
  let queue: number[] = [];
  /** son adımın girdisi verildi; onun başlattığı saldırının temasını bekliyoruz */
  let watching = false;
  let armed = false;
  let maxCombo = 0;
  let firstHit = -1;
  let lastHit = -1;
  let prevCombo = 0;
  const hitFrames: number[] = [];
  const hitAttacks: number[] = [];
  const gaps: number[] = [];
  let free = 0;

  const load = (f: Fighter): void => {
    const st = spec.steps[stepI];
    if (!st) return;
    const held = st.dir ?? 0;
    if (st.motion) {
      const dirs = motionDirs(st.motion);
      queue = dirs.map((d, i) => dirBits(d, f.facing) | (i === dirs.length - 1 ? st.button : 0));
    } else {
      // tutulan yön önce bir kare verilir (çömelme), sonra yönle birlikte tuş
      queue = held ? [abs(held, f.facing), abs(held, f.facing) | st.button] : [st.button];
    }
    stepI++;
  };

  load(s.fighters[0]);
  for (let k = 0; k < MAX_FRAMES; k++) {
    let i0 = 0;
    if (queue.length) {
      i0 = queue.shift() as number;
      if (queue.length === 0) {
        watching = true;
        armed = false;
      }
    }
    const def = s.fighters[1];
    const i1 = attempt && firstHit >= 0 && k >= firstHit + attempt.from ? escapeInput(attempt.kind, k, def.facing) : 0;
    s = step(s, [i0, i1]);
    const a = s.fighters[0];
    // bu adımın saldırısı başladı mı, temas etti mi: ettiyse sıradaki adım donma sırasında girilir
    if (watching && !armed && a.state === ST.ATTACK && a.stateFrame === 0) armed = true;
    if (watching && armed && a.contact !== 0 && stepI < spec.steps.length) {
      watching = false;
      load(a);
    }
    const c = s.fighters[1].combo;
    // kombo sayacı yükseldi (boşluktan sonra sayaç 0'dan yeniden başlar): isabet
    if (c > prevCombo) {
      if (firstHit < 0) firstHit = k;
      else gaps.push(free);
      lastHit = k;
      hitFrames.push(k);
      hitAttacks.push(a.attack);
      free = 0;
    } else if (firstHit >= 0 && FREE.has(s.fighters[1].state)) free++;
    prevCombo = c;
    maxCombo = Math.max(maxCombo, c);
    if (stepI >= spec.steps.length && queue.length === 0 && lastHit >= 0 && k > lastHit + 90) break;
  }
  return { maxCombo, firstHit, lastHit, hitFrames, hitAttacks, gaps };
}

export interface ComboProof {
  readonly name: string;
  readonly ok: boolean;
  /** kusursuz oynatmada ulaşılan vuruş sayısı */
  readonly hits: number;
  /** kaçabildiği denemeler (boşsa kombo gerçek) */
  readonly escapes: readonly { readonly kind: Escape; readonly from: number; readonly hits: number }[];
}

/** Komboyu kanıtla: kusursuz oynatmada beklenen vuruş sayısına ulaşmalı ve hiçbir kaçış denemesi başarılı olmamalı. */
export function proveCombo(spec: ComboSpec, chars: readonly [number, number] = [0, 0]): ComboProof {
  const clean = playCombo(spec, chars);
  const escapes: { kind: Escape; from: number; hits: number }[] = [];
  if (clean.maxCombo >= spec.hits && clean.firstHit >= 0) {
    const span = clean.lastHit - clean.firstHit;
    for (const kind of ESCAPES) {
      for (let from = 1; from <= span; from++) {
        const r = playCombo(spec, chars, { kind, from });
        if (r.maxCombo < spec.hits) escapes.push({ kind, from, hits: r.maxCombo });
      }
    }
  }
  return { name: spec.name, ok: clean.maxCombo >= spec.hits && escapes.length === 0, hits: clean.maxCombo, escapes };
}
