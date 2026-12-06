/**
 * Usta — 1-qadam formasi va 2-qadam yoʻnalishlari.
 *
 * `transpilePackages` kerak: `@selleros/shared` ishchi maydondagi
 * TypeScript paketi, u oldindan qurilmaydi. Mantiq shu yerda ham,
 * backendda ham AYNAN bir xil boʻlishi shart — savol matni va ball
 * qoidasi ikki joyda takrorlansa, ular albatta ajralib ketadi.
 *
 * NEGA WEBPACK, TURBOPACK EMAS
 *
 * `@selleros/shared` ichida importlar `.js` bilan yoziladi
 * (`./profil.js`), fayllar esa `.ts`. Bu Node ESM ning talabi —
 * TypeScript `.js` yozishni soʻraydi va oʻzi `.ts` ni topadi.
 *
 * Turbopack bu moslashtirishni qilmaydi va 14 ta "Module not found"
 * beradi. Webpack da `extensionAlias` bor.
 *
 * Uchta yoʻl bor edi:
 *   1. `shared` ni `dist/` ga qurish — lekin u yana bitta hosila
 *      artefakt, yaʼni yana bitta eskirish manbai;
 *   2. importlardan `.js` ni olib tashlash — Node ESM da ishlamaydi;
 *   3. webpack.
 *
 * Uchinchisi tanlandi: u hech narsani buzmaydi va Turbopack shu
 * imkonni olgach bitta qatorni oʻchirish kifoya.
 */
const config = {
  reactStrictMode: true,
  transpilePackages: ['@selleros/shared'],

  /*
   * `/` — oddiy React sahifa (`src/app/page.tsx`).
   *
   * Ilgari u statik `public/sotuv.html` edi: dizayn qadogʻidan
   * `qurish.mjs` bilan yasalar va `route.ts` ichiga jonli raqamni
   * matn almashtirib qoʻyardi. 2026-09-24 dagi yangi dizayn bilan
   * bu quvur olib tashlandi — endi yoʻnaltirish ham, qurish skripti
   * ham yoʻq.
   */

  /*
   * `/usta` — yangi ZumSavdo ilovasi (5 funksiya oynasi, Uzum analitikasi).
   * U `zumsavdo` omboridagi `ilova/` dan statik qurilib `public/usta/` ga
   * qoʻyiladi (HashRouter: `/usta#/uzum`). Eski AI suhbat sahifasi olib
   * tashlandi (ega qarori, 2026-11-18). `beforeFiles` — `public` fayllardan
   * oldin ishlaydi.
   */
  /*
   * `/yonaltirish` — eski suhbat manzili. 2026-11-18 da eski suhbat olib tashlangach bu manzil
   * 404 berardi (2026-12-06 sinovi); eski havolalar endi ilovadagi Yoʻnaltirish/FAQ oynasiga
   * boradi. Vaqtinchalik (307): manzil kelajakda yana ishlatilishi mumkin.
   */
  async redirects() {
    return [
      { source: '/yonaltirish', destination: '/usta#/faq', permanent: false },
    ];
  },

  async rewrites() {
    return {
      beforeFiles: [
        { source: '/usta', destination: '/usta/index.html' },
        // «Maxfiylik» ruschasi (ikkinchi koʻrik, 12-taklif) — xuddi Usta kabi statik nusxa.
        { source: '/maxfiylik', has: [{ type: 'cookie', key: 'so_til', value: 'ru' }], destination: '/maxfiylik/ru' },
      ],
    };
  },

  webpack(webpackConfig) {
    webpackConfig.resolve.extensionAlias = {
      ...webpackConfig.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
    };
    return webpackConfig;
  },
};

export default config;
