import type { Hono } from 'hono';

/** Worker ortamı: Stüdyo yönetici anahtarı Cloudflare'da gizli değişken olarak tanımlanır (depoda yok). */
export type Env = { STUDYO_ANAHTARI?: string };

const enc = new TextEncoder();

/** İki dizgiyi sabit sürede karşılaştırır: önce SHA-256 özetleri (aynı uzunluk), sonra bayt bayt XOR birikimi. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= (u[i] ?? 0) ^ (v[i] ?? 0);
  return diff === 0;
}

/** Stüdyo girişi: anahtar `x-studyo-anahtari` başlığında gelir, gövdede değil (günlüklere düşmesin). */
export function studyoRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/api/studyo/oturum', async (c) => {
    c.header('cache-control', 'no-store');
    const secret = c.env?.STUDYO_ANAHTARI;
    if (!secret) return c.json({ error: 'anahtar_tanimsiz' }, 503);
    const given = c.req.header('x-studyo-anahtari') ?? '';
    if (!(await sameSecret(given, secret))) return c.json({ error: 'anahtar_yanlis' }, 401);
    return c.body(null, 204);
  });
}
