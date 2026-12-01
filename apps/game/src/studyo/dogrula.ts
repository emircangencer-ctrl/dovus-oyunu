import { proveCombo, registerFighter } from '@dovus/fight';
import type { CharPack } from '../karakter/paket';

/** Bir kombonun sınanması: oturuyor mu, kaç vuruş, hangi kaçış denemeleri işe yaradı. */
export type Verdict = {
  readonly name: string;
  readonly ok: boolean;
  readonly hits: number;
  readonly expected: number;
  readonly escapes: string[];
  readonly error?: string;
};

/**
 * Paketin kombo listesini gerçek simülasyonla sınar (doğrulayıcı: kusursuz saldıran + altı kaçış). Kadroya paketin
 * kare verisini yazar; Stüdyo'da bunu yalnız işçi çağırır (oyunun kadrosu etkilenmez). Fırlatan kombo tek başına düşer.
 */
export function judge(p: CharPack): Verdict[] {
  const i = registerFighter(p.fighter);
  return p.fighter.combos.map((spec) => {
    try {
      const r = proveCombo(spec, [i, i]);
      return {
        name: spec.name,
        ok: r.ok,
        hits: r.hits,
        expected: spec.hits,
        escapes: r.escapes.map((e) => `${e.kind} (${e.from + 1}. adımdan sonra)`),
      };
    } catch (err) {
      return {
        name: spec.name,
        ok: false,
        hits: 0,
        expected: spec.hits,
        escapes: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  });
}

/** Arka planda doğrulayıcı: arayüz iş parçacığı beklemez; üst üste isteklerde yalnız sonuncusu yanıtlanır. */
export function createValidator(): { run(p: CharPack): Promise<Verdict[]>; stop(): void } {
  const worker = new Worker(new URL('./dogrula.worker.ts', import.meta.url), { type: 'module' });
  let seq = 0;
  let pending: { seq: number; resolve: (v: Verdict[]) => void } | null = null;
  worker.onmessage = (e: MessageEvent<{ seq: number; verdicts: Verdict[] }>) => {
    if (pending && e.data.seq === pending.seq) {
      pending.resolve(e.data.verdicts);
      pending = null;
    }
  };
  return {
    run(p) {
      seq++;
      const mine = seq;
      return new Promise((resolve) => {
        pending = { seq: mine, resolve };
        worker.postMessage({ seq: mine, pack: p });
      });
    },
    stop() {
      worker.terminate();
      pending = null;
    },
  };
}
