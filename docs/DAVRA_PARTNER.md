# Davra hamkorligi (2026-12-08)

Davra — o'yin platformasi. G'oliblarga (Davra o'zi belgilagan shartlar bilan, faqat mini-o'yin yutug'i emas) Sellzen tarif kodi beradi.
Kodni **Sellzen yaratadi va tan oladi**; Davra faqat saqlaydi va g'olibga ko'rsatadi.

## Oqim
1. Davra → `POST /api/partner/davra/codes` (sarlavha `x-partner-key`) — kodlar partiyasini oladi.
2. G'olib kodni Davra'da ochadi → `https://sellzen.uz/?promo=KOD&utm_source=davra&utm_campaign=<prize>#/pricing`.
   Kod `sessionStorage` ga saqlanadi (hash-yo'naltirish query'ni yo'qotmasligi uchun), kirishdan keyin Tariflar sahifasidagi promo maydoniga o'zi tushadi; o'quvchi «Faollashtirish»ni bosadi.
   `utm_source=davra` mavjud `acquisition` jadvaliga tushadi (Admin → manbalar).
3. `POST /api/promo/redeem` (oddiy promo oqimi) — tarif to'lagandagi kabi **to'liq** ochiladi (`SALE_PLANS[plan].tracks`); ovoz/AI chegaralari tarifniki (oylik/kunlik) — qo'shimcha daqiqa berilmaydi.
4. Sellzen Davra'ga webhook yuboradi: `POST <callbackUrl>`, tana `{"code":"KOD"}`, `X-Davra-Signature` = hex(HMAC-SHA256(webhookSecret, code)). Davra `200` qaytarsa yetkazildi; aks holda 1/5/15/60/180/720/1440 daqiqada qayta urinadi (7 marta).

## API
`POST /api/partner/davra/codes`
```json
{ "batchId": "uuid-yoki-8-64-belgi", "prize": "starter|premium", "count": 50, "days": 30,
  "claimDays": 30, "callbackUrl": "https://…/api/v1/webhooks/prizes/<prizeId>/redeemed", "webhookSecret": "16–128 belgi" }
```
→ `{ batchId, prize, plan, days, expiresAt, codes: [...], replay }`
- **Idempotent:** bir xil `batchId` va parametrlar — bir xil kodlar (`replay: true`); parametr boshqacha bo'lsa 409.
- `prize` → ichki tarif: starter=`general`, premium=`all`. VIP sovg‘asi 2026-12-15 dan olib tashlangan (`vip` — 400). `days` — kod ishlatilgach tarif necha kun ochiladi (Starter 30, Premium 7). `claimDays` — kodni kiritish muddati.
- Har kod `max_uses = 1`, bir hisob bir kodni bir marta ishlatadi.
- Chegaralar: partiya ≤ 500, **kunlik jami ≤ `DAVRA_DAILY_CODE_CAP`** (standart 100, 24 soatlik oyna) → 429. Noto'g'ri kalit: IP bo'yicha 5 urinish/15 daqiqa.

`GET /api/admin/partner/davra` (admin) — partiyalar, ishlatilgan kodlar soni, yetkazilmagan webhooklar.

## Railway o'zgaruvchilari
| Nom | Izoh |
|---|---|
| `DAVRA_PARTNER_KEY` | ≥ 24 belgi, tasodifiy. Bo'sh bo'lsa API o'chiq (503). Davra'da `.env` ga qo'yiladi |
| `DAVRA_DAILY_CODE_CAP` | Kuniga Davra'ga beriladigan kodlar (xarajat qopqog'i), standart 100 |

## Kod joylari
`server/partnerDavra.ts` (partiya, webhook navbati), `server/promo.ts` (`plan`/`source`/`batch_id`, tarif kodi), `server/passes.ts` (migratsiya), `src/lib/pendingPromo.ts`, `src/components/PromoRedeem.tsx`. Testlar: `server/partnerDavra.test.ts`, `src/lib/pendingPromo.test.ts`.

## Ma'lum cheklovlar
- Webhook sirlari `partner_batches.secret` da ochiq saqlanadi (DB fayli zaxira bilan himoyalangan); keyin shifrlash mumkin.
- Faqat `redeemed` hodisasi. «Pullik tarifga o'tdi» hodisasi Davra webhook formati kengaytirilgach qo'shiladi.
- Telegram bot (`/start promo_KOD`) hali yo'q — hozir faqat veb-havola.
