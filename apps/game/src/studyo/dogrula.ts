import { type ComboSpec, type FighterDef, playCombo, proveCombo, registerFighter } from '@dovus/fight';
import type { CharPack } from '../karakter/paket';
import { motionMatches, motionText } from './model';

const BUTTON_NAMES: Readonly<Record<number, string>> = {
  16: 'Hafif Yumruk',
  32: 'Ağır Yumruk',
  64: 'Hafif Tekme',
  128: 'Ağır Tekme',
};

/** Bir kombonun sınanması: oturuyor mu, kaç vuruş, hangi kaçış denemeleri işe yaradı. */
export type Verdict = {
  readonly name: string;
  readonly ok: boolean;
  readonly hits: number;
  readonly expected: number;
  readonly escapes: string[];
  /** neden ve çare (gerçek komboda boş) */
  readonly advice: string;
  readonly error?: string;
};

/** Kombo neden düşüyor, nasıl düzelir: kusursuz oynatmadaki ilk boşluk; yoksa eksik vuruş; yoksa kaçış. */
function adviseFor(spec: ComboSpec, d: FighterDef, chars: [number, number], hits: number, escapes: string[]): string {
  // komutu sonradan değişen özel hareket: kombo eski komutu giriyor
  const stale = spec.steps.findIndex(
    (st) => st.motion && !d.specials.some((sp) => motionMatches(sp.motion, st.motion ?? []) && sp.buttons & st.button),
  );
  const st = spec.steps[stale];
  if (st?.motion)
    return `${stale + 1}. adımın komutu (${motionText(st.motion)} + ${BUTTON_NAMES[st.button] ?? 'tuş'}) artık hiçbir özel harekete ait değil: komboyu Dene'de yeniden kaydet ya da komutu geri al.`;
  const run = playCombo(spec, chars);
  const j = run.gaps.findIndex((g) => g > 0);
  if (j >= 0) {
    const n = run.gaps[j] as number;
    const a1 = d.attacks[run.hitAttacks[j] ?? -1]?.name ?? 'önceki saldırı';
    const a2 = d.attacks[run.hitAttacks[j + 1] ?? -1]?.name ?? 'sonraki saldırı';
    return `${j + 1}. ile ${j + 2}. vuruş arasında ${n} kare boşluk: ${a1} sersemletmesini ${n} artır ya da ${a2} başlangıcını ${n} kısalt.`;
  }
  if (hits < spec.hits) return `Kusursuz oynatmada ${hits} / ${spec.hits} vuruş: saldırı ulaşmıyor ya da bağlanmıyor.`;
  return escapes.length ? `Rakip ${escapes[0]} ile kurtuluyor.` : '';
}

/**
 * Paketin kombo listesini gerçek simülasyonla sınar (doğrulayıcı: kusursuz saldıran + altı kaçış). Kadroya paketin
 * kare verisini yazar; Stüdyo'da bunu yalnız işçi çağırır (oyunun kadrosu etkilenmez). Fırlatan kombo tek başına düşer.
 */
export function judge(p: CharPack): Verdict[] {
  const i = registerFighter(p.fighter);
  return p.fighter.combos.map((spec) => {
    try {
      const r = proveCombo(spec, [i, i]);
      const escapes = r.escapes.map((e) => `${e.kind} (ilk vuruştan ${e.from} kare sonra)`);
      return {
        name: spec.name,
        ok: r.ok,
        hits: r.hits,
        expected: spec.hits,
        escapes,
        advice: r.ok ? '' : adviseFor(spec, p.fighter, [i, i], r.hits, escapes),
      };
    } catch (err) {
      return {
        name: spec.name,
        ok: false,
        hits: 0,
        expected: spec.hits,
        escapes: [],
        advice: 'Kombo adımları okunamadı.',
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
