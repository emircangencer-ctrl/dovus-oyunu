import { type AttackDef, type Box, type FighterDef, KUKLA } from '@dovus/fight';
import type { CharPack } from './paket';

/**
 * Yeni karakterin başlangıcı: kuklanın kare verisi HD boyda. Kukla 160 taban pikseli, HD karakter 240: geometri ×1,5,
 * hız ×1,25; zamanlamalar aynı (kombolar yine oturur). Pehlivan da bu şablondan üretildi.
 */
const GEO = 1.5;
const SPEED = 1.25;

const g = (n: number): number => Math.round(n * GEO);
/** sabit noktalı değeri ölçekler (1/256 katına yuvarlar) */
const fx = (n: number, k: number): number => Math.round(n * k);
export const scaleBox = (b: Box): Box => ({ x: g(b.x), y: g(b.y), w: g(b.w), h: g(b.h) });

function scaleAttack(a: AttackDef): AttackDef {
  return {
    ...a,
    push: g(a.push),
    box: a.box ? scaleBox(a.box) : null,
    ...(a.move ? { move: { ...a.move, vx: fx(a.move.vx, SPEED) } } : {}),
    ...(a.launch ? { launch: { vx: fx(a.launch.vx, GEO), vy: fx(a.launch.vy, GEO) } } : {}),
    ...(a.projectile
      ? { projectile: { ...a.projectile, x: g(a.projectile.x), y: g(a.projectile.y), box: scaleBox(a.projectile.box) } }
      : {}),
  };
}

export function hdFighter(id: string, name: string): FighterDef {
  const k = KUKLA;
  return {
    ...k,
    id,
    name,
    walkF: fx(k.walkF, SPEED),
    walkB: fx(k.walkB, SPEED),
    run: fx(k.run, SPEED),
    backdash: { ...k.backdash, vx: fx(k.backdash.vx, SPEED), decel: fx(k.backdash.decel, SPEED) },
    jump: {
      ...k.jump,
      vy: fx(k.jump.vy, GEO),
      hopVy: fx(k.jump.hopVy, GEO),
      gravity: fx(k.jump.gravity, GEO),
      vxF: fx(k.jump.vxF, SPEED),
      vxB: fx(k.jump.vxB, SPEED),
    },
    standHurt: scaleBox(k.standHurt),
    crouchHurt: scaleBox(k.crouchHurt),
    airHurt: scaleBox(k.airHurt),
    pushHalf: g(k.pushHalf),
    attacks: k.attacks.map(scaleAttack),
    combos: k.combos.map((c) => ({ ...c, range: g(c.range ?? 70) })),
  };
}

const LATIN: Readonly<Record<string, string>> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

/** Addan dosya ve adreste kullanılabilir kimlik; alınmışsa sonuna sayı. */
export function packId(name: string, taken: readonly string[]): string {
  const base =
    name
      .toLocaleLowerCase('tr')
      .replace(/[çğıöşüâîû]/g, (c) => LATIN[c] ?? c)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20)
      .replace(/-+$/, '') || 'karakter';
  let id = base;
  for (let k = 2; taken.includes(id); k++) id = `${base}-${k}`;
  return id;
}

/** Çizimsiz yeni karakter; ilk çizim Bekle hareketiyle gelir (videodan). */
export function newPack(id: string, name: string): CharPack {
  return { v: 1, id, name, version: 1, fighter: hdFighter(id, name), art: null };
}
