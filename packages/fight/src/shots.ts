import { toFx } from '@dovus/engine';
import { hurtbox, overlaps } from './boxes';
import { blocks, type Contact, type HitCtx, hitOrBlock, NO_ADV } from './combat';
import { STAGE_W } from './stage';
import { type Box, type Fighter, type FighterDef, type Shot, ST } from './types';

/**
 * Mermiler: saldırının doğma karesinde oluşur, sabit hızla ilerler; rakibe değince isabet ya da blok (saldırının
 * verisiyle), karşı mermiyle çarpışınca ikisi de söner, ömrü bitince ya da sahneden çıkınca kaybolur.
 */

/** Sahnenin bu kadar dışına çıkan mermi silinir (taban pikseli). */
const OUT = 120;

type Pair = readonly [Shot | null, Shot | null];

/** Merminin vuruş kutusu (dünya birimi); kutu verisi ileri bakarken. */
export function shotBox(s: Shot, d: FighterDef): Box | null {
  const box = d.attacks[s.attack]?.projectile?.box;
  if (!box) return null;
  return {
    x: s.vx >= 0 ? s.x + toFx(box.x) : s.x - toFx(box.x + box.w),
    y: s.y + toFx(box.y),
    w: toFx(box.w),
    h: toFx(box.h),
  };
}

/** Doğma karesine gelen mermi atan saldırı mermisini bırakır (ekranda mermisi yoksa). */
function spawn(prev: Shot | null, f: Fighter, d: FighterDef): Shot | null {
  if (prev || f.state !== ST.ATTACK || f.attack < 0) return prev;
  const p = d.attacks[f.attack]?.projectile;
  if (!p || f.stateFrame !== p.spawn) return prev;
  return { x: f.x + f.facing * toFx(p.x), y: f.y + toFx(p.y), vx: f.facing * p.vx, life: p.life, attack: f.attack };
}

/** Bir adım: var olanlar ilerler (ömür biter ya da sahneden çıkarsa silinir), sonra yeni doğanlar eklenir. */
export function advanceShots(shots: Pair, a: Fighter, b: Fighter, da: FighterDef, db: FighterDef): Pair {
  const move = (s: Shot | null): Shot | null => {
    if (!s) return null;
    const x = s.x + s.vx;
    const life = s.life - 1;
    if (life <= 0 || x < toFx(-OUT) || x > toFx(STAGE_W + OUT)) return null;
    return { ...s, x, life };
  };
  return [spawn(move(shots[0]), a, da), spawn(move(shots[1]), b, db)];
}

export interface ShotResult {
  readonly shots: Pair;
  readonly fighters: [Fighter, Fighter];
  readonly hitstop: number;
  readonly spark: { readonly x: number; readonly y: number; readonly kind: number } | null;
}

/** Mermi temasları: önce mermi–mermi çarpışması, sonra her mermi karşı dövüşçüye. */
export function resolveShots(
  shots: Pair,
  a: Fighter,
  b: Fighter,
  da: FighterDef,
  db: FighterDef,
  inputs: readonly [number, number],
  ctx: HitCtx,
): ShotResult {
  let [s0, s1] = shots;
  if (!s0 && !s1) return { shots, fighters: [a, b], hitstop: 0, spark: null };
  let spark: ShotResult['spark'] = null;
  if (s0 && s1) {
    const b0 = shotBox(s0, da);
    const b1 = shotBox(s1, db);
    if (b0 && b1 && overlaps(b0, b1)) {
      spark = { x: (s0.x + s1.x) >> 1, y: (s0.y + s1.y) >> 1, kind: 2 };
      return { shots: [null, null], fighters: [a, b], hitstop: 0, spark };
    }
  }
  let na = a;
  let nb = b;
  let hitstop = 0;
  const hit = (
    s: Shot,
    owner: 0 | 1,
    ds: FighterDef,
    target: Fighter,
    dt: FighterDef,
    input: number,
  ): Fighter | null => {
    const sb = shotBox(s, ds);
    const hu = hurtbox(target, dt);
    if (!sb || !hu || !overlaps(sb, hu)) return null;
    const atk = ds.attacks[s.attack];
    if (!atk) return null;
    const away: 1 | -1 = s.vx >= 0 ? 1 : -1;
    const c: Contact = {
      attacker: owner,
      atk,
      blocked: blocks(target, atk, input),
      away,
      cx: (Math.max(sb.x, hu.x) + Math.min(sb.x + sb.w, hu.x + hu.w)) >> 1,
      cy: (Math.max(sb.y, hu.y) + Math.min(sb.y + sb.h, hu.y + hu.h)) >> 1,
    };
    hitstop = Math.max(hitstop, atk.hitstop);
    spark = { x: c.cx, y: c.cy, kind: c.blocked ? 2 : 1 };
    return hitOrBlock(target, c, input, ctx);
  };
  if (s0) {
    const r = hit(s0, 0, da, nb, db, inputs[1]);
    if (r) {
      nb = r;
      na = { ...na, adv: NO_ADV, advAt: ctx.frame };
      s0 = null;
    }
  }
  if (s1) {
    const r = hit(s1, 1, db, na, da, inputs[0]);
    if (r) {
      na = r;
      nb = { ...nb, adv: NO_ADV, advAt: ctx.frame };
      s1 = null;
    }
  }
  return { shots: [s0, s1], fighters: [na, nb], hitstop, spark };
}
