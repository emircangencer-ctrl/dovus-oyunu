import { describe, expect, it } from 'vitest';
import { app } from './app';

describe('API', () => {
  it('GET /api/health sürüm bilgisini döner', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.version).toMatch(/^(dev|[0-9a-f]{7})$/);
    expect(typeof body.branch).toBe('string');
  });
  it('bilinmeyen /api yolu JSON 404 döner', async () => {
    const res = await app.request('/api/yok-boyle-bir-sey');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});

describe('Stüdyo giriş kilidi', () => {
  const env = { STUDYO_ANAHTARI: 'dogru-anahtar-123' };
  const post = (headers: Record<string, string>, e: Record<string, string> = env) =>
    app.request('/api/studyo/oturum', { method: 'POST', headers }, e);

  it('doğru anahtar 204 döner, önbelleğe alınmaz', async () => {
    const res = await post({ 'x-studyo-anahtari': 'dogru-anahtar-123' });
    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
  it('yanlış ya da eksik anahtar 401', async () => {
    for (const h of [{ 'x-studyo-anahtari': 'yanlis' }, {}] as Record<string, string>[]) {
      const res = await post(h);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'anahtar_yanlis' });
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('sunucuda anahtar tanımlı değilse 503', async () => {
    const res = await post({ 'x-studyo-anahtari': 'herhangi' }, {});
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'anahtar_tanimsiz' });
  });
  it('yalnız POST: GET JSON 404', async () => {
    const res = await app.request('/api/studyo/oturum', {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });
});
