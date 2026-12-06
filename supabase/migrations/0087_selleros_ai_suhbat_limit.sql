-- 0087 — /usta Sun'iy intellekt (Gemini) suhbatiga kunlik chegara (ega, 2026-12-06: «Phase 1 — yes»).
--
-- Nega: `/api/ai-suhbat` faqat `X-ZS-Kirgan: 1` sarlavhasini tekshirardi — uni istalgan odam
-- qo'sha oladi (2026-12-06 jonli sinovda: sarlavha bilan 200, sarlavhasiz 401). Ya'ni begona
-- skript Gemini kalitini cheksiz ishlata olardi. Haqiqiy SMS-kirish hali yo'q (ilova namuna),
-- shuning uchun chegara KIRUVCHI bo'yicha: sayt serveri IP manzilni tuz bilan xeshlaydi
-- (`kalit`), xom IP bazaga tushmaydi.
--   - shaxsiy: bitta kiruvchiga kuniga `p_limit` savol (kod: AI_SUHBAT_KUNLIK, odatiy 100 —
--     odam uchun amalda cheksiz, ega qarori «savol soni cheklanmaydi» buzilmaydi);
--   - umumiy: hamma kiruvchi yig'indisi kuniga `p_umumiy_limit` (AI_SUHBAT_JAMI, odatiy 3000) —
--     xarajatga QATTIQ shift.
--
-- `so_tahlil_limit` (0085) andozasi: band qilish atomik (advisory lock), chegaradan tashqarida
-- `ruxsat: false` — sanoq o'zgarmaydi. Qaytarish yo'q: Gemini chaqirilgan bo'lsa urinish sanaladi.
--   so_ai_suhbat_limit(p_kalit, p_limit, p_umumiy_limit) → {soni, jami, ruxsat} yoki {xato}
-- Kun — `current_date` (baza UTC: Toshkentda 05:00 da yangilanadi).
-- Qaytarish: `drop function public.so_ai_suhbat_limit(text, integer, integer); drop table selleros.ai_suhbat_limit;`

create table if not exists selleros.ai_suhbat_limit (
  kalit text    not null check (kalit ~ '^[0-9a-f]{64}$'),
  sana  date    not null default current_date,
  soni  integer not null default 0 check (soni >= 0),
  primary key (kalit, sana)
);

create index if not exists ai_suhbat_limit_sana_idx on selleros.ai_suhbat_limit (sana);

comment on table selleros.ai_suhbat_limit is
  'Gemini suhbati kunlik sanogi (0087): kiruvchi (IP xeshi) x kun. Faqat so_ai_suhbat_limit orqali.';

alter table selleros.ai_suhbat_limit enable row level security;
revoke all on table selleros.ai_suhbat_limit from public, anon, authenticated;

create or replace function public.so_ai_suhbat_limit(
  p_kalit        text,
  p_limit        integer default null,
  p_umumiy_limit integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = selleros, extensions, public
as $$
declare
  v_soni   integer;
  v_jami   integer;
  v_ruxsat boolean := true;
begin
  if p_kalit is null or p_kalit !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('xato', 'kalit notogri');
  end if;

  perform pg_advisory_xact_lock(hashtext('so_ai_suhbat_limit'));

  insert into selleros.ai_suhbat_limit (kalit, sana) values (p_kalit, current_date)
  on conflict (kalit, sana) do nothing;

  select coalesce(sum(soni), 0) into v_jami from selleros.ai_suhbat_limit where sana = current_date;

  if p_umumiy_limit is not null and v_jami >= p_umumiy_limit then
    v_ruxsat := false;
  else
    update selleros.ai_suhbat_limit
       set soni = soni + 1
     where kalit = p_kalit and sana = current_date
       and (p_limit is null or soni < p_limit)
    returning soni into v_soni;
    if not found then
      v_ruxsat := false;
    else
      v_jami := v_jami + 1;
    end if;
  end if;

  if v_soni is null then
    select soni into v_soni from selleros.ai_suhbat_limit where kalit = p_kalit and sana = current_date;
  end if;

  -- Eski kunlar kerak emas: 7 kundan eskisi tozalanadi (jadval kichik qoladi).
  delete from selleros.ai_suhbat_limit where sana < current_date - 7;

  return jsonb_build_object('soni', coalesce(v_soni, 0), 'jami', v_jami, 'ruxsat', v_ruxsat);
end;
$$;

comment on function public.so_ai_suhbat_limit(text, integer, integer) is
  'Gemini suhbati kunlik sanogi (0087). Limit ichida bolsa atomik band qiladi (ruxsat false - sanoq '
  'ozgarmaydi). jami - bugun hamma kiruvchi.';

revoke all on function public.so_ai_suhbat_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.so_ai_suhbat_limit(text, integer, integer) to service_role;
