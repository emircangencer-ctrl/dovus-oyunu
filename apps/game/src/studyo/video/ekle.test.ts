import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type CharPack, checkPack, pageFiles, textureBytes } from '../../karakter/paket';
import { type MoveRef, moveList, ownAnim } from '../model';
import { applyMoves, type NewMove } from './ekle';

const pack = checkPack(
  JSON.parse(readFileSync(new URL('../../../public/karakterler/pehlivan/pack.json', import.meta.url), 'utf8')),
).pack as CharPack;
const art = pack.art as NonNullable<CharPack['art']>;

const move = (ref: MoveRef, over: Partial<NewMove> = {}): NewMove => ({
  ref,
  frames: [
    { p: 0, x: 0, y: 0, w: 100, h: 200 },
    { p: 0, x: 104, y: 0, w: 100, h: 200 },
  ],
  steps: [
    { f: 0, t: 4, dx: -50, dy: -200 },
    { f: 1, t: 3, dx: -50, dy: -200 },
    { f: 0, t: 7, dx: -50, dy: -200 },
  ],
  loop: null,
  active: ref.kind === 'attack' ? 1 : null,
  tip: ref.kind === 'attack' ? [300, -260] : null,
  body: null,
  pages: [{ files: ['h-1a.webp', 'h-1a.m.webp'], size: [208, 200] }],
  ...over,
});
const ready = (p: CharPack): number => moveList(p).filter((m) => m.status === 'hazir').length;

describe('pakete ekleme', () => {
  test('yer tutucu hareket kendi çizimine kavuşur; paket geçerli kalır', () => {
    const ref: MoveRef = { kind: 'attack', index: 1 };
    const p = applyMoves(pack, [move(ref)]);
    expect(checkPack(p).errors).toEqual([]);
    expect(ready(p)).toBe(ready(pack) + 1);
    const name = ownAnim(p, ref) as string;
    const step = p.art?.anims[name]?.steps[0];
    const fr = p.art?.frames[step?.f ?? -1];
    expect(p.art && pageFiles(p.art, fr?.p ?? -1)).toEqual(['h-1a.webp', 'h-1a.m.webp']);
    // eski paket değişmedi
    expect(ownAnim(pack, ref)).toBeNull();
  });

  test('yerine koyunca eski çizim ve yalnız ona ait kareler gider', () => {
    const ref: MoveRef = { kind: 'attack', index: 3 };
    const p = applyMoves(pack, [move(ref)]);
    expect(checkPack(p).errors).toEqual([]);
    expect(ready(p)).toBe(ready(pack));
    const own = new Set(art.anims.agir_tekme?.steps.map((s) => s.f));
    expect(p.art?.frames.length).toBe(art.frames.length - own.size + 2);
    // eski sayfalar başka hareketlerde kullanıldığı için durur
    expect(p.art?.pages).toBe(art.pages + 1);
  });

  test('aynı hareketi iki kez eklemek sayfa biriktirmez', () => {
    const ref: MoveRef = { kind: 'slot', slot: 'zafer' };
    const once = applyMoves(pack, [move(ref)]);
    const twice = applyMoves(once, [move(ref, { pages: [{ files: ['h-2b.webp', null], size: [208, 200] }] })]);
    expect(twice.art?.pages).toBe(once.art?.pages);
    expect(twice.art?.files?.flat()).toContain('h-2b.webp');
    expect(twice.art?.files?.flat()).not.toContain('h-1a.webp');
    expect(textureBytes(twice.art as typeof art)).toBeLessThanOrEqual(textureBytes(once.art as typeof art));
  });

  test('başka hareketle paylaşılan canlandırma bozulmaz', () => {
    const shared: CharPack = { ...pack, art: { ...art, states: { ...art.states, zafer: 'bekle' } } };
    const p = applyMoves(shared, [move({ kind: 'slot', slot: 'bekle' }, { loop: 0 })]);
    expect(checkPack(p).errors).toEqual([]);
    expect(p.art?.states.zafer).not.toBe(p.art?.states.bekle);
    expect(p.art?.anims[p.art.states.zafer as string]?.steps.length).toBe(art.anims.bekle?.steps.length);
  });

  test('vuruş kutusunun ön kenarı uçta, ortası ucun yüksekliğinde; tam sayı', () => {
    const p = applyMoves(pack, [move({ kind: 'attack', index: 3 })]);
    const b = p.fighter.attacks[3]?.box;
    const old = pack.fighter.attacks[3]?.box;
    if (!b || !old) throw new Error('kutu yok');
    expect(b.x + b.w).toBe(150);
    expect(Math.abs(b.y + b.h / 2 - -130)).toBeLessThanOrEqual(1);
    expect(b.h).toBe(old.h);
    expect(Object.values(b).every(Number.isInteger)).toBe(true);
    // kısa erişimde de kutu görünür kalır
    const near = applyMoves(pack, [move({ kind: 'attack', index: 3 }, { tip: [30, -400] })]).fighter.attacks[3]?.box;
    expect(near?.w).toBeGreaterThanOrEqual(20);
  });

  test('mermili saldırıda mermi uçtan çıkar, kare verisi değişmez', () => {
    const p = applyMoves(pack, [move({ kind: 'attack', index: 12 })]);
    const [a, b] = [pack.fighter.attacks[12], p.fighter.attacks[12]];
    expect(b?.projectile).toEqual({ ...a?.projectile, x: 150, y: -130 });
    expect([b?.startup, b?.active, b?.recovery, b?.damage]).toEqual([a?.startup, a?.active, a?.recovery, a?.damage]);
  });

  test('vurulma kutusu yalnız o duruşun ilk çiziminde önerilir', () => {
    const body = { x: -40, y: -150, w: 80, h: 150 };
    const crouch = applyMoves(pack, [move({ kind: 'slot', slot: 'comel' }, { body })]);
    expect(crouch.fighter.crouchHurt).toEqual(body);
    // bekle zaten çizimliydi: ayarlanmış kutu durur
    const stand = applyMoves(pack, [move({ kind: 'slot', slot: 'bekle' }, { body, loop: 0 })]);
    expect(stand.fighter.standHurt).toEqual(pack.fighter.standHurt);
  });

  test('birden çok hareket tek pakette', () => {
    const p = applyMoves(pack, [
      move({ kind: 'attack', index: 1 }),
      move({ kind: 'slot', slot: 'comel' }, { pages: [{ files: ['h-3c.webp', null], size: [208, 200] }] }),
    ]);
    expect(checkPack(p).errors).toEqual([]);
    expect(ready(p)).toBe(ready(pack) + 2);
  });

  test('çizimsiz pakette (yeni karakter) ilk hareketler çizimi başlatır', () => {
    const bare: CharPack = { ...pack, art: null };
    const p = applyMoves(bare, [
      move({ kind: 'slot', slot: 'bekle' }, { loop: 0, body: { x: -30, y: -230, w: 60, h: 230 } }),
    ]);
    expect(checkPack(p).errors).toEqual([]);
    expect(p.art?.pages).toBe(1);
    expect(p.fighter.standHurt).toEqual({ x: -30, y: -230, w: 60, h: 230 });
  });
});
