import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Ilova kodi bitta faylda (til lug'ati yuklangandan keyin bir so'rov bilan keladi); faqat tekshiruv katalogi alohida
  // Ikki fayl: "boot" (React, til tizimi) avval ishlaydi va lug'atni yuklaydi, keyin "app" (butun ilova) — modul darajasidagi
  // matnlar shuning uchun tanlangan tilda hosil bo'ladi. Ko'p mayda fayl bo'lmaydi (so'rovlar soni kam).
  build: { rollupOptions: { output: { manualChunks: (id) => {
    if (id.includes('/src/i18n/catalog.json')) return 'catalog';
    // i18n/format.ts — til tizimi (index.ts) undan ko'plik shakllarini oladi: boot bo'lagida bo'lishi shart, aks holda boot → app statik import (oq ekran)
    if (/\.css($|\?)/.test(id) || /\/src\/(main\.tsx|i18n\/(index|uz|format)\.ts|lib\/(cloudBoot|progressMerge|referral|pendingPromo|netRetry|install|track)\.ts)$/.test(id) || /node_modules\/(react|react-dom|scheduler|@fontsource|@fontsource-variable)\//.test(id)) return 'boot';
    // Faqat lazy() orqali ochiladigan sahifalar va ular yolg'iz ishlatadigan modullar (src/App.tsx): app'dan bu bo'laklarga statik import yo'q
    if (/\/src\/(pages\/(Studio|Admin|Creator|Leads)|components\/(AdminOps|CertAdmin|ImportPanel|StudioTests|TranslationsPanel))\.tsx$/.test(id)) return 'staff';
    if (/\/src\/(pages\/(Certificates|CertificateVerify)\.tsx|lib\/(certRender|pdf)\.ts)$/.test(id) || /node_modules\/qrcode-generator\//.test(id)) return 'cert';
    // Til kurslari (koreys...): faqat lazy sahifa ishlatadi — alohida bo'lak (asosiy yuklanishga qo'shilmaydi)
    // Ingliz kursi darslari ham ishlatadigan yengil modullar (savol ishorasi tarjimasi: LessonItem → courseDict) — asosiy bo'lakda: app ↔ lang aylanasi bo'lmasin
    if (/\/src\/lang\/(courseDict|geHints|l10n|readScript|hangul)\.ts$/.test(id)) return 'app';
    if (/\/src\/(lang\/|content\/course\/|pages\/Course\.tsx)/.test(id) && !/\.test\.ts$/.test(id)) return 'lang';
    // IELTS kursi kontenti umumiy dars indeksida (content/lessons/index.ts) sinxron ishlatiladi — alohida bo'lak foyda bermaydi
    // Dars/test kontenti (~2 MB) alohida bo'lak: ilova kodi o'zgarganda (har deploy) brauzer kontentni qayta yuklamaydi; ikkalasi parallel keladi
    if (/\/src\/lib\/(levels|lessons|typed|grammarCheck|adaptive\/(taxonomy|graph))\.ts$/.test(id)) return 'content'; // kontent shularni import qiladi: aylana bog'liqlik bo'lmasin
    if (/\/src\/content\/.+\.(ts|json)$/.test(id) && !/\/src\/content\/.+\.test\.ts$/.test(id)) return 'content';
    if (id.includes('/src/') || id.includes('node_modules')) return 'app';
    return undefined;
  } } } },
  server: { proxy: { '/api': 'http://127.0.0.1:3101' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:3101' } },
});
