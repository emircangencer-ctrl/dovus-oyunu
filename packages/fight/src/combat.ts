import { DOWN, HK, HP, LK, LP, toFx } from '@dovus/engine';
import { hitbox, hurtbox, overlaps } from './boxes';
import { BACK, BLOCK_STATES, COMBO_STATES, CROUCH_STATES, GUARD_STATES, isAir, rel } from './common';
import { matchMotion } from './motion';
import type { AttackDef, CancelRights, Fighter, FighterDef, Guard } from './types';
import { ST } from './types';

/**
 * Vuruşlar: tuştan saldırı seçimi, özel hareketler, iptal merdiveni ve imza kombolar, temas (isabet ya da blok),
 * hasar azalması, kombo süresiyle sersemletme kısalması, hava puanı, itme ve savrulma.
 */

/** Geri itilme bu kadar karede uygulanır (itme px × 256 / 8 = px × 32 birim/kare, hep tam sayı). */
export const PUSH_FRAMES = 8;
export const KNOCKDOWN_FRAMES = 40;
export const WAKEUP_FRAMES = 20;
/** Havada vurulan hafifçe yukarı ve geriye savrulur. */
const POP_VX = toFx(3);
const POP_VY = toFx(-6);
/** Havada vurulup ayakları üstüne inen için ek toparlanma. */
export const AIR_RESET_LAND = 4;
/** İptal penceresi: temastan aktif karelerin bitişine kadar, artı bu kadar kare. */
export const CANCEL_GRACE = 2;
/** Kaldırılmış rakibe en çok bu kadar hava puanı harcanır. */
export const JUGGLE_MAX = 3;
/** Kombo süresi (kare): bu ana dek sersemletme tam; sonra kademeli kısalır; sonunda 1 kareye iner. */
export const COMBO_FULL = 180;
export const COMBO_END = 360;
/** Antrenman "ARA": savunan bundan kısa süre serbest kalıp yeniden vurulduysa gösterilir. */
export const GAP_MAX = 30;
/** Avantaj gösterilemez (yere düşüren, havaya kaldıran vuruş). */
export const NO_ADV = -999;

/** Basılan tuşlardan en güçlüsü: D, C, B, A sırası (0 = A … 3 = D); yoksa -1. */
export function strongest(pressed: number): number {
  if (pressed & HK) return 3;
  if (pressed & HP) return 2;
  if (pressed & LK) return 1;
  if (pressed & LP) return 0;
  return -1;
}

/** Sınıfın iptal varsayılanları; vuruş verisi sapmaları üstüne yazar. */
export function cancelRights(atk: AttackDef): Required<CancelRights> {
  const base =
    atk.kind === 'light'
      ? { chain: true, heavy: true, special: true }
      : atk.kind === 'heavy'
        ? { chain: false, heavy: false, special: true }
        : { chain: false, heavy: false, special: false };
  return { ...base, ...atk.cancels };
}

export const attackTotal = (atk: AttackDef): number => atk.startup + atk.active + atk.recovery;

/** İleri kayan vuruşun bu karedeki hızı (temas edince durur). */
function moveVx(atk: AttackDef | undefined, t: number, facing: 1 | -1, contact: number): number {
  const m = atk?.move;
  return m && contact === 0 && t >= m.from && t < m.to ? m.vx * facing : 0;
}

/** İmza kombo ilerlemesi: yeni saldırı `a` başlarken her kombonun adımı (4 bit / kombo). */
export function tcAdvance(d: FighterDef, prev: number, a: number): number {
  let out = 0;
  for (let i = 0; i < d.targetCombos.length; i++) {
    const seq = (d.targetCombos[i] as FighterDef['targetCombos'][number]).seq;
    const p = (prev >> (i * 4)) & 15;
    let np = 0;
    if (p > 0 && p < seq.length && seq[p]?.attack === a) np = p + 1;
    else if (seq[0]?.attack === a) np = 1;
    out |= np << (i * 4);
  }
  return out;
}

/** Basılan tuş bir imza kombonun sıradaki adımı mı? Adımın saldırısı ya da -1. */
export function tcNext(d: FighterDef, tc: number, pressed: number): number {
  for (let i = 0; i < d.targetCombos.length; i++) {
    const seq = (d.targetCombos[i] as FighterDef['targetCombos'][number]).seq;
    const p = (tc >> (i * 4)) & 15;
    const step = p > 0 && p < seq.length ? seq[p] : undefined;
    if (step && pressed & step.button) return step.attack;
  }
  return -1;
}

/** Saldırıyı başlat: kare sayacı, temas, imza kombo ilerlemesi ve (yerde) ilk karenin kayma hızı. */
export function begin(f: Fighter, d: FighterDef, attack: number, state: number, prevTc: number): Fighter {
  const atk = d.attacks[attack];
  const ground = state === ST.ATTACK;
  return {
    ...f,
    state,
    stateFrame: 0,
    attack,
    contact: 0,
    tc: tcAdvance(d, prevTc, attack),
    vx: ground ? moveVx(atk, 0, f.facing, 0) : f.vx,
  };
}

/** Komutu tamamlanmış özel hareket (listede önce gelen); mermi ekrandayken mermi atan hareket çıkmaz. */
export function findSpecial(f: Fighter, d: FighterDef, pressed: number, clock: number, hasShot: boolean): number {
  if (!pressed) return -1;
  for (const sp of d.specials) {
    if (!(pressed & sp.buttons)) continue;
    if (hasShot && d.attacks[sp.attack]?.projectile) continue;
    if (matchMotion(f.hist, sp.motion, clock)) return sp.attack;
  }
  return -1;
}

/** Yerde serbest durumdan saldırı: önce özel hareket; sonra aşağı basılıysa çömelik, değilse ayakta normal. */
export function groundAttack(
  f: Fighter,
  d: FighterDef,
  r: number,
  pressed: number,
  clock: number,
  hasShot: boolean,
): Fighter | null {
  const sp = findSpecial(f, d, pressed, clock, hasShot);
  if (sp >= 0) return begin(f, d, sp, ST.ATTACK, 0);
  const b = strongest(pressed);
  if (b < 0) return null;
  const table = r & DOWN ? d.normals.cr : d.normals.st;
  return begin(f, d, table[b] as number, ST.ATTACK, 0);
}

/** Havada zıplama başına bir normal vuruş. */
export function airAttack(f: Fighter, d: FighterDef, pressed: number): Fighter | null {
  const b = strongest(pressed);
  if (b < 0 || f.air & 2) return null;
  return { ...begin(f, d, d.normals.air[b] as number, ST.AIR_ATTACK, 0), air: f.air | 2 };
}

/**
 * Yerdeki saldırının bu karesi. Temastan sonra iptal penceresinde basılan tuş: önce özel hareket, sonra imza kombo
 * adımı, sonra zincir ya da ağır normal (sınıfın ve verinin izin verdiği kadar). Bitince null (serbest duruma dön).
 */
export function attackFrame(
  f: Fighter,
  d: FighterDef,
  r: number,
  pressed: number,
  clock: number,
  hasShot: boolean,
): Fighter | null {
  const atk = d.attacks[f.attack];
  if (!atk) return null;
  if (pressed && f.contact !== 0 && f.stateFrame < atk.startup + atk.active + CANCEL_GRACE) {
    const c = cancelRights(atk);
    const sp = c.special ? findSpecial(f, d, pressed, clock, hasShot) : -1;
    if (sp >= 0) return begin(f, d, sp, ST.ATTACK, f.tc);
    const t = tcNext(d, f.tc, pressed);
    if (t >= 0) return begin(f, d, t, ST.ATTACK, f.tc);
    const b = strongest(pressed);
    if (b >= 0 && (b <= 1 ? c.chain : c.heavy)) {
      const table = r & DOWN ? d.normals.cr : d.normals.st;
      return begin(f, d, table[b] as number, ST.ATTACK, f.tc);
    }
  }
  const t = f.stateFrame + 1;
  if (t >= attackTotal(atk)) return null;
  return { ...f, stateFrame: t, vx: moveVx(atk, t, f.facing, f.contact) };
}

const guardOk = (guard: Guard, r: number): boolean =>
  guard === 'low' ? (r & DOWN) !== 0 : guard === 'over' ? (r & DOWN) === 0 : true;

/** Kombo içinde n'inci vuruşun hasar yüzdesi: ilk iki tam, sonra her vuruşta %10 az, en az %30. */
export const comboScale = (n: number): number => (n <= 2 ? 100 : Math.max(30, 100 - 10 * (n - 2)));

/** Kombo süresi uzadıkça sersemletme kısalır: 180 kareye dek tam, 360'ta 1 kare (sonsuz kombo yok). */
export function stunScale(hitstun: number, comboT: number): number {
  if (comboT <= COMBO_FULL) return hitstun;
  if (comboT >= COMBO_END) return 1;
  return Math.max(1, hitstun - Math.trunc(((hitstun - 1) * (comboT - COMBO_FULL)) / (COMBO_END - COMBO_FULL)));
}

/** Temas anının bağlamı: oyun saati ve kare (Antrenman bilgisi için). */
export interface HitCtx {
  readonly clock: number;
  readonly frame: number;
}

export interface Contact {
  readonly attacker: 0 | 1;
  readonly atk: AttackDef;
  readonly blocked: boolean;
  /** savunanın itileceği yön (+1 sağa, -1 sola) */
  readonly away: 1 | -1;
  readonly cx: number;
  readonly cy: number;
}

/** Savunanın vuruşu yemesi ya da bloklaması. */
export function hitOrBlock(defender: Fighter, c: Contact, defenderInput: number, ctx: HitCtx): Fighter {
  const { atk, away } = c;
  const r = rel(defenderInput, defender.facing);
  const push = { pushV: away * atk.push * (256 / PUSH_FRAMES), pushFrames: PUSH_FRAMES };
  // Antrenman "ARA": sersem ya da blokta değilken yeniden yakalandıysa aradaki serbest kare sayısı
  const held = COMBO_STATES.has(defender.state) || BLOCK_STATES.has(defender.state);
  const free = defender.heldAt >= 0 ? ctx.clock - defender.heldAt - 1 : GAP_MAX + 1;
  const gap = held ? 0 : free >= 1 && free <= GAP_MAX ? free : 0;
  const info = { gap, gapAt: held || gap > 0 ? ctx.frame : defender.gapAt };
  if (c.blocked) {
    return {
      ...defender,
      ...push,
      ...info,
      hp: Math.max(0, defender.hp - (atk.chip ?? 0)),
      state: r & DOWN ? ST.BLOCK_CR : ST.BLOCK_ST,
      stateFrame: 0,
      stun: atk.blockstun,
      vx: 0,
      attack: -1,
      contact: 0,
      combo: 0,
      comboDamage: 0,
      comboT: 0,
      tc: 0,
    };
  }
  const inCombo = COMBO_STATES.has(defender.state);
  const n = (inCombo ? defender.combo : 0) + 1;
  const comboT = n === 1 ? 0 : defender.comboT;
  const dmg = Math.trunc((atk.damage * comboScale(n)) / 100);
  const base = {
    ...defender,
    ...info,
    hp: Math.max(0, defender.hp - dmg),
    attack: -1,
    contact: 0,
    invuln: 0,
    tc: 0,
    combo: n,
    comboDamage: (n === 1 ? 0 : defender.comboDamage) + dmg,
    comboT,
    stateFrame: 0,
  };
  const juggled = defender.state === ST.HIT_AIR && defender.jug >= 0;
  const jug = juggled ? defender.jug + (atk.juggle ?? 1) : 0;
  if (atk.launch) {
    return {
      ...base,
      state: ST.HIT_AIR,
      vx: away * atk.launch.vx,
      vy: atk.launch.vy,
      knock: 1,
      jug,
      stun: 0,
      pushFrames: 0,
      pushV: 0,
    };
  }
  if (isAir(defender.state)) {
    return {
      ...base,
      state: ST.HIT_AIR,
      vx: away * POP_VX,
      vy: POP_VY,
      knock: juggled || atk.knockdown ? 1 : 0,
      jug: juggled ? jug : -1,
      stun: 0,
      pushFrames: 0,
      pushV: 0,
    };
  }
  if (atk.knockdown) return { ...base, ...push, state: ST.KNOCKDOWN, stun: KNOCKDOWN_FRAMES, vx: 0 };
  return {
    ...base,
    ...push,
    state: CROUCH_STATES.has(defender.state) ? ST.HIT_CR : ST.HIT_ST,
    stun: stunScale(atk.hitstun, comboT),
    vx: 0,
  };
}

/** Saldıranın bu temastaki avantajı (kare): savunanın sersemliği − saldıranın kalan hareketi. */
export function advantage(attacker: Fighter, da: FighterDef, defenderAfter: Fighter): number {
  if (defenderAfter.state !== ST.HIT_ST && defenderAfter.state !== ST.HIT_CR && !BLOCK_STATES.has(defenderAfter.state))
    return NO_ADV;
  const atk = attacker.state === ST.ATTACK ? da.attacks[attacker.attack] : undefined;
  const left = atk ? Math.max(0, attackTotal(atk) - attacker.stateFrame - 1) : 0;
  return defenderAfter.stun - left;
}

/** Blok denemesi: geri tutuyor, blok yapabilen durumda ve vuruşun yüksekliğine uygun. */
export function blocks(y: Fighter, atk: AttackDef, yInput: number): boolean {
  const r = rel(yInput, y.facing);
  return GUARD_STATES.has(y.state) && (r & BACK) !== 0 && guardOk(atk.guard, r);
}

function findContact(i: 0 | 1, x: Fighter, y: Fighter, dx: FighterDef, dy: FighterDef, yInput: number): Contact | null {
  if (x.contact !== 0) return null;
  const hb = hitbox(x, dx);
  const hu = hurtbox(y, dy);
  if (!hb || !hu || !overlaps(hb, hu)) return null;
  const atk = dx.attacks[x.attack] as AttackDef;
  const away: 1 | -1 = y.x > x.x ? 1 : y.x < x.x ? -1 : x.facing;
  const cx = (Math.max(hb.x, hu.x) + Math.min(hb.x + hb.w, hu.x + hu.w)) >> 1;
  const cy = (Math.max(hb.y, hu.y) + Math.min(hb.y + hb.h, hu.y + hu.h)) >> 1;
  return { attacker: i, atk, blocked: blocks(y, atk, yInput), away, cx, cy };
}

export interface ContactResult {
  readonly fighters: [Fighter, Fighter];
  readonly hitstop: number;
  readonly spark: { readonly x: number; readonly y: number; readonly kind: number } | null;
}

/** Saldırana temas bilgisi ve Antrenman avantajı. */
function markAttacker(x: Fighter, dx: FighterDef, c: Contact, defenderAfter: Fighter, ctx: HitCtx): Fighter {
  return { ...x, contact: c.blocked ? 2 : 1, adv: advantage(x, dx, defenderAfter), advAt: ctx.frame };
}

/** İki tarafın temasını aynı konumlardan bulur, sonra ikisini birden uygular (aynı karede takas mümkün). */
export function resolveContacts(
  a: Fighter,
  b: Fighter,
  da: FighterDef,
  db: FighterDef,
  inputs: readonly [number, number],
  ctx: HitCtx,
): ContactResult {
  const ca = findContact(0, a, b, da, db, inputs[1]);
  const cb = findContact(1, b, a, db, da, inputs[0]);
  if (!ca && !cb) return { fighters: [a, b], hitstop: 0, spark: null };
  // önce saldıran işaretlenir (avantaj, savunanın vuruş sonrası hâlinden), sonra vuruşlar uygulanır (takasta ikisi de)
  let na = ca ? markAttacker(a, da, ca, hitOrBlock(b, ca, inputs[1], ctx), ctx) : a;
  let nb = cb ? markAttacker(b, db, cb, hitOrBlock(a, cb, inputs[0], ctx), ctx) : b;
  if (ca) nb = hitOrBlock(nb, ca, inputs[1], ctx);
  if (cb) na = hitOrBlock(na, cb, inputs[0], ctx);
  const first = (ca ?? cb) as Contact;
  return {
    fighters: [na, nb],
    hitstop: Math.max(ca?.atk.hitstop ?? 0, cb?.atk.hitstop ?? 0),
    spark: { x: first.cx, y: first.cy, kind: first.blocked ? 2 : 1 },
  };
}
