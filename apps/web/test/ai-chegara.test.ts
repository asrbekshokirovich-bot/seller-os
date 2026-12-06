/**
 * `/api/ai-suhbat` himoyasi (0087; ega, 2026-12-06) — `lib/ai-chegara.ts` va uchning o'zi.
 *
 * NEGA BU TESTLAR BOR. Ilgari uch faqat `X-ZS-Kirgan: 1` ni tekshirardi va istalgan skript Gemini
 * kalitini cheksiz ishlata olardi. Bu yerda:
 *   - boshqa saytdan kelgan so'rov — 403, Gemini chaqirilmaydi;
 *   - kunlik limit tugasa — 429 `kunlik_limit`, Gemini chaqirilmaydi;
 *   - chegara xizmatiga xom IP emas, faqat 64 belgili xesh ketadi;
 *   - chegara xizmati javob bermasa chat ishlayveradi (ega qarori: savol cheklanmaydi).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chegaraniTekshir, kiruvchiIp, kiruvchiKaliti, manbaTogrimi } from '../src/lib/ai-chegara';
import { POST } from '../src/app/api/ai-suhbat/route';

const MUHIT = ['SELLEROS_API_URL', 'SELLEROS_API_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_SUHBAT_MANBALAR'] as const;
const OLDINGI = new Map<string, string | undefined>();
const HAQIQIY_FETCH = globalThis.fetch;

beforeEach(() => {
  for (const n of MUHIT) { OLDINGI.set(n, process.env[n]); delete process.env[n]; }
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  for (const n of MUHIT) { const e = OLDINGI.get(n); if (e === undefined) delete process.env[n]; else process.env[n] = e; }
  globalThis.fetch = HAQIQIY_FETCH;
  vi.restoreAllMocks();
});

function sorov(sarlavhalar: Record<string, string>, tana: unknown = { tarix: [{ rol: 'men', matn: 'salom' }] }) {
  return new Request('https://zumsavdo.vercel.app/api/ai-suhbat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', host: 'zumsavdo.vercel.app', ...sarlavhalar },
    body: JSON.stringify(tana),
  });
}

/** Edge chegara va Gemini ni o'rniga qo'yadi; qaysi manzilga nima ketganini yozib boradi. */
function tarmoqniQoy(chegara: unknown, chegaraHolati = 200) {
  const chaqiruvlar: { url: string; tana: unknown }[] = [];
  process.env.SELLEROS_API_URL = 'https://edge.test/selleros';
  process.env.SELLEROS_API_KEY = 'anon-soxta';
  process.env.GEMINI_API_KEY = 'gemini-soxta';
  process.env.GEMINI_MODEL = 'm1';
  globalThis.fetch = vi.fn(async (url: unknown, s: unknown) => {
    const u = String(url);
    const tana = JSON.parse(((s as { body?: string }).body) ?? '{}') as unknown;
    chaqiruvlar.push({ url: u, tana });
    if (u.endsWith('/ai-chegara')) return new Response(JSON.stringify(chegara), { status: chegaraHolati });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Javob' }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  return chaqiruvlar;
}

describe('manbaTogrimi', () => {
  it("o'z sayt, mahalliy va ro'yxatdagi manba — ha; boshqa sayt yoki manbasiz — yo'q", () => {
    expect(manbaTogrimi(sorov({ origin: 'https://zumsavdo.vercel.app' }))).toBe(true);
    expect(manbaTogrimi(sorov({ origin: 'http://localhost:5190' }))).toBe(true);
    expect(manbaTogrimi(sorov({ referer: 'https://zumsavdo.vercel.app/usta/' }))).toBe(true);
    expect(manbaTogrimi(sorov({ origin: 'https://yomon.example' }))).toBe(false);
    expect(manbaTogrimi(sorov({}))).toBe(false);
    process.env.AI_SUHBAT_MANBALAR = 'zumsavdo.uz';
    expect(manbaTogrimi(new Request('https://x.test/', { method: 'POST', headers: { origin: 'https://zumsavdo.uz', host: 'x.test' } }))).toBe(true);
  });
});

describe('kiruvchi', () => {
  it('IP — x-forwarded-for ning birinchisi; kalit — 64 hex, IP ni oshkor qilmaydi, sirga bog\'liq', () => {
    const r = sorov({ 'x-forwarded-for': '85.1.2.3, 10.0.0.1' });
    expect(kiruvchiIp(r)).toBe('85.1.2.3');
    const k = kiruvchiKaliti('85.1.2.3', 'sir1');
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('85');
    expect(kiruvchiKaliti('85.1.2.3', 'sir2')).not.toBe(k);
    expect(kiruvchiKaliti('85.1.2.3', 'sir1')).toBe(k);
  });
});

describe('chegaraniTekshir', () => {
  it('xizmat sozlanmagan yoki buzuq javob — nomalum', async () => {
    expect(await chegaraniTekshir('a'.repeat(64))).toEqual({ holat: 'nomalum' });
    tarmoqniQoy({ xato: 'baza javob bermadi' }, 503);
    expect(await chegaraniTekshir('a'.repeat(64))).toEqual({ holat: 'nomalum' });
  });
});

describe('POST /api/ai-suhbat', () => {
  const tayyor = { 'x-zs-kirgan': '1', origin: 'https://zumsavdo.vercel.app', 'x-forwarded-for': '85.1.2.3' };

  it('limit ichida — Gemini javobi; chegaraga xom IP emas, xesh ketadi', async () => {
    const c = tarmoqniQoy({ ruxsat: true, soni: 1, limit: 100 });
    const r = await POST(sorov(tayyor));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ matn: 'Javob' });
    const ch = c.find((x) => x.url.endsWith('/ai-chegara'))!;
    expect(JSON.stringify(ch.tana)).not.toContain('85.1.2.3');
    expect((ch.tana as { kalit: string }).kalit).toMatch(/^[0-9a-f]{64}$/);
  });

  it('limit tugagan — 429 kunlik_limit, Gemini chaqirilmaydi', async () => {
    const c = tarmoqniQoy({ ruxsat: false, soni: 100, limit: 100 });
    const r = await POST(sorov(tayyor));
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ xato: 'kunlik_limit', limit: 100 });
    expect(c.some((x) => x.url.includes('generativelanguage'))).toBe(false);
  });

  it('boshqa saytdan — 403, hech narsa chaqirilmaydi', async () => {
    const c = tarmoqniQoy({ ruxsat: true });
    const r = await POST(sorov({ ...tayyor, origin: 'https://yomon.example' }));
    expect(r.status).toBe(403);
    expect(c).toHaveLength(0);
  });

  it('chegara xizmati ishlamasa — chat ishlayveradi', async () => {
    tarmoqniQoy({ xato: 'x' }, 503);
    const r = await POST(sorov(tayyor));
    expect(r.status).toBe(200);
  });

  it('sarlavhasiz — 401 (avvalgidek)', async () => {
    tarmoqniQoy({ ruxsat: true });
    const r = await POST(sorov({ origin: 'https://zumsavdo.vercel.app' }));
    expect(r.status).toBe(401);
  });
});
