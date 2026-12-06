/**
 * SellerOS API — Supabase Edge Function.
 *
 * NEGA BU YERDA. B0 darvozasi "har merge → staging ga avtomatik deploy"
 * ni talab qiladi. U ochiq qolib turgan edi, chunki Fastify uchun
 * alohida hosting hisobi kerak deb hisoblagandim.
 *
 * Aslida kerak emas: `tahlil.ts` va `sifat.ts` da bironta Fastify
 * chaqiruvi yoʻq — mantiq sof TypeScript. Shuning uchun u Supabase
 * Edge Function ichida ham ishlaydi, va Supabase allaqachon bor.
 *
 * MANBA BITTA. Bu papkadagi `shared/` va `tahlil.ts` fayllari
 * `packages/shared` va `apps/backend` dan `tayyorlash.mjs` bilan
 * koʻchiriladi. Qoʻlda tahrirlanmaydi — CI ularning bir xilligini
 * tekshiradi.
 */
import {
  tovarniTekshir,
  turkumBayroqlariniTarqat,
  turkumniTekshir,
  xulosa,
  type TarqalganBayroq,
  type TurkumXaritasi,
} from './tahlil.ts';
import { suhbatKodHarakatlari } from './suhbat-kod.ts';
// Claude SDK faqat serverda (2026-10-19) — `shared/index.ts` dan eksport qilinmaydi.
import { CLAUDE_MODELI, CLAUDE_TUSHUN_MODELI, claudeProvayderi, claudeTahlilProvayderi, kalitniAjrat } from './shared/llm-claude.ts';
import {
  aiSarfYozuvchi,
  aiXarajati,
  type AiMuhit,
  FORMULA_VERSION,
  KESH_ESKI_SOAT,
  REJA_QADAMI,
  aiTushunBer,
  aiYozBer,
  type AiTushunSorovi,
  type AiYozSorovi,
  type AiYozuvQismi,
  OQIM_SARLAVHALARI,
  oqimYokiNatija,
  siyrak,
  SAHIFALAR,
  sahifaJavobBer,
  sahifaJavobi,
  sahifaTarixi,
  type SahifaSorovi,
  mijozHolati,
  joriyQadam,
  type YolHolati,
  javobniBahola,
  hisobniYoz,
  aiChegaraniTekshir,
  aiKunlikLimit,
  voronkaniOl,
  boshNamunasi,
  namunaSoroviniOqi,
  kartochkaMosBer,
  kartochkaYozBer,
  xitoyNomlariBer,
  turkumRasmlari,
  suhbatBoshdan,
  suhbatTahrir,
  suhbatBolagi,
  suhbatlarOqi,
  ishlarimOqi,
  ishHolatiniYoz,
  suhbatQaytar,
  suhbatOqi,
  suhbatTurn,
  kerakliRejalar,
  kpiXulosa,
  kpilar,
  demping,
  tannarxHisobi,
  rasmManzili,
  rasmYuklovchi,
  tashxisMatni,
  xitoyLimitHolati,
  xitoyQidiruvniBoshla,
  xitoyQidiruvniTekshir,
  XITOY_LIMIT,
  xatoniYubor,
  profilOqi,
  qadamOchiq,
  reja,
  darvozaHolati,
  OBUNA_NARXI,
  SUHBAT_QADAMLARI,
  clickIshla,
  paymeIshla,
  tolovniBoshla,
  tolovSozlamasi,
  sohalar,
  tovarlar,
  yonalishlar,
  type KpiXom,
  type TannarxKirishi,
  type XitoyLimitJavobi,
  type XitoyTovar,
  type NomzodJavobi,
  type ObunaXom,
  type RejaNatijasi,
  type TovarHolati,
  type TovarNomzodi,
  type TovarToliq,
  type TurkumHolati,
  type BrauzerKurslari,
  brauzerKursi,
  kursniOl,
  BELGI_MAX,
  TAQQOS_MAX,
  faktSon,
  faktlarniOqi,
  idlarniOqi,
  kartochkaBelgilari,
  kengaytmaQismiOchiq,
  taqqosJadvali,
  tovar30KunOqi,
  tovarPasporti,
  type KengaytmaQismi,
  BOZOR_KESH_VERSIYASI,
  BOZOR_MAX_QATOR,
  YANGI,
  bozorKirishiniOqi,
  bozorPaneli,
  turkumniOqi,
  type BozorPaneli,
  tahlilQil,
  tahlilRejimi,
  tahlilLimitBilan,
  tahlilYoqilganmi,
  type TahlilOqimi,
  type TahlilSavoli,
} from './shared/index.ts';

/** `so_tovar_royxati()` javobi. */
interface TovarJavobi {
  turkum: { categoryId: number; name: string } | null;
  royxat: TovarNomzodi[];
}

const URL_ = Deno.env.get('SUPABASE_URL') ?? '';
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

async function rpc<T>(nom: string, arg: unknown): Promise<T | null> {
  if (!URL_ || !KEY) return null;
  try {
    const r = await fetch(`${URL_}/rest/v1/rpc/${nom}`, {
      method: 'POST',
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(arg),
    });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Javob ketgandan keyin ham tugasin (AI sarfini yozish — mijoz uni kutmaydi). Supabase Edge
 * `EdgeRuntime.waitUntil` beradi; boʻlmasa (mahalliy Deno) — oddiy fon vaʼdasi.
 */
function fonda(p: Promise<unknown>): void {
  const er = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(p);
  else void p;
}

/** Qaysi AI ishlayapti — `/health` dagidek, lekin kalit shakli ham tekshiriladi. */
function llmProvayderi(): AiMuhit['provayder'] {
  return kalitniAjrat(Deno.env.get('ANTHROPIC_API_KEY')) ? 'claude' : null;
}

/**
 * Turkum bayroqlarini bazadan olib tovarlarga tarqatadi.
 *
 * NEGA SHU YERDA HAM. Bu mantiq `apps/backend/src/app.ts` da ham bor,
 * lekin JADVAL AYNAN SHU UCHNI chaqiradi: `.github/workflows/skreyper.yml`
 * `functions/v1/selleros/bayroqlarni-hisobla` ga `curl` yuboradi.
 * Fastify serveri esa hech qayerda ishlamaydi.
 *
 * 2026-09-02 da aynan shu farq qimmatga tushdi: monopoliya bayrogʻi
 * `app.ts` ga ulandi, bu yerga ulanmadi, va supurish yashil tugadi —
 * `tekshirildi` noldan katta edi, demak qorovul qadam ham oʻtdi.
 * Jadvalda esa `monopoly` turi hamon BITTA ham yoʻq edi. Kod bor,
 * test yashil, jadval boʻsh (QOIDALAR.md, 8-boʻlim).
 *
 * Baza javob bermasa BOʻSH roʻyxat qaytadi, xato emas: monopoliya
 * bayrogʻi yozilmagani qolgan bayroqlarni yozishga toʻsqinlik
 * qilmasligi kerak. Lekin bu jimgina emas — javobdagi `monopoliya`
 * soni nol boʻlsa koʻrinadi.
 */
async function turkumBayroqlari(): Promise<TarqalganBayroq[]> {
  const [turkumlar, xarita] = await Promise.all([
    rpc<TurkumHolati[]>('so_turkum_holati', { p_platform: 'uzum' }),
    rpc<TurkumXaritasi[]>('so_turkum_tovarlari', { p_platform: 'uzum' }),
  ]);
  if (turkumlar === null || xarita === null) return [];
  return turkumBayroqlariniTarqat(turkumlar, xarita);
}

const javob = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });

/*
 * XATO JIM OʻTMAYDI.
 *
 * Ilgari uch ichida xato otsa, Deno uni 500 qilib qaytarardi va
 * IZ HECH QAYERDA qolmasdi. Foydalanuvchi "ishlamadi" deb
 * ketardi, biz esa nima singanini bilmasdik.
 *
 * Endi xato Sentry ga yuboriladi (`SENTRY_DSN` boʻlsa) va
 * javobda hodisa raqami qaytadi — foydalanuvchi shu raqamni
 * aytsa, aynan oʻsha xatoni topamiz.
 *
 * Yuborish soʻrovni TOʻSMAYDI: `xatoniYubor` hech qachon otmaydi
 * va DSN yoʻq boʻlsa hech narsa qilmaydi.
 */
Deno.serve(async (req: Request) => {
  const yol = new URL(req.url).pathname.replace(/^\/selleros/, '') || '/';
  try {
    return await ishla(req, yol);
  } catch (xato) {
    const id = crypto.randomUUID().replace(/-/g, '');
    await xatoniYubor(xato, {
      qism: 'edge',
      muhit: Deno.env.get('NODE_ENV') ?? 'production',
      yol,
    }, Deno.env.get('SENTRY_DSN'), fetch, new Date(), id);
    console.error(`[${id}] ${yol}:`, xato);
    return javob({
      xato: 'ichki xato',
      hodisa: id,
      izoh: 'Shu raqamni aytsangiz, aynan bu xatoni topamiz.',
    }, 500);
  }
});

/**
 * Oqim boshlangach yiqilgan xato (`oqim.ts`) — yuqoridagi kabi Sentry ga va logga; mijozga
 * `xato` hodisasi (HTTP holati allaqachon 200 — uni oʻzgartirib boʻlmaydi).
 */
function oqimXatosi(xato: unknown, yol: string): unknown {
  const id = crypto.randomUUID().replace(/-/g, '');
  void xatoniYubor(xato, {
    qism: 'edge',
    muhit: Deno.env.get('NODE_ENV') ?? 'production',
    yol,
  }, Deno.env.get('SENTRY_DSN'), fetch, new Date(), id);
  console.error(`[${id}] ${yol} (oqim):`, xato);
  return { xato: 'ichki xato', hodisa: id, izoh: 'Shu raqamni aytsangiz, aynan bu xatoni topamiz.' };
}

async function ishla(req: Request, yol: string): Promise<Response> {

  if (yol === '/' || yol === '/health') {
    return javob({
      ok: true,
      service: 'selleros-api',
      // Jonli rejim flag bilan yoqiladi — reja, 5-boʻlim.
      live: {
        payments: Deno.env.get('PAYMENTS_LIVE') === '1',
        // Tarif cheklovi pilot davomida OʻCHIQ: toʻlov oqimi hali
        // yoʻq, yoqilsa hech kim 3-qadamga oʻta olmasdi.
        tarifCheklovi: tarifCheklovi(),
        // LLM kaliti bormi (qiymati emas) — "LLM ishlayaptimi?" ni tashqaridan bilish uchun.
        llm: Boolean(Deno.env.get('ANTHROPIC_API_KEY')),
        // Qaysi provayder: faqat Claude (2026-10-28: Gemini olib tashlandi); kalit boʻlmasa — null.
        llmProvayder: Deno.env.get('ANTHROPIC_API_KEY') ? 'claude' : null,
        // Qaysi Claude modeli (2026-10-20: standart — Sonnet 5.5; `CLAUDE_MODEL` bilan almashadi).
        claudeModel: Deno.env.get('ANTHROPIC_API_KEY') ? (Deno.env.get('CLAUDE_MODEL')?.trim() || CLAUDE_MODELI) : null,
        // Tushunish modeli (2026-10-26: standart — Haiku 5.5; `CLAUDE_TUSHUN_MODEL` bilan almashadi).
        claudeTushunModel: Deno.env.get('ANTHROPIC_API_KEY') ? (Deno.env.get('CLAUDE_TUSHUN_MODEL')?.trim() || CLAUDE_TUSHUN_MODELI) : null,
        // AI suhbat (2026-10-19): Claude bilan, `AI_SUHBAT=0` boʻlmasa — hamma xabarni AI yozadi.
        aiSuhbat: Boolean(Deno.env.get('ANTHROPIC_API_KEY')) && Deno.env.get('AI_SUHBAT') !== '0',
        // AI tahlilchi (2026-11-05): `AI_TAHLIL` — off | sinov (faqat sinov raqamlari, standart) | on.
        aiTahlil: Deno.env.get('ANTHROPIC_API_KEY') ? tahlilRejimi(Deno.env.get('AI_TAHLIL')) : 'off',
        // Payme/Click sozlanganmi (kalitlar emas, faqat bor-yoʻqligi) — 0067.
        tolov: tolovHolati(),
      },
      // Kengaytma maʼlumoti (0071): VPS oxirgi marta qaysi kun holatini yozdi. Yozuv
      // toʻxtasa shu yerda koʻrinadi — kengaytma eski raqamni jimgina koʻrsatmasin.
      tovar30kun: await rpc<unknown>('so_tovar_30kun_holati', {}),
    });
  }

  if (yol === '/tuzoqlar') {
    const tovarlar = await rpc<TovarHolati[]>('so_tovar_holati', {
      p_platform: 'uzum',
      p_limit: 500,
    });
    const turkumlar = await rpc<TurkumHolati[]>('so_turkum_holati', {
      p_platform: 'uzum',
    });
    if (tovarlar === null || turkumlar === null) {
      // Nol koʻrsatilmaydi: nol "tuzoq yoʻq" degan daʼvo boʻlardi.
      return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    }
    return javob({
      olchov_yoq: false,
      // `map(tovarniTekshir)` YOZMANG: `map` ikkinchi argument
      // sifatida indeksni uzatadi. Aynan shu xato bu yerda turgan
      // va mavsum filtri tovarning roʻyxatdagi oʻrniga qarab
      // baholanardi.
      tovar: xulosa(tovarlar.map((t) => tovarniTekshir(t, { oy: hozirgiOy() }))),
      turkum: xulosa(turkumlar.map(turkumniTekshir)),
    });
  }

  // 2-qadam — yoʻnalish tanlash (reja B2).
  //
  // Bu uch `apps/backend` dagi `/yonalishlar` bilan bir xil javob
  // berishi SHART: mantiq `shared/qadamlar.ts` da, ikkalasi ham
  // shuni chaqiradi. Nusxa qoʻlda tahrirlanmaydi, CI tekshiradi.
  if (yol === '/yonalishlar' && req.method === 'POST') {
    let tana: Record<string, unknown> = {};
    try {
      tana = (await req.json()) as Record<string, unknown>;
    } catch {
      // Tanasiz soʻrov — boʻsh profil bilan davom etadi.
    }
    const profil = profilOqi((tana.profil as Record<string, unknown>) ?? {});

    const kesh = await rpc<NomzodJavobi>('so_yonalish_nomzodlari', {});
    if (kesh === null) {
      // Boʻsh roʻyxat "mos yoʻnalish yoʻq" degan daʼvo boʻlardi.
      return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    }
    if (!kesh.royxat.length) {
      // Kesh hali toʻldirilmagan. Bu ham "yoʻq" emas, "hali yoʻq".
      return javob({ olchov_yoq: true, sabab: 'nomzodlar hali hisoblanmadi' }, 503);
    }

    const natija = yonalishlar(
      kesh.royxat,
      profil.budgetUzs,
      sohalar(profil),
      hozirgiOy(),
    );

    // Tavsiya JURNALGA yoziladi (reja: `recommendations`).
    //
    // Nega majburiy: "shu odamga nega aynan shu yoʻnalish
    // koʻrsatilgan?" degan savolga bir oydan keyin ham javob
    // boʻlishi kerak. Ball formulasi oʻzgaradi, chegaralar
    // oʻzgaradi — oʻsha kungi qaror esa oʻzgarmasligi kerak.
    //
    // Yozish yiqilsa TAVSIYA BARIBIR BERILADI: odam javob berdi,
    // uni jurnal nosozligi tufayli kutdirish notoʻgʻri. Lekin
    // xato jim oʻtmaydi — javobda `jurnal` maydoni koʻrsatiladi.
    const jurnal = await tavsiyaniYoz(req, 2, natija.royxat.map((y) => ({
      categoryId: y.categoryId,
      score: y.ball.value,
      breakdown: y.ball.breakdown,
      formulaVersion: y.ball.version,
    })));

    return javob({
      jurnal,
      olchov_yoq: false,
      nomzod_soni: kesh.royxat.length,
      hisoblandi: kesh.hisoblandi,
      yoshi_soat: kesh.yoshi_soat,
      kesh_eskirgan: kesh.yoshi_soat !== null && kesh.yoshi_soat > KESH_ESKI_SOAT,
      ...natija,
    });
  }

  // 3-qadam — turkum ichidagi tovarlar va miqdor (reja B2).
  //
  // Tuzoq filtrlari roʻyxatdan OLDIN ishlaydi: `block` bayrogʻli
  // tovar chiqmaydi, lekin `chiqarildi` da sababi bilan qaytadi.
  // 2-qadam yoʻnalish kartasi: shu turkumda eng koʻp sotilayotgan 3 ta tovar rasmi
  // (nazoratchi, 2026-10-14: mijoz rasm qidirmasin — tizim oʻzi koʻrsatsin). Ochiq
  // Uzum rasmlari; tavsiya jurnali va tarif darvozasi yoʻq — bu koʻrinish, tavsiya emas.
  if (yol === '/turkum-rasmlari') {
    const turkumId = Number(new URL(req.url).searchParams.get('turkum'));
    if (!Number.isInteger(turkumId) || turkumId <= 0) {
      return javob({ xato: 'turkum — butun son boʻlishi kerak' }, 400);
    }
    // Kuzatuv namunasi turkumga 20 tagacha — hammasi olinib, sotuvi boʻyicha saralanadi.
    const kesh = await rpc<TovarJavobi>('so_tovar_royxati', { p_category_external_id: turkumId, p_limit: 20 });
    if (kesh === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    return javob({ olchov_yoq: false, rasmlar: turkumRasmlari(kesh.royxat ?? [], 3) });
  }

  if (yol === '/tovarlar') {
    // Tarif darvozasi roʻyxatdan OLDIN: qadam yopiq boʻlsa
    // bazadan tovar tortishning maʼnosi yoʻq.
    const ruxsat = await qadamRuxsati(req.headers.get('x-sessiya'), 3);
    if (!ruxsat.ochiq) return javob(ruxsat.javob, 402);

    const turkumId = Number(new URL(req.url).searchParams.get('turkum'));
    if (!Number.isInteger(turkumId) || turkumId <= 0) {
      return javob({ xato: 'turkum — butun son boʻlishi kerak' }, 400);
    }

    const kesh = await rpc<TovarJavobi>('so_tovar_royxati', {
      p_category_external_id: turkumId,
      p_limit: 50,
    });
    if (kesh === null) {
      return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    }
    if (!kesh.royxat.length) {
      return javob({
        olchov_yoq: true,
        sabab: kesh.turkum === null ? 'bunday turkum yoʻq' : 'turkumda oʻlchangan tovar yoʻq',
      }, 404);
    }

    const natija = tovarlar(kesh.royxat, (t) => {
      const n = tovarniTekshir(t, { oy: hozirgiOy() });
      return { bayroqlar: n.bayroqlar, baholanmadi: n.baholanmadi };
    });

    const jurnal = await tavsiyaniYoz(req, 3, natija.royxat.map((t) => ({
      productId: t.nomzod.productId,
      categoryId: kesh.turkum?.categoryId ?? null,
      score: null,
      flags: t.bayroqlar,
      formulaVersion: FORMULA_VERSION,
    })));

    return javob({ olchov_yoq: false, jurnal, turkum: kesh.turkum, ...natija });
  }

  // Bayroqlarni hisoblab BAZAGA yozadi (reja: `product_flags`).
  //
  // NEGA KERAK. Filtrlar har soʻrovda xotirada ishlaydi va natijasi
  // hech qayerga saqlanmaydi. Yaʼni "shu tovar qachondan beri
  // bayroqli", "bugun nechta yangi tuzoq topildi" degan savollarga
  // javob yoʻq — jadval rejada bor, lekin 0 qator.
  //
  // Jadval boʻyicha chaqiriladi (skreyper ishi), foydalanuvchi
  // soʻrovida emas: hisob 6 000 tovarni aylanadi.
  if (yol === '/bayroqlarni-hisobla' && req.method === 'POST') {
    const tovarlar_ = await rpc<TovarToliq[]>('so_tovar_holati', {
      p_platform: 'uzum',
      p_limit: 10000,
    });
    if (tovarlar_ === null) {
      return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    }

    const oy = hozirgiOy();
    const bayroqlar = tovarlar_.flatMap((t) =>
      tovarniTekshir(t, { oy }).bayroqlar.map((b) => ({ ...b, productId: t.productId })));

    // 6-tuzoq (monopoliya) TURKUM darajasida hisoblanadi, `product_flags`
    // esa TOVAR boʻyicha yoziladi. Turkum bayrogʻi oʻsha turkumdagi har
    // tovarga tarqatiladi: tovar ayblanmaydi, "kirish qiyin" deyiladi.
    //
    // Oʻlchandi (2026-09-02): 322 turkumdan 9 tasi chegaradan oʻtadi va
    // ularda jami 67 ta kuzatuv tovari bor.
    const monopoliyaBayroqlari = await turkumBayroqlari();

    // Bayroqsiz tovar ham YOZILADI (boʻsh yozuv sifatida emas —
    // eski bayroqlari oʻchiriladi). Aks holda tuzatilgan tovarning
    // eski bayrogʻi jadvalda abadiy qolib ketardi.
    const tegilgan = tovarlar_.map((t) => ({ productId: t.productId }));

    const natija = await rpc<{ tegilgan: number; ochirildi: number; yozildi: number }>(
      'so_bayroq_yoz',
      { p_bayroqlar: [...bayroqlar, ...monopoliyaBayroqlari, ...tegilgan] });
    if (natija === null) {
      return javob({ olchov_yoq: true, sabab: 'bayroqlar yozilmadi' }, 503);
    }

    return javob({
      tekshirildi: tovarlar_.length,
      monopoliya: monopoliyaBayroqlari.length,
      ...natija,
    });
  }

  // ---- Sessiya va profil (reja B3, onboarding) ------------------
  //
  // Token soʻrov TANASIDA yoki SARLAVHASIDA yuriladi, manzilda
  // EMAS: manzil server jurnaliga, brauzer tarixiga va Referer
  // sarlavhasiga tushadi.
  if (yol === '/sessiya' && req.method === 'POST') {
    const s = await rpc<{ token: string; userId: string }>('so_sessiya_boshla', {});
    if (s === null) return javob({ xato: 'sessiya ochilmadi' }, 503);
    return javob(s);
  }

  if (yol === '/profil') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);

    if (req.method === 'GET') {
      const p = await rpc<{ userId?: string; javoblar?: unknown; xato?: string }>(
        'so_profil_oqi', { p_token: token });
      if (p === null) return javob({ xato: 'baza javob bermadi' }, 503);
      if (p.xato) return javob(p, 401);
      return javob(p);
    }

    if (req.method === 'POST') {
      let tana: Record<string, unknown> = {};
      try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
      // Xom javob EMAS, `profilOqi` dan oʻtkazilgani yoziladi:
      // boʻsh maydon nolga yoki `false` ga aylanmasin.
      const profil = profilOqi((tana.profil as Record<string, unknown>) ?? {});
      const n = await rpc<{ saqlandi?: boolean; xato?: string }>(
        'so_profil_yoz', { p_token: token, p_javoblar: profil });
      if (n === null) return javob({ xato: 'baza javob bermadi' }, 503);
      if (n.xato) return javob(n, 401);
      return javob(n);
    }
  }

  // Suhbat — ssenariy holat mashinasi (nazoratchi, 2026-09-25).
  // `apps/backend` dagi `/suhbat` bilan bir xil: ikkalasi `suhbatTurn`.
  if (yol === '/suhbat') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    // LLM — faqat Claude (`CLAUDE_MODEL`, boʻlmasa `claude-sonnet-5-5`); kalit boʻlmasa AI yoʻq — kod
    // jumlalari (2026-10-28: Gemini va eski LLM yoʻllari olib tashlandi, nazoratchi, 4-taklif).
    const claude = claudeProvayderi({ kalit: Deno.env.get('ANTHROPIC_API_KEY'), model: Deno.env.get('CLAUDE_MODEL') });
    // Tushunish — tezkor model (2026-10-26: Haiku 5.5; `CLAUDE_TUSHUN_MODEL` bilan almashadi).
    const claudeTushun = claudeProvayderi({
      kalit: Deno.env.get('ANTHROPIC_API_KEY'), model: Deno.env.get('CLAUDE_TUSHUN_MODEL')?.trim() || CLAUDE_TUSHUN_MODELI,
    });
    const llmSozlama = {
      provayder: claude,
      // Har Claude javobining sarfi — `ai_usage` ga, shu mijoz nomiga (0072).
      sarf: aiSarfYozuvchi(rpc, token, fonda),
    };
    // AI tahlilchi (2026-11-05): Uzum bozori savoliga bazadan, asboblar bilan (`tahlilchi.ts`, 0080).
    // `AI_TAHLIL`: off | sinov (standart — faqat sinov raqamlari) | on. Model — `CLAUDE_TAHLIL_MODEL` yoki `CLAUDE_MODEL`.
    const tahlilRejim = tahlilRejimi(Deno.env.get('AI_TAHLIL'));
    const claudeTahlil = tahlilRejim === 'off' ? null : claudeTahlilProvayderi({
      kalit: Deno.env.get('ANTHROPIC_API_KEY'), model: Deno.env.get('CLAUDE_TAHLIL_MODEL')?.trim() || Deno.env.get('CLAUDE_MODEL'),
    });
    // Brauzer CBU dan olgan kurs (2026-10-27: cbu.uz Edge ga javob bermaydi) — POST tanasidan,
    // tekshirib (`brauzerKursi`); kod harakatlari avval shuni oladi.
    const brauzerKurs: { qiymat: BrauzerKurslari | null } = { qiymat: null };
    // Obuna darvozasi (nazoratchi, 2026-10-14): cheklov yoqilgan boʻlsa — har soʻrovda bazadan.
    // 5-qadamdan keyin obunasiz yoʻl ochilmaydi (`keyingi`); baza javob bermasa — «nomaʼlum».
    const darvoza = tarifCheklovi()
      ? darvozaHolati(await rpc<{ xato?: string; obuna?: ObunaXom | null }>('so_obuna', { p_token: token }), new Date(), OBUNA_NARXI)
      : null;
    const d = {
      rpc,
      darvoza,
      // Tarif cheklovi oʻchiq boʻlsa — «Bu bepulmi?» ga «hozir hamma qadam bepul» (rost holat).
      tarifCheklovi: tarifCheklovi(),
      kod: suhbatKodHarakatlari(rpc, (t) => tovarniTekshir(t, { oy: hozirgiOy() }), hozirgiOy,
        // 5-qadam: provayder kaliti env dan, sessiya — limit uchun.
        { kalit: Deno.env.get('XITOY_API_KEY') ?? null, fetch, token, tarifCheklovi: tarifCheklovi(),
          // 9-qadam studiyasi: Cloudflare Worker manzili va imzo kaliti (docs/STUDIYA.md).
          studiya: { url: Deno.env.get('STUDIYA_URL') ?? null, kalit: Deno.env.get('STUDIYA_KALIT') ?? null },
          kurs: brauzerKurs,
          // 10-qadam kartochka matni — AI (kalit boʻlmasa qolip). Faqat tovar nomlari ketadi.
          ...(claude ? { kartochkaLlm: (k: Parameters<typeof kartochkaYozBer>[1]) => kartochkaYozBer(llmSozlama, k) } : {}),
          // 1688 nomlari — oʻzbekcha (7-taklif): tez model (tushunish bilan bir xil, Haiku).
          ...(claudeTushun ? { xitoyNomlari: (s: string[]) => xitoyNomlariBer({ ...llmSozlama, provayder: claudeTushun }, s) } : {}),
          // Kartochka matni: oʻzbekcha va ruscha bir xil maʼnodami (ikkinchi koʻrik, 4-taklif) — tez model.
          ...(claudeTushun ? { kartochkaMos: (m: Parameters<typeof kartochkaMosBer>[1]) => kartochkaMosBer({ ...llmSozlama, provayder: claudeTushun }, m) } : {}) }),
      // AI SUHBAT (nazoratchi, 2026-10-19: "hamma xabarni AI yozsin, javobni AI tushunsin, natijani AI
      // tushuntirsin; 12 qadam qolsin"). Faqat Claude bilan; `AI_SUHBAT=0` — oʻchiradi (eski yoʻl).
      ...(claude !== null && Deno.env.get('AI_SUHBAT') !== '0' ? {
        ai: {
          tushun: (k: AiTushunSorovi, ms: number) => aiTushunBer({ ...llmSozlama, provayder: claudeTushun, vaqtMs: ms }, k),
          yoz: (k: AiYozSorovi, ms: number, qism?: (y: AiYozuvQismi) => void) => aiYozBer({ ...llmSozlama, vaqtMs: ms }, k, qism),
        },
      } : {}),
      ...(claudeTahlil !== null && Deno.env.get('AI_SUHBAT') !== '0' ? {
        // Kunlik limit (0085, nazoratchi 10.11): oshsa — eski oddiy AI yoʻli.
        tahlil: (s: TahlilSavoli, ms: number, o?: TahlilOqimi) => tahlilLimitBilan(rpc, token,
          () => tahlilQil({ provayder: claudeTahlil, rpc, sarf: llmSozlama.sarf, ...(o ?? {}) }, s, ms)),
        tahlilRuxsat: (h: YolHolati) => tahlilYoqilganmi(tahlilRejim, h.javoblar['telefon']),
      } : {}),
    };
    if (req.method === 'GET') {
      const r = await suhbatOqi(d, token);
      if ('xato' in r && !('keyingi' in r)) return javob(r, r.xato === 'baza javob bermadi' ? 503 : 401);
      return javob(r);
    }
    if (req.method === 'POST') {
      let tana: Record<string, unknown> = {};
      try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
      brauzerKurs.qiymat = brauzerKursi(tana.kurs);
      if (tana.boshdan === true) {
        // Boshidan boshlanmasa — 200 EMAS: sahifa ekranni 1-qadamga oʻtkazib qoʻymasin.
        const b = await suhbatBoshdan(d, token, tana.til === 'ru' ? 'ru' : 'uz');
        if (b.xato) return javob(b, /sessiya topilmadi/.test(b.xato) ? 401 : 503);
        return javob(b);
      }
      // «Siz haqingizda» belgisi (5-taklif, 2026-10-28): savol qayta ochiladi — javobni oʻzgartirish.
      if (typeof tana.tahrir === 'string') {
        const t = await suhbatTahrir(d, token, tana.tahrir, tana.til === 'ru' ? 'ru' : 'uz');
        if (t.xato && t.xabarlar.length === 0 && /sessiya topilmadi|baza javob bermadi/.test(t.xato)) {
          return javob(t, t.xato.includes('baza') ? 503 : 401);
        }
        return javob(t);
      }
      // «Suhbatlarim» → «Davom ettirish» (0066): eski suhbatga qaytish; javob — yangi holat.
      if (typeof tana.qaytish === 'number') {
        const q = await suhbatQaytar(d, token, tana.qaytish);
        if ('xato' in q && !('keyingi' in q)) {
          return javob(q, /sessiya topilmadi/.test(q.xato) ? 401 : q.xato === 'baza javob bermadi' ? 503 : 409);
        }
        return javob(q);
      }
      const kirish = {
        ...(typeof tana.savolId === 'string' ? { savolId: tana.savolId, javob: tana.javob } : {}),
        ...(typeof tana.matn === 'string' ? { matn: tana.matn } : {}),
        // 5-qadam: yurish tugadimi — mijoz har 8 s da soʻraydi.
        ...(tana.tekshir === true ? { tekshir: true } : {}),
        // Sahifa tili: tugma bosilganda AI shu tilda yozadi (yozgan boʻlsa — yozgan tilida).
        ...(tana.til === 'ru' ? { til: 'ru' as const } : {}),
      };
      // Oqim (2026-10-20, «matn yozilgan sari chiqib borsin»): sahifa `oqim: true` yuborsa — AI
      // yozayotgan xabar darhol keladi (`oqim.ts`). Hodisa chiqmasa (tugma, xato) — oddiy JSON.
      const g = tana.oqim === true
        ? await oqimYokiNatija((yubor) => {
          const qism = siyrak((y: AiYozuvQismi) => yubor('qism', y), 120);
          return suhbatTurn({
            ...d,
            oqim: {
              holat: (h, izoh) => yubor('holat', { holat: h, ...(izoh ? { izoh } : {}) }),
              qism,
              qayta: () => { qism.bekor(); yubor('qayta', {}); },
            },
          }, token, kirish).finally(() => qism.bekor());
        }, { xatoQiymati: (e) => oqimXatosi(e, yol) })
        : { natija: await suhbatTurn(d, token, kirish) };
      if ('oqim' in g) return new Response(g.oqim, { headers: OQIM_SARLAVHALARI });
      const r = g.natija;
      if (r.xato && r.xabarlar.length === 0 && /sessiya topilmadi|baza javob bermadi/.test(r.xato)) {
        return javob(r, r.xato.includes('baza') ? 503 : 401);
      }
      return javob(r);
    }
  }

  /*
   * Sahifa yordamchisi (nazoratchi, 2026-10-19: «Har sahifada AI yordamchi») — bosh sahifa,
   * kirish, maxfiylik, «Rejalar» dagi «Savol bering». Holat oʻzgarmaydi, hech narsa yozilmaydi.
   * Sessiya boʻlsa — mijoz suhbatda qayerdaligi (ism va telefonsiz) javobga qoʻshiladi;
   * boʻlmasa ham ishlaydi (bosh sahifadagi odamga sessiya ochilmaydi).
   */
  if (yol === '/yordamchi' && req.method === 'POST') {
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const savol = typeof tana.savol === 'string' ? tana.savol.trim() : '';
    if (!savol) return javob({ xato: 'savol boʻsh' }, 400);
    const sahifa = SAHIFALAR.find((x) => x === tana.sahifa) ?? 'bosh';
    const token = req.headers.get('x-sessiya') ?? '';
    const o = token ? await rpc<{ xato?: string; holat?: YolHolati | null }>('so_suhbat_oqi', { p_token: token }) : null;
    const holat = o && !o.xato && o.holat ? mijozHolati(o.holat, joriyQadam(o.holat)) : null;
    // LLM — `/suhbat` dagidek: faqat Claude; kalit boʻlmasa — bazadagi javob.
    const claude = claudeProvayderi({ kalit: Deno.env.get('ANTHROPIC_API_KEY'), model: Deno.env.get('CLAUDE_MODEL') });
    const llmSozlama = {
      provayder: claude,
      // Sarf — `ai_usage` ga (0072); sessiyasiz savol — mijozsiz.
      sarf: aiSarfYozuvchi(rpc, token || null, fonda),
    };
    // AI tahlilchi (2026-11-05) — `/suhbat` dagidek; `sinov` rejimida faqat sinov raqamli sessiya.
    const tahlilRejim = tahlilRejimi(Deno.env.get('AI_TAHLIL'));
    const claudeTahlil = tahlilYoqilganmi(tahlilRejim, o && !o.xato && o.holat ? o.holat.javoblar['telefon'] : null)
      ? claudeTahlilProvayderi({
        kalit: Deno.env.get('ANTHROPIC_API_KEY'), model: Deno.env.get('CLAUDE_TAHLIL_MODEL')?.trim() || Deno.env.get('CLAUDE_MODEL'),
      })
      : null;
    const sd = {
      ai: claude
        ? (k: SahifaSorovi, ms: number, qism?: (m: string) => void) => sahifaJavobBer({ ...llmSozlama, vaqtMs: ms }, k, qism)
        : null,
      // Kunlik limit (0085): sessiyasiz yoki limit tugagan — eski oddiy AI yoʻli.
      tahlil: claudeTahlil
        ? (s: TahlilSavoli, ms: number, oq?: TahlilOqimi) => tahlilLimitBilan(rpc, token || null,
          () => tahlilQil({ provayder: claudeTahlil, rpc, sarf: llmSozlama.sarf, ...(oq ?? {}) }, s, ms))
        : null,
      tarifCheklovi: tarifCheklovi(),
    };
    const sk = { savol, sahifa, tarix: sahifaTarixi(tana.tarix), holat, ...(tana.til === 'ru' ? { til: 'ru' as const } : {}) };
    // Oqim (2026-10-20): `oqim: true` — javob yozilgan sari (`qism` — `{matn}`), oxirida `tayyor`.
    if (tana.oqim === true) {
      const g = await oqimYokiNatija((yubor) => {
        const qism = siyrak((m: string) => yubor('qism', { matn: m }), 120);
        return sahifaJavobi({
          ...sd,
          oqim: { qism, qayta: () => { qism.bekor(); yubor('qayta', {}); }, holat: (izoh) => yubor('holat', { izoh }) },
        }, sk).finally(() => qism.bekor());
      }, { xatoQiymati: (e) => oqimXatosi(e, yol) });
      if ('oqim' in g) return new Response(g.oqim, { headers: OQIM_SARLAVHALARI });
      return javob(g.natija);
    }
    return javob(await sahifaJavobi(sd, sk));
  }

  /*
   * «Suhbatlarim» (0066, nazoratchi 2026-10-14): mijozning suhbatlari roʻyxati va
   * bitta eski suhbatni oʻqish. Faqat oʻz sessiyasiniki; ism va telefon chiqmaydi.
   */
  if (yol === '/suhbatlar' && req.method === 'GET') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    const r = await suhbatlarOqi({ rpc }, token);
    if ('xato' in r) return javob(r, r.xato === 'baza javob bermadi' ? 503 : 401);
    return javob(r);
  }
  // «Ishlarim» (ikkinchi koʻrik K2, 0083): chat yozgan ishlar (GET) va «bajarildi» belgisi (POST) — faqat oʻziniki.
  if (yol === '/ishlarim' && (req.method === 'GET' || req.method === 'POST')) {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    if (req.method === 'GET') {
      const r = await ishlarimOqi({ rpc }, token);
      if ('xato' in r) return javob(r, r.xato === 'baza javob bermadi' ? 503 : 401);
      return javob(r);
    }
    let tana: unknown = null;
    try { tana = await req.json(); } catch { /* boʻsh — 400 */ }
    const r = await ishHolatiniYoz({ rpc }, token, tana);
    return 'xato' in r ? javob({ xato: r.xato }, r.status) : javob(r);
  }
  if (yol === '/suhbat-bolagi' && req.method === 'GET') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    const qidir = new URL(req.url).searchParams;
    const boshi = Number(qidir.get('boshi'));
    const oxiri = Number(qidir.get('oxiri'));
    const r = await suhbatBolagi({ rpc }, token, boshi, oxiri);
    if ('xato' in r) return javob(r, r.xato === 'baza javob bermadi' ? 503 : /sessiya/.test(r.xato) ? 401 : 400);
    return javob(r);
  }

  /*
   * Usta haqidagi fikr — B2 darvozasining dalili.
   *
   * Reja: "begona 3 sotuvchi ... «mantiqli» deydi". Shu paytgacha
   * buni yozib oladigan joy yoʻq edi va gap yoʻqolardi.
   */
  if (yol === '/fikr' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);

    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }

    // `undefined` va `false` farqlanadi: javob bermaslik fikr EMAS.
    const mantiqli = typeof tana.mantiqli === 'boolean' ? tana.mantiqli : null;
    const n = await rpc<{ xato?: string }>('so_fikr_yoz', {
      p_token: token,
      p_mantiqli: mantiqli,
      p_matn: typeof tana.matn === 'string' ? tana.matn : null,
      p_qadam: typeof tana.qadam === 'number' ? tana.qadam : 3,
      p_turkum: typeof tana.turkum === 'number' ? tana.turkum : null,
    });
    if (n === null) return javob({ xato: 'baza javob bermadi' }, 503);
    if (n.xato) return javob(n, 401);
    return javob(n);
  }

  // 👍/👎 — yordamchining erkin javobiga baho (nazoratchi, 2026-10-13). Javob
  // mijozning oʻz suhbatidan topiladi; matnga ishonilmaydi (`shared/baho.ts`).
  if (yol === '/baho' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const n = await javobniBahola(rpc, token, tana);
    return javob(n.tana, n.status);
  }

  // 👍/👎 xulosasi — /olchov paneli (0065). FAQAT sanoq, matn emas: bu uchga anon
  // kalit bilan har kim kira oladi (kalit kengaytmada ochiq).
  if (yol === '/baholar') {
    const b = await rpc<unknown>('so_baho_xulosa', { p_kun: 30 });
    if (b === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    return javob({ olchov_yoq: false, baholar: b });
  }

  // Bosh sahifa hisoblagichi (0076; nazoratchi, 2026-10-28: «hisoblagich qoʻy») — ismsiz:
  // sayt faqat bosqich nomini yuboradi, sessiya kerak emas (`shared/hisob.ts`).
  if (yol === '/hisob' && req.method === 'POST') {
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const n = await hisobniYoz(rpc, tana);
    return javob(n.tana, n.status);
  }

  // Gemini suhbati kunlik chegarasi (0087) — sayt serveri (`/api/ai-suhbat`) har savoldan oldin
  // chaqiradi; `kalit` = IP ning HMAC xeshi. Limit — `AI_SUHBAT_KUNLIK` (odatiy 100).
  if (yol === '/ai-chegara' && req.method === 'POST') {
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const n = await aiChegaraniTekshir(rpc, tana, aiKunlikLimit(Deno.env.get('AI_SUHBAT_KUNLIK')));
    return javob(n.tana, n.status);
  }

  // Hisoblagich sanogʻi kunma-kun — /olchov paneli. Faqat sanoq.
  if (yol === '/hisob-voronka') {
    const n = await voronkaniOl(rpc, new URL(req.url).searchParams.get('kun'));
    return javob(n.tana, n.status);
  }

  // B2 darvozasi holati — nechta odam "mantiqli" dedi.
  if (yol === '/darvoza') {
    const d = await rpc<unknown>('so_darvoza_b2', {});
    if (d === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    return javob({ b2: d });
  }

  /*
   * Sotuv sahifasidagi "Bazamizda bugun" raqamlari.
   *
   * Ilgari ular `qurish.mjs` ichida qoʻlda yozilgan edi va bir
   * kunda 320 000 ga eskirgandi.
   */
  if (yol === '/bazamiz') {
    const b = await rpc<unknown>('so_bazamiz', {});
    if (b === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    return javob({ olchov_yoq: false, bazamiz: b });
  }

  // Bosh sahifa namunasi (nazoratchi, 2026-10-28): bugungi bazadan 3 ta yoʻnalish — 30 mln soʻm
  // bilan, chatdagi kod bilan bir xil; tavsiya jurnaliga yozilmaydi (`shared/bosh-namuna.ts`).
  if (yol === '/bosh-namuna') {
    // `?byudjet=&soha=` — bosh sahifadagi 2 savol javobi (2026-12-06); berilmasa odatiy namuna.
    const n = await boshNamunasi(rpc, hozirgiOy(), namunaSoroviniOqi(new URL(req.url).searchParams));
    return javob(n.tana, n.status);
  }

  // Amaldagi tarif — UI qulfni BOSISHDAN OLDIN koʻrsatishi uchun.
  if (yol === '/tarif') {
    const n = await rejaniOl(req.headers.get('x-sessiya'));
    return javob({
      ...n,
      cheklov_yoqilgan: tarifCheklovi(),
      // Oylik obuna narxi (`tolov.ts`) — UI qulf yonida koʻrsatadi.
      narx_som: OBUNA_NARXI,
      qadamlar: SUHBAT_QADAMLARI.map((q) => q.n).map((qadam) => ({
        qadam,
        // Cheklov oʻchiq boʻlsa hamma qadam ochiq — panel
        // haqiqatni koʻrsatsin, qoidani emas.
        ochiq: !tarifCheklovi() || qadamOchiq(n.reja, qadam),
        rejada_ochiq: qadamOchiq(n.reja, qadam),
      })),
    });
  }

  /*
   * Obuna toʻlovi (0067; nazoratchi 2026-10-14: 149 000 soʻm/oy, faqat Payme/Click).
   * `/tolov/boshla` — sessiya egasiga buyurtma va provayder sahifasi manzili.
   * `/tolov/payme` va `/tolov/click` — provayderlar chaqiradi, sayt (`/api/tolov/*`) orqali:
   * Edge Function JWT bilan yopiq. Payme kaliti va Click imzosi shu yerda tekshiriladi;
   * summa — bazadagi buyurtma bilan. Javob DOIM 200 (ikkala protokol talabi).
   */
  if (yol === '/tolov/boshla' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya') ?? '';
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const r = await tolovniBoshla(rpc, token, tana.provayder, tolovSozlamasi((k) => Deno.env.get(k)));
    return javob(r.tana, r.status);
  }
  if (yol === '/tolov/payme' && req.method === 'POST') {
    const s = tolovSozlamasi((k) => Deno.env.get(k));
    return javob(await paymeIshla(rpc, req.headers.get('x-payme-auth'), await req.text(), { kalit: s.payme.kalit, chek: s.payme.chek }));
  }
  if (yol === '/tolov/click' && req.method === 'POST') {
    const s = tolovSozlamasi((k) => Deno.env.get(k));
    return javob(await clickIshla(rpc, new URLSearchParams(await req.text()), { xizmatId: s.click.xizmatId, maxfiyKalit: s.click.maxfiyKalit }));
  }

  // KPI paneli — reja, 8-boʻlim. Oʻlchanmagan KPI NOL EMAS:
  // har qatorda `qiymat: null` va sabab turadi.
  if (yol === '/kpi') {
    const [xom, sifat] = await Promise.all([
      rpc<KpiXom>('so_kpi_xom', {}),
      rpc<{ coverage_percent: number | null; error_percent: number | null; has_data: boolean }>(
        'so_quality', { p_platform: 'uzum' }),
    ]);
    // AI xarajati soʻmda — dollar kursi (CBU). Faqat oʻgiradigan narsa boʻlsa soʻraladi;
    // olinmasa — dollarda qoladi.
    const kurs = xom?.ai?.kun30?.usd ? await kursniOl(fetch, 'USD', 5_000) : null;
    const ai: AiMuhit = { provayder: llmProvayderi(), somPerUsd: kurs?.somPerYuan ?? null, kursSanasi: kurs?.sana ?? null };
    const qatorlar = kpilar(xom, sifat && sifat.has_data ? sifat : null, new Date(), null, ai);
    return javob({
      olchandi: new Date().toISOString(),
      xulosa: kpiXulosa(qatorlar),
      kpi: qatorlar,
      ai: aiXarajati(xom?.ai, ai),
    });
  }

  // ───────────────────────────────────────────────────────────────
  // KENGAYTMA — «Sotuvchi koʻzoynagi» (nazoratchi, 2026-10-21)
  // ───────────────────────────────────────────────────────────────
  //
  // A — kartochka belgilari (BEPUL): Uzum roʻyxatidagi har tovar tagida
  //     «oyiga ≈ N dona». C — tovar pasporti, D — taqqoslash jadvali: obunada
  //     (`kengaytmaQismiOchiq`; qulf `TARIF_CHEKLOVI` bilan — hozir oʻchiq).
  // Raqamni `shared/tovar-sotuvi.ts` yasaydi (FORMULA.md «Tovar sotuvi»);
  // bazada (`so_tovar_30kun`, 0071) — VPS yozgan oʻlchov. Har javobda `sana` —
  // maʼlumot qaysi kun holatiga.
  if (yol === '/kengaytma/belgilar' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya');
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const ids = idlarniOqi(tana.ids, BELGI_MAX);
    if (ids === null) return javob({ xato: `ids — 1–${BELGI_MAX} ta musbat butun son` }, 400);
    const xom = await rpc<unknown>('so_tovar_30kun', { p_ids: ids });
    if (xom === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    return javob(kartochkaBelgilari(ids, tovar30KunOqi(xom)));
  }

  if (yol === '/kengaytma/pasport' || yol === '/taqqos') {
    const token = req.headers.get('x-sessiya');
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    const pasport = yol === '/kengaytma/pasport';
    const parametr = new URL(req.url).searchParams;
    // Kengaytma pasportni POST bilan soʻraydi — tovar raqami manzilda emas, tanada (jurnallarga
    // tushmasin, PRIVACY.md 0.3.0). Taqqoslash sahifasi esa havola: id lar manzilda (ulashiladi).
    let tanaId: unknown = null;
    if (pasport && req.method === 'POST') {
      try { tanaId = ((await req.json()) as Record<string, unknown>).id; } catch { /* boʻsh */ }
    }
    const ids = idlarniOqi(
      pasport ? (req.method === 'POST' ? (typeof tanaId === 'number' ? [tanaId] : tanaId) : parametr.get('id')) : parametr.get('ids'),
      pasport ? 1 : TAQQOS_MAX,
    );
    if (ids === null) {
      return javob({ xato: pasport ? 'id — musbat butun son' : `ids — 1–${TAQQOS_MAX} ta musbat butun son, vergul bilan` }, 400);
    }
    const [xom, fakt] = await Promise.all([
      rpc<unknown>('so_tovar_30kun', { p_ids: ids }),
      rpc<unknown>('so_fakt_oqi', { p_kalitlar: ['soliq.aylanma_foiz'] }),
    ]);
    if (xom === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    const qatorlar = tovar30KunOqi(xom);
    const sana = qatorlar.map((t) => t.sana).sort().pop() ?? null;
    // Fakt oʻqilmasa soliq hisobga kirmaydi va chegara hisobida «yetishmaydi: soliq» turadi.
    const opts = { soliqFoizi: fakt === null ? null : faktSon(faktlarniOqi(fakt), 'soliq.aylanma_foiz') };
    const boyicha = new Map(qatorlar.map((t) => [t.product_id, t]));
    const ruxsat = await kengaytmaRuxsati(token, pasport ? 'pasport' : 'taqqos');
    if (pasport) {
      const p = tovarPasporti(boyicha.get(ids[0]!) ?? null, ids[0]!, opts);
      // Qulf: belgi (bepul qism) baribir beriladi — kengaytma «nima ochiladi» ni koʻrsatadi.
      if (!ruxsat.ochiq) return javob({ ...ruxsat.javob, sana, belgi: p.belgi }, 402);
      return javob({ sana, pasport: p });
    }
    // Rus sahifasida jadval ruscha (ikkinchi koʻrik, 12-taklif).
    const jadval = taqqosJadvali(ids.map((id) => ({ productId: id, t: boyicha.get(id) ?? null })), { ...opts, til: parametr.get('til') === 'ru' ? 'ru' : 'uz' });
    if (!ruxsat.ochiq) return javob({ ...ruxsat.javob, sana, ustunlar: jadval.ustunlar }, 402);
    return javob({ sana, jadval });
  }

  // B — bozor paneli (obunada; 2-bosqich, 2026-10-26): Uzum turkumining hamma
  // faol tovari — talab, taklif, narx zinapoyasi, raqobat. Panelni
  // `shared/bozor-paneli.ts` yasaydi (har tovar sotuvi — oʻsha `tovar-sotuvi.ts`),
  // qatorlar — `so_bozor_qatorlar` (0074). Turkum raqami tanada, manzilda emas.
  if (yol === '/kengaytma/bozor' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya');
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);
    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const kategoriya = turkumniOqi(tana.kategoriya);
    if (kategoriya === null) return javob({ xato: 'kategoriya — musbat butun son' }, 400);
    const panel = await bozorniOl(kategoriya);
    if (panel === null) return javob({ olchov_yoq: true, sabab: 'baza javob bermadi' }, 503);
    const ruxsat = await kengaytmaRuxsati(token, 'bozor');
    // Qulf: taklif va talab (bepul qism) baribir beriladi — kengaytma «nima ochiladi» ni koʻrsatadi.
    if (!ruxsat.ochiq) {
      return javob({ ...ruxsat.javob, sana: panel.sana, nom: panel.nom, taklif: panel.taklif, talab: panel.talab }, 402);
    }
    return javob({ sana: panel.sana, panel });
  }

  // 4-qadam — bir dona tovarning haqiqiy tannarxi (reja B4).
  //
  // Kirishlar soʻrov tanasida keladi: 1688 narxi rasm-qidiruv
  // provayderidan kelishi kerak (kalit kutilmoqda), stavkalar esa
  // huquqiy hujjatdan. Ikkalasi ham hali yoʻq, shuning uchun
  // hozircha odam kiritadi — formula esa bir joyda va testlangan.
  // ───────────────────────────────────────────────────────────────
  // B4: XITOYDAN TOPISH
  // ───────────────────────────────────────────────────────────────
  //
  // NEGA BU YERDA. Bu uch `apps/backend/src/app.ts` da ham bor, lekin
  // Fastify serveri hech qayerda ishlamaydi — chaqiriladigan yagona
  // joy shu Edge Function.
  //
  // Aynan shu farq 2026-09-02 da monopoliya bayrogʻini bir kunga
  // yoʻqotgan edi, va 2026-09-05 da yana takrorlangani aniqlandi:
  // Chrome kengaytmasi 2-sentabrdan beri "Published - public" turgan,
  // lekin uning "Xitoydan top" tugmasi hech qachon ishlamagan —
  // chaqirayotgan uchi mavjud emas edi.
  //
  // PROVAYDER — Apify aktori (nazoratchi qarori, 2026-09-25;
  // `shared/xitoy.ts`). Qidiruv RASM boʻyicha: kengaytma Uzum
  // sahifasidagi tovar rasmini (`images.uzum.uz/<key>/…`) yuboradi.
  //
  // ASINXRON: qidiruv 30–90 s. `{rasmUrl}` — yurishni boshlaydi va 202
  // `{runId}` qaytaradi; `{runId, rasmUrl}` — tekshiradi: 202 kutilmoqda /
  // 200 natija / 502 xato. Kengaytma har 5 s da tekshirib turadi.
  //
  // Oqim (boshlash): sessiya → tarif darvozasi → kunlik limit (oʻlchov,
  // nol emas) → kesh → BAND QILISH (atomik, 0055) → yurish boshlash
  // (yiqilsa band qaytariladi). Oqim (tekshirish): holat → tugagan boʻlsa
  // natija → kesh yozish; RISK_CONTROL / oʻqilmagan — 502 + band qaytadi.
  if (yol === '/xitoy-qidiruv' && req.method === 'POST') {
    const token = req.headers.get('x-sessiya');
    if (!token) return javob({ xato: 'sessiya tokeni yoʻq' }, 401);

    // Xitoydan topish — 5-qadam (12 qadamli raqamlash).
    const ruxsat = await qadamRuxsati(token, 5);
    if (!ruxsat.ochiq) return javob(ruxsat.javob, 402);

    let tana: Record<string, unknown> = {};
    try { tana = (await req.json()) as Record<string, unknown>; } catch { /* boʻsh */ }
    const productId = Number(tana.productId);
    const rasmUrl = rasmManzili(tana.rasmUrl);
    if (typeof tana.rasmUrl === 'string' && rasmUrl === null) {
      // Manzil provayderga BIZNING kalit bilan ketadi va kesh kaliti
      // boʻladi — faqat http(s), 2048 belgigacha.
      return javob({ xato: 'rasmUrl http(s):// bilan boshlanishi va 2048 belgidan oshmasligi kerak' }, 400);
    }
    const runId = typeof tana.runId === 'string' && /^[A-Za-z0-9]{8,64}$/.test(tana.runId) ? tana.runId : null;
    if (typeof tana.runId === 'string' && runId === null) return javob({ xato: 'runId notoʻgʻri' }, 400);
    if (runId === null && !Number.isInteger(productId) && !rasmUrl) {
      return javob({ xato: 'productId yoki rasmUrl kerak' }, 400);
    }

    const n = await rejaniOl(token);
    // Sanoq — OʻLCHOV. Kelmasa (baza yoʻq, sessiya notoʻgʻri) bu "nol
    // ishlatilgan" EMAS — toʻxtaymiz. Ilgari `?? 0` edi: notoʻgʻri token
    // bilan ham pullik provayder chaqirilardi (tekshiruv, 2026-09-25).
    const limitH = xitoyLimitHolati(await rpc<XitoyLimitJavobi>('so_xitoy_limit', { p_token: token }), n.reja);
    if (!limitH.ok) return javob({ xato: limitH.xato }, limitH.kod);
    const provayderKaliti = Deno.env.get('XITOY_API_KEY');

    // ---- TEKSHIRISH: boshlangan yurish tugadimi.
    if (runId !== null) {
      if (!provayderKaliti) return javob({ xato: 'provayder kaliti yoʻq' }, 503);
      const t = await xitoyQidiruvniTekshir({ kalit: provayderKaliti, fetch }, runId, rasmUrl ? [{ url: rasmUrl }] : []);
      if (t.holat === 'kutilmoqda') {
        return javob({ kutilmoqda: true, runId, runHolati: t.runHolati, limit: limitH.natija }, 202);
      }
      if (t.holat === 'xato') {
        // Yurish YAKUNIY yiqilgan boʻlsa band qaytariladi (Apify ham
        // pul olmaydi). Tarmoq/API xatosi — qayta tekshirish mumkin,
        // band qoladi.
        const yakuniy = t.runHolati !== null;
        if (yakuniy) await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
        return javob({
          natijalar: [], manba: null, keshdan: false, limit: limitH.natija,
          xato: `provayder: ${t.xato}`, qaytaUrinish: !yakuniy,
        }, 502);
      }
      const rasm = t.rasmlar.find((r) => rasmUrl !== null && r.rasmUrl === rasmUrl) ?? t.rasmlar[0];
      if (rasm === undefined || rasm.xato !== null) {
        // RISK_CONTROL, oʻqilmagan kartalar yoki natijasiz yurish —
        // qidiruv BOʻLMADI: band qaytadi, kesh yozilmaydi.
        await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
        return javob({
          natijalar: [], manba: null, keshdan: false, limit: limitH.natija,
          xato: `provayder: ${rasm?.xato ?? 'yurish natijasiz tugadi'}`, qaytaUrinish: false,
        }, 502);
      }
      // Qidiruv BOʻLDI: kesh. Boʻsh natija ham keshlanadi — u javob.
      await rpc('so_xitoy_kesh_yoz', {
        p_rasm_hash: rasmUrl ?? rasm.rasmUrl, p_natijalar: rasm.natijalar, p_manba: '1688',
      });
      const tashxis = tashxisMatni(rasm.tashxis);
      return javob({
        natijalar: rasm.natijalar,
        manba: '1688',
        keshdan: false,
        jami: rasm.jami,
        tashlandi: rasm.tashlandi,
        tashxis,
        limit: limitH.natija,
        // Kengaytma yuanni soʻmga oʻgirishi uchun (0.1.3). Olinmasa null — yuan qoladi.
        kurs: rasm.natijalar.length ? await kursniOl(fetch) : null,
        ...(rasm.natijalar.length === 0 ? { izoh: `1688 bu rasmga oʻxshash tovar bermadi${tashxis ? ` (${tashxis})` : ''}.` } : {}),
        ...(rasm.tashlandi > 0 ? { izoh_tashlandi: `${rasm.tashlandi} ta karta oʻqilmadi va koʻrsatilmadi.` } : {}),
      });
    }

    // ---- BOSHLASH
    const limitNatija = limitH.natija;
    if (!limitNatija.ruxsat) {
      return javob({
        xato: limitNatija.sabab === 'umumiy' ? 'umumiy kunlik limit tugadi' : 'kunlik limit tugadi',
        ...limitNatija,
        reja: n.reja,
      }, 429);
    }

    // Keshdan izlash. Rasm berilmasa tovar id si kalit boʻladi.
    const rasmHash = rasmUrl ?? `uzum:${productId}`;
    const kesh = await rpc<{ topildi: boolean; natijalar?: XitoyTovar[]; manba?: string }>(
      'so_xitoy_kesh_ol', { p_rasm_hash: rasmHash },
    );
    if (kesh?.topildi && kesh.natijalar) {
      return javob({
        natijalar: kesh.natijalar,
        manba: kesh.manba,
        keshdan: true,
        limit: limitNatija,
        kurs: kesh.natijalar.length ? await kursniOl(fetch) : null,
        // Keshdagi boʻsh roʻyxat ham JAVOB — sababi bilan.
        ...(kesh.natijalar.length === 0 ? { izoh: '1688 bu rasmga oʻxshash tovar bermadi (72 soatlik keshdan).' } : {}),
      });
    }

    // `izoh` ATAYLAB qaytariladi: boʻsh roʻyxatni "Xitoyda oʻxshashi
    // yoʻq" deb oʻqish mumkin edi, holbuki hech kim qidirmagan.
    if (!provayderKaliti) {
      return javob({
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        izoh: 'Qidiruv provayderi hali ulanmagan — kalit kutilmoqda.',
      });
    }
    if (!rasmUrl) {
      return javob({
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        izoh: 'Tovar rasmi kelmadi — qidiruv rasm boʻyicha ishlaydi. Sahifani yangilab qayta urinib koʻring.',
      });
    }

    // BAND QILISH — yurishdan OLDIN, bazada atomik (0055). Poyga: bir
    // vaqtda kelgan soʻrovlardan faqat limit ichidagisi oʻtadi.
    const band = xitoyLimitHolati(await rpc<XitoyLimitJavobi>('so_xitoy_limit', {
      p_token: token, p_oshir: true, p_limit: limitNatija.limit, p_umumiy_limit: XITOY_LIMIT.jamiKunlik,
    }), n.reja);
    if (!band.ok) return javob({ xato: band.xato }, band.kod);
    if (!band.ruxsat) {
      return javob({
        xato: band.natija.umumiy !== null && band.natija.umumiy.ishlatilgan >= band.natija.umumiy.limit
          ? 'umumiy kunlik limit tugadi' : 'kunlik limit tugadi',
        ...band.natija,
        reja: n.reja,
      }, 429);
    }

    // Rasm avval BIZ tomonda yuklanadi va base64 bilan ketadi (Uzum CDN
    // WebP beradi; 1688 URL dan oʻzi olganda 0 natija — 2026-09-25).
    const b = await xitoyQidiruvniBoshla({ kalit: provayderKaliti, fetch }, { rasmlar: [rasmUrl], yukla: rasmYuklovchi(fetch) });
    if (b.runId === null) {
      await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
      return javob({
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        xato: `provayder: ${b.xato}`, qaytaUrinish: false,
      }, 502);
    }
    const yuborilgan = b.rasmlar[0];
    return javob({
      kutilmoqda: true, runId: b.runId, rasmUrl, limit: band.natija,
      usul: yuborilgan?.usul ?? 'url', rasmTuri: yuborilgan?.tur ?? null, rasmBayt: yuborilgan?.bayt ?? null,
      ogirildi: yuborilgan?.ogirildi ?? false,
      izoh: '1688 da qidirilmoqda — odatda 1–2 daqiqa. Natija tayyor boʻlgach shu yerda koʻrinadi.',
    }, 202);
  }

  if (yol === '/tannarx' && req.method === 'POST') {
    let tana: Partial<TannarxKirishi> = {};
    try { tana = (await req.json()) as Partial<TannarxKirishi>; } catch { /* boʻsh */ }
    const natija = tannarxHisobi({
      sotuvNarxiSom: raqam(tana.sotuvNarxiSom),
      xitoyNarxiYuan: raqam(tana.xitoyNarxiYuan),
      kursSomPerYuan: raqam(tana.kursSomPerYuan),
      weightG: raqam(tana.weightG),
      volumeMl: raqam(tana.volumeMl),
      kargo: {
        somPerKg: raqam(tana.kargo?.somPerKg),
        somPerM3: raqam(tana.kargo?.somPerM3),
      },
      boj: {
        bojFoizi: raqam(tana.boj?.bojFoizi),
        qqsFoizi: raqam(tana.boj?.qqsFoizi),
      },
      komissiyaFoizi: raqam(tana.komissiyaFoizi),
      /*
       * Aylanma soʻrov tanasida keladi, `weightG`/`volumeMl` bilan
       * bir xil yoʻldan: uni chaqiruvchi `aylanmaKun()` yordamchisi
       * bilan oʻlchangan qoldiq va sotuvdan hisoblaydi. Formula
       * bitta joyda (`@selleros/shared`) — web, bot va kengaytma
       * uch xil aylanma chiqarmasligi kerak.
       */
      aylanmaKun: raqam(tana.aylanmaKun),
      imtiyozliSaqlash: tana.imtiyozliSaqlash === true,
    });
    /*
     * 3-tuzoq (demping) SHU YERDA baholanadi.
     *
     * Filtr yozilgan va sinalgan edi, lekin ishlab chiqarish kodi
     * uni HECH QACHON chaqirmasdi — B1 tekshiruvi ochgan naqshning
     * aynan oʻzi. Sababi tushunarli: dempingni bilish uchun toʻliq
     * tannarx kerak, u esa faqat shu uchda hisoblanadi.
     */
    const d = demping(natija.tannarx);
    return javob({
      olchov_yoq: natija.sofFoydaSom === null,
      ...natija,
      // Baholanmagani ham koʻrsatiladi: jim qolish "demping yoʻq"
      // degan daʼvo boʻlardi (QOIDALAR.md, 4-qoida).
      demping: d === null
        ? { bayroq: null, baholanmadi: null }
        : d.kind === 'baholanmadi'
          ? { bayroq: null, baholanmadi: d.missing }
          : { bayroq: d, baholanmadi: null },
    });
  }

  return javob({ xato: 'topilmadi', yol }, 404);
}

/**
 * Soʻrov tanasidan son. Boʻsh, matn yoki `NaN` — `null`.
 *
 * `Number("")` NOLGA teng, shuning uchun boʻshliqni oddiy
 * `Number()` bilan oʻgirish taqiqlanadi: nol "tekin" degan javob
 * boʻlardi va u foydani oshirib koʻrsatardi.
 */
function raqam(q: unknown): number | null {
  if (typeof q === 'number') return Number.isFinite(q) ? q : null;
  if (typeof q !== 'string' || q.trim() === '') return null;
  const n = Number(q);
  return Number.isFinite(n) ? n : null;
}

/**
 * Tarif cheklovi yoqilganmi. Standart holat — OʻCHIQ.
 *
 * Reja (B3) buni ataylab shunday qoʻygan: "pilot sinovi uchun flag
 * bilan almashtiriladigan". Yoqilishi uchun aniq `TARIF_CHEKLOVI=1`
 * kerak — tasodifan yoqilib qolmaydi.
 */
function tarifCheklovi(): boolean {
  return Deno.env.get('TARIF_CHEKLOVI') === '1';
}

/** Payme/Click sozlanganmi — `/health` uchun (kalitlarning oʻzi chiqmaydi). */
function tolovHolati(): { jonli: boolean; payme: boolean; click: boolean } {
  const s = tolovSozlamasi((k) => Deno.env.get(k));
  return {
    jonli: s.jonli,
    payme: s.payme.merchantId !== null && s.payme.kalit !== null,
    click: s.click.xizmatId !== null && s.click.merchantId !== null && s.click.maxfiyKalit !== null,
  };
}

/** Sessiya tokenidan amaldagi rejani chiqaradi. */
async function rejaniOl(token: string | null): Promise<RejaNatijasi> {
  if (!token) return reja(null, new Date());
  const j = await rpc<{ xato?: string; obuna: ObunaXom | null }>('so_obuna', { p_token: token });
  if (j === null || j.xato) return reja(null, new Date());
  return reja(j.obuna, new Date());
}

/** Qadam shu sessiyaga ochiqmi. Cheklov oʻchiq boʻlsa — doim ochiq. */
async function qadamRuxsati(token: string | null, qadam: number): Promise<
  { ochiq: true } | { ochiq: false; javob: Record<string, unknown> }
> {
  if (!tarifCheklovi()) return { ochiq: true };
  const n = await rejaniOl(token);
  if (qadamOchiq(n.reja, qadam)) return { ochiq: true };
  return {
    ochiq: false,
    javob: {
      cheklov: 'tarif',
      qadam,
      reja: n.reja,
      reja_sababi: n.sabab,
      ochadigan_rejalar: kerakliRejalar(qadam),
      hozir_ochiq_qadam: REJA_QADAMI[n.reja],
      izoh: `Bu qadam obuna bilan ochiladi. 1–${REJA_QADAMI.bepul}-qadamlar bepul.`,
    },
  };
}

/** Kengaytma qismi shu sessiyaga ochiqmi. Cheklov oʻchiq boʻlsa — doim ochiq. */
async function kengaytmaRuxsati(token: string | null, qism: KengaytmaQismi): Promise<
  { ochiq: true } | { ochiq: false; javob: Record<string, unknown> }
> {
  if (!tarifCheklovi()) return { ochiq: true };
  const n = await rejaniOl(token);
  if (kengaytmaQismiOchiq(n.reja, qism)) return { ochiq: true };
  return {
    ochiq: false,
    javob: {
      cheklov: 'tarif',
      qism,
      reja: n.reja,
      reja_sababi: n.sabab,
      narx_som: OBUNA_NARXI,
      izoh: 'Bozor paneli, tovar pasporti va taqqoslash jadvali obuna bilan ochiladi. Kartochkadagi sotuv belgilari bepul.',
    },
  };
}

/**
 * Bozor paneli keshi, ikki qavat:
 * 1) bazada (`selleros.bozor_kesh`, 0075) — shu kun maʼlumotidan hisoblangan panel,
 *    hamma Edge nusxasi uchun bitta. Xotiradagi kesh yetmadi: jonli, 2026-10-27 —
 *    eng katta turkum 4,1 s, takroriy soʻrov ham 4 s (boshqa nusxaga tushdi);
 * 2) nusxa xotirasida, 30 daqiqa — bazaga ham bormaslik uchun.
 * Kesh RPC si ishlamasa (masalan, migratsiya hali yoʻq) — panel oddiygina qayta hisoblanadi.
 */
const bozorKeshi = new Map<number, { panel: BozorPaneli; vaqt: number }>();
const BOZOR_KESH_MS = 30 * 60_000;

function bozorniXotiragaQoy(kategoriya: number, panel: BozorPaneli): void {
  if (bozorKeshi.size >= 200) bozorKeshi.clear();
  bozorKeshi.set(kategoriya, { panel, vaqt: Date.now() });
}

async function bozorniOl(kategoriya: number): Promise<BozorPaneli | null> {
  const k = bozorKeshi.get(kategoriya);
  if (k && Date.now() - k.vaqt < BOZOR_KESH_MS) return k.panel;
  const kesh = await rpc<{ sana?: string | null; panel?: BozorPaneli | null }>(
    'so_bozor_kesh_oqi', { p_kategoriya: kategoriya, p_versiya: BOZOR_KESH_VERSIYASI });
  if (kesh?.panel) {
    bozorniXotiragaQoy(kategoriya, kesh.panel);
    return kesh.panel;
  }
  const xom = await rpc<unknown>('so_bozor_qatorlar', { p_kategoriya: kategoriya, p_yangi_kun: YANGI.kun, p_max: BOZOR_MAX_QATOR });
  const kirish = xom === null ? null : bozorKirishiniOqi(xom);
  if (kirish === null) return null;
  const panel = bozorPaneli(kirish);
  // Faqat joriy kun maʼlumotidan yasalgan panel yoziladi: tun yangilanishi orasida
  // kechagi qatorlar bilan hisoblangan panel bugungi kalit ostida qolib ketmasin.
  // Yozish javobdan keyin (`fonda`) — odam uni kutmaydi.
  if (kesh?.sana && panel.sana === kesh.sana) {
    fonda(rpc('so_bozor_kesh_yoz', { p_kategoriya: kategoriya, p_sana: kesh.sana, p_versiya: BOZOR_KESH_VERSIYASI, p_panel: panel }));
  }
  bozorniXotiragaQoy(kategoriya, panel);
  return panel;
}

/**
 * Toshkent vaqti boʻyicha oy raqami (1–12).
 *
 * Edge Function UTC da ishlaydi. Mavsum balli oyga bogʻliq, yaʼni
 * yil oxirida server bir oy adashardi — foydalanuvchi esa
 * Oʻzbekistonda.
 */
function hozirgiOy(): number {
  return Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      month: 'numeric',
    }).format(new Date()),
  );
}

/**
 * Tavsiyani jurnalga yozadi.
 *
 * Sessiya tokeni boʻlmasa — yozilmaydi va bu XATO EMAS: odam
 * hali sahifaga birinchi marta kirgan boʻlishi mumkin.
 * `'sessiyasiz'` deb qaytariladi, chunki "yozildi" deb koʻrsatish
 * yolgʻon boʻlardi.
 */
async function tavsiyaniYoz(
  req: Request,
  qadam: number,
  royxat: unknown[],
): Promise<string> {
  const token = req.headers.get('x-sessiya');
  if (!token) return 'sessiyasiz';
  if (!royxat.length) return 'boʻsh';

  const n = await rpc<{ yozildi?: number; xato?: string }>('so_tavsiya_yoz', {
    p_token: token,
    p_step: qadam,
    p_tavsiyalar: royxat,
  });
  if (n === null) return 'yozilmadi';
  if (n.xato) return n.xato;
  return `${n.yozildi} qator`;
}
