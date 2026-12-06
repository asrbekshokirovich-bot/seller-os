# SXEMA.md — ma'lumot modeli

> Manba-haqiqat. Jadval qo'shilsa yoki o'zgarsa — **avval shu yerda**,
> keyin migratsiya. Qo'lda SQL yo'q.

Baza: Supabase Postgres. Sxema nomi: `selleros`.
PostgREST faqat `public` ni ko'radi, shuning uchun tashqariga chiqishi
kerak bo'lgan narsa `public.so_*` ko'rinishi/funksiyasi orqali beriladi.

---

## Nega `platform` ustuni birinchi kundan

Reja B6 da WB va Yandex qo'shilishini aytadi. Platformani keyin qo'shish —
har jadvalning kalitini qayta qurish degani. Hozir bitta ustun qo'shish
arzon, keyin qimmat. Shuning uchun u boshidan bor va hozircha faqat
`'uzum'` qiymati bilan to'ladi.

Id lar platformalar orasida to'qnashadi (Uzum 3,2 mln, WB 350 mln), shuning
uchun kalit har doim `(platform, external_id)`.

---

## 1. Katalog

### `platform`
Qaysi bozorlar bor. `code` (uzum/wb-uz/yandex), `name`, `base_url`,
`exact_orders` — bu platformada buyurtma **aniq** o'lchanadimi.

> Uzumda `Shop.ordersQuantity` hisoblagichi bor → buyurtma aniq.
> WB da bunday hisoblagich **yo'q** → faqat stok farqidan taxmin.
> Panel bu farqni ko'rsatishi shart, aks holda ikki xil ishonchlilikdagi
> raqam aralashib ketadi.

### `category`
Kategoriya daraxti. `(platform, external_id)` kalit, `parent_id` bilan
o'ziga havola. `name_uz`, `name_ru`.

### `shop`
Sotuvchi. `(platform, external_id)`, `name`, `rating`, `feedback_quantity`,
`official`.

> `official` — **ishonmang.** Uzum bu maydonni to'ldirmaydi (2026-08-19 da
> jonli tekshirilgan: Artel Brand Shop, ARTEL_OFFICIAL, Яшкино — hammasi
> `false`). Ustun NULL bo'la oladi (migratsiya `0009`) va hech bir filtr
> unga suyanmaydi. Saqlanishining yagona sababi — Uzum to'ldira boshlasa
> tayyor bo'lish. Uzum manbasi bu ustunga hech narsa yozmaydi: uning
> `false` i o'lchov emas, doimiy (63 113 do'konda 0 ta `true`).

> `rating` va `feedback_quantity` — **haqiqiy o'lchov**, `official` dan
> farqli. Jonli o'lchandi 2026-09-02, 70 ta tasodifiy do'kon: 60 tasida
> ikkalasi ham noldan katta, `null` bitta ham yo'q, reyting 2.5–5.0
> (mediana 4.7). Ular do'kondan do'konga o'zgaradi — demak o'lchov,
> doimiy emas.
>
> `rating` da **nol yo'q**: sharhi bo'lmagan do'konga Uzum `0.0` beradi va
> bu baho emas, bahoning yo'qligi. O'sha o'lchovda reyting nol bo'lgan
> 10 ta do'konning hammasida sharh ham nol edi, va sharhi bor do'konda
> reyting nol bo'lgan holat bitta ham chiqmadi. Skreyper shuning uchun
> uni `null` ga aylantiradi (`_dokon_reytingi`). `feedback_quantity` da
> esa nol **haqiqiy javob**: "hali sharh yo'q".
>
> Migratsiya `0050` gacha ikkalasi ham bo'sh edi — `rating` ustuni
> `0001` dan beri bor, lekin so'rovga qo'shilmagani uchun 4 297 do'konning
> 0 tasida qiymat bor edi. Hozircha hech bir filtr bunga tayanmaydi;
> nimaga ishlatilishi alohida qaror (`BACKLOG.md`).

### `product`
Tovar pasporti. `(platform, external_id)`, `title`, `shop_id`,
`category_id`, `brand` (**1-tuzoq uchun majburiy**), `weight_g`,
`volume_ml`, `oversized`, `first_seen_at` (**8-tuzoq: tovar yoshi**),
`image_key` (0054).

> `image_key` — Uzum `Product.photos[0].key`. Manzil kalitdan yasaladi:
> `https://images.uzum.uz/<key>/t_product_540_high.jpg` (o'lchandi
> 2026-09-25, HEAD 200 image/webp). Faqat og'ir so'rovda keladi;
> `null` = o'lchanmagan, "rasm yo'q" emas. 5-qadam (1688 rasm-qidiruvi)
> va katalog kartasi shundan.

> `volume_ml` — `Sku.dimensions` medianasidan (mm → ml).
>
> 2026-08-25 da bu yerda "Uzum hech qachon bermaydi" deb yozgandim.
> XATO edi: faqat `Product` turini qaraganman, o'lchamlar esa
> `Sku` da. Ertasiga topildi va ustun to'la boshladi.
>
> Hajm Uzum logistika yig'imi uchun MAJBURIY: yig'im hajm bo'yicha
> hisoblanadi (FORMULA.md, 2-bo'lim).
>
> `oversized` — Uzumning o'z "katta hajmli" belgisi, hajm o'rniga
> ishlatiladigan yagona signal. `null` = o'lchanmagan; `false`
> "og'ir emas" degani EMAS (TUZOQLAR.md, 7-tuzoq).

### `fakt` (0056)
Odam kiritadigan bilim: `kalit` (masalan `kargo.avia.usd_kg`), `qiymat`
(jsonb, **NULL = bilmaymiz**), `birlik`, `manba`, `olchandi`, `izoh`.
Kod faqat o'qiydi (`so_fakt_oqi`). Kargo kalitlari 0056 da bo'sh
yaratilgan — nazoratchi to'ldiradi (BACKLOG). 7-qadam kalitlari (0057):
`bhm.som`, `yatt.*` (boj koeffitsientlari BHM da, roʻyxat URL, muddat),
`soliq.*` (aylanma %, chegara, ijtimoiy BHM/oy, toʻlov kuni, rejim
tugashi), `bank.royxat` (jsonb massiv: nom, onlayn, ochish_som,
oylik_som, izoh, manba, olchandi), `uzum.*` (kabinet/qoʻllanma URL,
komissioner STIR/MFO/hisob/muddat, faollashtirish kuni, toʻlov jadvali).
Manba: docs/RASMIYLASHTIRISH-FAKTLAR.md. 8-qadam kalitlari (0058):
`uzum.qabul.*` — ombor/qaytarish manzili va soati, qabul muddati, tafovut va
taqiq jarimasi, taymslot qoidalari, yetkazma (SKU max, akt nusxa, quti
toʻliqligi), `yorliq` (jsonb), `qadoq` (jsonb massiv: kalit_sozlar, tur,
usul, belgilar), `qadoq_umumiy`, logistika (url, quti kg, oldin kun),
qoʻllanma URL. Manba: Uzum qoʻllanmasi 6/14-bob, oferta. 9/10-qadam
kalitlari (0059): `uzum.surat.*` — format, min eni/boʻyi (px), nisbat,
max MB, tovar ulushi (%), `qoidalar` (jsonb matn roʻyxati), fotostudiya,
qoʻllanma URL; `uzum.kartochka.*` — `qoidalar` (jsonb), qoʻllanma URL.
Manba: Uzum qoʻllanmasi 5-bob (5.1, 5.7, 5.9, VGT), 2.12, 7-bob.

`xitoy_kesh` (0046) 9-qadamda tanlangan 1688 taklifining galereyasini ham
saqlaydi: kalit `1688-tafsilot:<offerId>`, `manba = '1688-tafsilot'`,
`natijalar = {rasmlar, video, sifat}`, 72 soat — rasm qidiruvi natijalari
bilan aralashmaydi.

### `ochiq_ish` (0056)
Ssenariydagi "ochiq ish": `tur` (kutyapman/tolov/tekshirish), `sabab`,
`muddat` (NULL = noma'lum), `holat` (ochiq/yopiq), `props`. Bir xil ochiq
ish ikki marta yozilmaydi (`so_ochiq_ish_yoz`). Eslatma — alohida bosqich.

### `sotuvchi_tovar` (0061)
11-qadamda sotuvchi bergan OʻZ Uzum kartochkalari: `(user_id, external_id)`,
`added_at`. `so_sotuv_kuzat(p_token, p_external_ids)` shu yerga va
`tracked_product` ga yozadi (turkum boʻsh — 2-qadam nomzodlari oʻzgarmaydi;
sessiyaga 20 tagacha). `so_sotuv_holati(p_external_ids, p_kun)` — tovarlar
kunlik tarixi (`product_daily` + `sales_estimates`: narx, zaxira, sharh,
reyting, sotildi, daromad); oʻlchanmagan tovar `topildi:false` — bu "sotuv
yoʻq" emas. 12-qadam faktlari (0060): `soliq.agent`,
`soliq.aylanma.hisobot_davri`, `soliq.aylanma.hisobot_kun`,
`soliq.portal.url`, `uzum.hisobot.komissioner_kun`.

### `kuzatuv_rad` (0068) va kuzatuvni yangilash
Kuzatuv namunasi (0014, 2026-08-24) endi har skreyper ishida yangilanadi:
14 kun qoldiqsiz (yoki oʻlchanmagan) turkum oʻrni — oʻsha turkumning sotuvdagi
tovari bilan almashtiriladi. `so_almashtir_nomzodlari(p_kun, p_turkum, p_nomzod)`
— oʻrinlar va nomzodlar (perepis, talab boʻlagi yaqini; turkumlar navbat bilan);
skreyper nomzodni Uzumda oʻlchaydi (`almashtir.py`); `so_almashtir(p_juftlar,
p_rad)` — eskisi `active = false`, yangisi oʻsha turkum va boʻlak bilan.
`kuzatuv_rad`: `external_id`, `tekshirildi_at` — qoldigʻi yoʻq yoki turkumi
boshqa chiqqan nomzod, 14 kun qayta taklif qilinmaydi. `so_tovar_royxati` —
faqat faol namuna (`tracked_product.active`, shu turkumniki). 0070: shu shart
bilan Postgres `tovar` ni "1 qator" deb baholab, `tovar_sotuvi` va `yangi_sotuv`
ni har tovar uchun qayta hisoblardi (11 s, rasmlar 503) — endi ikkalasi
`materialized` va faqat shu turkum tovarlari uchun: 0,27 s, natija bir xil (md5).
Nomzod tartibi (0069, birinchi ishdan oʻlchandi): boʻlak ichida perepis kursoridan keyingi
(yangi, 36 % sotuvda) → sharhi oʻsgan (23 %) → soʻnggi oʻtishda yoʻq (12 %) → qolgani (6 %);
har birida id kattasi birinchi. Xaridor belgisi faqat boʻlakni (talab qatlamini) belgilaydi.

## 2. Kunlik tarix

### `product_observation` — xom o'lchov

Har sweepda har tovar uchun bitta qator: `observed_at`, `price`, `stock`,
`reviews`, `rating`, `buyers_per_week`.

**Nega kunlik jadval yetmaydi:** sotuv qoldiq kamayishidan hisoblanadi.
Agar faqat kun oxiri saqlansa, kun ichidagi to'ldirish sotuvni yashiradi —
ertalab 100, kunduzi 20, kechqurun yana 100 bo'lsa, kunlik farq **nol**
chiqadi va 80 dona sotuv yo'qoladi.

**O'zgarmagan o'lchov yozilmaydi** (change-only). Narx ham, qoldiq ham,
sharh ham o'zgarmagan bo'lsa — yangi qator kerak emas. Zumsavdoda
o'lchandi: bu yillik hajmni 460 GB dan 14 GB ga tushiradi.

### `product_daily`
Har kuni har tovar uchun bitta qator: `price`, `stock`, `rating`,
`reviews`, `sellers_count`, `observed_at`, `window_hours`.

`window_hours` — o'lchov oynasi. Ikki o'lchov orasidagi masofa har xil
bo'lsa, ulardan chiqqan sotuv taxmini ham har xil bo'ladi va kunlarni
to'g'ridan-to'g'ri solishtirib bo'lmaydi.

### `sales_estimates`
Kunlik hisoblangan sotuv — **stok farqidan**.

```
sotilgan    ≈ Σ (stok kamayishi)   — kun ichidagi HAR qadam bo'yicha
keltirilgan ≈ Σ (stok o'sishi)     — alohida saqlanadi, AYIRILMAYDI
```

Ikkalasi `product_observation` dagi ketma-ket o'lchovlardan chiqadi.
Ayirilmasligi muhim: keltirilgan tovarni sotuvdan ayirsak, ko'p
to'ldiriladigan tovar "sotilmayapti" bo'lib ko'rinadi.

`certainty` ustuni: `exact` (Uzum hisoblagichi) yoki `approx` (stok farqi).
`method` — qaysi usul bilan chiqarilgani.

> Tovar kun ichida keltirilsa, sotuvning bir qismi ko'rinmay qoladi.
> Shuning uchun bu **taxminiy** va shunday deb belgilanadi.

### `sweep_log` — har aylanish natijasi

`started_at`, `finished_at`, `platform`, `requested`, `found`, `missing`,
`errors`, `written`, `stopped_reason`.

**Nega kerak:** sifat paneli "qamrov %, xato %, oxirgi yangilanish" ni
shundan o'qiydi. Yig'uvchi jimgina ishlamay qolsa, buni faqat shu jadval
ko'rsatadi — baza esa eski ma'lumot bilan to'g'ridek turaveradi.

**`missing` xato EMAS.** Id fazosining ~70% i bo'sh; agar u xatoga
qo'shilsa, xato darajasi 70% ga chiqadi va kill-switch bekorga ishlaydi.
Shuning uchun ular alohida ustunda.

### `zumsavdo.tovar_30kun` — butun katalog, 30 kun (2026-10-21)

Kengaytma (A/C/D) uchun: Uzumdagi har **tirik** tovar (oxirgi 7 kunda
oʻlchangan) — bitta qator. Yozadi: VPS (zumsavdo `ingest/xulosa.mjs`, har
kuni, `zs_xulosa` cheklangan roli bilan — `service_role` emas); oʻqiydi:
Edge Function (`so_tovar_30kun`). Sotuvni bu jadval EMAS, FORMULA.md
«Tovar sotuvi» hisoblaydi — jadvalda oʻlchovning oʻzi.

| Ustun | Maʼnosi |
|---|---|
| `sana` | oynaning oxirgi kuni (Toshkent); oyna — shu kun va oldingi 29 kun |
| `sotildi smallint[30]` | kunlik qoldiq kamayishi; `null` — nomaʼlum (nol emas) |
| `olchangan_mask`, `tugagan_mask`, `qoldiqdan_mask` | bitmask (0-bit — eng eski kun): oʻlchangan / qoldiq 0 / SKU yoʻq, tovar qoldigʻi farqidan |
| `narx int[30]` | faqat narx oʻzgargan faol tovarda; aks holda `narx_oxirgi` |
| `olchangan_kun`, `tugagan_kun`, `tugaganiga`, `qoldiq_oxirgi` | skalyarlar — harakatsiz tovarda faqat shular |
| `belgi`, `belgi_max` | Uzumning «N kishi shu hafta sotib oldi» (oxirgi / eng katta) |
| `sharh_bosh`, `sharh`, `chegirma`, `kategoriya`, `dokon`, `nom` | — |

**Faol emas** tovar (30 kunda kamayish, toʻldirish, qoldiq oʻzgarishi yoʻq)
massivsiz yoziladi — jadval ~2 barobar kichik. Birinchi yozuv 2026-10-21: 842 664
tirik tovar, 431 147 faol, 222 MB. Yangilash bitta tranzaksiyada (yuk jadvali
`tovar_30kun_yuk` → son tekshiriladi → almashadi): yarim yangilangan holat
koʻrinmaydi, son mos kelmasa almashtirish rad etiladi.

**Bozor paneli (B, 0074, 2026-10-26)** — `so_bozor_qatorlar(p_kategoriya,
p_yangi_kun, p_max)`: turkumning hamma faol qatori (`narx` massivi va
`yangilandi` siz; eng katta turkum ~15 ming qator, ~4 MB), shu qatorlardagi
doʻkon nomlari (`zumsavdo.shop`) va «yangi» chegarasi (`market_day.id_frontier`,
`p_yangi_kun` kun oldingi yoki undan oldingi eng yaqin kun). Indeks
`tovar_30kun_kategoriya_idx (kategoriya)` — usiz har soʻrov 436 MB jadvalni
toʻliq oʻqirdi. Panelni FORMULA.md «Bozor paneli» hisoblaydi, funksiya emas.
Faqat `service_role`.

**Bozor paneli keshi (0075, 2026-10-27)** — `selleros.bozor_kesh`: turkum → hisoblangan
panel (`jsonb`), qaysi kun maʼlumotidan (`sana`) va qaysi kod versiyasi bilan
(`versiya` = `BOZOR_KESH_VERSIYASI`, bozor-paneli.ts). `so_bozor_kesh_oqi` joriy kunni
`zumsavdo.xulosa_jurnal` dan oladi va faqat shu kun + shu versiya panelini beradi;
`so_bozor_kesh_yoz` eskiroq kunni yangisining ustiga yozmaydi. Nega: Edge xotirasidagi
kesh har nusxada alohida — jonli, eng katta turkum takroriy soʻrovda ham 4 s edi.
`so_bozor_qatorlar` oʻzgarmadi (saralashsiz varianti iliq oʻqishda 0,86 → 0,80 s — farq kichik).
RLS yoqiq, siyosat yoʻq; faqat `service_role` funksiyalari orqali.

### AI tahlilchi jadvallari (0077–0082, 2026-11-05)

Nega: AI butun bozor boʻyicha savolga («kiyimda nechta sotuvchi yaxshi sotyapti, nimaga?»)
aniq raqam bilan javob bersin. Xom jadvallardan bunday hisob 1–3 daqiqa — chat uchun
sekin; tayyor jadval bilan < 1 s. Hech biri yangi oʻlchov emas — hammasi quyidagi manbalardan.

| Jadval | Nima | Manba |
|---|---|---|
| `zumsavdo.turkum` (0077) | Uzum turkum daraxti: `ota_id`, `chuqurlik`, `yol bigint[]` (ildizdan), `yol_nomi` («Kiyim › Ayollar kiyimi › Shimlar»), `barg` | skreyper `selleros_scraper.daraxt` (`turkum.yml`, kuniga 1 soʻrov) → `so_turkum_daraxti_yoz` (toʻliq almashtiradi; 5 000 dan kam tugun, ildizsiz, takror, yetim yoki halqa — rad) |
| `zumsavdo.tahlil_tovar` (koʻrinish → `_a`/`_b`) | har tovar: turkum, doʻkon, narx, `oyiga`/`holat`/`ishonch` (`zumsavdo.tovar_baho` — FORMULA.md «Tovar sotuvi» ning SQL nusxasi, 0078), `tushum` = oyiga × narx (ziddiyatsiz), trend (`s7/k7`, `s23/k23`), sharh, reyting (perepis), `yosh_kun` (tovar raqamidan) | `tovar_30kun` + oxirgi TOʻLIQ perepis oʻtishi + `product` |
| `zumsavdo.tahlil_census_dt` (koʻrinish → `_a`/`_b`) | doʻkon × barg, SHU PAYTGACHA: qoʻyilgan tovarlar (olib tashlanganlari ham), sharhli (sotuvi isbotlangan), doʻkonning jami buyurtmasi (Uzum hisobi) | `product` + `product_census` |
| `zumsavdo.tahlil_dokon_turkum` (koʻrinish → `_a`/`_b`) | doʻkon × barg, OXIRGI 30 KUN: tovar, sotgan, dona, tushum, narx medianasi, reyting, chegirma, tugagan, yangi | `tahlil_tovar` |
| `zumsavdo.tahlil_dokon` (koʻrinish → `_a`/`_b`) | doʻkon: ikkalasi + nom, yosh (eng eski tovaridan), asosiy turkum | yuqoridagilar |
| `zumsavdo.tahlil_turkum` (koʻrinish → `_a`/`_b`) | daraxtning HAR tuguni (ota ham — barglar yigʻindisi, doʻkon bir marta): sotuvchilar, sotgan, tovar, dona, tushum, eng yaxshi 20% / 10 doʻkon tushumi, narx medianasi, trend, shu paytgacha sotuvchilar | yuqoridagilar + daraxt |
| `zumsavdo.tahlil_jurnal` | har tugagan qurilish: qaysi kun, qaysi perepis oʻtishi (va sanasi), nechta qator, daraxtsiz tovar soni, qaysi nusxa, nechta qadam va daqiqa | `tahlil_qadam()` (yakun) |
| `zumsavdo.tahlil_qurilish` (0082) | bitta qator: faol nusxa (`a`/`b`), qurilayotgan nusxa, bosqich, kursor, qadamlar, oxirgi xato | `tahlil_qadam()` |
| `selleros.tahlil_limit` (0085) | foydalanuvchi × kun: nechta tahlil savoli (kunlik limit; umumiy shift — kun yigʻindisi) | `so_tahlil_limit` (atomik band qilish, faqat `service_role`) |
| `selleros.ai_suhbat_limit` (0087) | kiruvchi (IP ning HMAC xeshi, xom IP emas) × kun: nechta Gemini savoli (`/usta` AI chati; shaxsiy kunlik limit, 7 kundan eskisi oʻchadi) | `so_ai_suhbat_limit` (atomik band qilish, faqat `service_role`) |

Yangilash — `zumsavdo.tahlil_qadam()` (0082): har chaqiruv BITTA kichik qadam oʻz
tranzaksiyasida (25 000 tovar / 100 000 perepis raqami / doʻkon×turkum / doʻkon / bir guruh
turkum; work_mem 16MB, parallel ishchi yoʻq). pg_cron faqat KECHASI — UTC 20:00–02:59
(Toshkent 01:00–07:59), daqiqada bitta qadam, qadam 60 s dan oshsa bekor; kunduzi faqat qoʻlda
`tahlil_qadam(true)`. Faqat manba oʻzgarganda quriladi (`xulosa_jurnal` ning yangi kuni, yangi
toʻliq perepis oʻtishi, daraxt). Yangi maʼlumot NOFAOL nusxaga (`tahlil_*_a` yoki `_b`)
yoziladi; tayyor boʻlganda koʻrinishlar bir lahzada yangisiga oʻtadi — AI hech qachon yarim
tayyor jadvalni koʻrmaydi. Qurilish yarmida yangi `tovar_30kun` kuni kelsa — boshidan;
5 ta ketma-ket xato — toʻxtaydi (`tahlil_qurilish.oxirgi_xato`).

**05.11 hodisasi.** 0081 dagi birinchi variant (`tahlil_yangila` — beshta materialized view
bitta tranzaksiyada, 3 mln `product` × butun `product_census` hash birlashmasi, work_mem 64MB,
har 10 daqiqada) kunduzi 10:50 UTC da ishga tushib Micro bazani qotirdi; har restartdan keyin
keyingi 10 daqiqalik chaqiruv uni yana qotirdi. Saboq: katta ishni jonli bazaga faqat
(1) kichik qadamlarda, (2) kechasi, (3) birinchi qadamlari jonli oʻlchangandan keyin qoʻyish.
Tovar yoshi: 0043 statik
kalibrovkasi + `selleros.id_frontier` va `market_day.id_frontier` nuqtalari (3 mln dan
yuqori), chiziqli. AI asboblari (0080, faqat `service_role`): `so_tahlil_turkum_top`,
`so_tahlil_bozor`, `so_tahlil_sotuvchilar`, `so_tahlil_tovarlar`, `so_tahlil_dokon`,
`so_tahlil_tovar`, `so_tahlil_turkumlar` — har javobda `holat` (maʼlumot sanasi, perepis
sanasi). Hammasi `zumsavdo` sxemasida: anon/authenticated ga huquq yoʻq.

## 3. Usta jadvallari

### `product_flags`
Tuzoq bayroqlari. `product_id`, `kind` (8 turdan biri), `severity`
(block/warn/note), `reason`, `evidence` (jsonb), `computed_at`.

`evidence` majburiy — foydalanuvchi "nega?" desa raqam ko'rsatiladi.

### `category_requirements`
Kategoriya talablari — **qo'lda to'ldiriladi** (B0 seed).
`marking_required`, `certificate_required`, `entry_cost_uzs`,
`entry_weeks`, `optimal_entry_uzs`, `seasonality` (12 oylik massiv).

### `user_profiles`

1-qadam javoblari (`docs/1-QADAM-SAVOLLAR.md`, tasdiqlangan 2026-08-24).
Oʻn ikki savolning har biri bitta ustun; `answers` (jsonb) xom javobni
saqlaydi.

| Savol | Ustun | Turi |
|---|---|---|
| 1 | `experience` | text[] |
| 2 | `family_field` | text[] |
| 3 | `interest` | text[] |
| 4 | `budget_uzs` | bigint |
| 5 | `capital_lock` | text (`3_oy`/`6_oy`/`1_yil`/`muddatsiz`) |
| 6 | `hours_per_week` | integer (0–168) |
| 7 | `city` | text |
| 8 | `online_experience` | text (`yoq`/`biroz`/`tajribali`) |
| 9 | `has_uzum_shop` | boolean |
| 10 | `imported_from_china` | boolean |
| 11 | `cert_experience` | boolean |
| 12 | `risk_preference` | text (`ehtiyotkor`/`tavakkal`) |

**Hech biri `NOT NULL DEFAULT` olmaydi — ataylab.** Ha/yoʻq
savollarini `boolean not null default false` qilish oson va xato
boʻlardi: javob bermagan odam "yoʻq" degan odamga aylanadi. Masalan
11-savol `false` boʻlsa, sertifikat bilan ishlagan odam ishlamagan deb
hisoblanadi va unga eng foydali yoʻnalish koʻrsatilmaydi.

`budget_uzs` da nol **haqiqiy javob**: "hozircha pulim yoʻq". `null`
esa "aytmadi". Boʻsh maydonni nolga aylantirish taqiqlanadi —
`Number("")` nolga teng boʻlgani uchun bu eng oson tushib qolinadigan
xato. Kod tomonida `packages/shared/src/profil.ts` va uning testlari
shuni ushlab turadi.

Oʻlchab tasdiqlangan (2026-08-24): hamma javobi `null` boʻlgan qator
yoziladi; notanish qiymat va manfiy byudjet rad etiladi; byudjet noli
qabul qilinadi.

### `recommendations`
Har tavsiya logi: kimga, nima, qaysi ball va bayroq bilan, qachon.
Javobgarlik uchun ham, o'rganish uchun ham. `score_breakdown` (jsonb) —
"nega bu tovar?" shu yerdan ochiladi.

### `id_frontier`
Id→sana kalibrovkasining kunlik o'lchovi. Har kuni Uzumdagi eng katta
javob beruvchi mahsulot id si yoziladi. **7+** kunlik qator to'plangach
`id_yoshi()` statik jadvaldan dinamik regressiyaga o'tadi — chegara
`0043` da, va u yerda nega ettita ekani yozilgan (ikkita nuqta ham
regressiya beradi, lekin bitta anomal kun uni buzadi).

`platform`, `sana` (unique), `max_id` (topilgan eng yuqori id),
`probe_steps` (nechta so'rov ketdi), `created_at`.

> **Qachondan beri to'ladi.** 2026-09-02 dan. Bundan oldin bu bo'lim
> "har kuni yoziladi" deb turgan, lekin jadval **bo'sh** edi: zondni
> chaqiradigan qadam hech bir workflow da yo'q edi, va yozish yo'lining
> o'zi ham buzuq edi — `selleros.frontier_yoz` `selleros` sxemasida,
> PostgREST esa faqat `public` ni ko'radi (`0051`).
>
> O'lchov ishlashi tasdiqlangan: quruq yurish 3 285 215 topgan, 23
> qadamda. Zumsavdoning mustaqil zondi o'sha kuni 3 284 229 bergan —
> ikki boshqa amalga oshirish 0,03% farq bilan bir xil javob beradi.

## 4. Biznes

`users`, `subscriptions`, `payments` — mijoz, tarif, to'lovlar, dunning.
`ai_usage` — har LLM javobining narxi (maqsad: tarif narxining <8% i).
0072 (2026-10-22) dan yoziladi: Edge har Claude javobidan keyin `so_ai_sarf_yoz`
ni fonda chaqiradi — `user_id` (sessiya tokenidan; sessiyasiz soʻrovda boʻsh),
`model`, `purpose` (`ai-tushun`, `ai-yoz`, `sahifa`, `kartochka`…), tokenlar
(`input_tokens` — keshdan TASHQARI qism, `cache_read_tokens`, `cache_write_tokens`),
`cost_usd` — roʻyxat narxi boʻyicha taxmin (`llm-claude.ts`, `NARXLAR`; narxi
nomaʼlum model — `null`, nol emas), `cached` — prompt keshidan oʻqildimi. Matn
yozilmaydi. Gemini (bepul daraja) sarfi yozilmaydi. Shu kungacha jadval boʻsh
edi: yozuvchi yoʻq edi, panel «AI ulanmagan» derdi, Claude esa 10-19 dan beri
ishlardi.
`events` — mahsulot ichidagi harakatlar (KPI uchun).

`subscriptions` qatori **YOʻQ boʻlishi odatiy hol**: hamma bepuldan
boshlanadi va bu xato emas. `public.so_obuna(token)` shunchaki
qatorni beradi; uni qaysi rejaga oʻgirishni baza HAL QILMAYDI —
buni `packages/shared/src/tarif.ts` qiladi, chunki bir xil qoida
web, bot va kengaytmaga bitta joydan xizmat qilishi kerak.

`public.so_kpi_xom()` reja 8-boʻlimidagi KPI lar uchun XOM
sanoqlarni beradi — foiz ham, "yaxshi/yomon" ham unda yoʻq.
`ai` qismi (0072): `bugun` (Toshkent kuni), `kun7`, `kun30` (chaqiruv,
`usd`, narxsiz, mijoz, mehmon xarajati), `maqsad_30kun` va `xabar_7kun` —
mijozlar yozgan xabarlar (sarf yozilmay qolsa panel ogohlantiradi).
Sabab shu: bazada hisoblangan foizni testdan oʻtkazish uchun
har safar baza kerak boʻlardi.

## 5. Yozish qoidasi

- Yig'uvchi `service_role` bilan yozadi. Panel `anon` bilan **faqat
  o'qiydi** va faqat `public.so_*` orqali.
- O'zgarmagan o'lchov **yozilmaydi** (change-only). Kunlik jadval —
  yig'indi, xom o'lchov emas.
- Hisoblagich kamaysa (masalan sotuvchi tovarni almashtirgan) — bu
  anomaliya: sotuv `null` qo'yiladi va `anomaly` ga yoziladi. Manfiy sotuv
  hech qachon yozilmaydi.

## Versiya tarixi

| Versiya | Sana | O'zgarish |
|---|---|---|
| v1 | 2026-08-19 | Birinchi sxema (B0) |
| v2 | 2026-09-01 | `id_frontier` jadvali — id→sana kalibrovkasi uchun kunlik o'lchov |


## `sales_estimates` — sotuv qanday hisoblanadi

Uzum sotuv sonini bermaydi. `Product.ordersQuantity` bor, lekin u
yaxlitlangan va haqiqiy sotuvning ~55% ini ko'rsatadi — shuning uchun
**hech qachon so'ralmaydi**.

Sotuv **qoldiq farqidan** hisoblanadi:

```
sotilgan    = ketma-ket o'lchovlar orasidagi qoldiq KAMAYISHLARI yig'indisi
keltirilgan = o'sha o'lchovlar orasidagi qoldiq O'SISHLARI yig'indisi
```

**Ikkalasi alohida saqlanadi va bir-biridan ayirilmaydi.** Sinaldi:

| Qoldiq yo'li | To'g'ri javob | Sodda ayirish bersa edi |
|---|---|---|
| 100 → 95 → 98 → 90 | sotilgan **13**, keltirilgan **3** | 10 — ikkalasi ham yo'qoladi |

Ayirsak, "3 sotildi, 1 keltirildi" degan kun ikkala raqamini ham
yo'qotadi va tovari tugagan do'kon bilan ombori to'lgan do'kon bir xil
ko'rinadi.

### Bu TAXMIN, va u pastga qiyshiq

Ikki o'lchov orasida sotilib, keyin qayta to'ldirilgan tovar
ko'rinmaydi. Ya'ni raqam haqiqiydan **kam** bo'lishi mumkin, ko'p
bo'lishi mumkin emas. `certainty` ustuni kunlik o'lchov soniga qarab
belgilanadi: 3+ o'lchov — `yuqori`, 2 — `o'rta`, 1 — `past`.

### `stock` NULL va 0 — boshqa narsa

`0` — tovar tugagan (o'lchandi). `NULL` — qoldiq umuman o'lchanmagan
(yengil so'rov ishlatilgan). Aralashtirsak, o'lchanmagan tovar
"hammasi sotilgan" bo'lib chiqardi.

Qoldiq faqat **og'ir so'rovda** (`PRODUCT_QUERY_STOK`) keladi — u
javobni ~16 barobar shishiradi, shuning uchun faqat tanlangan
tovarlarga so'raladi.

### Zaxira yo'l ochiq belgilanadi

Qoldiq hali o'lchanmagan tovarda sotuv `buyers_per_week x 4.3` bilan
taxmin qilinadi. Bu **aniqroq emas**, shuning uchun javobda
`sotuvManbasi` maydoni bor: `olchandi` yoki `taxmin`. Foydalanuvchi
raqam qayerdan kelganini bilishi kerak.

## 6. Suhbat (2026-09-25)

Nazoratchi topshirigʻi: ssenariy sunʼiy intellektga joylashsin, bir
vaqtda bitta savol. Tartibni **kod** hal qiladi
(`packages/shared/src/ssenariy.ts`), LLM faqat jumlani odamdek aytadi va
`tekshiruv.ts` darvozasidan oʻtadi (raqam qoʻshsa — kod jumlasi ketadi).

### `suhbat_xabar` — jurnal, faqat qoʻshiladi
`(user_id, seq)` kalit. `rol` — `obunachi` / `menejer` / `kod`.
`savol_id` — qaysi savolga; `javob` — xom javob (`jsonb`). Tahrir va
oʻchirish trigger bilan taqiqlangan (`recommendations` bilan bir xil sabab).

### `yol` — hozirgi oʻrin
`user_id` kalit. `holat` (`jsonb`) — `ssenariy.ts` dagi `YolHolati`:
`{javoblar, natijalar}`. `qadam` 1–12. **Ustunlarda emas, jsonb da** —
ssenariy oʻzgarganda migratsiya kerak boʻlmasin.

`so_suhbat_yoz` `yol` qatorini `for update` bilan qulflaydi: bir odamning
ikki soʻrovi bir vaqtda kelsa `seq` toʻqnashmaydi.

Byudjet va Uzum doʻkoni javoblari `user_profiles` ga ham yoziladi
(`budget_uzs`, `answers`) — 2-qadam profilni oʻsha yerdan oʻqiydi. Boʻsh
javob `null`, nol emas.

> **Topilma (2026-09-25).** `so_profil_oqi` va `so_profil_yoz` ikkala
> backendda chaqiriladi, lekin **birorta migratsiyada taʼriflanmagan**.
> Suhbat ularga suyanmaydi; masala BACKLOG da.
