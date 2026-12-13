# Sellzen — umumiy holat va yo'l xaritasi

> Repozitoriy nomi: **Sofsavdo/Sellzen.ai** (nomi o‘zgargan: eski API manzili ishlamaydi). Yagona joriy hujjat: nima ishlaydi, tariflar, ochiq ishlar. Holat: **2026-12-04**. Eski dated audit/rejalar o'chirildi (git tarixida bor); so'nggi auditlar: `AUDIT_2026-12-03.md` (mahsulot, bozor, texnik) va `AUDIT_2026-12-04.md` (til kurslari, rasmiy manbalar, maqolalar).

## 1. Mahsulot (production'da)

| Bo'lim | Holat |
|---|---|
| General English | A1–C2 darslar, grammatika, lug'at o'yinlari, mashq banki (`A1_COVERAGE.md`, `LEVELS_COVERAGE.md`, `PRACTICE_BANK.md`) |
| Imtihonlar | IELTS (4 bo'lim + to'liq imtihon, server sessiyasi), CEFR, Digital SAT (`SAT_COVERAGE.md`, `REAL_EXAM_EXPERIENCE_SPEC.md`) |
| Menyu | **Ingliz tili**: General English (til kurslari kabi ro'yxat), IELTS, CEFR, SAT, Grammatika, O'yinlar · **Imtihon**: imtihon muhiti, Mock IELTS, Mock CEFR, Mock SAT, natijalar (2026-12-04) |
| Chet tillari | Koreys 234, nemis 209, rus 198, turk 190 dars — hammasi **A1–B2**, ovozli. Koreys: EPS-TOPIK mashq testi (15+15) va to'liq test (20+20, 50 daqiqalik taymer). Nemis: Goethe uslubidagi mashq testi (Hören 15 + Lesen 15, har modul 60%). `LANG_COURSES.md` |
| Sellzen AI ustoz | Ovozli suhbat, Writing/Speaking AI bahosi; limitlar admin panelda (`AI_COST_ARCHITECTURE.md`, `AI_TEACHER_CHARACTER_SPEC.md`) |
| Gamifikatsiya | XP, seriya, kvestlar, boss, liga, duel, sertifikat (`GAMIFIED_LEARNING_SPEC.md`) |
| O'sish | Taklif/hamkorlik (`PARTNERS_OPEN_ACCESS.md`), Telegram eslatmalari (`TELEGRAM_NUDGES.md`), UTM/manba atributsiyasi, PWA (`INSTALL_APP.md`) |
| SEO maqolalar | 36 ta × 6 til; ilova menyusida yo'q, kompyuterda footer va admin panelda havola (`SEO_ARTICLES.md`) |
| Interfeys tillari | uz (manba), ru, en, kk, ky, tg — katalog 100% |

## 2. Tariflar (egasi qarori, 2026-12-02 — o'zgartirilmagan)

| Tarif | Ichki id | Ochadi | Narx (admin) |
|---|---|---|---|
| **Free** | — | kuniga 1 dars, mock testlar, haftasiga 1+1 AI baho, ovozli ustoz haftasiga 5 daq, tillar — boshlanish bepul | 0 |
| **Starter** | `general` | General English cheksiz + barcha chet tillari (koreys, nemis, turk, rus — hamma darajalar), ustoz oyiga 30 daq | `PLAN_PRICE_GENERAL` |
| **Premium** | `all` | Starter + IELTS, CEFR, SAT cheksiz, AI baho oyiga 20+20, ustoz oyiga 80 daq | `PLAN_PRICE_ALL` |
| VIP | `premium` | Legacy: yangi xarid yopiq, amaldagi to‘lov muddati tugaguncha ishlaydi | — |
| Kun / Hafta pass | `pass_day`, `pass_week` | Starter bo'limlari 1 yoki 7 kunga (`PASSES.md`) | `PASS_DAY_PRICE`, `PASS_WEEK_PRICE` |

- Eski `exam` va `lang` tariflari sotilmaydi (legacy), olinganlari muddati tugaguncha ishlaydi.
- Tarifsiz til ochish: do'stlar yoki bitta tilni to'lash (`LANG_COURSES.md` → «Til ochish»). B1/B2 ham A2 qoidasiga kiradi.
- Narx va limitlar faqat Admin → Narxlar / Limitlar orqali o'zgaradi; koddagi qiymat — standart.
- To'lov: Hamyon (kartaga o'tkazma) + ixtiyoriy o'z karta-to'lov moduli (`OWN_CARD_PAYMENTS.md`).

## 3. Sifat va jarayon

- Har PR oldidan: `npm run test:ci`, `npx tsx e2e/run.ts`, `e2e/login.ts`, `e2e/voice.ts` (GitHub Actions hisob to'lovi sababli ishlamaydi — testlar qo'lda).
- Deploy: `main` → Railway avtomatik (`runbooks/railway-deploys.md`). Zaxira: kunlik avtomatik (`runbooks/backup-restore.md`).
- Production baza, secrets, DNS, provayderlar — faqat egasining ruxsati bilan.

## 4. Keyingi ishlar (ustuvorlik bo'yicha)

| # | Ish | Kim | Holat |
|---|---|---|---|
| 1 | Click/Payme/Uzum merchant ulash (to'lov yakunlanishi ~3% → 30%) | Egasi (shartnoma) + backend | Ochiq |
| 2 | Bepul ovozli daqiqalar xarajatini qayta ko'rish | Egasi qarori | Ochiq |
| 3 | GitHub CI tiklash (hisob to'lovi) | Egasi | Ochiq |
| 4 | Mockdan keyin «3 xato → 3 dars» shaxsiy reja (D7 retention) | Mahsulot | Ochiq |
| 5 | Til kurslari: C1/C2 | Egasi qarori bilan keyinroq | Rejada |
| 6 | Goethe B1/B2: Schreiben va Sprechen modullari (AI baho bilan) | Mahsulot | Ochiq |
| 7 | Til kurslari ichki matnlarini rus/qozoq tiliga tarjima | Kontent | Ochiq |
| 8 | Ona tili korrektori bilan kontentni tanlab tekshirish (har darajadan 15–20%) | Kontent | Ochiq |
| 9 | O'quv markazlari uchun pilot (guruhlar bor) | Sotuv | Ochiq |
| 10 | Til kurslari ichidagi tushuntirishlarni 5 tilga tarjima qilish: admin «Til kurslarini AI bilan tarjima qilish» tugmasini bosadi (quvur tayyor) | Egasi (AI xarajati ~$2–5) | Ochiq |
| 11 | Huquqiy sahifalar va bepul vositalar en/kk/ky/tg tilida (hozir bu tillarda ruscha versiya ochiladi) | Kontent | Ochiq |
| 12 | **P0.** Hosting regioni va maxfiylik siyosati («serverlar Yevropada») mosligini tekshirish | Egasi | Ochiq |
| 13 | **P0.** Bepul ovozli suhbat uchun global kunlik limit: `LIVE_FREE_GLOBAL_DAILY_MINUTES` (standart 0 = cheksiz) | Egasi (Railway/Admin) | Ochiq |
| 14 | **P0.** Off-site backup (`BACKUP_S3_*`) yoqilganini tasdiqlash | Egasi | Ochiq |
| 15 | Rasmiy support email (hozir to'lov xatosida «Yordamga yozish» chat tugmasi) | Egasi | Ochiq |
| 16 | To'rt AI tahlilining yakuniy xulosasi: `docs/AUDIT_2026-12-05_AI_TAHLILLAR.md` | — | **Bajarildi** (2026-12-05) |
| — | EPS-TOPIK 20+20 formati va 50 daqiqalik taymer | — | **Bajarildi** (2026-12-04) |
| — | Nemis: Goethe uslubidagi mashq testi (Hören + Lesen) | — | **Bajarildi** (2026-12-04) |
| — | B1/B2: 4 til | — | **Bajarildi** (2026-12-03/04) |
