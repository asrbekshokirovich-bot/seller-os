/**
 * GEMINI SUHBATIGA KUNLIK CHEGARA (0087; ega, 2026-12-06: «Phase 1 — yes»).
 *
 * NEGA. `/api/ai-suhbat` (sayt serveri) faqat `X-ZS-Kirgan: 1` sarlavhasini tekshirardi —
 * uni istalgan skript qo'sha oladi, ya'ni Gemini kaliti cheksiz ishlatilardi. Haqiqiy SMS-kirish
 * hali yo'q, shuning uchun chegara KIRUVCHI bo'yicha: sayt serveri IP manzilni HMAC bilan
 * xeshlaydi (`kalit`, 64 ta hex), xom IP bu yerga ham, bazaga ham kelmaydi.
 *
 * Shaxsiy chegara: kuniga `AI_SUHBAT_KUNLIK` savol (odatiy 100 — odam uchun amalda cheksiz,
 * ega qarori «savol soni cheklanmaydi» buzilmaydi). UMUMIY shift bu yerda YO'Q: bu uch ochiq
 * (anon kalit bilan chaqiriladi) va tasodifiy `kalit` lar bilan umumiy shiftni to'ldirib, hammaga
 * chatni yopish mumkin bo'lardi. Xarajatga qattiq shift — Google AI Studio dagi kalit byudjeti.
 */

type Rpc = <T>(nom: string, arg: unknown) => Promise<T | null>;

/** Bitta kiruvchiga kunlik savol — odatiy qiymat. */
export const AI_SUHBAT_KUNLIK = 100;

const KALIT = /^[0-9a-f]{64}$/;

export function aiChegaraKalitimi(x: unknown): x is string {
  return typeof x === 'string' && KALIT.test(x);
}

/** Muhit qiymatidan musbat butun son; bo'lmasa — odatiy. */
export function aiKunlikLimit(xom: string | undefined | null): number {
  const n = Number(xom);
  return Number.isInteger(n) && n > 0 ? n : AI_SUHBAT_KUNLIK;
}

export interface AiChegaraNatija {
  ruxsat: boolean;
  soni: number;
  limit: number;
}

/** `POST /ai-chegara` — `{kalit}`. Ruxsat bo'lsa sanoqni bittaga oshiradi (atomik, bazada). */
export async function aiChegaraniTekshir(
  rpc: Rpc, tana: Record<string, unknown>, limit: number,
): Promise<{ status: number; tana: Record<string, unknown> }> {
  if (!aiChegaraKalitimi(tana.kalit)) return { status: 400, tana: { xato: 'kalit notogri' } };
  const n = await rpc<{ ruxsat?: boolean; soni?: number; xato?: string }>('so_ai_suhbat_limit', {
    p_kalit: tana.kalit,
    p_limit: limit,
    p_umumiy_limit: null,
  });
  if (n === null) return { status: 503, tana: { xato: 'baza javob bermadi' } };
  if (n.xato) return { status: 400, tana: { xato: n.xato } };
  const natija: AiChegaraNatija = { ruxsat: n.ruxsat === true, soni: n.soni ?? 0, limit };
  return { status: 200, tana: { ...natija } };
}
