import { type AttackDef, type Box, type ComboSpec, DP, type FighterDef, type Motion, QCB, QCF } from '@dovus/fight';
import { attackAnim, resolveSlot } from '../karakter/kare';
import type { CharPack, PackAnim, Slot } from '../karakter/paket';

/**
 * Stüdyo düzenleme modeli: paket → yeni paket (eski paket değişmez), hareket listesi, avantaj, geri al / yinele.
 * Saf; DOM yok. Değişmeyen düzenleme aynı nesneyi döndürür (geçmiş boş adımla dolmasın).
 */

export type MoveRef =
  | { readonly kind: 'slot'; readonly slot: Slot }
  | { readonly kind: 'attack'; readonly index: number };
export type MoveEntry = {
  readonly ref: MoveRef;
  readonly group: string;
  readonly label: string;
  readonly status: 'hazir' | 'yer_tutucu';
};

export const SLOT_LABELS: Readonly<Record<Slot, string>> = {
  bekle: 'Bekle',
  yuru_ileri: 'Yürü ileri',
  yuru_geri: 'Yürü geri',
  kos: 'Koş',
  geri_sicra: 'Geri sıçra',
  comel: 'Çömel',
  zipla_hazir: 'Zıplamaya hazırlan',
  zipla: 'Zıpla',
  zipla_ileri: 'İleri zıpla',
  zipla_geri: 'Geri zıpla',
  inis: 'İniş',
  blok: 'Blok',
  blok_comel: 'Çömelik blok',
  darbe_hafif: 'Hafif darbe',
  darbe: 'Ağır darbe',
  darbe_comel: 'Çömelik darbe',
  darbe_hava: 'Havada darbe',
  yere_dus: 'Yere düş',
  kalk: 'Kalk',
  ko: 'Yenilgi',
  zafer: 'Zafer',
};

const MOVEMENT: readonly Slot[] = [
  'bekle',
  'yuru_ileri',
  'yuru_geri',
  'kos',
  'geri_sicra',
  'comel',
  'zipla_hazir',
  'zipla',
  'zipla_ileri',
  'zipla_geri',
  'inis',
];
const DEFENCE: readonly Slot[] = [
  'blok',
  'blok_comel',
  'darbe_hafif',
  'darbe',
  'darbe_comel',
  'darbe_hava',
  'yere_dus',
  'kalk',
  'ko',
  'zafer',
];
const CROUCH: ReadonlySet<Slot> = new Set<Slot>(['comel', 'blok_comel', 'darbe_comel']);
const AIR: ReadonlySet<Slot> = new Set<Slot>(['zipla', 'zipla_ileri', 'zipla_geri', 'darbe_hava']);

/** Hareketin kendi canlandırması (yer tutucu değil); yoksa null. */
export function ownAnim(p: CharPack, ref: MoveRef): string | null {
  const art = p.art;
  if (!art) return null;
  const name = ref.kind === 'slot' ? art.states[ref.slot] : art.attacks[ref.index];
  return name && art.anims[name] ? name : null;
}

/** Çizilen canlandırma: kendisi ya da oyundaki yer tutucusu (kare.ts kuralları); çizimsiz pakette null. */
export function drawnAnim(p: CharPack, ref: MoveRef): string | null {
  const art = p.art;
  if (!art) return null;
  if (ref.kind === 'attack') return attackAnim(art, p.fighter, ref.index) ?? art.states.bekle ?? null;
  return art.states[resolveSlot(art, ref.slot)] ?? null;
}

export function moveList(p: CharPack): MoveEntry[] {
  const d = p.fighter;
  const out: MoveEntry[] = [];
  const slot = (group: string, s: Slot): void => {
    const ref: MoveRef = { kind: 'slot', slot: s };
    out.push({ ref, group, label: SLOT_LABELS[s], status: ownAnim(p, ref) ? 'hazir' : 'yer_tutucu' });
  };
  const attack = (group: string, i: number): void => {
    const ref: MoveRef = { kind: 'attack', index: i };
    const label = d.attacks[i]?.name ?? `Saldırı ${i}`;
    out.push({ ref, group, label, status: ownAnim(p, ref) ? 'hazir' : 'yer_tutucu' });
  };
  for (const s of MOVEMENT) slot('DURUŞ VE HAREKET', s);
  const seen = new Set<number>();
  for (const [group, row] of [
    ['AYAKTA', d.normals.st],
    ['ÇÖMELİK', d.normals.cr],
    ['HAVADA', d.normals.air],
  ] as const)
    for (const i of row) {
      seen.add(i);
      attack(group, i);
    }
  d.attacks.forEach((_, i) => {
    if (!seen.has(i)) attack('ÖZEL', i);
  });
  for (const s of DEFENCE) slot('SAVUNMA VE DARBE', s);
  return out;
}

/** Hareket çizilirken gösterilen vurulma kutusu (duruşa göre). */
export function hurtKeyOf(ref: MoveRef, d: FighterDef): 'standHurt' | 'crouchHurt' | 'airHurt' {
  if (ref.kind === 'slot') return CROUCH.has(ref.slot) ? 'crouchHurt' : AIR.has(ref.slot) ? 'airHurt' : 'standHurt';
  if (d.normals.cr.includes(ref.index)) return 'crouchHurt';
  if (d.normals.air.includes(ref.index)) return 'airHurt';
  return 'standHurt';
}

export type TimingPatch = Partial<
  Pick<AttackDef, 'startup' | 'active' | 'recovery' | 'damage' | 'hitstun' | 'blockstun' | 'hitstop' | 'push'>
>;
const LIMITS: Readonly<Record<keyof TimingPatch, readonly [number, number]>> = {
  startup: [1, 120],
  active: [1, 60],
  recovery: [0, 120],
  damage: [0, 1000],
  hitstun: [0, 120],
  blockstun: [0, 120],
  hitstop: [0, 30],
  push: [0, 200],
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(v)));

function withAttack(p: CharPack, i: number, atk: AttackDef): CharPack {
  const attacks = p.fighter.attacks.slice();
  attacks[i] = atk;
  return { ...p, fighter: { ...p.fighter, attacks } };
}

export function setAttack(p: CharPack, i: number, patch: TimingPatch): CharPack {
  const atk = p.fighter.attacks[i];
  if (!atk) return p;
  const next: Record<string, number> = {};
  let changed = false;
  for (const [k, v] of Object.entries(patch) as [keyof TimingPatch, number | undefined][]) {
    if (v === undefined) continue;
    const [lo, hi] = LIMITS[k];
    const c = clamp(v, lo, hi);
    if (c !== atk[k]) changed = true;
    next[k] = c;
  }
  return changed ? withAttack(p, i, { ...atk, ...next }) : p;
}

const roundBox = (b: Box): Box => ({
  x: Math.round(b.x),
  y: Math.round(b.y),
  w: Math.max(1, Math.round(b.w)),
  h: Math.max(1, Math.round(b.h)),
});
const sameBox = (a: Box | null, b: Box | null): boolean =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

export function setAttackBox(p: CharPack, i: number, box: Box | null): CharPack {
  const atk = p.fighter.attacks[i];
  if (!atk) return p;
  const b = box ? roundBox(box) : null;
  return sameBox(atk.box, b) ? p : withAttack(p, i, { ...atk, box: b });
}

export function setHurtBox(p: CharPack, which: 'standHurt' | 'crouchHurt' | 'airHurt', box: Box): CharPack {
  const b = roundBox(box);
  return sameBox(p.fighter[which], b) ? p : { ...p, fighter: { ...p.fighter, [which]: b } };
}

function withAnim(p: CharPack, name: string, edit: (a: PackAnim) => PackAnim): CharPack {
  const art = p.art;
  const a = art?.anims[name];
  if (!art || !a) return p;
  const next = edit(a);
  return next === a ? p : { ...p, art: { ...art, anims: { ...art.anims, [name]: next } } };
}

export function setStepDuration(p: CharPack, anim: string, step: number, t: number): CharPack {
  return withAnim(p, anim, (a) => {
    const s = a.steps[step];
    const v = clamp(t, 1, 60);
    if (!s || s.t === v) return a;
    const steps = a.steps.slice();
    steps[step] = { ...s, t: v };
    return { ...a, steps };
  });
}

export function setActiveStep(p: CharPack, anim: string, step: number | null): CharPack {
  return withAnim(p, anim, (a) => {
    const v = step === null ? null : clamp(step, 0, a.steps.length - 1);
    if (v === a.active) return a;
    const { activeEnd, ...rest } = a;
    // bitiş yeni başlangıçtan sonra değilse varsayılana (bir adım) döner
    return activeEnd !== undefined && v !== null && activeEnd > v
      ? { ...rest, active: v, activeEnd }
      : { ...rest, active: v };
  });
}

/** İlk aktif karede temasta avantaj: savunanın sersemliği − saldıranın kalan hareketi (oyundaki hesapla aynı). */
export function advantageOf(atk: AttackDef): { hit: number; block: number } {
  const left = atk.active - 1 + atk.recovery;
  return { hit: atk.hitstun - left, block: atk.blockstun - left };
}

export type History = {
  readonly current: CharPack;
  push(p: CharPack): void;
  undo(): boolean;
  redo(): boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
};

export function createHistory(first: CharPack, limit = 200): History {
  let list: CharPack[] = [first];
  let at = 0;
  return {
    get current() {
      return list[at] as CharPack;
    },
    push(p) {
      if (p === list[at]) return;
      list = list.slice(0, at + 1);
      list.push(p);
      if (list.length > limit) list = list.slice(list.length - limit);
      at = list.length - 1;
    },
    undo() {
      if (at === 0) return false;
      at--;
      return true;
    },
    redo() {
      if (at >= list.length - 1) return false;
      at++;
      return true;
    },
    get canUndo() {
      return at > 0;
    },
    get canRedo() {
      return at < list.length - 1;
    },
  };
}

/** Kombo listesine ekler (Dene'de kaydedilen kombo). */
export function addCombo(p: CharPack, spec: ComboSpec): CharPack {
  return { ...p, fighter: { ...p.fighter, combos: [...p.fighter.combos, spec] } };
}

// ---------- komutlar ve kombolar (tasarım 20) ----------

export type MotionPreset = 'QCF' | 'DP' | 'QCB';
export const MOTION_PRESETS: Readonly<Record<MotionPreset, Motion>> = { QCF, DP, QCB };
export const PRESET_ORDER: readonly MotionPreset[] = ['QCF', 'DP', 'QCB'];
/** tuş grupları: Hafif + Ağır Yumruk, Hafif + Ağır Tekme */
export const BUTTON_GROUPS = { YUMRUK: 16 | 32, TEKME: 64 | 128 } as const;
export type ButtonGroup = keyof typeof BUTTON_GROUPS;

const sameMotion = (a: Motion, b: Motion): boolean =>
  a.length === b.length &&
  a.every((s, i) => {
    const t = b[i];
    return (
      !!t && !!s.optional === !!t.optional && s.dirs.length === t.dirs.length && s.dirs.every((d, k) => d === t.dirs[k])
    );
  });

export function motionPreset(m: Motion): MotionPreset | null {
  return PRESET_ORDER.find((k) => sameMotion(m, MOTION_PRESETS[k])) ?? null;
}

/** sayı tuş takımı yönleri (sağa bakarken) */
export const ARROWS: Readonly<Record<number, string>> = {
  1: '↙',
  2: '↓',
  3: '↘',
  4: '←',
  6: '→',
  7: '↖',
  8: '↑',
  9: '↗',
};
export const motionText = (m: Motion): string => m.map((s) => ARROWS[s.dirs[0] as number] ?? '').join('');
/** komutun girilen bir kombo adımıyla eşleşmesi (aynı komut ve tuş grubu) */
export const motionMatches = (a: Motion, b: Motion): boolean => sameMotion(a, b);

const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ');

function withFighter(p: CharPack, edit: Partial<FighterDef>): CharPack {
  return { ...p, fighter: { ...p.fighter, ...edit } };
}

export function setSpecialMotion(p: CharPack, i: number, preset: MotionPreset): CharPack {
  const sp = p.fighter.specials[i];
  if (!sp || motionPreset(sp.motion) === preset) return p;
  const specials = p.fighter.specials.map((s, k) => (k === i ? { ...s, motion: MOTION_PRESETS[preset] } : s));
  return withFighter(p, { specials });
}

export function setSpecialButtons(p: CharPack, i: number, group: ButtonGroup): CharPack {
  const sp = p.fighter.specials[i];
  const buttons = BUTTON_GROUPS[group];
  if (!sp || sp.buttons === buttons) return p;
  return withFighter(p, { specials: p.fighter.specials.map((s, k) => (k === i ? { ...s, buttons } : s)) });
}

function renameIn<T extends { readonly name: string }>(list: readonly T[], i: number, name: string): T[] | null {
  const item = list[i];
  const n = cleanName(name);
  if (!item || !n || n === item.name) return null;
  return list.map((x, k) => (k === i ? { ...x, name: n } : x));
}

export function renameSpecial(p: CharPack, i: number, name: string): CharPack {
  const specials = renameIn(p.fighter.specials, i, name);
  return specials ? withFighter(p, { specials }) : p;
}

export function renameTargetCombo(p: CharPack, i: number, name: string): CharPack {
  const targetCombos = renameIn(p.fighter.targetCombos, i, name);
  return targetCombos ? withFighter(p, { targetCombos }) : p;
}

export function renameCombo(p: CharPack, i: number, name: string): CharPack {
  const combos = renameIn(p.fighter.combos, i, name);
  return combos ? withFighter(p, { combos }) : p;
}

export function removeTargetCombo(p: CharPack, i: number): CharPack {
  if (!p.fighter.targetCombos[i]) return p;
  return withFighter(p, { targetCombos: p.fighter.targetCombos.filter((_, k) => k !== i) });
}

export function removeCombo(p: CharPack, i: number): CharPack {
  if (!p.fighter.combos[i]) return p;
  return withFighter(p, { combos: p.fighter.combos.filter((_, k) => k !== i) });
}
