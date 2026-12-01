import { DOWN, FX, HK, HP, LK, LP } from '@dovus/engine';
import { DP, QCB, QCF } from './motion';
import type { AttackDef, FighterDef } from './types';

/** Taban pikselini sabit noktaya çevirir; kesirler 1/256'nın katı olmalı (veri tablosu için, yükleme anında). */
const px = (n: number): number => {
  const v = n * FX;
  if (!Number.isInteger(v)) throw new Error(`${n} piksel 1/256'nın katı değil`);
  return v;
};

/** Kukla: Aşama 1'in kutu dövüşçüsü ve antrenman kuklası. Sayılar KOF XIII hissine yakın başlangıç değerleridir;
 *  oyun hissine göre ayarlanır. Sıra: ayakta A B C D, çömelik A B C D, havada A B C D. */
const attacks: readonly AttackDef[] = [
  // Ayakta
  {
    name: 'Hafif Yumruk',
    kind: 'light',
    startup: 4,
    active: 3,
    recovery: 7,
    damage: 30,
    hitstun: 14,
    blockstun: 10,
    hitstop: 8,
    push: 10,
    guard: 'mid',
    box: { x: 18, y: -132, w: 62, h: 22 },
  },
  {
    name: 'Hafif Tekme',
    kind: 'light',
    startup: 5,
    active: 3,
    recovery: 9,
    damage: 35,
    hitstun: 15,
    blockstun: 11,
    hitstop: 8,
    push: 12,
    guard: 'mid',
    box: { x: 14, y: -74, w: 76, h: 22 },
  },
  {
    name: 'Ağır Yumruk',
    kind: 'heavy',
    startup: 7,
    active: 4,
    recovery: 18,
    damage: 85,
    hitstun: 20,
    blockstun: 15,
    hitstop: 12,
    push: 18,
    guard: 'mid',
    box: { x: 18, y: -138, w: 82, h: 30 },
  },
  {
    name: 'Ağır Tekme',
    kind: 'heavy',
    startup: 9,
    active: 4,
    recovery: 20,
    damage: 95,
    hitstun: 21,
    blockstun: 15,
    hitstop: 12,
    push: 22,
    guard: 'mid',
    box: { x: 18, y: -112, w: 100, h: 30 },
  },
  // Çömelik
  {
    name: 'Çömelik Hafif Yumruk',
    kind: 'light',
    startup: 4,
    active: 2,
    recovery: 7,
    damage: 25,
    hitstun: 13,
    blockstun: 9,
    hitstop: 8,
    push: 10,
    guard: 'mid',
    box: { x: 18, y: -78, w: 56, h: 18 },
  },
  {
    name: 'Çömelik Hafif Tekme',
    kind: 'light',
    startup: 4,
    active: 3,
    recovery: 8,
    damage: 25,
    hitstun: 13,
    blockstun: 9,
    hitstop: 8,
    push: 10,
    guard: 'low',
    box: { x: 14, y: -24, w: 72, h: 18 },
  },
  {
    name: 'Çömelik Ağır Yumruk',
    kind: 'heavy',
    startup: 6,
    active: 4,
    recovery: 17,
    damage: 80,
    hitstun: 19,
    blockstun: 14,
    hitstop: 12,
    push: 16,
    guard: 'mid',
    box: { x: 12, y: -150, w: 60, h: 70 },
  },
  {
    name: 'Süpürme',
    kind: 'heavy',
    startup: 8,
    active: 4,
    recovery: 22,
    damage: 90,
    hitstun: 0,
    blockstun: 14,
    hitstop: 12,
    push: 20,
    guard: 'low',
    box: { x: 18, y: -26, w: 112, h: 20 },
    knockdown: true,
    cancels: { special: false },
  },
  // Havada
  {
    name: 'Hava Hafif Yumruk',
    kind: 'light',
    startup: 4,
    active: 6,
    recovery: 0,
    damage: 35,
    hitstun: 15,
    blockstun: 10,
    hitstop: 8,
    push: 8,
    guard: 'over',
    box: { x: 10, y: -96, w: 56, h: 26 },
  },
  {
    name: 'Hava Hafif Tekme',
    kind: 'light',
    startup: 4,
    active: 8,
    recovery: 0,
    damage: 40,
    hitstun: 15,
    blockstun: 10,
    hitstop: 8,
    push: 8,
    guard: 'over',
    box: { x: 10, y: -58, w: 70, h: 26 },
  },
  {
    name: 'Hava Ağır Yumruk',
    kind: 'heavy',
    startup: 6,
    active: 5,
    recovery: 0,
    damage: 80,
    hitstun: 18,
    blockstun: 13,
    hitstop: 12,
    push: 12,
    guard: 'over',
    box: { x: 14, y: -76, w: 72, h: 42 },
  },
  {
    name: 'Hava Ağır Tekme',
    kind: 'heavy',
    startup: 7,
    active: 5,
    recovery: 0,
    damage: 85,
    hitstun: 18,
    blockstun: 13,
    hitstop: 12,
    push: 12,
    guard: 'over',
    box: { x: 10, y: -44, w: 92, h: 32 },
  },
  // Özel hareketler
  {
    name: 'Ateş Topu',
    kind: 'special',
    startup: 12,
    active: 1,
    recovery: 32,
    damage: 70,
    hitstun: 20,
    blockstun: 16,
    hitstop: 10,
    push: 16,
    chip: 8,
    guard: 'mid',
    box: null,
    projectile: { spawn: 12, x: 50, y: -112, vx: px(8), life: 110, box: { x: -22, y: -20, w: 44, h: 40 } },
  },
  {
    name: 'Ejder Yumruğu',
    kind: 'special',
    startup: 4,
    active: 10,
    recovery: 26,
    damage: 110,
    hitstun: 0,
    blockstun: 18,
    hitstop: 12,
    push: 10,
    chip: 10,
    guard: 'mid',
    box: { x: 0, y: -196, w: 72, h: 130 },
    invuln: { from: 0, to: 7 },
    move: { from: 1, to: 9, vx: px(3) },
    launch: { vx: px(2), vy: px(-14) },
    knockdown: true,
  },
  {
    name: 'Hücum Dirseği',
    kind: 'special',
    startup: 10,
    active: 6,
    recovery: 20,
    damage: 90,
    hitstun: 24,
    blockstun: 14,
    hitstop: 12,
    push: 28,
    chip: 8,
    guard: 'mid',
    box: { x: 20, y: -124, w: 56, h: 44 },
    move: { from: 2, to: 16, vx: px(8) },
    knockdown: true,
  },
];

/** Saldırı tablosundaki sıralar (okunaklı veri için). */
const A = {
  LP: 0,
  LK: 1,
  HP: 2,
  HK: 3,
  CR_LP: 4,
  CR_LK: 5,
  ATES: 12,
  EJDER: 13,
  HUCUM: 14,
} as const;
const PUNCH = LP | HP;
const KICK = LK | HK;

export const KUKLA: FighterDef = {
  id: 'kukla',
  name: 'KUKLA',
  health: 1000,
  walkF: px(3.75),
  walkB: px(3),
  run: px(8.75),
  backdash: { frames: 16, vx: px(10), decel: px(0.625), invuln: 6 },
  jump: {
    prejump: 3,
    vy: px(-17),
    hopVy: px(-12),
    vxF: px(5),
    vxB: px(4.25),
    gravity: px(1.125),
    land: 3,
  },
  standHurt: { x: -30, y: -160, w: 60, h: 160 },
  crouchHurt: { x: -32, y: -100, w: 64, h: 100 },
  airHurt: { x: -28, y: -140, w: 56, h: 120 },
  pushHalf: 30,
  attacks,
  normals: {
    st: [0, 1, 2, 3],
    cr: [4, 5, 6, 7],
    air: [8, 9, 10, 11],
  },
  // önce →↓↘: ↓↘→ ile karışırsa ejder yumruğu çıkar (alışılmış öncelik)
  specials: [
    { name: 'Ejder Yumruğu', motion: DP, buttons: PUNCH, attack: A.EJDER },
    { name: 'Ateş Topu', motion: QCF, buttons: PUNCH, attack: A.ATES },
    { name: 'Hücum Dirseği', motion: QCB, buttons: KICK, attack: A.HUCUM },
  ],
  targetCombos: [
    {
      name: 'Kukla Üçlüsü',
      seq: [
        { button: LP, attack: A.LP },
        { button: HP, attack: A.HP },
        { button: LK, attack: A.LK },
      ],
    },
    {
      name: 'Çift Darbe',
      seq: [
        { button: HP, attack: A.HP },
        { button: HK, attack: A.HK },
      ],
    },
  ],
  combos: [
    {
      name: 'Kukla Üçlüsü → Ejder Yumruğu',
      hits: 4,
      steps: [{ button: LP }, { button: HP }, { button: LK }, { motion: DP, button: LP }],
    },
    {
      name: 'Çift Darbe → Ateş Topu',
      hits: 3,
      steps: [{ button: HP }, { button: HK }, { motion: QCF, button: HP }],
    },
    {
      name: 'Alçak zincir → Hücum Dirseği',
      hits: 4,
      steps: [
        { dir: DOWN, button: LK },
        { dir: DOWN, button: LK },
        { dir: DOWN, button: LP },
        { motion: QCB, button: LK },
      ],
    },
  ],
};

const roster: FighterDef[] = [KUKLA];

/** Kadro: kare verisi olan tüm dövüşçüler. Kukla hep 0; diğerleri paket yüklenince kayıt olur. */
export const ROSTER: readonly FighterDef[] = roster;

/** Dövüşçüyü kadroya yazar: aynı kimlik varsa yerine koyar. Döndürdüğü sıra maçta `chars` olarak kullanılır. */
export function registerFighter(def: FighterDef): number {
  const i = rosterIndex(def.id);
  if (i >= 0) {
    roster[i] = def;
    return i;
  }
  roster.push(def);
  return roster.length - 1;
}

/** Kimliğin kadrodaki sırası; yoksa -1. */
export function rosterIndex(id: string): number {
  return roster.findIndex((d) => d.id === id);
}
