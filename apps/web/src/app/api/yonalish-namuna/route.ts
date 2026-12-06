/**
 * Bosh sahifadagi 2 savol javobi — vositachi (Edge `/bosh-namuna?byudjet=&soha=`; 2026-12-06,
 * ega: «Phase 1»). «Yoʻnalishlarni koʻrish» bosilganda yoʻnalishlar SHU SAHIFADA chiqadi —
 * sahifa «roʻyxatdan oʻtmasdan» deb vaʼda qiladi. Sessiya ochilmaydi, tavsiya jurnaliga
 * yozilmaydi (bu namuna, `shared/bosh-namuna.ts`).
 *
 * Edge ga faqat tekshirilgan byudjet va maʼlum soha id lari ketadi (`namunaSoroviniOqi`).
 */

import { boshNamunaOqi, namunaSoroviniOqi } from '@selleros/shared';

export async function GET(request: Request): Promise<Response> {
  const api = process.env.SELLEROS_API_URL ?? '';
  const kalit = process.env.SELLEROS_API_KEY ?? '';
  if (!api || !kalit) return javob({ olchov_yoq: true, sabab: 'API manzili sozlanmagan' }, 503);

  const sorov = namunaSoroviniOqi(new URL(request.url).searchParams);
  const q = new URLSearchParams();
  if (sorov) {
    q.set('byudjet', String(sorov.byudjet));
    if (sorov.sohalar.length) q.set('soha', sorov.sohalar.join(','));
  }

  try {
    const r = await fetch(`${api}/bosh-namuna${q.size ? `?${q}` : ''}`, {
      headers: { Authorization: `Bearer ${kalit}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });
    const d = (await r.json().catch(() => null)) as { olchov_yoq?: unknown; namuna?: unknown; sabab?: unknown } | null;
    const namuna = r.ok && d?.olchov_yoq === false ? boshNamunaOqi(d.namuna) : null;
    // Raqam toʻqilmaydi: olinmasa — «oʻlchanmadi», boʻsh roʻyxat emas (QOIDALAR §4).
    if (!namuna) return javob({ olchov_yoq: true, sabab: typeof d?.sabab === 'string' ? d.sabab : 'baza javob bermadi' }, 503);
    return javob({ olchov_yoq: false, namuna }, 200);
  } catch (xato) {
    console.error('/api/yonalish-namuna:', xato);
    return javob({ olchov_yoq: true, sabab: 'API ga ulanib boʻlmadi' }, 502);
  }
}

function javob(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
