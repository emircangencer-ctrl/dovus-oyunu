import { describe, expect, test } from 'vitest';
import { chooseChars, wantedPacks } from './kadro';

const both = (id: string): number => ({ kukla: 0, pehlivan: 1 })[id] ?? -1;
const onlyKukla = (id: string): number => (id === 'kukla' ? 0 : -1);

describe('maçın dövüşçüleri', () => {
  test('varsayılan: pehlivan kayıtlıysa iki taraf pehlivan, değilse kukla', () => {
    expect(chooseChars('', both)).toEqual([1, 1]);
    expect(chooseChars('', onlyKukla)).toEqual([0, 0]);
  });

  test('adresle seçim: tek kimlik iki tarafa, iki kimlik sırayla', () => {
    expect(chooseChars('?kadro=kukla', both)).toEqual([0, 0]);
    expect(chooseChars('?kadro=pehlivan,kukla', both)).toEqual([1, 0]);
    expect(chooseChars('?cizim=2d&kadro=kukla', both)).toEqual([0, 0]);
  });

  test('bilinmeyen kimlik o tarafta varsayılana düşer', () => {
    expect(chooseChars('?kadro=yok', both)).toEqual([1, 1]);
    expect(chooseChars('?kadro=kukla,yok', both)).toEqual([0, 1]);
    expect(chooseChars('?kadro=pehlivan', onlyKukla)).toEqual([0, 0]);
  });
});

describe('açılışta yüklenecek paketler', () => {
  test('adres kadroyu sabitlemediyse tüm yerleşikler; sabitlediyse yalnız istenen yerleşikler', () => {
    expect(wantedPacks('')).toEqual(['pehlivan']);
    expect(wantedPacks('?kadro=kukla')).toEqual([]);
    expect(wantedPacks('?kadro=pehlivan,kukla')).toEqual(['pehlivan']);
  });
});
