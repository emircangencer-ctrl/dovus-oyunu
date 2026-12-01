import { type AttackDef, type Fighter, type FighterDef, ST } from '@dovus/fight';
import { type CharPack, CROUCH_SLOTS, FALLBACK, type PackAnim, type PackArt, type Slot } from './paket';

/**
 * Dövüşçünün durumundan çizilecek canlandırma karesini seçer. Saf ve bellek ayırmaz: sonuç çağıranın verdiği nesneye
 * yazılır. Simülasyon yalnız okunur; seçim her çizimde baştan yapılır (geri sarma ve ara değerlemeyle uyumlu).
 */

/** Bu kadar ve üstü toplam sersemleme ağır darbe canlandırmasıyla çizilir. */
export const HEAVY_STUN = 18;

export type Pick = {
  anim: PackAnim | null;
  /** canlandırmanın paketteki adı; dokusuz pakette 'kutu' */
  name: string;
  step: number;
  /** dikey ölçek (çömelik yer tutucuda < 1) */
  sy: number;
  /** istenen hareketin kendi canlandırması yok, yerine başkası çiziliyor */
  placeholder: boolean;
};

export const newPick = (): Pick => ({ anim: null, name: 'kutu', step: 0, sy: 1, placeholder: false });

function duration(a: PackAnim, from = 0, to = a.steps.length): number {
  let d = 0;
  for (let i = from; i < to; i++) d += a.steps[i]?.t ?? 0;
  return d;
}

/** [from, to) adımları içinde, `time` kadar süre ilerlenince gelinen adım (sınırda kalır). */
function walk(a: PackAnim, from: number, to: number, time: number): number {
  let acc = 0;
  for (let i = from; i < to; i++) {
    acc += a.steps[i]?.t ?? 0;
    if (time < acc) return i;
  }
  return Math.max(from, to - 1);
}

/** Adım sürelerine göre; sonunda döngü başına döner ya da (döngü yoksa) son adımda kalır. */
export function stepAt(a: PackAnim, t: number): number {
  const n = a.steps.length;
  if (t <= 0) return 0;
  const total = duration(a);
  if (t < total) return walk(a, 0, n, t);
  if (a.loop === null) return n - 1;
  const start = duration(a, 0, a.loop);
  const len = total - start;
  if (len <= 0) return n - 1;
  return walk(a, a.loop, n, (t - start) % len);
}

/** Tüm canlandırma `total` kareye orantılı yayılır (adımların göreli süreleri korunur). */
export function stepFit(a: PackAnim, t: number, total: number): number {
  const n = a.steps.length;
  if (total <= 0 || t >= total) return n - 1;
  if (t <= 0) return 0;
  return walk(a, 0, n, (t * duration(a)) / total);
}

/** [from, to) adımlarını `len` kareye yayar. */
function segment(a: PackAnim, from: number, to: number, t: number, len: number): number {
  const n = a.steps.length;
  if (to <= from) return Math.min(from, n - 1);
  if (len <= 0) return to - 1;
  return walk(a, from, to, (t * duration(a, from, to)) / len);
}

/**
 * Saldırı canlandırması kare verisine oturur: vuruş adımından önceki adımlar başlangıca, vuruş adımları aktif karelere,
 * kalanı toparlanmaya yayılır. Mermide vuruş adımı merminin doğduğu kareye oturur. Havada toparlanma inişe dek sürer:
 * kalan adımlar kendi süreleriyle oynar, sonra son adımda kalınır.
 */
export function stepAttack(a: PackAnim, t: number, atk: AttackDef, air: boolean): number {
  const n = a.steps.length;
  const total = atk.startup + atk.active + atk.recovery;
  if (a.active === null) return stepFit(a, t, total);
  if (t <= 0) return 0;
  const start = atk.projectile ? atk.projectile.spawn : atk.startup;
  const act = atk.projectile ? 1 : atk.active;
  const ae = a.activeEnd ?? a.active + 1;
  if (t < start) return segment(a, 0, a.active, t, start);
  if (t < start + act) return segment(a, a.active, ae, t - start, act);
  const rt = t - start - act;
  if (ae >= n) return n - 1;
  if (air) return walk(a, ae, n, rt);
  const rec = total - start - act;
  if (rt >= rec) return n - 1;
  return segment(a, ae, n, rt, rec);
}

/** Yuvanın canlandırmasını bulur; yoksa yer tutucu zinciri (bekle her pakette var). */
export function resolveSlot(art: PackArt, slot: Slot): Slot {
  let s: Slot | null = slot;
  while (s) {
    const name = art.states[s];
    if (name && art.anims[name]) return s;
    s = FALLBACK[s];
  }
  return 'bekle';
}

/** Durumun yuvası. */
function slotOf(f: Fighter): Slot {
  switch (f.state) {
    case ST.WALK_F:
      return 'yuru_ileri';
    case ST.WALK_B:
      return 'yuru_geri';
    case ST.RUN:
      return 'kos';
    case ST.BACKDASH:
      return 'geri_sicra';
    case ST.CROUCH:
      return 'comel';
    case ST.PREJUMP:
      return 'zipla_hazir';
    case ST.AIR: {
      const dir = f.vx * f.facing;
      return dir > 0 ? 'zipla_ileri' : dir < 0 ? 'zipla_geri' : 'zipla';
    }
    case ST.LANDING:
      return 'inis';
    case ST.BLOCK_ST:
      return 'blok';
    case ST.BLOCK_CR:
      return 'blok_comel';
    case ST.HIT_ST:
      return f.stateFrame + f.stun >= HEAVY_STUN ? 'darbe' : 'darbe_hafif';
    case ST.HIT_CR:
      return 'darbe_comel';
    case ST.HIT_AIR:
      return 'darbe_hava';
    case ST.KNOCKDOWN:
      return 'yere_dus';
    case ST.WAKEUP:
      return 'kalk';
    case ST.KO:
      return 'ko';
    case ST.WIN:
      return 'zafer';
    default:
      return 'bekle';
  }
}

/** Durumun süresine göre adım: süreli durumlar canlandırmayı süreye yayar, diğerleri kendi hızında oynar. */
function stepOf(a: PackAnim, f: Fighter, d: FighterDef): number {
  const t = f.stateFrame;
  switch (f.state) {
    case ST.PREJUMP:
      return stepFit(a, t, d.jump.prejump);
    case ST.BACKDASH:
      return stepFit(a, t, d.backdash.frames);
    case ST.LANDING:
    case ST.BLOCK_ST:
    case ST.BLOCK_CR:
    case ST.HIT_ST:
    case ST.HIT_CR:
    case ST.KNOCKDOWN:
    case ST.WAKEUP:
      return stepFit(a, t, t + f.stun);
    default:
      return stepAt(a, t);
  }
}

/** Saldırının canlandırması; yoksa aynı sınıftan ilk hazır saldırınınki, o da yoksa ilk hazır saldırınınki. */
export function attackAnim(art: PackArt, d: FighterDef, i: number): string | null {
  const own = art.attacks[i];
  if (own && art.anims[own]) return own;
  const kind = d.attacks[i]?.kind;
  let any: string | null = null;
  for (let j = 0; j < art.attacks.length; j++) {
    const name = art.attacks[j];
    if (!name || !art.anims[name]) continue;
    if (d.attacks[j]?.kind === kind) return name;
    any ??= name;
  }
  return any;
}

export function pickFrame(p: CharPack, d: FighterDef, f: Fighter, out: Pick): Pick {
  const art = p.art;
  out.sy = 1;
  out.placeholder = false;
  if (!art) {
    out.anim = null;
    out.name = 'kutu';
    out.step = 0;
    return out;
  }
  const squash = d.crouchHurt.h / d.standHurt.h;
  if ((f.state === ST.ATTACK || f.state === ST.AIR_ATTACK) && f.attack >= 0) {
    const name = attackAnim(art, d, f.attack);
    const atk = d.attacks[f.attack];
    if (name && atk) {
      const a = art.anims[name] as PackAnim;
      out.anim = a;
      out.name = name;
      out.placeholder = name !== art.attacks[f.attack];
      if (out.placeholder && d.normals.cr.includes(f.attack)) out.sy = squash;
      out.step = stepAttack(a, f.stateFrame, atk, f.state === ST.AIR_ATTACK);
      return out;
    }
  }
  const want = slotOf(f);
  const got = resolveSlot(art, want);
  const name = art.states[got] as string;
  const a = art.anims[name] as PackAnim;
  out.anim = a;
  out.name = name;
  out.placeholder = got !== want || f.state === ST.ATTACK || f.state === ST.AIR_ATTACK;
  if (CROUCH_SLOTS.has(want) && !CROUCH_SLOTS.has(got)) out.sy = squash;
  out.step = stepOf(a, f, d);
  return out;
}
