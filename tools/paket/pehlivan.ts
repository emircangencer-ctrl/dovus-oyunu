/**
 * Pehlivan paketini üretir (bir kerelik köprü; S2'den sonra paketi Stüdyo düzenler).
 * Girdi: görsel kanıtın canlandırma verisi (`gorsel-kanit/pehlivan.json`) ve kuklanın kare verisi.
 * Çıktı: `apps/game/public/karakterler/pehlivan/pack.json` (dokular aynı klasörde: sayfa_N.webp, maske_N.webp).
 * Çalıştırma: pnpm paket:pehlivan
 *
 * Kararlar (S1 planı): ölçüler ve hızlar `sablon.ts`'ten (geometri ×1.5, hız ×1.25), yürüyüş hızları yürüme
 * canlandırmasından, zamanlamalar aynı; canlandırması olan saldırıların kutusu vuruş ucundan.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CharPack, PackAnim, PackArt } from '../../apps/game/src/karakter/paket';
import { hdFighter, scaleBox } from '../../apps/game/src/karakter/sablon';
import { type AttackDef, type Box, type FighterDef, KUKLA } from '../../packages/fight/src/index';

const ROOT = resolve(import.meta.dirname, '../..');
const SRC = resolve(ROOT, 'apps/game/public/gorsel-kanit/pehlivan.json');
const OUT = resolve(ROOT, 'apps/game/public/karakterler/pehlivan');
const FX = 256;

type SrcStep = { f: number; t: number; hx: number; ox: number; oy: number };
type SrcAnim = { loop: boolean; active: number | null; seq: SrcStep[]; tip?: [number, number]; cycle_dx?: number };
type Src = {
  target_h: number;
  pages: number;
  anims: Record<string, SrcAnim>;
  frames: { p: number; x: number; y: number; w: number; h: number }[];
};

/** Kuklanın saldırı sıraları (kukla.ts `A`). */
const A = { LP: 0, LK: 1, HP: 2, HK: 3, ATES: 12 } as const;

/** WebP başlığından boyut (VP8X, VP8, VP8L). */
export function webpSize(buf: Buffer): [number, number] {
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
  }
  throw new Error(`tanınmayan WebP: ${kind}`);
}

/** Vuruş ucundan kutu: uç kutunun ön kenarı, dikeyde ortası; arkası gövdenin içinde kalır. */
function tipBox(b: Box, tip: [number, number]): Box {
  const s = scaleBox(b);
  const tx = Math.round(tip[0] / 2);
  const ty = Math.round(tip[1] / 2);
  const x = Math.max(tx - s.w, 12);
  return { x, y: ty - Math.round(s.h / 2), w: tx - x, h: s.h };
}

/** yürüyüş hızı: bir turda alınan yol / tur süresi (sprite pikseli → taban pikseli → sabit nokta) */
function walkSpeed(a: SrcAnim): number {
  const frames = a.seq.reduce((s, x) => s + x.t, 0);
  return Math.round((Math.abs(a.cycle_dx ?? 0) / frames / 2) * FX);
}

const must = <T>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new Error(`${what} yok`);
  return v;
};

function main(): void {
  const src = JSON.parse(readFileSync(SRC, 'utf8')) as Src;
  const anim = (name: string): SrcAnim => must(src.anims[name], name);

  const attacks = [...hdFighter('pehlivan', 'PEHLİVAN').attacks];
  const set = (i: number, edit: (a: AttackDef) => AttackDef): void => {
    attacks[i] = edit(must(attacks[i], `saldırı ${i}`));
  };
  const withTip = (i: number, name: string): void => {
    const tip = must(anim(name).tip, `${name} ucu`);
    set(i, (a) => ({ ...a, box: tipBox(must(KUKLA.attacks[i]?.box ?? undefined, `${i} kutusu`), tip) }));
  };
  withTip(A.LP, 'hafif_yumruk');
  withTip(A.HP, 'agir_yumruk');
  withTip(A.HK, 'agir_tekme');
  const ball = must(anim('ozel').tip, 'ozel ucu');
  set(A.ATES, (a) => ({
    ...a,
    projectile: { ...must(a.projectile, 'ateş topu'), x: Math.round(ball[0] / 2), y: Math.round(ball[1] / 2) },
  }));

  const fighter: FighterDef = {
    ...hdFighter('pehlivan', 'PEHLİVAN'),
    walkF: walkSpeed(anim('yuru_ileri')),
    walkB: walkSpeed(anim('yuru_geri')),
    attacks,
  };

  const r1 = (n: number): number => Math.round(n * 10) / 10;
  const anims: Record<string, PackAnim> = {};
  for (const [name, a] of Object.entries(src.anims)) {
    anims[name] = {
      loop: a.loop ? 0 : null,
      active: a.active,
      steps: a.seq.map((s) => ({ f: s.f, t: s.t, dx: r1(s.ox - s.hx), dy: r1(s.oy) })),
    };
  }
  // koşu: atılmanın ortasından döner (S5'te gerçek koşu gelir)
  const run = must(anims.atil, 'atil');
  run.loop = Math.floor(run.steps.length / 2);

  const pageSizes: [number, number][] = [];
  for (let i = 0; i < src.pages; i++) {
    const c = webpSize(readFileSync(resolve(OUT, `sayfa_${i}.webp`)));
    const m = webpSize(readFileSync(resolve(OUT, `maske_${i}.webp`)));
    if (c[0] !== m[0] || c[1] !== m[1]) throw new Error(`sayfa ${i}: renk ve maske boyutu farklı`);
    pageSizes.push(c);
  }

  const art: PackArt = {
    scale: 0.5,
    pages: src.pages,
    pageSizes,
    masks: true,
    frames: src.frames,
    anims,
    states: {
      bekle: 'bekle',
      yuru_ileri: 'yuru_ileri',
      yuru_geri: 'yuru_geri',
      kos: 'atil',
      darbe: 'darbe',
      darbe_hafif: 'darbe_hafif',
      darbe_comel: 'darbe_govde',
    },
    attacks: attacks.map((_, i) =>
      i === A.LP
        ? 'hafif_yumruk'
        : i === A.HP
          ? 'agir_yumruk'
          : i === A.HK
            ? 'agir_tekme'
            : i === A.ATES
              ? 'ozel'
              : null,
    ),
    colors: [
      { name: 'siyah', rgb: null },
      { name: 'kizil', rgb: [0.78, 0.13, 0.1] },
      { name: 'lacivert', rgb: [0.14, 0.26, 0.66] },
    ],
    shadow: 70,
  };
  const pack: CharPack = { v: 1, id: 'pehlivan', name: 'PEHLİVAN', version: 1, fighter, art };
  writeFileSync(resolve(OUT, 'pack.json'), `${JSON.stringify(pack)}\n`);
  console.log(`yazıldı: ${resolve(OUT, 'pack.json')}`);
}

main();
