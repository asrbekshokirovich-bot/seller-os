/**
 * `/api/ai-suhbat` himoyasi (0087; ega, 2026-12-06: «Phase 1 — yes»).
 *
 * Ilgari uch faqat `X-ZS-Kirgan: 1` sarlavhasini tekshirardi — uni istalgan skript qo'sha
 * oladi (jonli sinovda tasdiqlandi), ya'ni Gemini kaliti cheksiz ishlatilardi. Endi ikki qatlam:
 *
 *   1. MANBA. Brauzer POST so'roviga doim `Origin` qo'yadi. Faqat o'z saytimiz (va mahalliy
 *      ishlab chiqish) qabul qilinadi — boshqa sayt bizning chatni o'z sahifasiga qo'ya olmaydi.
 *   2. KUNLIK CHEGARA kiruvchi bo'yicha: IP manzil `GEMINI_API_KEY` bilan HMAC qilinadi (xom IP
 *      hech qayerga ketmaydi, xeshni kalitsiz qayta tiklab bo'lmaydi), Edge `/ai-chegara` bazada
 *      sanaydi (odatiy 100/kun).
 *
 * Chegara xizmati javob bermasa chat ISHLAYVERADI (ochiq qoladi) va xato logga yoziladi:
 * ega qarori «savol soni cheklanmaydi» — himoya ishlamay qolsa ham mijoz jazolanmaydi.
 *
 * Modul `next/*` ni import qilmaydi — testda to'g'ridan-to'g'ri chaqiriladi.
 */

import { createHmac } from 'node:crypto';

/** Qabul qilinadigan manbalar (so'rovning o'z hosti doim qabul qilinadi). */
const MAHALLIY = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** So'rov o'z saytimizdan kelganmi. `Origin` yo'q bo'lsa — `Referer` ga qaraladi. */
export function manbaTogrimi(request: Request): boolean {
  const xom = request.headers.get('origin') ?? request.headers.get('referer') ?? '';
  let manba: string;
  try { manba = new URL(xom).host; } catch { return false; }
  if (!manba) return false;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '';
  if (host && manba === host) return true;
  if (MAHALLIY.test(manba)) return true;
  const ruxsat = (process.env.AI_SUHBAT_MANBALAR ?? 'zumsavdo.vercel.app')
    .split(',').map((s) => s.trim()).filter(Boolean);
  return ruxsat.includes(manba);
}

/** Kiruvchining IP manzili (Vercel `x-forwarded-for` ning birinchisi). */
export function kiruvchiIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for') ?? '';
  const birinchi = xff.split(',')[0]?.trim();
  return birinchi || request.headers.get('x-real-ip')?.trim() || 'nomalum';
}

/** IP → 64 belgili hex. Kalitsiz qayta tiklab bo'lmaydi. */
export function kiruvchiKaliti(ip: string, sir: string): string {
  return createHmac('sha256', `zumsavdo-ai-chegara:${sir}`).update(ip).digest('hex');
}

export type ChegaraNatija =
  | { holat: 'ruxsat'; soni: number; limit: number }
  | { holat: 'tugadi'; soni: number; limit: number }
  | { holat: 'nomalum' };

/** Edge `/ai-chegara`. Ulanmasa yoki javob buzuq bo'lsa — `nomalum` (chaqiruvchi ochiq qoldiradi). */
export async function chegaraniTekshir(kalit: string, f: typeof fetch = fetch): Promise<ChegaraNatija> {
  const api = process.env.SELLEROS_API_URL ?? '';
  const key = process.env.SELLEROS_API_KEY ?? '';
  if (!api || !key) return { holat: 'nomalum' };
  try {
    const r = await f(`${api}/ai-chegara`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kalit }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (!r.ok) return { holat: 'nomalum' };
    const d = (await r.json()) as { ruxsat?: unknown; soni?: unknown; limit?: unknown };
    if (typeof d.ruxsat !== 'boolean') return { holat: 'nomalum' };
    const soni = typeof d.soni === 'number' ? d.soni : 0;
    const limit = typeof d.limit === 'number' ? d.limit : 0;
    return d.ruxsat ? { holat: 'ruxsat', soni, limit } : { holat: 'tugadi', soni, limit };
  } catch {
    return { holat: 'nomalum' };
  }
}
