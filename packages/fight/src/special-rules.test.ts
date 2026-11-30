import { HP, LK, LP, toFx } from '@dovus/engine';
import { describe, expect, test } from 'vitest';
import { hurtbox } from './boxes';
import { attackTotal, JUGGLE_MAX, NO_ADV, stunScale } from './combat';
import { KUKLA } from './kukla';
import { advanceShots } from './shots';
import { STAGE_W } from './stage';
import { contacted, dirBits, motion, p1, p2, play, script, startAt } from './test-util';
import { type FightState, ST } from './types';

const idx = (name: string): number => KUKLA.attacks.findIndex((a) => a.name === name);
const LP_I = idx('Hafif Yumruk');
const ATES = idx('Ateş Topu');
const EJDER = idx('Ejder Yumruğu');
const HUCUM = idx('Hücum Dirseği');
const BLOCK_P2 = dirBits(4, -1);
const last = (f: readonly FightState[]): FightState => f[f.length - 1] as FightState;

describe('hareketli, dokunulmaz ve kaldıran vuruşlar', () => {
  test('hücum dirseği kayma karelerinde ileri gider, temas edince durur', () => {
    const frames = script(startAt(300, 900), motion([2, 1, 4], LK, 1), 30);
    const start = frames.findIndex((s) => p1(s).attack === HUCUM && p1(s).stateFrame === 0);
    const move = KUKLA.attacks[HUCUM]?.move;
    if (!move) throw new Error('hücumda kayma yok');
    const a = p1(frames[start + move.from] as FightState).x;
    const b = p1(frames[start + move.to - 1] as FightState).x;
    expect(b - a).toBe((move.to - 1 - move.from) * move.vx);
    // yakında: temas edince kayma biter
    const hit = script(startAt(600, 700), motion([2, 1, 4], LK, 1), 40);
    const k = hit.findIndex(contacted);
    expect(k).toBeGreaterThan(0);
    // donmanın son karesinden sonraki ilk serbest kare
    const thaw = hit.findIndex((s, i) => i > k && s.hitstop === 0);
    expect(p1(hit[thaw + 1] as FightState).vx).toBe(0);
  });

  test('ejder yumruğunun ilk kareleri dokunulmaz, sonrası vurulabilir', () => {
    const s = startAt(600, 670);
    const inv = KUKLA.attacks[EJDER]?.invuln;
    if (!inv) throw new Error('ejderde dokunulmazlık yok');
    const f = { ...p1(s), state: ST.ATTACK, attack: EJDER };
    expect(hurtbox({ ...f, stateFrame: inv.from }, KUKLA)).toBeNull();
    expect(hurtbox({ ...f, stateFrame: inv.to }, KUKLA)).toBeNull();
    expect(hurtbox({ ...f, stateFrame: inv.to + 1 }, KUKLA)).not.toBeNull();
  });

  test('ejder yumruğu isabette havaya kaldırır; hava puanı varken vurulabilir, inince yere düşer', () => {
    const frames = script(startAt(600, 670), motion([6, 2, 3], LP, 1), 120);
    const up = frames.find((s) => p2(s).state === ST.HIT_AIR) as FightState;
    expect(up).toBeDefined();
    expect(p2(up).vy).toBeLessThan(0);
    expect(p2(up).jug).toBe(0);
    expect(hurtbox(p2(up), KUKLA)).not.toBeNull();
    expect(frames.some((s) => p2(s).state === ST.KNOCKDOWN)).toBe(true);
  });

  test('hava puanı sınırı: harcanınca havadaki rakip vurulamaz; normal hava isabeti vurulamaz havada bırakır', () => {
    const f = { ...p2(startAt()), state: ST.HIT_AIR, y: toFx(300) };
    expect(hurtbox({ ...f, jug: 0 }, KUKLA)).not.toBeNull();
    expect(hurtbox({ ...f, jug: JUGGLE_MAX - 1 }, KUKLA)).not.toBeNull();
    expect(hurtbox({ ...f, jug: JUGGLE_MAX }, KUKLA)).toBeNull();
    expect(hurtbox({ ...f, jug: -1 }, KUKLA)).toBeNull();
  });
});

describe('adalet kuralları', () => {
  test('blokta özel hareket küçük hasar verir, normal vuruş vermez', () => {
    const normal = script(startAt(600, 670), [LP], 30, BLOCK_P2);
    expect(p2(last(normal)).hp).toBe(KUKLA.health);
    const special = script(startAt(600, 670), motion([6, 2, 3], LP, 1), 40, BLOCK_P2);
    expect(p2(last(special)).hp).toBe(KUKLA.health - (KUKLA.attacks[EJDER]?.chip ?? 0));
  });

  test('kombo süresi uzadıkça sersemletme kısalır: 180 kareye dek tam, 360 karede 1', () => {
    expect(stunScale(20, 0)).toBe(20);
    expect(stunScale(20, 180)).toBe(20);
    expect(stunScale(20, 270)).toBe(11);
    expect(stunScale(20, 359)).toBe(2);
    expect(stunScale(20, 360)).toBe(1);
    expect(stunScale(20, 900)).toBe(1);
  });

  test('kombo süresi sersemken sayılır, kombo bitince sıfırlanır', () => {
    const frames = script(startAt(600, 670), [LP], 60);
    const k = frames.findIndex((s) => p2(s).state === ST.HIT_ST && s.hitstop === 0);
    expect(p2(frames[k + 5] as FightState).comboT).toBeGreaterThan(0);
    expect(p2(last(frames)).comboT).toBe(0);
  });
});

describe('mermi', () => {
  test('ilerler, uzaktaki rakibe değer, hasar verir ve kaybolur', () => {
    const frames = script(startAt(300, 800), motion([2, 3, 6], LP, 1), 120);
    const k = frames.findIndex((s) => s.shots[0] !== null);
    const a = frames[k] as FightState;
    const b = frames[k + 1] as FightState;
    expect((b.shots[0]?.x ?? 0) - (a.shots[0]?.x ?? 0)).toBe(KUKLA.attacks[ATES]?.projectile?.vx);
    expect(p2(last(frames)).hp).toBe(KUKLA.health - (KUKLA.attacks[ATES]?.damage ?? 0));
    expect(last(frames).shots[0]).toBeNull();
  });

  test('blokta küçük hasar; iki mermi çarpışınca ikisi de söner, kimse hasar almaz', () => {
    const blocked = script(startAt(300, 800), motion([2, 3, 6], LP, 1), 120, BLOCK_P2);
    expect(p2(last(blocked)).hp).toBe(KUKLA.health - (KUKLA.attacks[ATES]?.chip ?? 0));
    const both = play(startAt(300, 900), 120, (k) => {
      const m1 = motion([2, 3, 6], LP, 1);
      const m2 = motion([2, 3, 6], LP, -1);
      return [m1[k] ?? 0, m2[k] ?? 0];
    });
    expect(both.some((s) => s.shots[0] && s.shots[1])).toBe(true);
    expect(p1(last(both)).hp).toBe(KUKLA.health);
    expect(p2(last(both)).hp).toBe(KUKLA.health);
    expect(last(both).shots).toEqual([null, null]);
  });

  test('ömrü biten ya da sahneden çıkan mermi silinir', () => {
    const atk = KUKLA.attacks[ATES]?.projectile;
    if (!atk) throw new Error('mermi yok');
    const s = startAt(300, 1100);
    const f = s.fighters;
    const shot = { x: toFx(600), y: toFx(360), vx: atk.vx, life: 2, attack: ATES };
    const one = advanceShots([shot, null], f[0], f[1], KUKLA, KUKLA);
    expect(one[0]?.life).toBe(1);
    expect(advanceShots(one, f[0], f[1], KUKLA, KUKLA)[0]).toBeNull();
    const edge = { ...shot, x: toFx(STAGE_W + 119), life: 50 };
    expect(advanceShots([edge, null], f[0], f[1], KUKLA, KUKLA)[0]).toBeNull();
  });
});

describe('Antrenman bilgisi', () => {
  test('avantaj: hafif yumruk isabeti +(sersemletme − kalan hareket)', () => {
    const atk = KUKLA.attacks[LP_I];
    if (!atk) throw new Error('LP yok');
    const frames = script(startAt(600, 670), [LP], 30);
    const k = frames.findIndex(contacted);
    const f = p1(frames[k] as FightState);
    expect(f.adv).toBe(atk.hitstun - (attackTotal(atk) - atk.startup - 1));
    expect(f.advAt).toBe((frames[k] as FightState).frame);
  });

  test('yere düşüren vuruşta avantaj yok; ARA: arada serbest kalıp yeniden vurulursa boşluk kaydedilir', () => {
    const kd = script(startAt(600, 670), motion([6, 2, 3], LP, 1), 30);
    expect(p1(kd.find(contacted) as FightState).adv).toBe(NO_ADV);
    // iki ayrı hafif yumruk: ikincisi savunan serbest kaldıktan birkaç kare sonra
    const free = (s: FightState) => p2(s).state === ST.IDLE && p1(s).state === ST.IDLE;
    const frames = script(startAt(600, 660), [LP, contacted, free, LP], 80);
    // temasın başladığı kareler (önceki karede temas yok)
    const edges = frames.filter((f, i) => contacted(f) && !contacted(frames[i - 1] ?? f));
    const second = edges[1] as FightState;
    expect(p2(second).gap).toBeGreaterThan(0);
    expect(p2(second).gapAt).toBe(second.frame);
  });

  test('gerçek komboda ARA yok', () => {
    const frames = script(startAt(600, 670), [LP, contacted, HP], 60);
    const hp = frames.filter((s) => p2(s).combo === 2)[0] as FightState;
    expect(p2(hp).gap).toBe(0);
  });
});
