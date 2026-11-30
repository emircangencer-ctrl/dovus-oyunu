import { DOWN, LEFT, RIGHT, UP } from '@dovus/engine';
import { describe, expect, test } from 'vitest';
import { DP, matchMotion, numpad, pushDir, QCB, QCF } from './motion';

/** Göreli yön dizisini (numpad) belirtilen aralıkla geçmişe yaz; son yazılanın zamanını döndür. */
function feed(dirs: readonly number[], gap = 1, start = 100): { hist: readonly number[]; t: number } {
  let hist: readonly number[] = [];
  let t = start;
  for (const d of dirs) {
    hist = pushDir(hist, d, t);
    t += gap;
  }
  return { hist, t: t - gap };
}

describe('numpad', () => {
  test('göreli girdiden yön (6 ileri, 4 geri, 2 aşağı, 3 aşağı-ileri…)', () => {
    expect(numpad(0)).toBe(5);
    expect(numpad(RIGHT)).toBe(6);
    expect(numpad(LEFT)).toBe(4);
    expect(numpad(DOWN)).toBe(2);
    expect(numpad(UP)).toBe(8);
    expect(numpad(DOWN | RIGHT)).toBe(3);
    expect(numpad(DOWN | LEFT)).toBe(1);
    expect(numpad(UP | RIGHT)).toBe(9);
    expect(numpad(UP | LEFT)).toBe(7);
  });
});

describe('pushDir', () => {
  test('yalnız yön değişince yazar; en çok 8 kayıt tutar', () => {
    const a = pushDir([], 2, 10);
    expect(pushDir(a, 2, 11)).toBe(a);
    let h: readonly number[] = [];
    for (let i = 0; i < 20; i++) h = pushDir(h, i % 2 ? 2 : 3, i);
    expect(h.length).toBe(8);
  });
});

describe('matchMotion', () => {
  test('↓↘→ (çeyrek daire ileri) tuşla birlikte', () => {
    const { hist, t } = feed([5, 2, 3, 6]);
    expect(matchMotion(hist, QCF, t)).toBe(true);
    expect(matchMotion(hist, QCB, t)).toBe(false);
  });

  test('↓↙← (çeyrek daire geri)', () => {
    const { hist, t } = feed([2, 1, 4]);
    expect(matchMotion(hist, QCB, t)).toBe(true);
    expect(matchMotion(hist, QCF, t)).toBe(false);
  });

  test('→↓↘ (ejder yumruğu) ve ↘↓↘ kısayolu', () => {
    expect(matchMotion(feed([6, 2, 3]).hist, DP, feed([6, 2, 3]).t)).toBe(true);
    expect(matchMotion(feed([3, 2, 3]).hist, DP, feed([3, 2, 3]).t)).toBe(true);
    expect(matchMotion(feed([2, 3, 6]).hist, DP, feed([2, 3, 6]).t)).toBe(false);
  });

  test('çapraz atlanabilir (↓ → doğrudan), ama arada bırakılırsa (↓ · →) sayılmaz', () => {
    const direct = feed([2, 6]);
    expect(matchMotion(direct.hist, QCF, direct.t)).toBe(true);
    const released = feed([2, 5, 6]);
    expect(matchMotion(released.hist, QCF, released.t)).toBe(false);
  });

  test('uzun süre çömelip sonra ↘→ yapmak geçerli (ilk adım bekletilebilir)', () => {
    let hist = pushDir([], 2, 0);
    hist = pushDir(hist, 3, 60);
    hist = pushDir(hist, 6, 62);
    expect(matchMotion(hist, QCF, 63)).toBe(true);
  });

  test('hareket yavaş yapılırsa sayılmaz; tuş geç basılırsa sayılmaz', () => {
    const slow = feed([2, 3, 6], 12);
    expect(matchMotion(slow.hist, QCF, slow.t)).toBe(false);
    const ok = feed([2, 3, 6]);
    expect(matchMotion(ok.hist, QCF, ok.t + 10)).toBe(true);
    expect(matchMotion(ok.hist, QCF, ok.t + 11)).toBe(false);
  });

  test('son yönden sonra bırakıp basmak da olur (son iki kayıt içinde)', () => {
    const { hist, t } = feed([2, 3, 6, 5]);
    expect(matchMotion(hist, QCF, t + 1)).toBe(true);
    const far = feed([2, 3, 6, 5, 4]);
    expect(matchMotion(far.hist, QCF, far.t)).toBe(false);
  });
});
