import type { AttackDef, Box } from '@dovus/fight';
import {
  BODY_H,
  type CharPack,
  type PackAnim,
  type PackArt,
  type PackColor,
  type PackFrame,
  type PackStep,
  pageFiles,
  pruneArt,
} from '../../karakter/paket';
import { type MoveRef, ownAnim } from '../model';

/** Videodan gelen hareketleri pakete ekler. Saf: eski paket değişmez, sonuç tek nesnedir (tek geri alma adımı). */

export type NewMove = {
  ref: MoveRef;
  /** `p`: bu hareketin kendi sayfaları içindeki sıra */
  frames: PackFrame[];
  steps: PackStep[];
  loop: number | null;
  active: number | null;
  /** vuruş anında en öndeki nokta, ayak noktasına göre (sprite pikseli) */
  tip: [number, number] | null;
  /** silüetten vurulma kutusu (taban pikseli); yalnız duruşlarda */
  body: Box | null;
  pages: { files: [string, string | null]; size: [number, number] }[];
};

const COLORS: PackColor[] = [
  { name: 'siyah', rgb: null },
  { name: 'kizil', rgb: [0.78, 0.13, 0.1] },
  { name: 'lacivert', rgb: [0.14, 0.26, 0.66] },
];
const emptyArt = (p: CharPack): PackArt => ({
  scale: 0.5,
  pages: 0,
  pageSizes: [],
  masks: true,
  files: [],
  bodyH: BODY_H,
  frames: [],
  anims: {},
  states: {},
  attacks: p.fighter.attacks.map(() => null),
  colors: COLORS,
  shadow: Math.round(p.fighter.standHurt.w * 0.8),
});

const HURT = { bekle: 'standHurt', comel: 'crouchHurt', zipla: 'airHurt' } as const;

/** Vuruş ucundan kutu: uç kutunun ön kenarı, dikeyde ortası; arkası gövdenin içinde kalır. */
function tipBox(b: Box, tx: number, ty: number): Box {
  const x = Math.min(Math.max(tx - b.w, 12), tx - 20);
  return { x, y: ty - Math.round(b.h / 2), w: tx - x, h: b.h };
}

function withTip(a: AttackDef, tip: [number, number], scale: number): AttackDef {
  const tx = Math.round(tip[0] * scale);
  const ty = Math.round(tip[1] * scale);
  return {
    ...a,
    box: a.box ? tipBox(a.box, tx, ty) : null,
    ...(a.projectile ? { projectile: { ...a.projectile, x: tx, y: ty } } : {}),
  };
}

/** Bu hareketten başka kullananı olmayan canlandırma adı. */
function freeName(art: PackArt, ref: MoveRef): string {
  const base = ref.kind === 'slot' ? ref.slot : `saldiri_${ref.index}`;
  const users = (name: string): boolean =>
    Object.entries(art.states).some(([s, n]) => n === name && !(ref.kind === 'slot' && s === ref.slot)) ||
    art.attacks.some((n, i) => n === name && !(ref.kind === 'attack' && i === ref.index));
  let name = base;
  for (let k = 2; users(name); k++) name = `${base}_${k}`;
  return name;
}

/** `bodyH`: çizimsiz pakette karakterin boyu (sonraki eklemeler ona uyar). */
export function applyMoves(p: CharPack, moves: readonly NewMove[], bodyH = BODY_H): CharPack {
  if (!moves.length) return p;
  let art = p.art ?? { ...emptyArt(p), bodyH };
  let fighter = p.fighter;
  for (const m of moves) {
    const first = !ownAnim({ ...p, art }, m.ref);
    const name = freeName(art, m.ref);
    const [pageAt, frameAt] = [art.pages, art.frames.length];
    const anim: PackAnim = {
      loop: m.loop,
      active: m.active,
      steps: m.steps.map((s) => ({ ...s, f: s.f + frameAt })),
    };
    const old = art;
    art = {
      ...art,
      pages: pageAt + m.pages.length,
      pageSizes: [...art.pageSizes, ...m.pages.map((g) => g.size)],
      files: [...Array.from({ length: pageAt }, (_, i) => pageFiles(old, i)), ...m.pages.map((g) => g.files)],
      frames: [...art.frames, ...m.frames.map((f) => ({ ...f, p: f.p + pageAt }))],
      anims: { ...art.anims, [name]: anim },
      states: m.ref.kind === 'slot' ? { ...art.states, [m.ref.slot]: name } : art.states,
      attacks: m.ref.kind === 'attack' ? art.attacks.with(m.ref.index, name) : art.attacks,
    };
    if (m.ref.kind === 'attack') {
      const i = m.ref.index;
      const atk = fighter.attacks[i];
      if (atk && m.tip) fighter = { ...fighter, attacks: fighter.attacks.with(i, withTip(atk, m.tip, art.scale)) };
    } else if (first && m.body && m.ref.slot in HURT)
      fighter = { ...fighter, [HURT[m.ref.slot as keyof typeof HURT]]: m.body };
  }
  return { ...p, fighter, art: pruneArt(art) };
}
