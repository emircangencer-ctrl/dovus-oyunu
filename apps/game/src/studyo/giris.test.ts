import { describe, expect, test } from 'vitest';
import { gateMessage, verifyKey } from './giris';

const fake = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;

describe('Stüdyo girişi', () => {
  test('sunucu yanıtı sonuca çevrilir', async () => {
    expect(await verifyKey('a', fake(204))).toBe('ok');
    expect(await verifyKey('a', fake(401))).toBe('yanlis');
    expect(await verifyKey('a', fake(503))).toBe('tanimsiz');
    const down = (async () => {
      throw new TypeError('ağ yok');
    }) as unknown as typeof fetch;
    expect(await verifyKey('a', down)).toBe('ag');
  });

  test('anahtar başlıkta gider, gövdede değil', async () => {
    let seen: Request | null = null;
    const spy = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen = new Request(new URL(String(input), 'http://x'), init);
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await verifyKey('gizli', spy);
    const req = seen as unknown as Request;
    expect(req.method).toBe('POST');
    expect(req.headers.get('x-studyo-anahtari')).toBe('gizli');
    expect(await req.text()).toBe('');
  });

  test('iletiler', () => {
    expect(gateMessage('ok')).toBe('');
    expect(gateMessage('yanlis')).toBe('Anahtar yanlış.');
    expect(gateMessage('tanimsiz')).toBe(
      "Anahtar sunucuda tanımlı değil. Cloudflare'da STUDYO_ANAHTARI gizli değişkenini ekle.",
    );
    expect(gateMessage('ag')).toBe('Sunucuya ulaşılamadı. Bağlantını denetle.');
  });
});
