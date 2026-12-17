// Sellzen bot (@Sellzenbot) oqimi: /start → @Sellzen_AI kanaliga majburiy obuna (getChatMember bilan tekshiriladi) →
// Telegram kontakti (raqamni Telegram tasdiqlaydi, faqat o'z kontakti) → xush kelibsiz xabari va ilova tugmalari.
// Telegram API chaqiruvlari va ma'lumotlar bazasi deps orqali beriladi (test uchun soxta qilib bo'ladi).
import { appUrl, wellFormed, type Tr } from './telegram';
import { isReturning, type BotProfile } from './botProfile';

export const CHANNEL = (process.env.TG_REQUIRED_CHANNEL ?? '@Sellzen_AI').trim();
export const channelUrl = (ch = CHANNEL): string => `https://t.me/${ch.replace(/^@/, '')}`;

export interface BotDeps {
  api: (method: string, body: Record<string, unknown>) => Promise<unknown>;
  publicUrl: string;
  /** Matn tarjimasi: tgId berilsa — o'quvchining saytda tanlagan tili ustun (Telegram tilidan). */
  tr: (lang?: string, tgId?: number) => Tr;
  /** Kanal a'zoligi (getChatMember). Tekshirib bo'lmasa (bot admin emas, tarmoq) — true: foydalanuvchini to'sib qo'ymaymiz. */
  isMember: (tgId: number) => Promise<boolean>;
  hasPhone: (tgId: number) => boolean;
  /** Admin paneldan: majburiy kanal obunasi va telefon so'rash yoqilganmi (berilmasa — yoqilgan, eski xatti-harakat) */
  requireSubscribe?: () => boolean;
  requirePhone?: () => boolean;
  savePhone: (tgId: number, phone: string) => void;
  setRef: (tgId: number, ref: string) => void;
  /** /til: o'quvchi tanlagan til (bot xabarlari va ilova shu tilda). langOf — saqlangan tanlov (bo'lsa). */
  setLang?: (tgId: number, lang: string) => void;
  langOf?: (tgId: number) => string | undefined;
  /** jalb qilish manbasi: /start src-instagram-reel01 */
  setSource?: (tgId: number, payload: string) => void;
  getRef: (tgId: number) => string | undefined;
  setRemind: (tgId: number, on: boolean) => boolean;
  /** /remind 19 — eslatma soati (Toshkent). */
  setRemindHour?: (tgId: number, hour: number) => boolean;
  /** /parol: Telegram tasdiqlagan raqam bo'yicha telefon-hisobga bir martalik parol tiklash kaliti (server/passwordReset.ts) */
  resetOffer?: (tgId: number) => { ok: true; token: string; nickname: string } | { ok: false; reason: 'nophone' | 'noaccount' | 'limit' };
  channel?: string;
  stats?: BotStats;
  /** /stat: faqat admin hisobiga bog'langan Telegram foydalanuvchisi uchun statistika (boshqalarga — oddiy xush kelibsiz) */
  isAdmin?: (tgId: number) => boolean;
  statText?: () => Promise<string>;
  /** Rasm bilan yuborish (fayl yuklash / file_id keshi). Berilmasa yoki xato bo'lsa — matn sifatida yuboriladi. */
  sendPhoto?: (msg: Record<string, unknown>) => Promise<unknown>;
  /** O'quvchi holati (daraja, seriya, bugungi mashq): qaytganlarga shaxsiy xabar. Berilmasa — hamma uchun bir xil. */
  profile?: (tgId: number) => BotProfile | null;
  /** Admin Telegramda «reply» qilgan xabar: o'quvchining «Adminga yozish» chatiga javob. true — qayta ishlandi. */
  supportReply?: (m: unknown) => Promise<boolean>;
  supportTopic?: (m: unknown) => Promise<boolean>;
  /** /taklif: Sellzen guruhiga foydalanuvchiga xos Telegram taklif havolasi. */
  groupInvite?: (tgId: number) => Promise<string>;
  /** Joriy admin boshqaradigan guruh kampaniyasi shartlari. */
  groupCampaign?: () => { holdDays: number; channelRef: string; tiers: { members: number; days: number; voiceMin?: number; discountPct?: number }[] } | null;
  groupStats?: (tgId: number) => { joined: number; qualified: number } | null;
  groupVerify?: (tgId: number) => Promise<boolean>;
  /** Foydalanuvchi guruhdami: yo'q bo'lsa, /taklif javobida guruhga qo'shilish kerakligi aytiladi. */
  groupMember?: (tgId: number) => Promise<{ member: boolean | null; url: string | null }>;
  /** Kunlik xabar tugmasi orqali kelgan (/start go_<nom>-d<post> yoki taklif-d<post>): bosishlar statistikasi. */
  dailyClick?: (postId: string, tgId: number) => void;
}

interface TgFrom { id: number; first_name?: string; language_code?: string }
interface TgMsg { message_id?: number; message_thread_id?: number; reply_to_message?: unknown; photo?: unknown[]; document?: unknown; caption?: string; chat: { id: number; type?: string }; from?: TgFrom; text?: string; contact?: { phone_number?: string; user_id?: number } }
interface TgCallback { id: string; from: TgFrom; data?: string; message?: TgMsg }

const lc = (f?: TgFrom) => (f?.language_code ?? '').split('-')[0] || undefined;

/** Kanal a'zoligi statuslari (getChatMember natijasi). */
export const MEMBER_OK = new Set(['creator', 'administrator', 'member', 'restricted']);
export async function checkMember(api: BotDeps['api'], channel: string, tgId: number): Promise<boolean> {
  try {
    const m = await api('getChatMember', { chat_id: channel, user_id: tgId }) as { status?: string; is_member?: boolean };
    return MEMBER_OK.has(String(m?.status)) && (m.status !== 'restricted' || m.is_member !== false);
  } catch (e) {
    console.error('[bot] kanal a’zoligini tekshirib bo‘lmadi (bot kanalda admin ekanini tekshiring):', (e as Error).message);
    return true;
  }
}

export function subscribeMsg(chatId: number, tr: Tr, channel: string): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: `${tr('Davom etish uchun Sellzen kanaliga obuna bo‘ling — u yerda foydali darslar, IELTS maslahatlari va yangiliklar.')}\n\n${tr('Obuna bo‘lgach, «Tekshirish» tugmasini bosing.')}`,
    reply_markup: { inline_keyboard: [[{ text: `📢 ${tr('Kanalga obuna bo‘lish')}`, url: channelUrl(channel) }], [{ text: `✅ ${tr('Tekshirish')}`, callback_data: 'chk' }]] },
  };
}

export function phoneMsg(chatId: number, tr: Tr): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: `${tr('Oxirgi qadam: telefon raqamingizni ulashing. Hisobingizni himoyalash va kerak bo‘lsa mutaxassisimiz bog‘lanishi uchun.')}\n\n${tr('Pastdagi «Raqamni ulashish» tugmasini bosing.')}`,
    reply_markup: { keyboard: [[{ text: `📱 ${tr('Raqamni ulashish')}`, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
  };
}

export interface BotStats { lessons: number; ielts: number; mocks: number }

/** Asosiy xabar: yangi o'quvchiga — rasm va bitta va'da (bepul test); qaytganga — seriya, daraja va «Davom ettirish» (rasmsiz, qisqa).
 *  Tugmalar har doim teng 2x2 katakda. Qolgan bo'limlar ilova ichida; /help — buyruqlar, kanal va yordam. */
export function welcomeMsg(chatId: number, publicUrl: string, tr: Tr, name?: string, ref?: string, _channel = CHANNEL, stats?: BotStats, profile?: BotProfile | null, lang?: string): Record<string, unknown> {
  const app = (route: string) => ({ url: appUrl(publicUrl, route, ref, lang) });
  const langBtn = { text: '🌐 Til / Language', callback_data: 'lang' };
  const install = { text: `📲 ${tr('O‘rnatish')}`, url: installUrl(publicUrl, 'bot') };
  const nm = name ? Array.from(wellFormed(name)).slice(0, 32).join('') : ''; // kod nuqtalari bo'yicha: emoji o'rtasidan qirqilmaydi
  if (isReturning(profile)) {
    const head = nm ? tr('Qaytganingiz bilan, {0}!').replace('{0}', nm) : tr('Qaytganingiz bilan!');
    const facts = [profile.streak > 0 ? `🔥 ${tr('Seriya: {0} kun').replace('{0}', String(profile.streak))}` : '', profile.level ? `🎓 ${tr('Daraja {0}').replace('{0}', profile.level)}` : ''].filter(Boolean).join(' · ');
    return {
      chat_id: chatId,
      caption: [`👋 ${head}`, facts, profile.doneToday ? `✅ ${tr('Bugungi mashq bajarildi — zo‘r!')}` : `⏳ ${tr('Bugun hali mashq qilmadingiz — 5 daqiqa yetadi.')}`].filter(Boolean).join('\n'),
      reply_markup: { inline_keyboard: [
        [{ text: `📚 ${tr('Davom ettirish')}`, web_app: app('/learn') }, { text: `🎙 ${tr('Sellzen')}`, web_app: app('/coach') }],
        [profile.level ? { text: `🚀 ${tr('Ilovani ochish')}`, web_app: app('/') } : { text: `🎯 ${tr('Daraja testi')}`, web_app: app('/placement') }, install],
        [langBtn],
      ] },
    };
  }
  const hi = nm ? tr('Xush kelibsiz, {0}!').replace('{0}', nm) : tr('Xush kelibsiz!');
  const lessons = stats?.lessons ? `${tr('{0} ta dars').replace('{0}', String(stats.lessons))}, ` : '';
  return {
    chat_id: chatId,
    caption: [
      `🎉 ${hi}`,
      `Sellzen — ${tr('ingliz tilini o‘rganish uchun')}: ${lessons}${tr('mock testlar va ovozli suhbat.')}`,
      '',
      `🎯 ${tr('Boshlash: 3 daqiqalik bepul test bilan darajangizni aniqlang.')}`,
    ].join('\n'),
    // 2x2 teng katak: bir xil kenglik, qisqa matn (1+2+1 tartibda tugmalar har xil o'lchamda ko'rinardi)
    reply_markup: { inline_keyboard: [
      [{ text: `🎯 ${tr('Daraja testi')}`, web_app: app('/placement') }, { text: `🚀 ${tr('Ilovani ochish')}`, web_app: app('/') }],
      [{ text: `🎙 ${tr('Sellzen')}`, web_app: app('/coach') }, install],
      [langBtn],
    ] },
  };
}

/** Til tanlash (/til va «🌐 Til / Language» tugmasi): har til o'z yozuvida, 3x2 katak. */
export const BOT_LANGS: [string, string][] = [['en', '🇬🇧 English'], ['uz', '🇺🇿 O‘zbekcha'], ['ru', '🇷🇺 Русский'], ['kk', '🇰🇿 Қазақша'], ['ky', '🇰🇬 Кыргызча'], ['tg', '🇹🇯 Тоҷикӣ']];
export function langMsg(chatId: number): Record<string, unknown> {
  const rows: Record<string, unknown>[][] = [];
  for (let i = 0; i < BOT_LANGS.length; i += 2) rows.push(BOT_LANGS.slice(i, i + 2).map(([c, n]) => ({ text: n, callback_data: `lg:${c}` })));
  return { chat_id: chatId, text: '🌐 Choose your language · Tilni tanlang · Выберите язык', reply_markup: { inline_keyboard: rows } };
}

/** Ilovani o'rnatish sahifasi (tashqi brauzerda ochiladi): sellzen.uz/ilova */
export const installUrl = (publicUrl: string, src: string): string => `${publicUrl}/ilova?src=${src}`;

/** /ilova buyrug'i: ilovani telefonga o'rnatish havolasi. */
export function installMsg(chatId: number, publicUrl: string, tr: Tr): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: [`📲 ${tr('Sellzen ilovasini telefoningizga o‘rnating: bosh ekranda ikonka bo‘ladi va bir bosishda ochiladi.')}`, '', tr('Havola Telegram ichida ochilsa: yuqoridagi «⋮» ni bosib «Brauzerda ochish» ni tanlang.')].join('\n'),
    reply_markup: { inline_keyboard: [[{ text: `📲 ${tr('Ilovani o‘rnatish')}`, url: installUrl(publicUrl, 'cmd') }]] },
    link_preview_options: { is_disabled: true },
  };
}

/** Kanalga qadab qo'yiladigan post (faqat admin buyrug'i bilan; kanal tilida — o'zbekcha). */
export function channelInstallPost(publicUrl: string): Record<string, unknown> {
  return {
    text: ['📲 Sellzen endi telefoningizda ilova sifatida!', '', '• Bosh ekranda ikonka — bot ham, brauzer ham qidirmaysiz', '• To‘liq ekran, tez ochiladi', '• Yangilanishlar o‘zi keladi', '', 'Android va iPhone uchun o‘rnatish ko‘rsatmasi 👇'].join('\n'),
    reply_markup: { inline_keyboard: [[{ text: '📲 Ilovani o‘rnatish', url: installUrl(publicUrl, 'kanal') }]] },
    link_preview_options: { is_disabled: true },
  };
}

export function helpMsg(chatId: number, tr: Tr): Record<string, unknown> {
  return {
    chat_id: chatId,
    text: [
      tr('Buyruqlar:'),
      `/start — ${tr('boshlash')}`, `/app — ${tr('ilovani ochish')}`, `/ilova — ${tr('ilovani telefonga o‘rnatish')}`, `/level — ${tr('darajani aniqlash')}`, `/mock — ${tr('bepul mock test')}`, `/coach — ${tr('Sellzen')}`, `/korean — ${tr('koreys tili kursi')}`,
      `/til — ${tr('bot tilini tanlash')}`, `/taklif — ${tr('guruhga do‘st taklif qilish')}`, `/guruh — ${tr('kanal obunasini tekshirish')}`,
      `/remind — ${tr('kunlik eslatmani yoqish')}`, `/stop — ${tr('eslatmani o‘chirish')}`, `/parol — ${tr('parolni tiklash (telefon raqam bilan kirsangiz)')}`,
      '', tr('Guruhda admin bo‘lsangiz: /quiz — haftalik musobaqani boshlash.'),
      '', tr('Savol bo‘lsa, shu yerga yozing — jamoamiz javob beradi.'),
    ].join('\n'),
  };
}

const ROUTES: Record<string, string> = { app: '/', level: '/placement', mock: '/exam', coach: '/coach', games: '/games', korean: '/til/ko' };
/** /start go_<nom> — kanal va guruhdagi kunlik xabar tugmalari (u yerda Mini App tugmasi ishlamaydi, shu sababli bot orqali ochiladi). */
const GO_ROUTES: Record<string, string> = { app: '/', mock: '/exam', learn: '/learn', iq: '/games/iq', blitz: '/games/blitz', games: '/games', level: '/placement' };

/** Kanal obunasi tekshiriladi (telefon raqam endi birinchi qadamda so'ralmaydi: avval qiymat — daraja testi, raqam keyin). */
async function gate(d: BotDeps, chatId: number, from: TgFrom, tr: Tr): Promise<boolean> {
  const ch = d.channel ?? CHANNEL;
  if ((d.requireSubscribe?.() ?? true) && !(await d.isMember(from.id))) { await d.api('sendMessage', subscribeMsg(chatId, tr, ch)); return false; }
  return true;
}
/** Xush kelibsiz xabari hech qachon yo'qolmasin: rasm yuborilmasa — xuddi shu matn va tugmalar oddiy xabar bo'lib ketadi. */
async function welcome(d: BotDeps, chatId: number, from: TgFrom, tr: Tr): Promise<void> {
  const prof = d.profile?.(from.id) ?? null;
  const msg = welcomeMsg(chatId, d.publicUrl, tr, from.first_name, d.getRef(from.id), d.channel ?? CHANNEL, d.stats, prof, d.langOf?.(from.id));
  const plain = () => d.api('sendMessage', { chat_id: msg.chat_id, text: msg.caption, reply_markup: msg.reply_markup, link_preview_options: { is_disabled: true } });
  if (d.sendPhoto) { // rasm hammaga (egasi talabi 2026-12-01): qaytganga ham, faqat matni shaxsiy
   
    try { await d.sendPhoto(msg); } catch (e) { console.error('[bot] rasm yuborilmadi, matn yuboriladi:', (e as Error).message); await plain(); }
  } else await plain();
  // Raqam: birinchi qiymatdan (daraja testi) keyin, bir marta yumshoq so'raladi — birinchi qadamda emas
  if (prof?.level && (d.requirePhone?.() ?? false) && !d.hasPhone(from.id)) await d.api('sendMessage', phoneMsg(chatId, tr));
}

/** Kontakt kutilayotgan parol tiklash so'rovlari (raqam hali ulashilmagan). Xotirada, 10 daqiqa. */
const wantReset = new Map<number, number>();
/** /parol: raqam Telegram orqali tasdiqlangan bo'lsa — bir martalik havola; bo'lmasa — avval raqamni ulashishni so'raydi. */
async function sendReset(d: BotDeps, chatId: number, from: TgFrom, tr: Tr): Promise<void> {
  if (!d.resetOffer) return;
  const r = d.resetOffer(from.id);
  if (!r.ok && r.reason === 'nophone') {
    wantReset.set(from.id, Date.now());
    await d.api('sendMessage', { ...phoneMsg(chatId, tr), text: `${tr('Parolni tiklash uchun raqamingizni tasdiqlang: pastdagi «Raqamni ulashish» tugmasini bosing.')}\n\n${tr('Telegram raqamingiz saytda ro‘yxatdan o‘tgan raqam bilan bir xil bo‘lishi kerak.')}` });
    return;
  }
  wantReset.delete(from.id);
  if (!r.ok) {
    await d.api('sendMessage', { chat_id: chatId, text: r.reason === 'limit' ? tr('Bir soatda 3 martadan ko‘p so‘raldi. Birozdan keyin qayta urinib ko‘ring.') : tr('Bu Telegram raqami bilan parolli hisob topilmadi. Agar Telegram orqali kirgan bo‘lsangiz, parol kerak emas — ilovani bot orqali oching.') });
    return;
  }
  const url = `${d.publicUrl.replace(/\/+$/, '')}/#/reset?t=${r.token}`;
  await d.api('sendMessage', {
    chat_id: chatId,
    text: `🔑 ${tr('Hisob: {0}').replace('{0}', r.nickname)}\n${tr('Yangi parol o‘rnatish uchun bosing. Havola 15 daqiqa amal qiladi va bir marta ishlaydi.')}\n\n${tr('Agar siz so‘ramagan bo‘lsangiz, bu xabarni e’tiborsiz qoldiring.')}`,
    reply_markup: { inline_keyboard: [[{ text: `🔑 ${tr('Yangi parol o‘rnatish')}`, url }]] },
  });
}

/** Bitta webhook yangilanishini qayta ishlaydi (javoblar API orqali yuboriladi). */
export async function handleBot(update: unknown, d: BotDeps): Promise<void> {
  const u = update as { message?: TgMsg; callback_query?: TgCallback };
  if (u.callback_query) {
    const q = u.callback_query; const tr = d.tr(lc(q.from), q.from.id); const chatId = q.message?.chat.id ?? q.from.id;
    if (q.data === 'chk') {
      if (!(await d.isMember(q.from.id))) { await d.api('answerCallbackQuery', { callback_query_id: q.id, text: tr('Hali obuna bo‘lmadingiz. Kanalga obuna bo‘lib, qayta bosing.'), show_alert: true }); return; }
      await d.api('answerCallbackQuery', { callback_query_id: q.id, text: tr('Rahmat! Obuna tasdiqlandi.') });
      if (q.message?.message_id) await d.api('deleteMessage', { chat_id: chatId, message_id: q.message.message_id }).catch(() => undefined);
      await welcome(d, chatId, q.from, tr); return;
    }
    if (q.data === 'lang') { await d.api('answerCallbackQuery', { callback_query_id: q.id }); await d.api('sendMessage', langMsg(chatId)); return; }
    const pick = q.data?.match(/^lg:(uz|en|ru|kk|ky|tg)$/)?.[1];
    if (pick) {
      d.setLang?.(q.from.id, pick);
      const trNew = d.tr(pick, q.from.id);
      await d.api('answerCallbackQuery', { callback_query_id: q.id, text: BOT_LANGS.find(([c]) => c === pick)?.[1] ?? pick });
      if (q.message?.message_id) await d.api('deleteMessage', { chat_id: chatId, message_id: q.message.message_id }).catch(() => undefined);
      await welcome(d, chatId, q.from, trNew); return;
    }
    if (q.data === 'help') { await d.api('answerCallbackQuery', { callback_query_id: q.id }); await d.api('sendMessage', helpMsg(chatId, tr)); return; }
    await d.api('answerCallbackQuery', { callback_query_id: q.id });
    return;
  }
  const m = u.message;
  if (m?.chat?.id && m.chat.type !== 'private' && m.from?.id && d.supportTopic) { await d.supportTopic(m); return; } // forum guruhidagi mavzu: admin javobi
  if (!m?.chat?.id || m.chat.type !== 'private' || !m.from?.id) return;
  const tr = d.tr(lc(m.from), m.from?.id); const chatId = m.chat.id; const from = m.from;
  if (m.reply_to_message && d.supportReply && d.isAdmin?.(from.id) && await d.supportReply(m)) return; // adminning javobi o'quvchi chatiga
  if (m.contact) {
    if (Number(m.contact.user_id) !== from.id) { await d.api('sendMessage', { ...phoneMsg(chatId, tr), text: tr('Iltimos, o‘zingizning raqamingizni «Raqamni ulashish» tugmasi orqali yuboring.') }); return; }
    const raw = String(m.contact.phone_number ?? '');
    d.savePhone(from.id, raw.startsWith('+') ? raw : `+${raw}`);
    await d.api('sendMessage', { chat_id: chatId, text: `✅ ${tr('Raqam saqlandi. Rahmat!')}`, reply_markup: { remove_keyboard: true } });
    const asked = wantReset.get(from.id);
    if (asked && Date.now() - asked < 600_000) { await sendReset(d, chatId, from, tr); return; }
    if (!(d.requireSubscribe?.() ?? true) || await d.isMember(from.id)) await welcome(d, chatId, from, tr); else await d.api('sendMessage', subscribeMsg(chatId, tr, d.channel ?? CHANNEL));
    return;
  }
  const text = (m.text ?? '').trim();
  const cmd = text.match(/^\/([a-z]+)(?:@\w+)?(?:\s+(\S+))?/i);
  const rawName = cmd?.[1]?.toLowerCase(); const name = rawName === 'koreys' ? 'korean' : rawName; // /koreys — /korean taxallusi
  // Kunlik xabar tugmasi: oxiridagi «-d<post id>» bosishni hisoblash uchun, qolgani odatdagi buyruq
  const daily = name === 'start' ? cmd?.[2]?.match(/^(go_[a-z]+|taklif)-d([a-f0-9]{12})$/) : null;
  if (daily) { try { d.dailyClick?.(daily[2]!, from.id); } catch { /* statistika xatosi botni to'xtatmaydi */ } }
  const arg = daily ? daily[1] : cmd?.[2];
  if (name === 'stop' || name === 'remind') {
    const hour = name === 'remind' && /^\d{1,2}$/.test(cmd?.[2] ?? '') ? Number(cmd![2]) : null;
    if (hour !== null) {
      const set = d.setRemindHour?.(from.id, hour) ?? false;
      await d.api('sendMessage', { chat_id: chatId, text: set ? tr('Eslatma vaqti: har kuni soat {0}:00 (Toshkent vaqti).').replace('{0}', String(hour)) : tr('Soat 8 dan 22 gacha bo‘lsin. Masalan: /remind 19') });
      return;
    }
    const on = name === 'remind'; const ok = d.setRemind(from.id, on);
    await d.api('sendMessage', { chat_id: chatId, text: !ok ? tr('Avval Sellzen’ni bot orqali oching — hisobingiz ulangach eslatmalar ishlaydi.') : on ? tr('Kunlik eslatmalar yoqildi. Vaqtni tanlash: /remind 19 · o‘chirish: /stop') : tr('Eslatmalar o‘chirildi. Yoqish: /remind') });
    return;
  }
  if (name === 'til' || name === 'lang' || name === 'language') { await d.api('sendMessage', langMsg(chatId)); return; }
  if (name === 'help') { await d.api('sendMessage', helpMsg(chatId, tr)); return; }
  if (name === 'guruh' || (name === 'start' && cmd?.[2] === 'groupverify')) {
    const ok = await (d.groupVerify?.(from.id) ?? Promise.resolve(false));
    if (ok) await d.api('sendMessage', { chat_id: chatId, text: tr('Kanalga obuna tasdiqlandi. Endi guruhda yozishingiz mumkin.') });
    else await d.api('sendMessage', subscribeMsg(chatId, tr, d.channel ?? CHANNEL));
    return;
  }
  if ((name === 'taklif' || (name === 'start' && arg === 'taklif')) && d.groupInvite) { await sendTaklif(d, chatId, from.id); return; }
  if (name === 'ilova') { await d.api('sendMessage', installMsg(chatId, d.publicUrl, tr)); return; }
  // /kanalpost — faqat admin: «Ilovani o'rnatish» postini majburiy obuna kanaliga yuboradi (bot kanalda post yozish huquqiga ega bo'lishi kerak)
  if (name === 'kanalpost' && d.isAdmin?.(from.id)) {
    const ch = d.channel ?? CHANNEL;
    try { await d.api('sendMessage', { chat_id: ch, ...channelInstallPost(d.publicUrl) }); await d.api('sendMessage', { chat_id: chatId, text: `✅ ${ch}: post yuborildi. Uni kanalda qadab qo‘ying (Pin).` }); }
    catch (e) { await d.api('sendMessage', { chat_id: chatId, text: `❌ ${ch}: post yuborilmadi — bot kanalda admin va «Xabar yozish» huquqi borligini tekshiring. (${String((e as Error).message).slice(0, 120)})` }); }
    return;
  }
  if (name === 'stat' && d.statText && d.isAdmin?.(from.id)) { await d.api('sendMessage', { chat_id: chatId, text: await d.statText(), link_preview_options: { is_disabled: true } }); return; }
  if (name === 'parol' || (name === 'start' && cmd?.[2] === 'reset')) { await sendReset(d, chatId, from, tr); return; }
  if (name === 'start' && !daily) { const ref = cmd?.[2]?.match(/^ref_([a-z2-9]{6,10})$/)?.[1]; if (ref) d.setRef(from.id, ref); else if (cmd?.[2]) d.setSource?.(from.id, cmd[2]); }
  if (!(await gate(d, chatId, from, tr))) return;
  const goKey = name === 'start' ? arg?.match(/^go_([a-z]+)$/)?.[1] : undefined;
  const go = goKey && Object.prototype.hasOwnProperty.call(GO_ROUTES, goKey) ? GO_ROUTES[goKey] : undefined;
  if (go || (name && ROUTES[name] && name !== 'app')) {
    const route = go ?? ROUTES[name!]!;
    await d.api('sendMessage', { chat_id: chatId, text: tr('Ochish uchun bosing:'), reply_markup: { inline_keyboard: [[{ text: `▶️ ${tr('Ochish')}`, web_app: { url: appUrl(d.publicUrl, route, d.getRef(from.id), d.langOf?.(from.id)) } }]] } });
    return;
  }
  await welcome(d, chatId, from, tr);
}

/** Shaxsiy havola, natija va pog'onalar (/taklif yoki «🎁 Do'st taklif qilish» tugmasi). */
async function sendTaklif(d: BotDeps, chatId: number, fromId: number): Promise<void> {
  if (!d.groupInvite) return;
  try {
    const link = await d.groupInvite(fromId);
    const campaign = d.groupCampaign?.();
    const gift = (t: { days: number; voiceMin?: number; discountPct?: number }) => [t.days ? `${t.days} kun Starter` : '', t.voiceMin ? `${t.voiceMin} daqiqa AI ustoz` : '', t.discountPct ? `Premium’ga ${t.discountPct}% chegirma` : ''].filter(Boolean).join(' + ');
    const tiers = campaign?.tiers.map((t) => `${t.members} ta — ${gift(t)}`).join('\n') ?? '';
    const st = d.groupStats?.(fromId);
    const mine = st ? `\n\nSizning natijangiz: ${st.joined} ta do‘st qo‘shildi, ${st.qualified} tasi shartni bajardi.` : '';
    const terms = campaign
      ? `\n\nMukofot sharti: do‘stingiz guruhga qo‘shilib, ${campaign.holdDays <= 1 ? '24 soat' : `${campaign.holdDays} kun`} qolsa — sanaladi. Har 5 ta do‘st uchun yana +1 daqiqa AI ustoz.\n${tiers ? `Pog‘onalar:\n${tiers}` : ''}`
      : '\n\nHozir guruh takliflari uchun faol Starter kampaniyasi yo‘q.';
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Sellzen guruhiga qo‘shil — ingliz tilini birga o‘rganamiz!')}`;
    // Eslatmalar faqat guruh ichida chiqadi: havolani olgan odam guruhda bo'lmasa, ularni ko'rmaydi
    const gm = await d.groupMember?.(fromId).catch(() => null);
    const notIn = gm?.member === false;
    const hint = notIn ? '\n\nDo‘stingiz qo‘shilgani haqidagi xabar faqat guruh ichida, sizga ko‘rinadigan bo‘lib chiqadi. Uni ko‘rish uchun o‘zingiz ham guruhga qo‘shiling.' : '';
    const rows: unknown[][] = [[{ text: '📨 Do‘stlarga yuborish', url: share }]];
    if (notIn && gm?.url) rows.push([{ text: '👥 Guruhga qo‘shilish', url: gm.url }]);
    await d.api('sendMessage', { chat_id: chatId, text: `Do‘stlaringizni Sellzen guruhiga taklif qiling:\n${link}${mine}${terms}${hint}`, reply_markup: { inline_keyboard: rows } });
  } catch (e) { await d.api('sendMessage', { chat_id: chatId, text: `Taklif havolasi yaratilmadi. Sellzenbot guruhda admin va «A’zolarni taklif qilish» huquqiga ega ekanini tekshiring. (${String((e as Error).message).slice(0, 100)})` }); }
}
