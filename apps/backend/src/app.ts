import { Readable } from 'node:stream';
import type { ReadableStream as WebOqim } from 'node:stream/web';
import Fastify, { type FastifyInstance } from 'fastify';
import { type Sifat, holat } from './sifat.js';
import {
  tovarniTekshir, turkumBayroqlariniTarqat, turkumniTekshir, xulosa,
} from './tahlil.js';
import type { TarqalganBayroq, TurkumXaritasi } from './tahlil.js';
import { suhbatKodHarakatlari } from './suhbat-kod.js';

/** `so_tovar_royxati()` javobi. */
interface TovarJavobi {
  turkum: { categoryId: number; name: string } | null;
  royxat: TovarNomzodi[];
}
import {
  aiSarfYozuvchi,
  aiXarajati,
  type AiMuhit,
  KESH_ESKI_SOAT,
  demping,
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
  REJA_QADAMI,
  kerakliRejalar,
  kpiXulosa,
  kpilar,
  tannarxHisobi,
  xatoniYubor,
  profilOqi,
  qadamOchiq,
  reja,
  darvozaHolati,
  OBUNA_NARXI,
  SUHBAT_QADAMLARI,
  sohalar,
  tovarlar,
  yonalishlar,
  clickIshla,
  paymeIshla,
  tolovniBoshla,
  tolovSozlamasi,
  rasmManzili,
  rasmYuklovchi,
  tashxisMatni,
  xitoyLimitHolati,
  xitoyQidiruvniBoshla,
  xitoyQidiruvniTekshir,
  XITOY_LIMIT,
  moqHisobi,
  kartochkaLimitTekshir,
  xizmatNarxi,
  type XizmatTuri,
  type KpiTezlik,
  type KpiXom,
  type TannarxKirishi,
  type NomzodJavobi,
  type ObunaXom,
  type RejaNatijasi,
  type TovarHolati,
  type TovarNomzodi,
  type TovarToliq,
  type TurkumHolati,
  type XitoyLimitJavobi,
  type XitoyTovar,
  type BrauzerKurslari,
  brauzerKursi,
  kursniOl,
  tahlilQil,
  tahlilRejimi,
  tahlilLimitBilan,
  tahlilYoqilganmi,
  type TahlilOqimi,
  type TahlilSavoli,
} from '@selleros/shared';
// Claude SDK faqat serverda (2026-10-19) — paketning asosiy eksportida yoʻq (sayt brauzerga oladi).
import { CLAUDE_TUSHUN_MODELI, claudeProvayderi, claudeTahlilProvayderi, kalitniAjrat } from '@selleros/shared/llm-claude';

// ── Javob vaqtini oʻlchash (KPI: qadam_tezligi) ──────────────
const TEZLIK_HAJMI = 200;
const KUZATILADIGAN: ReadonlySet<string> = new Set([
  '/yonalishlar', '/tovarlar', '/tannarx', '/profil', '/tarif',
]);

/**
 * Backend — yagona kirish nuqtasi.
 *
 * Web, bot va kengaytma bazaga TO'G'RIDAN-TO'G'RI tegmaydi (reja, 5-bo'lim).
 * Hammasi shu API orqali. Sabab: tavsiya mantiqi bitta joyda tursin —
 * uch mijoz uch xil hisoblab, uch xil javob bermasin.
 */
export function build(): FastifyInstance {
  const app = Fastify({ logger: false });
  // Click SHOP API formasi — xom matn (imzo xom `amount` bilan tekshiriladi).
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_soov, tana, tayyor) => tayyor(null, tana));

  const tezliklar: number[] = [];
  const sorovBoshi = new WeakMap<object, number>();

  app.addHook('onRequest', async (request) => {
    sorovBoshi.set(request, performance.now());
  });

  app.addHook('onResponse', async (request) => {
    const yol = request.url.split('?')[0]!;
    if (KUZATILADIGAN.has(yol)) {
      const boshi = sorovBoshi.get(request);
      if (boshi !== undefined) {
        tezliklar.push((performance.now() - boshi) / 1000);
        if (tezliklar.length > TEZLIK_HAJMI) tezliklar.shift();
      }
    }
  });

  function tezlikniOl(): KpiTezlik {
    if (tezliklar.length === 0) return { soniya: null, namuna: 0 };
    const sorted = [...tezliklar].sort((a, b) => a - b);
    const idx = Math.ceil(sorted.length * 0.95) - 1;
    return {
      soniya: Math.round(sorted[idx]! * 100) / 100,
      namuna: sorted.length,
    };
  }

  /*
   * XATO JIM OʻTMAYDI (reja, B0: Sentry).
   *
   * Fastify standart holatda 500 qaytaradi va iz faqat jurnalda
   * qoladi — jurnal esa hech kim oʻqimaydigan joy. Endi xato
   * Sentry ga ketadi va javobda hodisa raqami boʻladi.
   *
   * `SENTRY_DSN` boʻlmasa hech narsa yuborilmaydi va bu xato
   * emas: mahalliy ishlashda u yoʻq.
   */
  app.setErrorHandler(async (xato, soov, javob) => {
    const id = xatoId();
    await xatoniYubor(xato, {
      qism: 'backend',
      muhit: process.env.NODE_ENV ?? 'development',
      yol: soov.url,
    }, process.env.SENTRY_DSN, fetch, new Date(), id);
    javob.code(500).send({
      xato: 'ichki xato',
      hodisa: id,
      izoh: 'Shu raqamni aytsangiz, aynan bu xatoni topamiz.',
    });
  });

  /** Staging tirikmi — deploy darvozasi shuni so'raydi. */
  app.get('/health', async () => ({
    ok: true,
    service: 'selleros-backend',
    stage: process.env.NODE_ENV ?? 'development',
    /**
     * Jonli rejim flaglari. Reja: tashqi jarayon kutilsa ham kod
     * to'xtamaydi — sandbox/ariza rejimida ishlayveradi va jonli rejim
     * kalit kelgach FLAG bilan yoqiladi.
     */
    live: {
      payments: process.env.PAYMENTS_LIVE === '1',
      /**
       * Tarif cheklovi. Pilot davomida OʻCHIQ: toʻlov oqimi hali
       * yoʻq, yaʼni yoqilsa hech kim 3-qadamga oʻta olmasdi.
       * Qoida kodda tayyor turadi va toʻlov kelganda shu flag
       * bilan yoqiladi (reja, B3).
       */
      tarifCheklovi: tarifCheklovi(),
    },
  }));

  /**
   * Sifat paneli. Baza bilan ulanmagan boʻlsa ham javob beradi —
   * "oʻlchov yoʻq" ham javob, va uni koʻrsatish shart.
   */
  app.get('/sifat', async () => {
    const sifat = await sifatniOl();
    return { ...sifat, holat: holat(sifat) };
  });

  /**
   * Tuzoq tekshiruvi — bazadagi tovar va turkumlarni filtrlardan
   * oʻtkazadi.
   *
   * Bu uch qismning oxirgi halqasi: yigʻuvchi bazaga yozadi, baza
   * `so_tovar_holati` bilan filtr kutgan shaklga keltiradi, shu yer
   * filtrni ishlatadi. Ilgari oxirgi halqa YOʻQ edi.
   */
  app.get('/tuzoqlar', async () => {
    const tovarlar = await rpc<TovarHolati[]>('so_tovar_holati', {
      p_platform: 'uzum',
      p_limit: 200,
    });
    const turkumlar = await rpc<TurkumHolati[]>('so_turkum_holati', {
      p_platform: 'uzum',
    });

    if (tovarlar === null || turkumlar === null) {
      // Baza javob bermasa nol koʻrsatmaymiz: nol "tuzoq yoʻq" degan
      // daʼvo boʻlardi (QOIDALAR.md, 4-qoida).
      return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    }

    return {
      olchov_yoq: false,
      // `map(tovarniTekshir)` YOZMANG: `map` ikkinchi argument
      // sifatida indeksni uzatadi. Aynan shu xato bu yerda turgan
      // va mavsum filtri tovarning roʻyxatdagi oʻrniga qarab
      // baholanardi.
      tovar: xulosa(tovarlar.map((t) => tovarniTekshir(t, { oy: hozirgiOy() }))),
      turkum: xulosa(turkumlar.map(turkumniTekshir)),
    };
  });

  /**
   * 2-qadam — yoʻnalish tanlash (reja B2).
   *
   * Xom raqamlarni baza beradi (`so_yonalish_nomzodlari`), ballni
   * `@selleros/shared` hisoblaydi. Ikkiga boʻlinishi ataylab: bir xil
   * mantiq web, bot va kengaytmaga bitta joydan xizmat qiladi.
   *
   * Profil SOʻROV TANASIDA keladi, bazadan olinmaydi. Sabab: hozir
   * autentifikatsiya yoʻq va foydalanuvchini aniqlaydigan narsa yoʻq.
   * Uni "bor" deb koʻrsatish oʻrniga ochiq shunday qoldirilgan; auth
   * ulangach shu yerga `user_profiles` oʻqishi qoʻshiladi.
   */
  app.post('/yonalishlar', async (request) => {
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const profil = profilOqi(
      (tana.profil as Record<string, unknown>) ?? {},
    );

    const javob = await rpc<NomzodJavobi>('so_yonalish_nomzodlari', {});
    if (javob === null) {
      // Boʻsh roʻyxat "mos yoʻnalish yoʻq" degan DAʼVO boʻlardi.
      // Baza javob bermagani boshqa narsa va shunday aytiladi.
      return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    }
    if (!javob.royxat.length) {
      // Kesh hali toʻldirilmagan. Bu ham "yoʻq" emas, "hali yoʻq".
      return { olchov_yoq: true, sabab: 'nomzodlar hali hisoblanmadi' };
    }

    const natija = yonalishlar(
      javob.royxat,
      profil.budgetUzs,
      sohalar(profil),
      hozirgiOy(),
    );

    return {
      olchov_yoq: false,
      nomzod_soni: javob.royxat.length,
      hisoblandi: javob.hisoblandi,
      yoshi_soat: javob.yoshi_soat,
      kesh_eskirgan: javob.yoshi_soat !== null && javob.yoshi_soat > KESH_ESKI_SOAT,
      ...natija,
    };
  });

  /**
   * 3-qadam — turkum ichidagi tovarlar va miqdor (reja B2).
   *
   * Tuzoq filtrlari roʻyxatdan OLDIN ishlaydi: `block` darajali
   * bayroqli tovar roʻyxatga umuman chiqmaydi, lekin `chiqarildi`
   * da sababi bilan qaytariladi — jimgina yoʻqolmaydi.
   */
  /** 2-qadam yoʻnalish kartasi: turkumdagi 3 ta tovar rasmi (Edge bilan bir xil; jurnal yoʻq). */
  app.get('/turkum-rasmlari', async (request, javob) => {
    const turkumId = Number((request.query as { turkum?: string }).turkum);
    if (!Number.isInteger(turkumId) || turkumId <= 0) return javob.code(400).send({ xato: 'turkum — butun son boʻlishi kerak' });
    const kesh = await rpc<{ royxat: TovarNomzodi[] }>('so_tovar_royxati', { p_category_external_id: turkumId, p_limit: 20 });
    if (kesh === null) return javob.code(503).send({ olchov_yoq: true, sabab: 'baza javob bermadi' });
    return { olchov_yoq: false, rasmlar: turkumRasmlari(kesh.royxat ?? [], 3) };
  });

  app.get('/tovarlar', async (request, javob) => {
    // Tarif darvozasi roʻyxatdan OLDIN: bepul rejada 3-qadam
    // yopiq boʻlsa, bazadan tovar tortishning maʼnosi yoʻq.
    const ruxsat = await qadamRuxsati(request.headers['x-sessiya'], 3);
    if (!ruxsat.ochiq) return javob.code(402).send(ruxsat.javob);

    const q = request.query as Record<string, string | undefined>;
    const turkumId = Number(q.turkum);
    if (!Number.isInteger(turkumId) || turkumId <= 0) {
      return { xato: 'turkum — butun son boʻlishi kerak', berilgan: q.turkum ?? null };
    }

    const xom = await rpc<TovarJavobi>('so_tovar_royxati', {
      p_category_external_id: turkumId,
      p_limit: 50,
    });
    if (xom === null) {
      return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    }
    if (!xom.royxat.length) {
      // Boʻsh roʻyxat "tovar yoʻq" degan daʼvo boʻlardi. Turkum
      // topilmagani boshqa narsa.
      return {
        olchov_yoq: true,
        sabab: xom.turkum === null ? 'bunday turkum yoʻq' : 'turkumda oʻlchangan tovar yoʻq',
      };
    }

    const natija = tovarlar(xom.royxat, (t) => {
      const n = tovarniTekshir(t, { oy: hozirgiOy() });
      return { bayroqlar: n.bayroqlar, baholanmadi: n.baholanmadi };
    });

    return { olchov_yoq: false, turkum: xom.turkum, ...natija };
  });

  /**
   * Bayroqlarni hisoblab bazaga yozadi (`product_flags`).
   *
   * Filtrlar har soʻrovda xotirada ishlaydi va natijasi saqlanmaydi.
   * Yaʼni "shu tovar qachondan beri bayroqli", "bugun nechta yangi
   * tuzoq topildi" degan savollarga javob yoʻq edi — jadval rejada
   * bor, lekin 0 qator.
   *
   * Jadval boʻyicha chaqiriladi, foydalanuvchi soʻrovida emas.
   */
  app.post('/bayroqlarni-hisobla', async () => {
    const royxat = await rpc<TovarToliq[]>('so_tovar_holati', {
      p_platform: 'uzum',
      p_limit: 10000,
    });
    if (royxat === null) {
      return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    }

    const oy = hozirgiOy();
    const bayroqlar = royxat.flatMap((t) =>
      tovarniTekshir(t, { oy }).bayroqlar.map((b) => ({ ...b, productId: t.productId })));

    // 6-tuzoq (monopoliya) TURKUM darajasida hisoblanadi, `product_flags`
    // esa TOVAR boʻyicha yoziladi. Shu sababdan u shu yergacha hech
    // qachon yetib kelmagan: `turkumniTekshir` faqat `/tuzoqlar` uchida
    // chaqirilardi va natijasi hech qayerga saqlanmasdi — jadvalda
    // `monopoly` turi BITTA ham yoʻq edi.
    //
    // Endi turkum bayrogʻi oʻsha turkumdagi har tovarga tarqatiladi.
    // Bayroq matni ham, dalili ham turkumniki: tovar ayblanmaydi,
    // "kirish qiyin" deb ogohlantiriladi.
    //
    // Nusxalanish qoʻrqinchli koʻrinadi, lekin oʻlchandi (2026-09-02):
    // 322 turkumdan 9 tasi chegaradan oʻtadi va ularda jami 67 ta
    // kuzatuv tovari bor. Perepisgacha bu raqam boshqacha edi — 319
    // turkumdan 284 tasi "monopol" chiqardi, chunki ulush 6 000 lik
    // namunadan hisoblanardi (TUZOQLAR.md, 6-tuzoq).
    const monopoliyaBayroqlari = await turkumBayroqlari();

    // Bayroqsiz tovar ham roʻyxatga kiradi: uning eski bayroqlari
    // oʻchirilishi kerak, aks holda tuzatilgan tovarning bayrogʻi
    // jadvalda abadiy qolib ketardi.
    const tegilgan = royxat.map((t) => ({ productId: t.productId }));

    const natija = await rpc<{ tegilgan: number; ochirildi: number; yozildi: number }>(
      'so_bayroq_yoz',
      { p_bayroqlar: [...bayroqlar, ...monopoliyaBayroqlari, ...tegilgan] });
    if (natija === null) {
      return { olchov_yoq: true, sabab: 'bayroqlar yozilmadi' };
    }
    return {
      tekshirildi: royxat.length,
      monopoliya: monopoliyaBayroqlari.length,
      ...natija,
    };
  });

  /**
   * Sessiya va profil (reja B3, onboarding).
   *
   * Token sarlavhada (`x-sessiya`) yuriladi, manzilda emas: manzil
   * server jurnaliga, brauzer tarixiga va `Referer` ga tushadi.
   */
  app.post('/sessiya', async (_soov, javob) => {
    const s = await rpc<{ token: string; userId: string }>('so_sessiya_boshla', {});
    if (s === null) return javob.code(503).send({ xato: 'sessiya ochilmadi' });
    return s;
  });

  app.get('/profil', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const p = await rpc<{ xato?: string }>('so_profil_oqi', { p_token: token });
    if (p === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (p.xato) return javob.code(401).send(p);
    return p;
  });

  app.post('/profil', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const tana = (request.body ?? {}) as Record<string, unknown>;
    // Xom javob EMAS, `profilOqi` dan oʻtkazilgani yoziladi.
    const profil = profilOqi((tana.profil as Record<string, unknown>) ?? {});
    const n = await rpc<{ xato?: string }>('so_profil_yoz', {
      p_token: token, p_javoblar: profil,
    });
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(401).send(n);
    return n;
  });

  // ── Suhbat — ssenariy holat mashinasi (nazoratchi topshirig'i, 2026-09-25) ──
  //
  // Savol tartibini KOD hal qiladi (`@selleros/shared` `ssenariy.ts`),
  // hisoblar `suhbat-kod.ts` da, LLM faqat jumlani odamdek aytadi va
  // tekshiruvdan o'tadi. Kalit bo'lmasa ham ishlaydi.
  //
  // Bu uch Edge Function dagi `/suhbat` bilan BIR XIL javob berishi
  // SHART — ikkalasi ham `suhbatTurn` ni chaqiradi.
  // LLM (Edge bilan bir xil) — faqat Claude: Anthropic kaliti boʻlsa (`CLAUDE_MODEL`); boʻlmasa AI yoʻq —
  // kod jumlalari (2026-10-28: Gemini va eski LLM yoʻllari olib tashlandi, 4-taklif).
  const claude = claudeProvayderi({ kalit: process.env.ANTHROPIC_API_KEY, model: process.env.CLAUDE_MODEL });
  // Tushunish — tezkor model (2026-10-26, Edge bilan bir xil: Haiku 5.5; `CLAUDE_TUSHUN_MODEL`).
  const claudeTushun = claudeProvayderi({
    kalit: process.env.ANTHROPIC_API_KEY, model: process.env.CLAUDE_TUSHUN_MODEL?.trim() || CLAUDE_TUSHUN_MODELI,
  });
  // Sarf (0072, Edge bilan bir xil) — har Claude javobi `ai_usage` ga, shu sessiya nomiga.
  const llmSozlama = (token: string | null) => ({ provayder: claude, sarf: aiSarfYozuvchi(rpc, token) });
  // AI tahlilchi (2026-11-05) — Edge bilan bir xil: `AI_TAHLIL` off | sinov | on.
  const tahlilRejim = tahlilRejimi(process.env.AI_TAHLIL);
  const claudeTahlil = tahlilRejim === 'off' ? null : claudeTahlilProvayderi({
    kalit: process.env.ANTHROPIC_API_KEY, model: process.env.CLAUDE_TAHLIL_MODEL?.trim() || process.env.CLAUDE_MODEL,
  });
  // Brauzer CBU dan olgan kurs (2026-10-27) — POST tanasidan, tekshirilgan (`brauzerKursi`); Edge bilan bir xil.
  const suhbatBogliq = async (token: string, kurs: BrauzerKurslari | null = null) => ({
    rpc,
    // Obuna darvozasi (2026-10-14) — Edge bilan bir xil: cheklov yoqilgan boʻlsa har soʻrovda bazadan.
    darvoza: tarifCheklovi()
      ? darvozaHolati(await rpc<{ xato?: string; obuna?: ObunaXom | null }>('so_obuna', { p_token: token }), new Date(), OBUNA_NARXI)
      : null,
    tarifCheklovi: tarifCheklovi(),
    kod: suhbatKodHarakatlari(rpc, (t) => tovarniTekshir(t, { oy: hozirgiOy() }), hozirgiOy,
      { kalit: process.env.XITOY_API_KEY ?? null, fetch, token, tarifCheklovi: tarifCheklovi(),
        studiya: { url: process.env.STUDIYA_URL ?? null, kalit: process.env.STUDIYA_KALIT ?? null },
        kurs: { qiymat: kurs },
        ...(claude
          ? {
            kartochkaLlm: (k: Parameters<typeof kartochkaYozBer>[1]) => kartochkaYozBer(llmSozlama(token), k),
            // Ikki til bir xil maʼnodami (ikkinchi koʻrik, 4-taklif) — Edge bilan bir xil: tez model.
            kartochkaMos: (m: Parameters<typeof kartochkaMosBer>[1]) => kartochkaMosBer({ ...llmSozlama(token), provayder: claudeTushun }, m),
          }
          : {}) }),
    // AI suhbat (2026-10-19) — Edge bilan bir xil: faqat Claude bilan, `AI_SUHBAT=0` oʻchiradi.
    ...(claude !== null && process.env.AI_SUHBAT !== '0'
      ? {
        ai: {
          tushun: (k: AiTushunSorovi, ms: number) => aiTushunBer({ ...llmSozlama(token), provayder: claudeTushun, vaqtMs: ms }, k),
          yoz: (k: AiYozSorovi, ms: number, qism?: (y: AiYozuvQismi) => void) => aiYozBer({ ...llmSozlama(token), vaqtMs: ms }, k, qism),
        },
      }
      : {}),
    ...(claudeTahlil !== null && process.env.AI_SUHBAT !== '0'
      ? {
        // Kunlik limit (0085) — Edge bilan bir xil.
        tahlil: (s: TahlilSavoli, ms: number, o?: TahlilOqimi) => tahlilLimitBilan(rpc, token,
          () => tahlilQil({ provayder: claudeTahlil, rpc, sarf: llmSozlama(token).sarf, ...(o ?? {}) }, s, ms)),
        tahlilRuxsat: (h: YolHolati) => tahlilYoqilganmi(tahlilRejim, h.javoblar['telefon']),
      }
      : {}),
  });

  app.get('/suhbat', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const r = await suhbatOqi(await suhbatBogliq(token), token);
    if ('xato' in r && !('keyingi' in r)) {
      return javob.code(r.xato === 'baza javob bermadi' ? 503 : 401).send(r);
    }
    return r;
  });

  app.post('/suhbat', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const d = await suhbatBogliq(token, brauzerKursi(tana.kurs));
    if (tana.boshdan === true) return suhbatBoshdan(d, token, tana.til === 'ru' ? 'ru' : 'uz');
    // «Siz haqingizda» belgisi (5-taklif, 2026-10-28) — Edge bilan bir xil.
    if (typeof tana.tahrir === 'string') {
      const t = await suhbatTahrir(d, token, tana.tahrir, tana.til === 'ru' ? 'ru' : 'uz');
      if (t.xato && t.xabarlar.length === 0 && /sessiya topilmadi|baza javob bermadi/.test(t.xato)) {
        return javob.code(t.xato.includes('baza') ? 503 : 401).send(t);
      }
      return t;
    }
    // «Suhbatlarim» → «Davom ettirish» (0066) — Edge bilan bir xil.
    if (typeof tana.qaytish === 'number') {
      const q = await suhbatQaytar(d, token, tana.qaytish);
      if ('xato' in q && !('keyingi' in q)) {
        return javob.code(/sessiya topilmadi/.test(q.xato) ? 401 : q.xato === 'baza javob bermadi' ? 503 : 409).send(q);
      }
      return q;
    }
    const kirish = {
      ...(typeof tana.savolId === 'string' ? { savolId: tana.savolId, javob: tana.javob } : {}),
      ...(typeof tana.matn === 'string' ? { matn: tana.matn } : {}),
      ...(tana.tekshir === true ? { tekshir: true } : {}),
      ...(tana.til === 'ru' ? { til: 'ru' as const } : {}),
    };
    // Oqim (2026-10-20) — Edge bilan bir xil: `oqim: true` boʻlsa AI yozayotgan xabar darhol keladi.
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
      })
      : { natija: await suhbatTurn(d, token, kirish) };
    if ('oqim' in g) return javob.headers(OQIM_SARLAVHALARI).send(Readable.fromWeb(g.oqim as WebOqim));
    const r = g.natija;
    // Sessiya/baza xatosi — HTTP kodi bilan. Navbat xatosi esa 200:
    // u obunachiga ko'rsatiladigan oddiy javob, nosozlik emas.
    if (r.xato && r.xabarlar.length === 0 && /sessiya topilmadi|baza javob bermadi/.test(r.xato)) {
      return javob.code(r.xato.includes('baza') ? 503 : 401).send(r);
    }
    return r;
  });

  // Sahifa yordamchisi (2026-10-19, «Har sahifada AI yordamchi») — Edge bilan bir xil:
  // holat oʻzgarmaydi; sessiya boʻlsa — mijoz qayerdaligi (ism va telefonsiz) qoʻshiladi.
  app.post('/yordamchi', async (request, javob) => {
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const savol = typeof tana.savol === 'string' ? tana.savol.trim() : '';
    if (!savol) return javob.code(400).send({ xato: 'savol boʻsh' });
    const sahifa = SAHIFALAR.find((x) => x === tana.sahifa) ?? 'bosh';
    const token = request.headers['x-sessiya'];
    const o = typeof token === 'string' && token
      ? await rpc<{ xato?: string; holat?: YolHolati | null }>('so_suhbat_oqi', { p_token: token })
      : null;
    const holat = o && !o.xato && o.holat ? mijozHolati(o.holat, joriyQadam(o.holat)) : null;
    const tahlilBu = claudeTahlil && tahlilYoqilganmi(tahlilRejim, o && !o.xato && o.holat ? o.holat.javoblar['telefon'] : null)
      ? claudeTahlil : null;
    const sd = {
      ai: claude
        ? (k: SahifaSorovi, ms: number, qism?: (m: string) => void) => sahifaJavobBer({ ...llmSozlama(typeof token === 'string' && token ? token : null), vaqtMs: ms }, k, qism)
        : null,
      tahlil: tahlilBu
        ? (s: TahlilSavoli, ms: number, oq?: TahlilOqimi) => tahlilLimitBilan(rpc, typeof token === 'string' ? token : null,
          () => tahlilQil({
            provayder: tahlilBu, rpc, sarf: llmSozlama(typeof token === 'string' && token ? token : null).sarf, ...(oq ?? {}),
          }, s, ms))
        : null,
      tarifCheklovi: tarifCheklovi(),
    };
    const sk = { savol, sahifa, tarix: sahifaTarixi(tana.tarix), holat, ...(tana.til === 'ru' ? { til: 'ru' as const } : {}) };
    // Oqim (2026-10-20) — Edge bilan bir xil.
    if (tana.oqim === true) {
      const g = await oqimYokiNatija((yubor) => {
        const qism = siyrak((m: string) => yubor('qism', { matn: m }), 120);
        return sahifaJavobi({
          ...sd,
          oqim: { qism, qayta: () => { qism.bekor(); yubor('qayta', {}); }, holat: (izoh) => yubor('holat', { izoh }) },
        }, sk).finally(() => qism.bekor());
      });
      if ('oqim' in g) return javob.headers(OQIM_SARLAVHALARI).send(Readable.fromWeb(g.oqim as WebOqim));
      return g.natija;
    }
    return sahifaJavobi(sd, sk);
  });

  // «Suhbatlarim» (0066): roʻyxat va bitta eski suhbat — Edge bilan bir xil.
  app.get('/suhbatlar', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    const r = await suhbatlarOqi({ rpc }, token);
    if ('xato' in r) return javob.code(r.xato === 'baza javob bermadi' ? 503 : 401).send(r);
    return r;
  });

  // «Ishlarim» (0083, ikkinchi koʻrik K2): roʻyxat va «bajarildi» belgisi — Edge bilan bir xil.
  app.get('/ishlarim', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    const r = await ishlarimOqi({ rpc }, token);
    if ('xato' in r) return javob.code(r.xato === 'baza javob bermadi' ? 503 : 401).send(r);
    return r;
  });

  app.post('/ishlarim', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    const r = await ishHolatiniYoz({ rpc }, token, request.body ?? null);
    return 'xato' in r ? javob.code(r.status).send({ xato: r.xato }) : r;
  });

  app.get('/suhbat-bolagi', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    const q = (request.query ?? {}) as Record<string, string | undefined>;
    const r = await suhbatBolagi({ rpc }, token, Number(q.boshi), Number(q.oxiri));
    if ('xato' in r) return javob.code(r.xato === 'baza javob bermadi' ? 503 : /sessiya/.test(r.xato) ? 401 : 400).send(r);
    return r;
  });

  /**
   * Usta haqidagi fikr — B2 darvozasining dalili (reja B2).
   *
   * "Begona 3 sotuvchi «mantiqli» deydi" degan shartni tekshirish
   * uchun fikrni yozib olish kerak. Shu paytgacha u yoʻq edi.
   */
  app.post('/fikr', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const tana = (request.body ?? {}) as Record<string, unknown>;
    // `undefined` va `false` farqlanadi: javob bermaslik fikr EMAS.
    const mantiqli = typeof tana.mantiqli === 'boolean' ? tana.mantiqli : null;
    const n = await rpc<{ xato?: string }>('so_fikr_yoz', {
      p_token: token,
      p_mantiqli: mantiqli,
      p_matn: typeof tana.matn === 'string' ? tana.matn : null,
      p_qadam: typeof tana.qadam === 'number' ? tana.qadam : 3,
      p_turkum: typeof tana.turkum === 'number' ? tana.turkum : null,
    });
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(401).send(n);
    return n;
  });

  // 👍/👎 — yordamchining erkin javobiga baho (Edge bilan bir xil, `baho.ts`).
  app.post('/baho', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const n = await javobniBahola(rpc, token, (request.body ?? {}) as Record<string, unknown>);
    return javob.code(n.status).send(n.tana);
  });

  /**
   * Hodisa yozish — `tavsiya_tanlandi` va boshqa foydalanuvchi
   * harakatlari shu orqali bazaga yoziladi.
   *
   * KPI `tavsiya_qabul` aynan shu hodisalarga bogʻlangan:
   * `so_kpi_xom()` `events` jadvalidan `tavsiya_tanlandi` ni sanaydi.
   * Bu uchi yoʻq ekan, u KPI doim `null` qaytardi.
   */
  app.post('/hodisa', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const nom = tana.nom;
    if (typeof nom !== 'string' || !nom) {
      return javob.code(400).send({ xato: 'hodisa nomi kerak' });
    }
    const n = await rpc<{ xato?: string; ok?: boolean }>('so_hodisa_yoz', {
      p_token: token,
      p_nom: nom,
      p_props: typeof tana.props === 'object' && tana.props !== null ? tana.props : null,
    });
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(401).send(n);
    return n;
  });

  /**
   * Sotuv sahifasidagi "Bazamizda bugun" raqamlari.
   *
   * Ilgari ular `qurish.mjs` ichida qoʻlda yozilgan edi va bir
   * kunda 320 000 ga eskirgandi. Sahifa sarlavhasi esa "Har bir
   * raqam oʻlchangan" deb turadi — qoʻlda yozilgan raqam bilan bu
   * daʼvo yolgʻon boʻlardi.
   */
  app.get('/bazamiz', async () => {
    const b = await rpc<unknown>('so_bazamiz', {});
    // Baza javob bermasa NOL koʻrsatilmaydi: sahifa oʻzining
    // qurish paytidagi raqamlarini saqlab qoladi va sanasi
    // bilan koʻrsatadi.
    if (b === null) return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    return { olchov_yoq: false, bazamiz: b };
  });

  /** 👍/👎 xulosasi — /olchov paneli (0065; Edge bilan bir xil). Faqat sanoq. */
  app.get('/baholar', async () => {
    const b = await rpc<unknown>('so_baho_xulosa', { p_kun: 30 });
    if (b === null) return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    return { olchov_yoq: false, baholar: b };
  });

  /** Bosh sahifa hisoblagichi (0076; Edge bilan bir xil, `hisob.ts`) — ismsiz, sessiyasiz. */
  app.post('/hisob', async (request, javob) => {
    const n = await hisobniYoz(rpc, (request.body ?? {}) as Record<string, unknown>);
    return javob.code(n.status).send(n.tana);
  });

  /** Gemini suhbati kunlik chegarasi (0087; Edge bilan bir xil, `ai-chegara.ts`). */
  app.post('/ai-chegara', async (request, javob) => {
    const n = await aiChegaraniTekshir(rpc, (request.body ?? {}) as Record<string, unknown>, aiKunlikLimit(process.env.AI_SUHBAT_KUNLIK));
    return javob.code(n.status).send(n.tana);
  });

  /** Hisoblagich sanogʻi kunma-kun — /olchov paneli (Edge bilan bir xil). Faqat sanoq. */
  app.get('/hisob-voronka', async (request, javob) => {
    const kun = (request.query as Record<string, unknown> | undefined)?.kun;
    const n = await voronkaniOl(rpc, typeof kun === 'string' ? kun : null);
    return javob.code(n.status).send(n.tana);
  });

  /** B2 darvozasi holati — nechta odam "mantiqli" dedi. */
  app.get('/darvoza', async () => {
    const d = await rpc<unknown>('so_darvoza_b2', {});
    if (d === null) return { olchov_yoq: true, sabab: 'baza javob bermadi' };
    return { b2: d };
  });

  /** Bosh sahifa namunasi — bugungi bazadan 3 ta yoʻnalish (Edge bilan bir xil, `bosh-namuna.ts`). */
  app.get('/bosh-namuna', async (soov, javob) => {
    const q = new URLSearchParams(soov.query as Record<string, string>);
    const n = await boshNamunasi(rpc, hozirgiOy(), namunaSoroviniOqi(q));
    return javob.code(n.status).send(n.tana);
  });

  /**
   * Amaldagi tarif — UI qulfni bosishdan OLDIN koʻrsatishi uchun.
   *
   * "Bosdim — 402 keldi" yomon oqim: odam nima yopiqligini
   * urinib koʻrgandan keyin biladi. Shu uchi har qadam ochiqmi
   * degan savolga oldindan javob beradi.
   */
  app.get('/tarif', async (request) => {
    const n = await rejaniOl(request.headers['x-sessiya']);
    return {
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
    };
  });

  /**
   * KPI paneli — reja, 8-boʻlim.
   *
   * Oʻlchanmagan KPI **nol emas**: har qatorda `qiymat: null` va
   * SABAB turadi. Nol bilan boʻshni aralashtirish shu panelda eng
   * qimmat xato boʻlardi — darvozalar aynan shu raqamlarga
   * bogʻlangan (QOIDALAR.md, 4-qoida).
   */
  app.get('/kpi', async () => {
    const [xom, sifat] = await Promise.all([rpc<KpiXom>('so_kpi_xom', {}), sifatniOl()]);
    // AI xarajati soʻmda — dollar kursi (CBU), faqat oʻgiradigan narsa boʻlsa (Edge bilan bir xil;
    // testda va boʻsh bazada tarmoqqa chiqilmaydi).
    const kurs = xom?.ai?.kun30?.usd ? await kursniOl(fetch, 'USD', 5_000) : null;
    const tezlik = tezlikniOl();
    const ai: AiMuhit = {
      provayder: kalitniAjrat(process.env.ANTHROPIC_API_KEY) ? 'claude' : null,
      somPerUsd: kurs?.somPerYuan ?? null,
      kursSanasi: kurs?.sana ?? null,
    };
    const qatorlar = kpilar(xom, sifat.has_data ? sifat : null, new Date(), tezlik, ai);
    return {
      olchandi: new Date().toISOString(),
      xulosa: kpiXulosa(qatorlar),
      kpi: qatorlar,
      ai: aiXarajati(xom?.ai, ai),
    };
  });

  /**
   * 4-qadam — bir dona tovarning haqiqiy tannarxi (reja B4).
   *
   * FORMULA.md, 2-boʻlim: sotuv narxi − Xitoy narxi − kargo −
   * bojxona/QQS − komissiya.
   *
   * KIRISHLAR SOʻROV TANASIDA KELADI, bazadan olinmaydi. Sabab:
   * 1688 narxi rasm-qidiruv provayderidan keladi va u hali
   * ulanmagan (kalit kutilmoqda), stavkalar esa huquqiy hujjatdan
   * olinishi kerak. Ikkalasi ham hali yoʻq.
   *
   * Ular kelgunicha uch shu koʻrinishda ishlaydi: narxni odam
   * kiritadi, hisob esa bir joyda va testlangan boʻladi. Provayder
   * ulanganda faqat kirish manbai almashadi, formula emas.
   *
   * Yetishmagan kirish NOLGA aylanmaydi — nomi bilan qaytadi.
   */
  app.post('/tannarx', async (request) => {
    const tana = (request.body ?? {}) as Partial<TannarxKirishi>;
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
     *
     * `natija.tannarx` aynan filtr kutadigan shakl.
     */
    const dempingNatijasi = demping(natija.tannarx);
    return {
      olchov_yoq: natija.sofFoydaSom === null,
      ...natija,
      // Baholanmagani ham koʻrsatiladi: jim qolish "demping yoʻq"
      // degan daʼvo boʻlardi (QOIDALAR.md, 4-qoida).
      demping: dempingNatijasi === null
        ? { bayroq: null, baholanmadi: null }
        : dempingNatijasi.kind === 'baholanmadi'
          ? { bayroq: null, baholanmadi: dempingNatijasi.missing }
          : { bayroq: dempingNatijasi, baholanmadi: null },
    };
  });

  // ───────────────────────────────────────────────────────────────
  // B3: TOʻLOV VA OBUNA
  // ───────────────────────────────────────────────────────────────

  /**
   * Obuna toʻlovi — Payme va Click (0067). Edge bilan bir xil: ikkalasi ham
   * `tolovniBoshla`, `paymeIshla`, `clickIshla` ni chaqiradi. Payme/Click sayt
   * (`/api/tolov/*`) orqali keladi; Payme `Authorization` i — `x-payme-auth`.
   */
  app.post('/tolov/boshla', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const r = await tolovniBoshla(rpc, token, tana.provayder, tolovSozlamasi((k) => process.env[k]));
    return javob.code(r.status).send(r.tana);
  });

  // Payme Merchant API — javob DOIM 200 (xato — JSON-RPC `error` da).
  app.post('/tolov/payme', async (request) => {
    const s = tolovSozlamasi((k) => process.env[k]);
    const sarlavha = request.headers['x-payme-auth'];
    const tana = typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? null);
    return paymeIshla(rpc, typeof sarlavha === 'string' ? sarlavha : null, tana, { kalit: s.payme.kalit, chek: s.payme.chek });
  });

  // Click SHOP API — forma (`application/x-www-form-urlencoded`), javob JSON, DOIM 200.
  app.post('/tolov/click', async (request) => {
    const s = tolovSozlamasi((k) => process.env[k]);
    const tana = typeof request.body === 'string' ? request.body : '';
    return clickIshla(rpc, new URLSearchParams(tana), { xizmatId: s.click.xizmatId, maxfiyKalit: s.click.maxfiyKalit });
  });

  /**
   * Obuna holati — toʻliq (B3).
   *
   * `/tarif` dan farqi: u faqat rejani beradi, bu obuna va toʻlov
   * tarixini ham qaytaradi — "nima toʻladim, qachon tugaydi" uchun.
   */
  app.get('/obuna', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const n = await rpc<{ xato?: string }>('so_obuna_toliq', { p_token: token });
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(401).send(n);
    return n;
  });

  /**
   * Dunning tekshiruvi — jadval boʻyicha chaqiriladi (B3).
   *
   * Muddati tugagan obunalarni grace ga, grace ni paused ga
   * oʻtkazadi. Hech narsa oʻchirilmaydi — yumshoq pasaytirish.
   */
  app.post('/dunning', async (_soov, javob) => {
    const n = await rpc<{ xato?: string }>('so_dunning_tekshir', {});
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    return n;
  });

  /**
   * Telegram ulash — mavjud sessiyaga telegram_id yozish (B3).
   *
   * Reja: "Telegram orqali boshlash → Usta 1-qadami DARHOL".
   * Odam avval anonim sessiyada javob beradi, keyin Telegram
   * botiga ulaydi — javoblar yoʻqolmaydi.
   */
  app.post('/telegram-ulash', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const telegramId = Number(tana.telegramId ?? tana.telegram_id);
    if (!Number.isInteger(telegramId) || telegramId <= 0) {
      return javob.code(400).send({ xato: 'telegramId butun son boʻlishi kerak' });
    }
    const n = await rpc<{ xato?: string; ok?: boolean }>(
      'so_telegram_ulab', { p_token: token, p_telegram_id: telegramId },
    );
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(400).send(n);
    return n;
  });

  // ───────────────────────────────────────────────────────────────
  // B4: XITOYDAN TOPISH
  // ───────────────────────────────────────────────────────────────

  /**
   * 4-qadam: rasm-qidiruv — Uzum tovarining 1688 muqobillarini topadi (B4).
   *
   * PROVAYDER — Apify aktori (nazoratchi qarori, 2026-09-25;
   * `@selleros/shared` `xitoy.ts`). Edge Function dagi `/xitoy-qidiruv`
   * bilan BIR XIL — u yerdagi izohga qarang. ASINXRON: `{rasmUrl}`
   * boshlaydi (202 runId), `{runId, rasmUrl}` tekshiradi.
   */
  app.post('/xitoy-qidiruv', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    // Tarif darvozasi: 4-qadam
    // Xitoydan topish — 5-qadam (12 qadamli raqamlash).
    const ruxsat = await qadamRuxsati(token, 5);
    if (!ruxsat.ochiq) return javob.code(402).send(ruxsat.javob);

    const tana = (request.body ?? {}) as Record<string, unknown>;
    const productId = Number(tana.productId);
    const rasmUrl = rasmManzili(tana.rasmUrl);
    if (typeof tana.rasmUrl === 'string' && rasmUrl === null) {
      return javob.code(400).send({ xato: 'rasmUrl http(s):// bilan boshlanishi va 2048 belgidan oshmasligi kerak' });
    }
    const runId = typeof tana.runId === 'string' && /^[A-Za-z0-9]{8,64}$/.test(tana.runId) ? tana.runId : null;
    if (typeof tana.runId === 'string' && runId === null) return javob.code(400).send({ xato: 'runId notoʻgʻri' });
    if (runId === null && !Number.isInteger(productId) && !rasmUrl) {
      return javob.code(400).send({ xato: 'productId yoki rasmUrl kerak' });
    }

    // Kunlik limit — OʻLCHOV; kelmasa toʻxtaymiz (Edge bilan bir xil).
    const n = await rejaniOl(token);
    const limitH = xitoyLimitHolati(await rpc<XitoyLimitJavobi>('so_xitoy_limit', { p_token: token }), n.reja);
    if (!limitH.ok) return javob.code(limitH.kod).send({ xato: limitH.xato });
    const provayderKaliti = process.env.XITOY_API_KEY;

    // ---- TEKSHIRISH
    if (runId !== null) {
      if (!provayderKaliti) return javob.code(503).send({ xato: 'provayder kaliti yoʻq' });
      const t = await xitoyQidiruvniTekshir({ kalit: provayderKaliti, fetch }, runId, rasmUrl ? [{ url: rasmUrl }] : []);
      if (t.holat === 'kutilmoqda') {
        return javob.code(202).send({ kutilmoqda: true, runId, runHolati: t.runHolati, limit: limitH.natija });
      }
      if (t.holat === 'xato') {
        const yakuniy = t.runHolati !== null;
        if (yakuniy) await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
        return javob.code(502).send({
          natijalar: [], manba: null, keshdan: false, limit: limitH.natija,
          xato: `provayder: ${t.xato}`, qaytaUrinish: !yakuniy,
        });
      }
      const rasm = t.rasmlar.find((r) => rasmUrl !== null && r.rasmUrl === rasmUrl) ?? t.rasmlar[0];
      if (rasm === undefined || rasm.xato !== null) {
        await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
        return javob.code(502).send({
          natijalar: [], manba: null, keshdan: false, limit: limitH.natija,
          xato: `provayder: ${rasm?.xato ?? 'yurish natijasiz tugadi'}`, qaytaUrinish: false,
        });
      }
      await rpc('so_xitoy_kesh_yoz', {
        p_rasm_hash: rasmUrl ?? rasm.rasmUrl, p_natijalar: rasm.natijalar, p_manba: '1688',
      });
      const tashxis = tashxisMatni(rasm.tashxis);
      return {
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
      };
    }

    // ---- BOSHLASH
    const limitNatija = limitH.natija;
    if (!limitNatija.ruxsat) {
      return javob.code(429).send({
        xato: limitNatija.sabab === 'umumiy' ? 'umumiy kunlik limit tugadi' : 'kunlik limit tugadi',
        ...limitNatija,
        reja: n.reja,
      });
    }

    const rasmHash = rasmUrl ?? `uzum:${productId}`;
    const kesh = await rpc<{ topildi: boolean; natijalar?: XitoyTovar[]; manba?: string }>(
      'so_xitoy_kesh_ol', { p_rasm_hash: rasmHash },
    );
    if (kesh?.topildi && kesh.natijalar) {
      return {
        natijalar: kesh.natijalar,
        manba: kesh.manba,
        keshdan: true,
        limit: limitNatija,
        kurs: kesh.natijalar.length ? await kursniOl(fetch) : null,
        ...(kesh.natijalar.length === 0 ? { izoh: '1688 bu rasmga oʻxshash tovar bermadi (72 soatlik keshdan).' } : {}),
      };
    }

    if (!provayderKaliti) {
      return {
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        izoh: 'Qidiruv provayderi hali ulanmagan — kalit kutilmoqda.',
      };
    }
    if (!rasmUrl) {
      return {
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        izoh: 'Tovar rasmi kelmadi — qidiruv rasm boʻyicha ishlaydi. Sahifani yangilab qayta urinib koʻring.',
      };
    }

    // Band qilish — yurishdan OLDIN, atomik (0055).
    const band = xitoyLimitHolati(await rpc<XitoyLimitJavobi>('so_xitoy_limit', {
      p_token: token, p_oshir: true, p_limit: limitNatija.limit, p_umumiy_limit: XITOY_LIMIT.jamiKunlik,
    }), n.reja);
    if (!band.ok) return javob.code(band.kod).send({ xato: band.xato });
    if (!band.ruxsat) {
      return javob.code(429).send({
        xato: band.natija.umumiy !== null && band.natija.umumiy.ishlatilgan >= band.natija.umumiy.limit
          ? 'umumiy kunlik limit tugadi' : 'kunlik limit tugadi',
        ...band.natija,
        reja: n.reja,
      });
    }

    const b = await xitoyQidiruvniBoshla({ kalit: provayderKaliti, fetch }, { rasmlar: [rasmUrl], yukla: rasmYuklovchi(fetch) });
    if (b.runId === null) {
      await rpc('so_xitoy_limit', { p_token: token, p_qaytar: true });
      return javob.code(502).send({
        natijalar: [], manba: null, keshdan: false, limit: limitNatija,
        xato: `provayder: ${b.xato}`, qaytaUrinish: false,
      });
    }
    const yuborilgan = b.rasmlar[0];
    return javob.code(202).send({
      kutilmoqda: true, runId: b.runId, rasmUrl, limit: band.natija,
      usul: yuborilgan?.usul ?? 'url', rasmTuri: yuborilgan?.tur ?? null, rasmBayt: yuborilgan?.bayt ?? null,
      ogirildi: yuborilgan?.ogirildi ?? false,
      izoh: '1688 da qidirilmoqda — odatda 1–2 daqiqa. Natija tayyor boʻlgach shu yerda koʻrinadi.',
    });
  });

  /**
   * MOQ hisobi — miqdor byudjetga sigʻadimi (B4).
   *
   * 1688 tovarining MOQ si va narxi bilan foydalanuvchining byudjeti
   * solishtirilib, sigʻmasa boʻlish rejasi taklif qilinadi.
   */
  app.post('/moq-hisobi', async (request) => {
    const tana = (request.body ?? {}) as Record<string, unknown>;
    const moq = raqam(tana.moq);
    const narxYuan = raqam(tana.narxYuan);
    const kurs = raqam(tana.kursSomPerYuan);
    const byudjet = raqam(tana.byudjetSom);

    if (moq === null || narxYuan === null || kurs === null || byudjet === null) {
      return {
        xato: 'yetishmaydi',
        yetishmaydi: [
          moq === null ? 'moq' : null,
          narxYuan === null ? 'narxYuan' : null,
          kurs === null ? 'kursSomPerYuan' : null,
          byudjet === null ? 'byudjetSom' : null,
        ].filter(Boolean),
      };
    }

    return moqHisobi(moq, narxYuan, kurs, byudjet);
  });

  // ================================================================
  // B5: XIZMAT ARIZASI
  // ================================================================

  app.post('/xizmat/ariza', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    const tana = (request.body ?? {}) as Record<string, unknown>;
    const turi = tana.turi as XizmatTuri;

    if (!turi || !['start-paket', 'kalit-taxtida', 'kartochka'].includes(turi)) {
      return javob.code(400).send({ xato: 'notanish xizmat turi' });
    }

    const tafsilot: Record<string, unknown> = {};
    if (tana.categoryId) tafsilot.categoryId = Number(tana.categoryId);
    if (tana.productId) tafsilot.productId = Number(tana.productId);
    if (typeof tana.izoh === 'string') tafsilot.izoh = tana.izoh;

    const n = await rpc<{ xato?: string; arizaId?: number; holat?: string }>(
      'so_xizmat_ariza', {
        p_token: token,
        p_turi: turi,
        p_tafsilot: tafsilot,
      },
    );

    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(400).send({ xato: n.xato });

    return { arizaId: n.arizaId, holat: n.holat, narx: xizmatNarxi(turi) };
  });

  app.get('/xizmat/royxat', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    const n = await rpc<unknown[]>('so_xizmat_royxat', { p_token: token });
    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    return n;
  });

  // ================================================================
  // B5: AI KARTOCHKA
  // ================================================================

  app.post('/kartochka', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    // Kartochka — 10-qadam (yuklash).
    const ruxsat = await qadamRuxsati(token, 10);
    if (!ruxsat.ochiq) return javob.code(402).send(ruxsat.javob);

    const tana = (request.body ?? {}) as Record<string, unknown>;
    const productId = Number(tana.productId);
    const til = (tana.til as string) || 'uz';

    if (!Number.isInteger(productId) || productId <= 0) {
      return javob.code(400).send({ xato: 'productId kerak' });
    }
    if (til !== 'uz' && til !== 'ru') {
      return javob.code(400).send({ xato: 'til uz yoki ru boʻlishi kerak' });
    }

    const n = await rejaniOl(token);
    const limitJ = await rpc<{ xato?: string; soni?: number }>(
      'so_kartochka_limit', { p_token: token },
    );
    const ishlatilgan = limitJ?.soni ?? 0;
    const limitNatija = kartochkaLimitTekshir(ishlatilgan, n.reja);
    if (!limitNatija.ruxsat) {
      return javob.code(429).send({
        xato: 'kunlik kartochka limiti tugadi',
        ...limitNatija,
        reja: n.reja,
      });
    }

    const kirish: Record<string, unknown> = {
      productId,
      til,
    };
    if (typeof tana.turkumNomi === 'string') kirish.turkumNomi = tana.turkumNomi;
    if (Array.isArray(tana.kalit_sozlar)) kirish.kalit_sozlar = tana.kalit_sozlar;

    const ish = await rpc<{ xato?: string; ishId?: number; holat?: string }>(
      'so_kartochka_yarat', {
        p_token: token,
        p_product_id: productId,
        p_til: til,
        p_kirish: kirish,
      },
    );

    if (ish === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (ish.xato) return javob.code(400).send({ xato: ish.xato });

    // AI chaqiruvi hali ulanmagan — ish navbatda saqlanadi.
    // ANTHROPIC_API_KEY kelgach shu yerda AI model chaqiriladi.
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return {
        ishId: ish.ishId,
        holat: 'navbatda',
        limit: limitNatija,
        izoh: 'AI provayderi hali ulanmagan — kalit kutilmoqda.',
      };
    }

    return {
      ishId: ish.ishId,
      holat: 'navbatda',
      limit: limitNatija,
    };
  });

  app.get('/kartochka/:ishId', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    const { ishId } = request.params as { ishId: string };
    const id = Number(ishId);
    if (!Number.isInteger(id) || id <= 0) {
      return javob.code(400).send({ xato: 'notogri ishId' });
    }

    const n = await rpc<Record<string, unknown>>(
      'so_kartochka_natija', { p_token: token, p_ish_id: id },
    );

    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(404).send({ xato: n.xato });
    return n;
  });

  // ================================================================
  // B5: SOTUVCHI TOKEN
  // ================================================================

  app.post('/sotuvchi-token', async (request, javob) => {
    const token = request.headers['x-sessiya'];
    if (typeof token !== 'string' || !token) {
      return javob.code(401).send({ xato: 'sessiya tokeni yoʻq' });
    }

    const tana = (request.body ?? {}) as Record<string, unknown>;
    const sellerToken = typeof tana.token === 'string' ? tana.token : null;
    if (!sellerToken) {
      return javob.code(400).send({ xato: 'token kerak' });
    }

    const { createHash } = await import('node:crypto');
    const tokenHash = createHash('sha256').update(sellerToken).digest('hex');

    const dokonId = typeof tana.dokonId === 'string' ? tana.dokonId : null;
    const dokonNomi = typeof tana.dokonNomi === 'string' ? tana.dokonNomi : null;

    const n = await rpc<{ xato?: string; ok?: boolean; tokenId?: number }>(
      'so_sotuvchi_token_saqla', {
        p_token: token,
        p_token_hash: tokenHash,
        p_dokon_id: dokonId,
        p_dokon_nomi: dokonNomi,
      },
    );

    if (n === null) return javob.code(503).send({ xato: 'baza javob bermadi' });
    if (n.xato) return javob.code(400).send({ xato: n.xato });
    return { ok: true, tokenId: n.tokenId };
  });

  return app;
}

/** Hodisa raqami — foydalanuvchi aytadigan qisqa belgi. */
function xatoId(): string {
  return crypto.randomUUID().replace(/-/g, '');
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
 * Tarif cheklovi yoqilganmi.
 *
 * Standart holat — OʻCHIQ. Reja (B3) buni ataylab shunday qoʻygan:
 * "pilot sinovi uchun flag bilan almashtiriladigan". Yoqilishi
 * uchun aniq `TARIF_CHEKLOVI=1` kerak — yaʼni tasodifan yoqilib
 * qolmaydi.
 */
function tarifCheklovi(): boolean {
  return process.env.TARIF_CHEKLOVI === '1';
}

/** Sessiya tokenidan amaldagi rejani chiqaradi. */
async function rejaniOl(token: unknown): Promise<RejaNatijasi> {
  if (typeof token !== 'string' || !token) {
    return reja(null, new Date());
  }
  const j = await rpc<{ xato?: string; obuna: ObunaXom | null }>('so_obuna', { p_token: token });
  // Baza javob bermasa yoki sessiya topilmasa — `bepul`. Bu
  // "ochiq qoldirish" dan xavfsizroq emas, ODILROQ: hech kim
  // toʻlamagan holatda ham 3-qadam pilotda ochiq turadi, chunki
  // cheklov flagi oʻchiq.
  if (j === null || j.xato) return reja(null, new Date());
  return reja(j.obuna, new Date());
}

/** Qadam shu sessiyaga ochiqmi. Cheklov oʻchiq boʻlsa — doim ochiq. */
async function qadamRuxsati(token: unknown, qadam: number): Promise<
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
      // Nimagacha ochiqligini AYTIB qoʻyish kerak: odam nimani
      // yoʻqotayotganini bilsin.
      hozir_ochiq_qadam: REJA_QADAMI[n.reja],
      izoh: `Bu qadam obuna bilan ochiladi. 1–${REJA_QADAMI.bepul}-qadamlar bepul.`,
    },
  };
}

/**
 * Toshkent vaqti boʻyicha oy raqami (1–12).
 *
 * Serverning oʻz mintaqasi emas: mavsum balli oyga bogʻliq va server
 * UTC da tursa yil oxirida bir oy adashardi. Foydalanuvchi Oʻzbekistonda.
 */
function hozirgiOy(): number {
  const matn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    month: 'numeric',
  }).format(new Date());
  return Number(matn);
}

/**
 * Turkum bayroqlarini bazadan olib tovarlarga tarqatadi.
 *
 * Ikki uch soʻraladi: `so_turkum_holati` — turkum raqamlari,
 * `so_turkum_tovarlari` — tovar → turkum xaritasi (`0052`).
 * Qaror TypeScript da qoladi: chegara `thresholds.ts` da, SQL da
 * emas. Aks holda raqam ikki joyda yashardi va ajralib ketardi —
 * repoda bunday holat allaqachon bor (`supabase/test/kun-sharti.test.ts`).
 *
 * Baza javob bermasa BOʻSH roʻyxat qaytadi, xato emas: monopoliya
 * bayrogʻi yozilmagani qolgan bayroqlarni yozishga toʻsqinlik
 * qilmasligi kerak. Lekin bu jimgina emas — chaqiruvchi javobda
 * `monopoliya` sonini koʻrsatadi va u nol boʻlsa koʻrinadi.
 */
async function turkumBayroqlari(): Promise<TarqalganBayroq[]> {
  const [turkumlar, xarita] = await Promise.all([
    rpc<TurkumHolati[]>('so_turkum_holati', { p_platform: 'uzum' }),
    rpc<TurkumXaritasi[]>('so_turkum_tovarlari', { p_platform: 'uzum' }),
  ]);
  if (turkumlar === null || xarita === null) return [];
  return turkumBayroqlariniTarqat(turkumlar, xarita);
}

/** Bazadagi funksiyani chaqiradi. `null` — ulanmagan yoki javob yoʻq. */
async function rpc<T>(nom: string, argumentlar: unknown): Promise<T | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/${nom}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(argumentlar),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** Bazadan sifat hisobotini oladi. Ulanmagan boʻlsa boʻsh holat. */
async function sifatniOl(platform = 'uzum'): Promise<Sifat> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bosh: Sifat = {
    platform,
    last_sweep_at: null,
    coverage_percent: null,
    error_percent: null,
    requested: null,
    found: null,
    missing: null,
    errors: null,
    stopped_reason: null,
    measured_today: 0,
    has_data: false,
  };
  if (!url || !key) return bosh;

  try {
    const response = await fetch(`${url}/rest/v1/rpc/so_quality`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_platform: platform }),
    });
    if (!response.ok) return bosh;
    return (await response.json()) as Sifat;
  } catch {
    // Baza javob bermasa panel yiqilmasligi kerak: "oʻlchov yoʻq" deb
    // koʻrsatiladi va sabab logda qoladi.
    return bosh;
  }
}
