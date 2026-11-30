import { type FightState, INTRO_FIGHT_AT, initialState, NO_ADV, PHASE } from '@dovus/fight';
import { describe, expect, test } from 'vitest';
import { announcement, trainingInfo } from './hud';

const names = { p1: 'OYUNCU 1', p2: 'KUKLA' };
const at = (patch: Partial<FightState>): FightState => ({ ...initialState({ seed: 1 }), ...patch });

describe('raunt duyuruları', () => {
  test('giriş: önce RAUNT n, sonra DÖVÜŞ!; iki taraf da bir raunttaysa SON RAUNT', () => {
    expect(announcement(at({ phase: PHASE.INTRO, phaseFrame: 0, round: 2 }), names)).toEqual(['RAUNT 2', '']);
    expect(announcement(at({ phase: PHASE.INTRO, phaseFrame: INTRO_FIGHT_AT }), names)).toEqual(['DÖVÜŞ!', '']);
    expect(announcement(at({ phase: PHASE.INTRO, phaseFrame: 0, round: 3, wins: [1, 1] }), names)[0]).toBe('SON RAUNT');
  });

  test('raunt sonu: K.O., SÜRE BİTTİ, ÇİFT K.O.; kimin aldığı alt satırda', () => {
    expect(announcement(at({ phase: PHASE.ROUND_END, roundResult: 1, roundReason: 0 }), names)).toEqual([
      'K.O.',
      'OYUNCU 1 RAUNDU ALDI',
    ]);
    expect(announcement(at({ phase: PHASE.ROUND_END, roundResult: 2, roundReason: 1 }), names)).toEqual([
      'SÜRE BİTTİ',
      'KUKLA RAUNDU ALDI',
    ]);
    expect(announcement(at({ phase: PHASE.ROUND_END, roundResult: 3, roundReason: 0 }), names)).toEqual([
      'ÇİFT K.O.',
      'BERABERE',
    ]);
  });

  test('maç sonu: kazanan ve skor; berabere maç; dövüşte duyuru yok', () => {
    expect(announcement(at({ phase: PHASE.MATCH_END, winner: 1, wins: [1, 2] }), names)).toEqual([
      'KUKLA KAZANDI',
      '1 – 2',
    ]);
    expect(announcement(at({ phase: PHASE.MATCH_END, winner: 2, wins: [2, 2] }), names)[0]).toBe('BERABERE');
    expect(announcement(at({ phase: PHASE.FIGHT }), names)).toEqual(['', '']);
  });
});

describe('Antrenman bilgisi', () => {
  const base = initialState({ seed: 1, training: true });
  const withInfo = (adv: number, gap: number, frame = 100): FightState => ({
    ...base,
    frame,
    fighters: [
      { ...base.fighters[0], adv, advAt: 90 },
      { ...base.fighters[1], gap, gapAt: 90 },
    ],
  });

  test('avantaj artı ya da eksi işaretle; ARA yalnız boşluk varken', () => {
    expect(trainingInfo(withInfo(5, 0), 0)).toEqual({ adv: '+5', gap: '' });
    expect(trainingInfo(withInfo(-7, 3), 0)).toEqual({ adv: '−7', gap: 'ARA: 3 kare' });
  });

  test('yere düşüren vuruşta avantaj yok; eskiyen bilgi silinir; Antrenman dışında hiç gösterilmez', () => {
    expect(trainingInfo(withInfo(NO_ADV, 0), 0).adv).toBe('');
    expect(trainingInfo(withInfo(5, 3, 300), 0)).toEqual({ adv: '', gap: '' });
    expect(trainingInfo({ ...withInfo(5, 3), training: 0 }, 0)).toEqual({ adv: '', gap: '' });
  });
});
