/**
 * `/ai-chegara` uchi — Gemini suhbatiga kunlik chegara (0087; ega, 2026-12-06).
 * Edge (`supabase/functions/selleros/index.ts`) xuddi shu `shared/ai-chegara.ts` ni chaqiradi.
 *
 * NEGA BU MUHIM. Uch ochiq (anon kalit bilan), shuning uchun:
 *   - bazaga faqat 64 belgili hex xesh boradi — xom IP yoki boshqa matn emas;
 *   - umumiy shift YUBORILMAYDI (`p_umumiy_limit: null`): aks holda tasodifiy kalitlar bilan
 *     shiftni toʻldirib, hammaga chatni yopish mumkin boʻlardi.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { build } from '../src/app.js';
import { AI_SUHBAT_KUNLIK, aiKunlikLimit } from '@selleros/shared';

const KALITLAR = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'AI_SUHBAT_KUNLIK'] as const;
const OLDINGI = new Map<string, string | undefined>();
const HAQIQIY_FETCH = globalThis.fetch;
const XESH = 'a'.repeat(64);

beforeEach(() => {
  for (const nom of KALITLAR) {
    OLDINGI.set(nom, process.env[nom]);
    delete process.env[nom];
  }
});

afterEach(() => {
  for (const nom of KALITLAR) {
    const eski = OLDINGI.get(nom);
    if (eski === undefined) delete process.env[nom];
    else process.env[nom] = eski;
  }
  globalThis.fetch = HAQIQIY_FETCH;
});

type Chaqiruv = { nom: string; arg: Record<string, unknown> };

function bazaniQoy(javob: unknown) {
  const chaqiruvlar: Chaqiruv[] = [];
  process.env.SUPABASE_URL = 'https://soxta.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'soxta-kalit';
  globalThis.fetch = vi.fn(async (url: unknown, sozlama: unknown) => {
    const s = sozlama as { body?: string };
    chaqiruvlar.push({ nom: String(url).split('/rpc/')[1] ?? '', arg: JSON.parse(s.body ?? '{}') });
    return new Response(JSON.stringify(javob), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return chaqiruvlar;
}

describe('POST /ai-chegara', () => {
  it('limit ichida — ruxsat; bazaga faqat xesh va shaxsiy limit boradi, umumiy shift yoʻq', async () => {
    const c = bazaniQoy({ ruxsat: true, soni: 3, jami: 40 });
    const app = build();
    const r = await app.inject({ method: 'POST', url: '/ai-chegara', payload: { kalit: XESH, ip: '1.2.3.4' } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ruxsat: true, soni: 3, limit: AI_SUHBAT_KUNLIK });
    expect(c).toEqual([{ nom: 'so_ai_suhbat_limit', arg: { p_kalit: XESH, p_limit: AI_SUHBAT_KUNLIK, p_umumiy_limit: null } }]);
    await app.close();
  });

  it('limit tugagan — ruxsat yoʻq (200, xato emas)', async () => {
    bazaniQoy({ ruxsat: false, soni: 100, jami: 900 });
    const app = build();
    const r = await app.inject({ method: 'POST', url: '/ai-chegara', payload: { kalit: XESH } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ruxsat: false, soni: 100 });
    await app.close();
  });

  it('limit muhitdan oʻqiladi', async () => {
    const c = bazaniQoy({ ruxsat: true, soni: 1 });
    process.env.AI_SUHBAT_KUNLIK = '20';
    const app = build();
    await app.inject({ method: 'POST', url: '/ai-chegara', payload: { kalit: XESH } });
    expect(c[0]?.arg.p_limit).toBe(20);
    await app.close();
  });

  it('xesh boʻlmagan kalit (masalan xom IP) — 400, bazaga yetmaydi', async () => {
    const c = bazaniQoy({ ruxsat: true });
    const app = build();
    for (const kalit of ['1.2.3.4', 'A'.repeat(64), XESH + '0', 42, undefined]) {
      const r = await app.inject({ method: 'POST', url: '/ai-chegara', payload: { kalit } });
      expect(r.statusCode).toBe(400);
    }
    expect(c).toHaveLength(0);
    await app.close();
  });

  it('baza sozlanmagan — 503 (ruxsat deb aytilmaydi)', async () => {
    const app = build();
    const r = await app.inject({ method: 'POST', url: '/ai-chegara', payload: { kalit: XESH } });
    expect(r.statusCode).toBe(503);
    await app.close();
  });
});

describe('aiKunlikLimit', () => {
  it('faqat musbat butun son; boshqasi — odatiy', () => {
    expect(aiKunlikLimit('30')).toBe(30);
    for (const x of [undefined, null, '', '0', '-5', '2.5', 'abc']) expect(aiKunlikLimit(x)).toBe(AI_SUHBAT_KUNLIK);
  });
});
