# Sellzen: ingliz tili, imtihonlar (IELTS / CEFR / SAT) va chet tillari platformasi

> Holat: 2026-12-04. Production: Railway (`main` filialidan avtomatik deploy). Hujjatlar ro'yxati: [`docs/README.md`](docs/README.md), umumiy holat va yo'l xaritasi: [`docs/STATUS.md`](docs/STATUS.md).

Brend nomi: **Sellzen** (`src/brand.ts`, sayt: sellzen.uz). "IELTS" so'zi brend nomida ishlatilmaydi (savdo belgisi);
rasmiy emasligi haqidagi ogohlantirish `BRAND.disclaimer` da.

### Brend: Sellzen (avvalgi nomi Bandly) — qaysi ichki nomlar ataylab saqlangan

Foydalanuvchiga ko'rinadigan hamma joy — Sellzen (`scripts/build/brand.test.ts` kod, SEO sahifalar va hujjatlarni tekshiradi).
Quyidagilar **ataylab** eski nom bilan qoldi, chunki ularni o'zgartirish mavjud foydalanuvchilar ma'lumotini yoki production'ni buzadi:

| Nom | Nega o'zgartirilmaydi |
|---|---|
| `bandly.*` localStorage kalitlari (`bandly.profile.v1`, `bandly.mastery.v1` …) | Qurilmadagi va serverdagi progress shu kalitlarda; server faqat `bandly.*` kalitlarni qabul qiladi |
| `/data/bandly.sqlite`, zaxiralar `bandly-<UTC>.sqlite` | Production baza fayli va mavjud zaxiralar shu nomda |
| persona id `'bandi'` (ko'rinadigan nomi "Sellzen AI") | O'quvchilarning saqlangan ustoz tanlovi shu id bilan |
| `bandly-webhook` (Telegram webhook sirining tuzi) | O'zgarsa webhook sirini qayta o'rnatish kerak |
| Telegram bot `@Sellzenbot` (2026-11-21 dan; avvalgi `@Bandly_robot` ishlatilmaydi) | Token Railway'da `TELEGRAM_BOT_TOKEN`. Nom, tavsif, buyruqlar va rasm server ishga tushganda avtomatik o'rnatiladi; /start'da @Sellzen_AI kanaliga majburiy obuna va Telegram kontakti so'raladi (`server/botFlow.ts`) |
| Railway servis `bandly`, domen `bandly-production.up.railway.app`, GitHub `Sofsavdo/Bandly` | Infratuzilma nomlari; o'zgartirish egasi tomonidan (volume, domen va ulanishlar shu nomga bog'langan) |

O'zbekcha matnlardagi "bandi" (masalan "Mock bandi", "Task Response bandi") — brend emas, "band" so'zining egalik shakli.

## Ishga tushirish

```bash
npm install
npm run dev      # http://localhost:3100  (frontend)
npm run server   # http://127.0.0.1:3101  (reyting API, SQLite; Node 22+, `node:sqlite`)
npm test         # ball hisoblash, baholash, o'yin/XP, takrorlash tizimi, lug'at yaxlitligi
npm run build    # statik fayllar: dist/
```

## Mahsulot tuzilishi

| Bo'lim | Tarkibi |
|---|---|
| **General English** (`#/learn`) | A1–C2 darslar (kashf → mashq → yozish → nazorat), grammatika, lug'at o'yinlari, mashq banki, «Eshit va takrorla» |
| **Imtihonlar** (`#/exam`, `#/mocks`) | IELTS (Reading, Listening, Writing, Speaking, to'liq imtihon simulyatsiyasi), CEFR, Digital SAT; server baholashi, taxminiy ball |
| **Chet tillari** (`#/til`) | Koreys, nemis, turk, rus — **A1 dan B2 gacha** (C1/C2 keyinroq), hammasi ovozli; EPS-TOPIK va Goethe uslubidagi mashq testlari. Batafsil: `docs/LANG_COURSES.md` |
| **Sellzen AI ustoz** | Ovozli suhbat (Speaking), Writing AI bahosi, kunlik limitlar admin panelda |
| **Maqolalar** | 36 ta SEO maqola × 6 til (`/maqolalar`, `/ru/stati`, ...); ilova menyusida yo'q — kompyuterda sahifa pastida va admin panelda havola (`docs/SEO_ARTICLES.md`) |

Tariflar: **Free · Starter · Premium** + 1/7 kunlik pass (`docs/STATUS.md` → «Tariflar»). VIP reja yangi xarid uchun yopiq; avvalgi obunalar muddati tugaguncha ishlaydi. Narx va limitlar faqat admin panelda o'zgaradi (Admin → Narxlar / Limitlar). To'lov: Hamyon (kartaga o'tkazma, production'da yoqilgan), ixtiyoriy o'z karta-to'lov moduli (`docs/OWN_CARD_PAYMENTS.md`).

## O'yinlashtirish

- **XP, daraja, kunlik maqsad, seriya (streak), yutuqlar** (`src/lib/game.ts`, sof funksiyalar, testlangan).
- **Takrorlash tizimi (Leitner)** (`src/lib/srs.ts`): xato javob so'zni 0-qutiga qaytaradi, to'g'ri javob intervalni 1/3/7/14/30 kunga oshiradi.
  O'yinlar har sessiyada muddati kelgan so'zlarni birinchi navbatda beradi, kamida 30% yangi so'z bilan.
- **3 ta so'z o'yini** (152 ta IELTS so'zi, 14 mavzu): So'z poygasi (60 soniya, 3 jon, kombo), Juftlik, Imlo sinovi (eshitish tugmasi bilan).
- **Maskot** (`src/components/Mascot.tsx`, original SVG, 6 kayfiyat, jumladan kulgi; o‘yin va onboarding uchun).
- Mock test, Grammar, Writing, Speaking tugaganda ham XP beriladi.
- **Duel** (`#/duel`): havola/kod orqali do'st bilan bir xil 10 ta so'zda raqobat (har savolga 12 soniya, tezlik ball beradi, ball teng bo'lsa tezroq tugatgan yutadi). Server natijani tekshiradi (ball va vaqt chegaralari), duel 48 soat amal qiladi, 8 tagacha o'yinchi.
- **Speaking: jonli ovozli suhbat** (`#/exam/speaking`): Sellzen AI ustoz IELTS tartibida (tanishuv, Part 1, Part 2 tayyorgarlik+monolog, Part 3) gapiradi, siz ovoz bilan javob berasiz.
  Ovoz ustoz suhbati va Speaking baholash uchun **serverga yuboriladi** (ovoz yozuvi serverda saqlanmaydi): server nutqni ElevenLabs Scribe bilan matnga aylantiradi,
  Speaking imtihonida talaffuz bahosi uchun ovoz AI provayderiga (Google) uzatiladi, jonli suhbat (Gemini Live) real vaqtda ishlaydi. Provayder kalitlari faqat serverda.
  Ustozning "miyasi": AI kalitlari ulangan bo'lsa LLM (matn va ovoz); kalit yo'q yoki limit/kvota tugasa — qoidaviy rejim (`src/lib/examiner.ts`) va yozma/oddiy ovozli rejim.
- **Reyting** (`#/league`): laqab bilan qo'shilish (parolsiz), haftalik va umumiy jadval. Server XP o'sishini cheklaydi
  (har hodisa bir marta qabul qilinadi, manba va kun bo'yicha chegara; `server/xp.ts`). Mock Arena XP'sini server o'zi beradi.

## Ovoz sifati: neyron audio

Brauzerning standart ovozi (ayniqsa Android'da hind lahjali yoki qo'pol) o'rniga **oldindan yaratilgan neyron ovoz** ishlatiladi:
- `public/audio/listening/*.mp3`: 4 ta Listening testining to'liq audiosi (ikki xil spiker, Britaniya talaffuzi).
- `public/audio/clips/*.mp3`: ustozning 228 ta gapi (barcha savollar, ko'rsatmalar, inglizcha reaksiyalar). Fayl nomi matnning qisqa kaliti (`src/lib/clipHash.ts`).
- Ilova avval tayyor faylni chaladi; matn uchun fayl bo'lmasa (masalan AI yaratgan yangi savol) **yaxshilangan brauzer ovoziga** o'tadi: tabiiy/onlayn ovozlar va Britaniya/AQSh talaffuzi afzal, hind lahjasi (`en-IN`) eng oxirgi tanlov.
- Model: [Kokoro](https://github.com/thewh1teagle/kokoro-onnx) (ochiq, Apache-2.0), CPU'da ishlaydi, kalit talab qilmaydi.
- Qayta yaratish: `tools/gen-audio.py` ichidagi ko'rsatmaga qarang (`npx tsx tools/audio-tasks.ts > tasks.json`, keyin generator). Kontent yoki ustoz matnlari o'zgarsa shuni qayta ishga tushiring; mavjud fayllar qayta yaratilmaydi.
- Server audioga `Range` so'rovlarini qo'llaydi (Safari uchun majburiy).
- Cheklov: o'zbekcha reaksiyalar uchun neyron ovoz yo'q (qurilmada o'zbekcha ovoz bo'lsa o'sha ishlatiladi, aks holda inglizcha variant). Hissiyot faqat tezlik va ohang bilan beriladi.

## Dizayn tizimi

Shriftlar: Unbounded (sarlavhalar) va Inter (matn), paket ichida (`@fontsource`), tashqi serverga bog'liq emas. Ikonkalar: `lucide-react`. Barcha ranglar, radiuslar va soyalar `src/styles.css` boshidagi tokenlarda; qorong'i rejim avtomatik. Mobilda pastki tezkor panel va menyu, kompyuterda yuqori menyu.

## Ustoz shaxsiyati (Speaking)

4 daraja (profilda yoki Speaking boshida tanlanadi): **0 Yumshoq**, **1 Hazil** (kinoya), **2 Qattiq (18+)**, **3 Jallod (18+)**.
- 2 va 3 daraja faqat foydalanuvchi "18 yoshdan oshganman va qattiq so'kishni xohlayman" belgisini qo'ygandan keyin ishlaydi (o'z-o'zini tasdiqlash, yosh tekshiruvi emas).
- **Internetsiz (AI'siz) ham ishlaydi:** o'zbek tilida so'zlashuvchilarga xos ~13 ta odatiy xatoni (`I am agree`, `he go`, `more better`, `peoples`...) qoidalar bilan topib, xato va to'g'ri variantni ko'rsatib kuladi/so'kadi; shuningdek to'ldiruvchi tovushlar ("um"), qisqa javob, sustlik va jimlikka reaksiya, yaxshi javobga maqtov. Mascot javob davomida ham xatoni sezib "g'azablanadi".
- **Hissiyot ovozda:** brauzer ovozi faqat ohang, tezlik va balandlik bilan hissiyot beradi (g'azab past/tez, kulgi baland, hafsalasizlik past/sekin; kulgi uchun avval "ha-ha-ha"). **Haqiqiy kulgi va jonli hissiyot emas.** Qurilmada o'zbekcha ovoz bo'lsa reaksiya o'zbekcha, bo'lmasa inglizcha aytiladi (o'zbekcha matn ekranda).
- **AI yoqilganda** reaksiya va savol birga, hissiyat bilan keladi. Server har bir AI reaksiyasini tekshiradi.
- **Hech qachon:** oila, ota-ona, din, millat, jins, tashqi ko'rinish, nogironlik, siyosat, jinsiy mazmun, tahdid. Bu ro'yxat (`FORBIDDEN`) kontent va AI javoblarida testlar bilan tekshiriladi.
- Ilova do'konlari, reklama platformalari va mahalliy qonunlar so'kinish mazmuniga cheklov qo'yishi mumkin; chiqarishdan oldin tekshirilishi kerak.

## AI ulash (ixtiyoriy)

Kalit bo'lmasa hammasi qoidaviy rejimda ishlaydi. AI ulash uchun:

```bash
cp .env.example .env     # AI_PROVIDER, AI_API_KEY, AI_MODEL ni to'ldiring (kalitni faqat shu faylga yozing)
npm run server           # AI holati ishga tushganda yoziladi: "(AI: anthropic)"
```

- Qo'llanadi: Anthropic, Gemini va OpenAI-mos xizmatlar (OpenAI, Groq, OpenRouter; `AI_BASE_URL` bilan).
- **Speaking:** AI faqat yaxshi javobdan keyin javobga bog'liq savol beradi (suhbatda eng ko'pi 3 ta) va suhbat oxirida baho beradi. Tartib va vaqtni qoidaviy ustoz boshqaradi. AI xato qilsa skript davom etadi.
- **Writing:** "AI baholash" tugmasi: 4 mezon, kuchli/zaif tomonlar, tuzatishlar. Kamida 30 so'z kerak.
- Xavfsizlik: kalit faqat serverda; AI so'rovlari laqab-token talab qiladi va kuniga `AI_DAILY_LIMIT` bilan cheklangan; nomzod matni "ishonchsiz ma'lumot" sifatida ajratiladi; AI javobi qat'iy tekshiriladi (baho 0–9, 0.5 qadam, overall serverda IELTS qoidasi bilan hisoblanadi).
- Maxfiylik: AI yoqilganda **matn** (ovoz emas) AI provayderiga yuboriladi; foydalanuvchiga ekranda aytiladi.
- Talaffuz matndan baholanmaydi ("baholanmaydi" deb ko'rsatiladi).
- Sinash: `npm test` uchala provayder formatini soxta server bilan tekshiradi; haqiqiy kalit bilan sinalmagan.

## Kirish siyosati

Ro'yxatdan o'tmagan mehmon faqat landing sahifasini (`#/`) va ochiq SEO vositalarini (`/vositalar/...`) ko'radi; ilovaning qolgan bo'limlari (darslar, mock, o'yinlar, ustoz) hisob talab qiladi. Bu egasining qarori (2026-11). Ochiq server marshrutlari: duel natijasi (`getDuel` — faqat laqab, ball va so'zlar), sertifikatni tekshirish, `/api/i18n`, `/api/event`, to'lov callback'lari.

## Tillar (6 ta)

- Interfeys tillari: **o'zbekcha (asosiy, manba)**, ruscha, inglizcha, qozoqcha, qirg'izcha, tojikcha. Til tanlovi `bandly.lang` da saqlanadi; birinchi ochilishda Telegram yoki brauzer tili aniqlanadi.
- Kalit — o'zbekcha manba matn: `L('...')`. Katalog: `npx tsx scripts/i18n/extract.ts` → `src/i18n/catalog.json` (hammasi) va `src/i18n/catalog-ui.json` (ekranlar, server xabarlari, bot).
- Tarjimalar **kodda**: `src/i18n/locales/{en,ru,kk,ky,tg}.json`. Server birlashtirish tartibi: AI tarjima (baza) < repo fayllari < metodist tahriri (baza). Til interfeys katalogi 100% bo'lganda yoqiladi.
- `scripts/i18n/locales.test.ts` (`npm test` ichida): eskirgan/bo'sh kalit, `{0}` o'rinbosarlar, kirill yozuvi, qo'shtirnoqdagi inglizcha o'quv iboralari o'zgarmaganini va **5 tilda butun katalog (interfeys + kontent) 100%** ekanini tekshiradi. Evristika o'tkazib yuboradigan aralash satrlar `src/i18n/extra-content.json` da.
- Inglizcha o'quv materiali (so'zlar, misol gaplar, matnlar, audio skriptlar, javob variantlari) **tarjima qilinmaydi**; faqat atrofidagi tushuntirish va interfeys tarjima qilinadi. Bunga `src/i18n/keep-english.json` va extractor filtrlari xizmat qiladi.
- Katalog (7 803 matn: 2 101 interfeys + 5 702 kontent) 5 tilda kodda to'liq. Inson-muharrir (ona tili) tekshiruvi hali o'tkazilmagan. SEO vositalar sahifalari hozircha o'zbekcha + ruscha.

## Limitlar va narxlar (admin panel)

Admin kabineti → **Limitlar**: bepul tarif (kunlik darslar, haftalik AI baholash, kunlik ovozli suhbat daqiqalari, ovozli javoblar), tariflar (oylik ovozli daqiqa, AI Writing/Speaking soni), AI ustoz kunlik xabarlari, qo'ng'iroq davomiyligi, taklif bonuslari (XP, All Access kunlari, 30 kunlik cheklov), oylik narxlar va xarajat himoyasi.
- Ustunlik: admin panelda saqlangan qiymat > Railway o'zgaruvchisi > koddagi standart (`server/settings.ts`). O'zgarish serverni qayta ishga tushirmasdan darhol ishlaydi va `admin_audit` jurnaliga yoziladi; "qaytarish" tugmasi admin qiymatini o'chiradi.
- Tariflar sahifasi, landing, ogohlantirishlar va to'lov summasi bir xil manbadan oladi (`/api/pay/config` → `limits`), shuning uchun e'lon qilingan va haqiqiy limit doim bir xil.
- Test: `server/settings.test.ts`.

## Zaxira nusxa

Kunlik avtomatik zaxira (`server/autoBackup.ts`), `BACKUP_KEEP_DAYS`. Tashqi S3-mos ombor ixtiyoriy (`BACKUP_S3_*` — to'liq bo'lmasa xato ko'rsatiladi). Holat admin panelida (Analitika → Zaxira): oxirgi nusxa vaqti, soni, tashqi ombor holati, xatolar, 27 soatdan eski bo'lsa ogohlantirish. Tiklash: `docs/runbooks/backup-restore.md`.

## Analitika

Hodisalar (`server/events.ts`): umumiy son va **noyob brauzerlar** (anonim `bandly.vid` → tuzli sha256; xom IP saqlanmaydi; 10 daqiqada 120 hodisa chegarasi; 180 kun saqlanadi). Admin voronkasi kogorta bo'yicha: tanlangan davrda ro'yxatdan o'tganlarning qanchasi daraja testi, dars, mock, to'lov (≥1) va qayta to'lov (≥2) qilgani, oldingi teng davr bilan solishtirish.

## Ma'lum cheklovlar

- Live (jonli ovoz) provayderi ishlamasa ilova avtomatik oddiy ovozli rejimga o'tadi (STT + matnli AI + TTS) va buni foydalanuvchiga aytadi; ikkinchi Live provayder yo'q.
- Asosiy JS bo'lagi katta (asosan dars kontenti); til kurslari alohida (lazy) bo'lakda.
- GitHub Actions CI hisob to'lovi sababli ishlamaydi — testlar har PR oldidan qo'lda ishga tushiriladi (`npm run test:ci`, `npx tsx e2e/run.ts`, `e2e/login.ts`, `e2e/voice.ts`).

## Keyingi bosqichlar

Yagona ro'yxat: [`docs/STATUS.md`](docs/STATUS.md) → «Keyingi ishlar».

## Kontent qoidalari

- Faqat original matnlar (xayoliy ma'lumotlar mumkin); rasmiy Cambridge/IELTS materiallarini nusxalamang.
- Har bir javob uchun `evidence` (dalil). Band doim "taxminiy" deb ko'rsatiladi.
- Lug'atda o'zbekcha ma'nolar takrorlanmasin (variantlar adashmasligi uchun, testda tekshiriladi).


## Daraja aniqlash va shaxsiy dastur

- `#/placement`: 20 tagacha savol, A1–C1 bloklari ketma-ket (blokdan o'tish: 4 tadan 3 ta). Natija profilga `level`, `target` va `examDate` sifatida saqlanadi.
- Lug'at (`content/vocab.ts` + `vocabBasic.ts`), grammar (`topicLevel`), Reading/Listening testlari (`level`) CEFR belgisiga ega. O'yinlar, "Sizga mos" grammar bo'limi, testlar tartibi va Speaking savollari daraja bo'yicha tanlanadi.
- Speaking A1–A2 da sodda savollar va ekranda o'zbekcha tarjima (`content/speakingEasy.ts`), C1 da murakkabroq Part 3.

## O'zbekcha ovoz (ixtiyoriy)

`/api/tts` Azure Speech orqali o'zbekcha neyron ovoz beradi (`TTS_KEY`, `TTS_REGION`, `.env.example`ga qarang). Javoblar diskda keshlanadi; har bir foydalanuvchiga kunlik limit bor. Kalit bo'lmasa xizmat o'chiq turadi.

## O'sishni o'lchash va imtihon rejimi

- `lib/progress.ts`: boshlang'ich band (daraja aniqlashdan) → hozirgi taxminiy band (so'nggi Reading/Listening/Speaking natijalaridan) → maqsad. Past darajali testda yuqori band ko'rsatilmaydi (`BAND_CAP`). Kunlik reja va kerakli soat (1 band ≈ 150 soat) hisoblanadi.
- `#/mocks/full`: Listening → Reading → Writing → Speaking tartibidagi imtihon simulyatsiyasi va umumiy taxminiy band.
- Barcha ballar taxminiy va qurilmada saqlangan natijalarga asoslangan, rasmiy IELTS balli emas va natija kafolatlanmaydi.


## To'lov (Hamyon)

Fidem loyihasidagi kabi **kartaga o'tkazma** orqali ishlaydi (`server/hamyon.ts`, `server/payments.ts`):

1. Foydalanuvchi yo'nalish va muddatni tanlaydi, server Hamyon'da to'lov ochadi va karta raqami bilan **aniq summani** qaytaradi (band summa uchun +1 so'm).
2. Foydalanuvchi shu summani kartaga o'tkazadi, Hamyon `complete_url` ga natijani yuboradi (md5 imzo tekshiriladi), obuna **bir marta** beriladi (takroriy callback obunani uzaytirmaydi).
3. Callback yo'qolsa: mijoz holatni so'raganda va har 90 soniyada server Hamyon'dan o'zi tekshiradi.
4. Kech kelgan to'lov (bekor qilingandan keyin) ham yetkaziladi; summa mos kelmasa yetkazilmaydi va `note` ga yoziladi.

Sozlash (Railway Variables): `HAMYON_SHOP_ID`, `HAMYON_SHOP_KEY`; Hamyon botida `prepare_url` va `complete_url` ni `/api/pay/hamyon/prepare|complete` ga qo'ying. `HAMYON_*` bo'lmasa: productionda to'lov o'chiq ("To'lov hali ulanmagan"), demo faqat development'da yoki `PAY_DEMO=1` bilan (`server/pricing.ts` → `demoMode`). Production'da Hamyon ulangan. Qo'llab-quvvatlash: `ADMIN_TOKEN` bilan `GET /api/admin/payments` va `POST /api/admin/grant {nickname, track, days}` (sarlavha `x-admin`).
Obunalar serverda hisobga bog'lanadi; boshqa qurilmada Telegram, Google yoki telefon raqam + parol bilan kirilganda o'sha hisob (va obuna) qaytadi.


## Writing darslari (Task 2)

`content/writingGuide.ts`: 5 ta insho turi (tuzilma va qoliplar), eng ko'p uchraydigan xatolar va 10 asosiy mavzu: har birida savol, reja, original namuna insho (250–330 so'z) va 8 ta so'z. So'zlar (`vocabWriting.ts`) o'yinlar va takrorlash tizimiga ham qo'shilgan. `lib/writingCheck.ts` `analyzeTask2()` insho turiga mos tekshiruv ro'yxatini beradi (so'zlar soni, abzatslar, xulosa, qisqartma, norasmiy so'z, shaxsiy hikoya, hissiy so'zlar, bog'lovchilar, tur bo'yicha tuzilma, tanish grammatik xatolar, mavzu so'zlari). Barcha namuna insholar shu tekshiruvdan o'tishi testda kafolatlanadi. Kontent original: mualliflik huquqi bilan himoyalangan kitoblardan ko'chirilmagan.


## Eshit va takrorla (Senior Examiner studiyasi)

`#/shadow`: 10 ta original sahna (film uslubidagi dialog, podkast, akademik ma'ruza, hujjatli matn; A2–C1), ikki xil neyron ovozda (`content/scenes.ts`, audio `public/audio/clips`). Har sahnada 6 bosqich: subtitrli tinglash (0.6–1x tezlik), subtitrsiz tinglash va savollar, bo'shliqlarni to'ldirish, **shadowing** (eshit va takrorla, mikrofon yoki yozma), dictant va **qayta aytish** (g'oyalar qamrovi). Aniqlik `lib/shadow.ts` da so'zlar bo'yicha hisoblanadi (talaffuz bahosi emas). Sahna iboralari (30 ta) so'z o'yinlari va takrorlash tizimiga qo'shiladi. Haqiqiy film lavhalari va subtitrlar mualliflik huquqi bilan himoyalangan, shuning uchun ishlatilmagan.
