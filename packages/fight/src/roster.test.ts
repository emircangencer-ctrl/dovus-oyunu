import { describe, expect, test } from 'vitest';
import { def } from './common';
import { KUKLA, ROSTER, registerFighter, rosterIndex } from './kukla';
import { initialState } from './sim';

describe('kadro kaydı', () => {
  test('yeni dövüşçü sona eklenir, aynı kimlik yerine konur', () => {
    expect(registerFighter({ ...KUKLA, id: 'deneme' })).toBe(1);
    expect(ROSTER[1]?.id).toBe('deneme');
    expect(rosterIndex('deneme')).toBe(1);

    expect(registerFighter({ ...KUKLA, id: 'deneme', name: 'YENİ' })).toBe(1);
    expect(ROSTER.length).toBe(2);
    expect(ROSTER[1]?.name).toBe('YENİ');
  });

  test('bilinmeyen kimlik -1, kukla 0', () => {
    expect(rosterIndex('yok')).toBe(-1);
    expect(rosterIndex('kukla')).toBe(0);
  });

  test('kayıtlı dövüşçüyle maç açılır', () => {
    registerFighter({ ...KUKLA, id: 'deneme' });
    const s = initialState({ seed: 1, chars: [1, 0] });
    expect(def(s, 0).id).toBe('deneme');
  });
});
