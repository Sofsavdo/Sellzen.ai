import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { resolvePersona, coachTurn, once, MAX_HISTORY, buildLivePrompt, liveKickoff } from './coach';
import { enqueueMemoryJob, ensureMemoryTable, getMemory, memoryForPrompt, runMemoryJobs } from './coachMemory';
import { tzDay, tzDayStart } from './day';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHandoff, redeemHandoff } from './handoff';
import { runIncidentCleanup } from './incident';
import { ApiError, PROGRESS_BODY_MAX, tx, expireIdleSessions, refundGlobalAi, revokeSession, requireRole, roleOf, setRole, staffList, aiCostSummary, byToken, createDb, getProgress, loginTelegram, putProgress, createDuel, getDuel, join, leaderboard, recordAiCost, refundAi, refundGlobalVoiceChars, submitDuel, sync, useAi, useGlobalAi, useGlobalVoiceChars } from './db';
import { fileURLToPath } from 'node:url';
import { serveStatic } from './static';
import { dirname } from 'node:path';
import { hamyonApi, hamyonConfigFromEnv, verifySign } from './hamyon';
import { checkWebhook, ensureTezTables, firstDelivery, tezConfigFromEnv, tezcheckApi, webhookAction, withTezcheck } from './tezcheck';
import { OWN_PREFIX, ensureCardPayTables, loadCardPayConfig, markStaleAlerted, ownCardApi, poolOf, pruneNotices, recentNotices, reprocessNotices, routedApi, shadowReport, staleNoticeAlert } from './cardPay';
import { activeCards } from './cardPool';
import { addCard, editCard, overview as cardPayOverview, removeCard, setConfig as setCardPayConfig } from './cardPayAdmin';
import { startCardWatch, type TgCreds } from './cardWatch';
import { LoginFlow, gramLoginFactory, gramTerminate } from './tgLogin';
import { parseStartPayload, recordTouch, sanitizeTouch, sourceFunnel } from './acquisition';
import { clearSession, loadSession, sessionKey } from './tgSession';
import { audit as auditPay } from './certificates';
import { searchUsers } from './adminUsers';
import { IELTS_UNITS, UNITS as STATIC_UNITS } from '../src/content/lessons';
import { listeningTests } from '../src/content/listeningTests';
import { readingTests } from '../src/content/readingTests';
import { consumeReset, ensureResetTable, offerReset, resetValid } from './passwordReset';
import { ensureElchiTables, elchiByCode, elchiInfo, onVideoApproved, reconcileElchi } from './elchi';
import { ensurePartnersTable, joinPartner, listApplications, publicTerms, setApplicationStatus, submitApplication } from './partners';
import { claimBotPhone, ensureLeadsTable, getBotRef, hasBotPhone, hasLead, listLeads, saveBotPhone, saveLead, setBotRef, updateLead } from './leads';
import { liveCost, livePrice, setUsageSink, textCost, textPrice, withAiCtx } from './aiUsage';
import { unlockStatus, unlockWithFriends } from './langUnlock';
import { onPaymentPaid, approveManually, cancelPayment, createPayment, entitlements, findByCallback, grant, markPrepared, applyResult, callbackOutcome, reconcile, recent, listPayments, statusFor, markClaimed, claimedUnpaid, settleFromProvider, getPayment, methodOf, type PaymentRow } from './payments';
import { demoMode, PERIODS, PLAN_IDS, priceFor } from './pricing';
import { getPromo, isPassOnly, passVoice, publicPromo, setPromo } from './passes';
import { cleanRoute, cleanVid } from './presence';
import { activityReport, ensureActivityTables, logBeat } from './activity';
import { costReport, financeReport } from './finance';
import { beat as presenceBeat, snapshot as presenceSnapshot } from './presence';
import { grantVoiceMinutes, userTimeline } from './adminUsers';
import { deliverDue, ensurePartnerTables, issueBatch, checkPartnerKey, partnerStats, partnerReconcile, postPartnerWebhook, wirePartnerHooks } from './partnerDavra';
import { ensurePassTable } from './passes';
import { activeDiscount, createCode, listCodes, redeemCode, setCodeActive } from './promo';
import { addCall, callLeft, planMonthSeconds, premiumDailySeconds, ttsSeconds, voiceLeft } from './callMinutes';
import { ensureSettings, listSettings, publicLimits, settingValue, updateSettings } from './settings';
import { addBand, bandStats, deleteBand, listBands, summary as bandSummary } from './bands';
import { freeLimitsFromEnv, freeStatus, resetWithFriends, unlockLesson, wallStats } from './freeQuota';
import { listStudioTests, publicStudioTests, publishedStudioTests, saveStudioTest, setStudioTestStatus } from './studioTests';
import { attachLive, liveConfigFromEnv, recordLive } from './live';
import { EXAMINER_VOICE, EXAM_VOICE_DAILY, TTS_DAILY_LIMIT, TtsError, VOICE_DAILY_ANSWERS, cleanText, estimateCostUsd, isCached, isEmotion, synthesize, ttsConfigFromEnv } from './tts';
import { backupStatus, startAutoBackup } from './autoBackup';
import { ShareCardStore, ownLink, preparedBody } from './shareCard';
import { AttemptLimiter, HOUR_MSG, hashPassword, loginGoogle, normPhone, passwordProblem, phoneRecord, registerPhone, sessionFor, verifyPassword } from './credentials';
import { blockedIps, clientIp, isBlockedIp, isPrivateIp, isScannerUa, partnersOpen, ProbeShield } from './shield';
import { GoogleAuthError, verifyGoogleIdToken } from './google';
import { erasePlayer } from './erase';
import { PHOTO_MAX, auditLog, audit, claimAll, composeFullSession, sessionForPart, sessionStatus, startFullSession, issueFor, myCertificates, profileOf, publicCertificate, recordResult, revokeCertificate, rules as certRules, savePhoto, searchCertificates, setFullName, setRule, setSettings as setCertSettings, settings as certSettings } from './certificates';
import { gradeRequest } from './mockGrade';
import { aiDraftLessons, extractText, isVideo, MAX_VIDEO, saveMedia } from './importer';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { voiceLesson } from './content';
import { elevenLabsFromEnv, synthesize as elSynthesize } from './elevenlabs';
import { agentConfigFromEnv, agentEngine, agentIdStore, resolveAgent, AGENT_MODEL } from './liveAgent';
import { writeFileSync as writeFile, mkdirSync as mkdir } from 'node:fs';
import { archive, knownContent, contentVersion, createLesson, createUnit, history, publish, publishedUnits, reorder, restore, saveLesson, saveUnit, seedContent, studioTree } from './content';
import { awardXp, submitXp } from './xp';
import { leagueView } from './league';
import { iqChallengeInfo, iqRating, startIq, submitIq } from './iqGame';
import { createGameDuel, getGameDuel, roundChallengeInfo, roundRating, setPlayName, startRound, submitRound } from './gameRounds';
import { assessmentUsage, hasLangAccess, refundAssessment, requirePaidAi, useAssessment } from './entitle';
import { TgAuthError, appUrl, botFromEnv, nickFrom, setBotPhoto, setupBot, syncTelegramGroupCommands, tgApi, tgApiQuick, botIdFromToken, tgUpload, verifyInitData, verifyWidget, webhookSecret, describeDeniedUpdate } from './telegram';
import { checkMember, CHANNEL, handleBot, type BotDeps } from './botFlow';
import { closeDuePolls, closePoll, createPoll, deletePoll, duplicatePoll, ensureTelegramPollTables, handlePollUpdate, listPolls, pollVoters, postPoll, postScheduledPolls, seedAudiencePolls, updatePoll } from './telegramPolls';
import { raceTick } from './groupRace';
import { channelGamesSettings, channelGamesTick, ensureChannelGamesTables, lastChannelGamesPost, updateChannelGamesSettings } from './channelGamesDaily';
import { adminTgIds, approveEntry, contestConfig, ensureContestTables, handleContestUpdate, listEntries, postAnnouncement, postWinners, ranking, recheckTopLikers, rejectEntry, setDisqualified, startNewRound, updateContestConfig, type ContestDeps } from './contest';
import { dailyPreview, dailySettings, dailyStats, dailyTick, ensureDailyTables, handleDailyCallback, recordDailyClick, updateDailySettings } from './dailyPost';
import { ensureInstagramTables, igAdminView, igConfigFromEnv, igPostNow, igSettings, igStoryNow, igTick, syncInsights, syncStories, tokenInfo, updateIgSettings, videoSeriesView } from './instagram';
import { channelVideoTick, ensureChannelVideoTables } from './channelVideo';
import { tierRewardText, activeInviterStats, activeTelegramReferralTerms, announceWinnersTick, buildWinnersPost, publishWinners, postGroupMenu, startGroupQuiz, startGroupRace, createGroupInvite, postChannelGames, ensureTelegramGroupTables, handleTelegramGroupUpdate, liftLegacyMutes, listTelegramGroups, reconcileTelegramGroupRewards, sweepTempMessages, telegramReferralCampaign, groupMembership, updateTelegramGroup, verifyGroupSubscription } from './telegramGroups';
import { packLeft, publicPacks, takePack } from './packs';
import { ensureTasteTable, tasteView, tasteVoiceLeft } from './taste';
import { ensurePayNotifyTable, notifyAdminText, notifyBuyer, notifyPayment, staleNoticeText, trackLabel, type PayEvent } from './payNotify';
import { botProfile } from './botProfile';
import { isAdminTg, statNumbers, statText } from './botStats';
import { adminChats, adminFileOf, adminReply, adminThread, resendUndelivered, askAssistant, ensureSupportTables, fileOf, handleAdminReply, handleGroupSetup, handleTopicMessage, listThreads, setDone, supportGroup, waitingCount, listMessages, sendToAdmins, supportUsername, unreadCount, type SupportDeps } from './support';
import { runReminders, setRemind, setRemindHour } from './reminders';
import { runNudges } from './nudges';
import { runWallOffers } from './wallOffers';
import { ensureReminderTables, runPayReminders } from './payReminders';
import { assertCanSend, audienceOf, parseInput as parseBroadcast, recent as recentBroadcasts, runBroadcast } from './broadcast';
import { runLeagueNotices } from './leagueNotify';
import { expectOf, MAX_AUDIO, NATIVE_STT_CODE, recordStt, sttAllowed, sttConfigFromEnv, sttHealthy, transcribeLearner } from './stt';
import { analytics } from './analytics';
import { ensureEventsTable, recordEvent } from './events';
import { cohortReport, DEFINITIONS, ensureUserEventsTable, recordUserEvent } from './userEvents';
import { flowReport, flowSummary } from './flowReport';
import { maybeRewardReferral, refCodeOf, refStats } from './referral';
import { creatorStats, creatorsOverview } from './creator';
import { bridgeHtml, pickBridgeLang } from './creatorBridge';
import { returnVideoForEdit, settleVideo, setVideoTerms, videoPayOf, videoQueue, videoTerms } from './videoPay';
import { accrueRewards, addManualEntry, adminLedger, balances, createRule, creatorCosts, creatorEarnings, creatorRanking, decideEntry, disableRule, enableRule, ledgerHistory, listRules, markPaid, programKpis, recordRefund, ruleUsage, updateRule } from './creatorLedger';
import { adminCreators, adminSetProfile, createCampaign, creatorsCsv, listCampaigns, listFlags, postsForAdmin, postsOf, profileOf as creatorProfileOf, resolveFlag, reviewPost, savePost, selfSetProfile, updateCampaign } from './creatorOps';
import { attachAttribution, clientFingerprint, creditMode, createLink, creatorFunnel, linksOf, noteCreatorDevice, purgeCreatorData, recordClick, recordClickEvent, scanClickBursts, setLinkActive, isClickId } from './creatorLinks';
import { archiveGroup, createGroup, groupReport, joinGroup, joinedGroups, leaveGroup, myGroups, removeMember } from './groups';
import { autoCourseJob, courseCoverage, courseDictFor, courseJob, coverage, dictFor, startCourseJob, TARGETS as I18N_TARGETS, isTarget, langReady, lastRejected, listTranslations, setTranslation, translateMissing, trServer } from './i18n';
import { complete, AiError, SPEAKING_AUDIO_BODY_MAX, aiOffReason, coachConfig, configFromEnv, translateConfig, evaluateSpeaking, parseSpeakingAudio, evaluateWriting, followUp, followUpPersona, lessonFeedback, nativeOf } from './ai';

const PORT = Number(process.env.PORT ?? 3101);
const ai = configFromEnv();
// AI Coach limits (env). Global ceiling is FAIL-CLOSED: unset or 0 = coach disabled even with a key (owner decision OD-09).
// Limitlar admin panelda o'zgaradi (server/settings.ts) — shuning uchun har chaqiruvda o'qiladi.
const COACH_FREE_DAILY_ANSWERS = () => settingValue('COACH_FREE_DAILY_ANSWERS'); // obunasiz: Sellzen suhbatidagi neyron ovozli javoblar/kun
const COACH_GLOBAL_DAILY = () => settingValue('AI_GLOBAL_DAILY_CALLS');
const STUDIO_VOICE_DAILY_CHARS = Number(process.env.STUDIO_VOICE_DAILY_CHARS ?? 20_000);
const stt = sttConfigFromEnv();
const coachAi = coachConfig(ai);
// Suhbat xotirasi tezkor model (Flash-Lite) bilan: asosiy Flash har safar 9 s da qotib zaxiraga o'tardi (jurnal 2026-11-24)
const summarizeMemory = (system: string, user: string, playerId: number) => withAiCtx({ playerId, feature: 'live-memory' }, () => complete(coachAi, system, user, { maxTokens: 500, timeoutMs: 20_000 }));
// ElevenLabs Agents (ovozli ustozning yangi dvigateli): ELEVENLABS_AGENT_ID bo'lsa — asosiy yo'l, ishlamasa Gemini Live zaxira; LIVE_ENGINE=gemini — eski yo'l
const liveAgent = agentConfigFromEnv();
// Gemini kaliti bo'lmasa ham agent ishlaydi (zaxirasiz): limitlar va sessiya sozlamalari shu config'dan olinadi
const liveGeminiKey = ai.provider === 'gemini' ? ai.key : null;
if (liveAgent && !liveGeminiKey && !(process.env.GEMINI_LIVE_KEY ?? '').trim()) liveAgent.fallback = false;
const live = liveConfigFromEnv(liveGeminiKey ?? (liveAgent ? 'agent-only' : null)); // Gemini Live zaxirasi; asosiy nutqni tanish ElevenLabs Scribe orqali
const COACH_DAILY_LIMIT = () => settingValue('AI_COACH_DAILY_LIMIT');
const HOST = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
let buildCache: { at: number; v: string } = { at: 0, v: '' };
/** dist/index.html dagi asosiy skript xeshi (masalan «2R6kt31T»); 30 soniya keshlanadi. Topilmasa — bo'sh. */
function currentBuild(): string {
  const now = Date.now();
  if (now - buildCache.at < 30_000) return buildCache.v;
  let v = '';
  try { v = /\/assets\/index-([\w-]+)\.js/.exec(readFileSync(`${DIST}/index.html`, 'utf8'))?.[1] ?? ''; } catch { /* dist yo'q (dev) */ }
  buildCache = { at: now, v };
  return v;
}
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
// Telefon+parol va Google bilan kirish. GOOGLE_CLIENT_ID sozlanmaguncha Google tugmasi ko'rinmaydi va /api/auth/google 503 qaytaradi.
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID ?? '').trim() || null;
const phoneFails = new AttemptLimiter(5, 15 * 60_000);   // bitta raqamga 15 daqiqada 5 ta xato parol — keyin blok
const ipFails = new AttemptLimiter(20, 15 * 60_000);     // bitta IP'dan 15 daqiqada 20 ta muvaffaqiyatsiz kirish
const signupsByIp = new AttemptLimiter(5, 60 * 60_000, HOUR_MSG);  // bitta IP'dan soatiga 5 ta yangi hisob (spam hisoblarga qarshi; 2026-12-14 hodisasidan keyin 10 → 5)
const partnerFails = new AttemptLimiter(5, 15 * 60_000); // noto'g'ri partner kaliti urinishlari (IP bo'yicha)
const promoFails = new AttemptLimiter(8, 15 * 60_000);   // promo kodni topishga urinishlar (IP bo'yicha)
const resetFails = new AttemptLimiter(10, 15 * 60_000); // parol tiklash: noto'g'ri/eskirgan kalit bilan urinishlar
const BLOCKED_IPS = blockedIps(); // 2026-12-14 hujumchilari + BLOCKED_IPS
const probeShield = new ProbeShield(40, 60_000, 60 * 60_000); // bir IP'dan daqiqada 40 ta 404 — 1 soat blok (skanerlar)
const supportByIp = new AttemptLimiter(20, 60 * 60_000, HOUR_MSG); // adminga yozish: bitta IP'dan soatiga 20 ta xabar (soxta hisoblar bilan spam)
const payByIp = new AttemptLimiter(20, 60 * 60_000, HOUR_MSG); // to'lov ochish: bitta IP'dan soatiga 20 ta YANGI to'lov (adminga soxta «to'lovga kirdi» xabarlari).
// Faqat yangi ochilgan to'lov sanaladi: ochiq to'lovni qayta ochish (TezCheck'dan qaytish, ikki bosish) sanalmaydi — mobil operatorlarda ko'p odam bitta IP'da (jurnal 2026-12-15..17: 16 ta 429).
const DB_FILE = process.env.DB_PATH ?? new URL('./data.sqlite', import.meta.url).pathname;
const db = createDb(DB_FILE);
// agentni oldindan topish/yaratish (kalit boshqa ElevenLabs hisobiga almashtirilgan bo'lsa — shu hisobda yaratiladi; ID bazada saqlanadi)
if (liveAgent) { liveAgent.store = agentIdStore(db, liveAgent.key); resolveAgent(liveAgent).then((id) => console.log(`[live] ElevenLabs agent tayyor: ${id}`), (e: Error) => console.log(`[live] ElevenLabs agent topilmadi: ${e.message.slice(0, 160)} — suhbatlar Gemini'da`)); }
/** Bot orqali tanlangan til (xotirada) va saqlangan til (players.lang). */
const botLangMem = new Map<number, string>();
function botLangOf(tgId: number): string | undefined {
  const m = botLangMem.get(tgId); if (m) return m;
  try { return (db.prepare('SELECT lang FROM players WHERE tg_id = ?').get(tgId) as { lang?: string | null } | undefined)?.lang ?? undefined; } catch { return undefined; }
}
ensureSettings(db); // admin paneldagi limitlar va narxlar (Railway qiymatidan ustun)
ensureTelegramGroupTables(db); // Sellzen Telegram guruh moderatsiyasi va taklif kampaniyasi
ensureDailyTables(db); // kanal va guruhga kunlik chorlov xabari (soat 20:00)
ensureChannelGamesTables(db); // kanalga har kuni o'yinlar posti (standart 10:00)
ensureInstagramTables(db); // Instagram: kunlik post (admin yoqsa) va profil tahlili
ensureChannelVideoTables(db); // Telegram kanalga kunlik video (19:00), Instagram video seriyasi bilan bir xil
ensureTelegramPollTables(db); // guruh so'rovnomalari (admin panel)
ensureContestTables(db); // kanaldagi rasm konkursi
{ const g = listTelegramGroups(db)[0]; if (g) { const n = seedAudiencePolls(db, g.chatRef); if (n) console.log('[telegram-poll] auditoriya so‘rovnomasi: %d ta qoralama qo‘shildi (kanal, har 3 soatda bittadan, har biri 12 soat)', n); } }
startAutoBackup(DB_FILE); // kunlik zaxira nusxa: <DB papkasi>/backups, 14 kun
expireIdleSessions(db); setInterval(() => expireIdleSessions(db), 86_400_000).unref(); purgeCreatorData(db); setInterval(() => purgeCreatorData(db), 86_400_000).unref(); // creator click/barmoq izi saqlash muddati
// Mukofotni avtomatik hisoblash: yoqilgan qoida bo'lsagina; yozuvlar faqat "kutilmoqda" (admin tasdiqlamaguncha hech narsa o'tmaydi). Har 6 soatda; kutish davri (hold) o'tgan hodisalar olinadi.
const contestChannel = () => listTelegramGroups(db)[0]?.channelRef || CHANNEL;
const contestDeps = (api: (m: string, b: Record<string, unknown>) => Promise<any>): ContestDeps => ({ api, channelRef: contestChannel, botUsername: () => botUsername, isAdmin: (id) => isAdminTg(db, id), adminTgIds: () => adminTgIds(db) });
let contestRecheck: { running: boolean; at: number | null; checked: number; left: number } = { running: false, at: null, checked: 0, left: 0 };
const supportDeps = (): SupportDeps => ({ api: (m, b) => tgApi(bot!.token, m, b), upload: (m, f, file) => tgUpload(bot!.token, m, f, file), chats: () => adminChats(db), group: () => supportGroup(process.env, db), dms: () => adminChats(db, {}), publicUrl: bot?.publicUrl });
const accrueTick = (): void => { try { accrueRewards(db); } catch (e) { console.error('[creator.accrue]', (e as Error).message); } try { const n = reconcileElchi(db); if (n) console.log('[elchi.reconcile]', n); } catch (e) { console.error('[elchi.reconcile]', (e as Error).message); } };
setTimeout(accrueTick, 30_000).unref(); setInterval(accrueTick, 6 * 3_600_000).unref(); // 180 kun ishlatilmagan sessiyalar
ensureEventsTable(db);
ensureUserEventsTable(db);
ensureMemoryTable(db);
ensureLeadsTable(db);
ensureSupportTables(db);
ensurePayNotifyTable(db);
ensureTasteTable(db);
ensureReminderTables(db);
ensureActivityTables(db);
ensurePartnersTable(db);
ensurePassTable(db); ensurePartnerTables(db); wirePartnerHooks(db); // Davra hamkorligi: kodlar partiyasi + «ishlatildi» webhooki
setInterval(() => { void deliverDue(db, postPartnerWebhook).catch((e) => console.warn('[davra-webhook]', (e as Error).message)); }, 60_000).unref();
ensureElchiTables(db);
ensureCardPayTables(db);
ensureResetTable(db);
runIncidentCleanup(db); // 2026-12-14 hujumi: INCIDENT_CLEANUP=plan — ro'yxat logga, =apply — bir marta tozalash
const seeded = seedContent(db); // statik darslardan bazada yo'qlarini qo'shadi (mavjudlarini o'zgartirmaydi)
if (seeded) console.log('Kontent: %d ta yangi bo‘lim/dars bazaga qo‘shildi', seeded);
const hcfg = hamyonConfigFromEnv();
const hapi = hcfg ? hamyonApi(hcfg) : null;
// O'z karta-to'lov moduli (docs/OWN_CARD_PAYMENTS.md): rejim, kartalar va limitlar admin panelda (pay_config, pay_cards) — Railway o'zgaruvchisidan ustun.
// Standart off — hech narsa o'zgarmaydi. Yangi to'lovlar faqat live rejimda va kamida bitta karta bo'lganda bizning kartaga ochiladi
// (karta limiti to'lsa yoki karta bo'lmasa — Hamyon ulangan bo'lsa, shunga o'tiladi). Eski own_ to'lovlar rejim o'zgarsa ham yakunlanadi.
const getCardCfg = () => loadCardPayConfig(db);
const tgKeys = { apiId: Number(process.env.TG_API_ID), apiHash: (process.env.TG_API_HASH ?? '').trim() };
const tgApiReady = tgKeys.apiId > 0 && !!tgKeys.apiHash;
// Telegram sessiyasi: Railway'dagi TG_SESSION (ustun) yoki admin panel orqali olingan, shifrlangan sessiya (server/tgSession.ts)
const tgSessionNow = (): { session: string; source: 'env' | 'admin' } | null => { const e = (process.env.TG_SESSION ?? '').trim(); if (e) return { session: e, source: 'env' }; const a = loadSession(db, process.env); return a ? { session: a, source: 'admin' } : null; };
const tgCredsNow = (): TgCreds | null => { const s = tgApiReady ? tgSessionNow() : null; return s ? { ...tgKeys, session: s.session } : null; };
const tgInfo = () => ({ configured: !!tgCredsNow(), apiReady: tgApiReady, source: tgSessionNow()?.source ?? null, canStore: !!sessionKey(process.env) });
const tgLogin = new LoginFlow(db, gramLoginFactory, () => (tgApiReady ? tgKeys : null));
const ownApi = ownCardApi(db, getCardCfg);
const payApi = routedApi(ownApi, hapi, () => getCardCfg().mode === 'live', (m) => console.warn(m))!; // ownApi doim bor — null bo'lmaydi
const ownLiveReady = (): boolean => { const c = getCardCfg(); return c.mode === 'live' && activeCards(db, poolOf(c)).length > 0; };
// TezCheck (server/tezcheck.ts): to'lov sahifasi orqali (Click/Payme). TEZCHECK_API_KEY bo'lmasa — o'chiq, karta to'lovi avvalgidek.
ensureTezTables(db);
const tzCfg = tezConfigFromEnv();
const tzApi = tzCfg ? tezcheckApi(tzCfg) : null;

/** TezCheck webhook'idan keyin holatni TezCheck'dan so'rab yakunlash. Webhook bir marta qabul qilinadi (takrori e'tiborsiz),
 *  shuning uchun TezCheck API vaqtincha javob bermasa (tarmoq, timeout) yoki hisob hali «to'lanmagan» desa — 30 s, 2 daq, 10 daq dan keyin
 *  qayta so'raymiz: aks holda pul tushgan, lekin obuna yoqilmagan bo'lib qolishi mumkin edi (yopilgan/bekor qilingan to'lovlarni reconcile tekshirmaydi). */
const TEZ_RETRY_MS = [30_000, 120_000, 600_000];
function settleTez(id: string, attempt: number): void {
  if (!tzApi) return;
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as PaymentRow | undefined;
  if (!p || !p.hamyon_payment_id || !['pending', 'prepared', 'cancelled', 'expired'].includes(p.status)) return; // yakunlangan yoki topilmadi
  const again = (why: string): void => {
    if (attempt >= TEZ_RETRY_MS.length) { console.warn('[tezcheck] %s: %s, qayta urinishlar tugadi', id.slice(0, 12), why); return; }
    setTimeout(() => settleTez(id, attempt + 1), TEZ_RETRY_MS[attempt]).unref?.();
  };
  void settleFromProvider(db, tzApi, p).then((st) => { if (st === null || st === 'pending') again(st ?? 'no-response'); })
    .catch((e) => { console.error('[tezcheck] settle %s: %s', id.slice(0, 12), (e as Error).message); again('error'); });
}
/** Holat/bekor qilish/reconcile uchun: tz_ to'lovlar TezCheck'ka, qolganlari karta to'loviga. */
const anyPayApi = withTezcheck(payApi, tzApi);
const cardReady = (): boolean => !!hapi || ownLiveReady();
// Egasi, 2026-12-18: TezCheck ulangan bo'lsa — faqat TezCheck (karta-karta va Hamyon yopiladi). PAY_CARD_FALLBACK=1 — kartani qayta ko'rsatadi.
// Avval ochilgan karta/Hamyon to'lovlari baribir tekshiriladi va yakunlanadi (anyPayApi, kuzatuvchi).
const cardOffered = (): boolean => cardReady() && (!tzApi || process.env.PAY_CARD_FALLBACK === '1');
const payReady = (): boolean => cardOffered() || !!tzApi;
// Demo rejim (to'lovsiz yoqish) faqat to'lov ulanmaganda; PAY_DEMO=1 bilan majburan yoqish mumkin
const DEMO = demoMode(process.env, payReady());
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN ?? '').trim();
/** Eski /api/admin/* tokenini doimiy vaqtda solishtirish (taqqoslash vaqti orqali taxmin qilib bo'lmasin). */
const adminTokenOk = (h: unknown): boolean => { const a = Buffer.from(String(h ?? '')), b = Buffer.from(ADMIN_TOKEN); return !!ADMIN_TOKEN && a.length === b.length && timingSafeEqual(a, b); };
// Telegram bot (ixtiyoriy): TELEGRAM_BOT_TOKEN bo'lsa — Telegram orqali kirish, webhook va Mini App tugmasi yoqiladi
let lastWebhookDeny = 0;
let webhookDenied = 0; // oxirgi log yozilgandan beri rad etilgan so'rovlar soni
const bot = botFromEnv();
const shareCards = new ShareCardStore();
let botUsername: string | null = bot?.username ?? null;
/** To'lov hodisasi → admin Telegrami (forum guruhdagi «To'lovlar» bo'limi). Fon rejimida; xato to'lovni to'xtatmaydi. */
const payNotice = (event: PayEvent, id: string): void => {
  if (!bot) return;
  void notifyPayment(db, (m, b) => tgApi(bot.token, m, b), event, id).catch((e) => console.error('[payNotify]', (e as Error).message));
};
/** To'lov tushdi → o'quvchining o'ziga ham bot xabari (Mini App'ga qaytish tugmasi bilan). */
const buyerNotice = (id: string): void => {
  if (!bot) return;
  const pub = bot.publicUrl;
  void notifyBuyer(db, (m, b) => tgApi(bot.token, m, b), id, {
    tr: (tgId) => { const lang = botLangOf(tgId) || 'uz'; return (t: string) => trServer(db, lang, t); },
    appUrl: (tgId) => (pub ? appUrl(pub, '/', undefined, botLangOf(tgId)) : null),
  }).catch((e) => console.error('[payNotify]', (e as Error).message));
};
onPaymentPaid((id) => { payNotice('paid', id); buyerNotice(id); });
/** O'z kartamizga to'lovda karta egasining ismi (admin paneldagi sozlama) mijozga ko'rsatiladi. */
const withHolder = <T extends { id: string }>(v: T): T & { holder?: string } => {
  const holder = getCardCfg().holder;
  if (!holder) return v;
  const r = db.prepare('SELECT hamyon_payment_id FROM payments WHERE id = ?').get(v.id) as { hamyon_payment_id: string | null } | undefined;
  return r?.hamyon_payment_id?.startsWith(OWN_PREFIX) ? { ...v, holder } : v;
};
if (bot) setupBot(bot, fetch, { onUsername: (u) => { botUsername = u; } }).then(async (u) => {
  console.log('Telegram bot: @%s (sozlash tugadi%s)', u, bot.publicUrl ? '' : ', PUBLIC_URL yo‘q');
  if (bot.publicUrl) {
    const results = await Promise.allSettled(listTelegramGroups(db).map((g) => syncTelegramGroupCommands(bot.token, g.chatRef, g.enabled)));
    for (const r of results) if (r.status === 'rejected') console.warn('[telegram-group] buyruq menyusi sozlanmadi:', (r.reason as Error).message);
  }
  // Bot rasmi (public/brand/bot-avatar.jpg): rasm yoki bot o'zgargandagina yuklanadi (Telegram rasmni qayta ishlatishga yo'l qo'ymaydi)
  try {
    const file = new URL('../public/brand/bot-avatar.jpg', import.meta.url).pathname;
    if (!existsSync(file)) return;
    const bytes = readFileSync(file);
    const key = `bot-photo:${bot.token.split(':')[0]}`, hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    db.exec('CREATE TABLE IF NOT EXISTS bot_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    if ((db.prepare('SELECT value FROM bot_meta WHERE key = ?').get(key) as { value: string } | undefined)?.value === hash) return;
    await setBotPhoto(bot.token, { bytes, name: 'avatar.jpg', type: 'image/jpeg' });
    db.prepare('INSERT INTO bot_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, hash);
    console.log('Telegram bot rasmi yangilandi');
  } catch (e) { console.error('Telegram bot rasmi:', (e as Error).message); }
}).catch((e) => console.error('Telegram bot sozlanmadi:', (e as Error).message));
/** Kanal e'loni rasmi Telegram'ga yuklanmasa, rasm 10 daqiqaga saytdan beriladi va Telegram o'zi havoladan oladi. */
const posterLinks = new Map<string, { bytes: Uint8Array; type: string; until: number }>();
async function uploadOrLink(token: string, publicUrl: string | undefined, method: string, fields: Record<string, unknown>, file: { field: string; bytes: Uint8Array; name: string; type: string }): Promise<any> {
  try { return await tgUpload(token, method, fields, file); }
  catch (e) {
    if (!publicUrl || method !== 'sendPhoto') throw e;
    const now = Date.now();
    for (const [k, v] of posterLinks) if (v.until < now) posterLinks.delete(k);
    const key = randomBytes(16).toString('hex');
    posterLinks.set(key, { bytes: file.bytes, type: file.type, until: now + 10 * 60_000 });
    console.warn('[tg-upload] rasm havola orqali yuboriladi: %s', (e as Error).message.slice(0, 200));
    const markup = typeof fields.reply_markup === 'string' ? JSON.parse(fields.reply_markup) : fields.reply_markup;
    try { return await tgApi(token, method, { ...fields, reply_markup: markup, [file.field]: `${publicUrl}/api/contest/poster/${key}.jpg` }); }
    finally { setTimeout(() => posterLinks.delete(key), 120_000).unref(); }
  }
}
/** Kunlik xabar uchun: Telegram chaqiruvi, bot username va taklif sovg'alari qatori. */
function dailyDeps() {
  return {
    api: (m: string, b: Record<string, unknown>) => tgApi(bot!.token, m, b), bot: botUsername,
    rewardLine: (chatRef: string) => {
      const g = listTelegramGroups(db).find((x) => x.chatRef === chatRef);
      return g?.rewardEnabled && g.tiers.length ? g.tiers.slice(0, 3).map((t) => `• ${t.members} ta do‘st — ${tierRewardText(t)}`).join('\n') : undefined;
    },
  };
}
/** Konkurs rasmlari keshi (file_id → rasm), eng yangisi oxirida; jami ~40 MB dan oshsa eskilari o'chadi. */
const contestPhotoCache = new Map<string, { type: string; body: Buffer }>();
/** Botning kanaldagi huquqlari (kunlik xabarni kanalga yozish va kechagisini o'chirish uchun). */
async function dailyRights(): Promise<{ chatRef: string; channelRef: string; admin: boolean; canPost: boolean; canDelete: boolean }[]> {
  if (!bot) return [];
  const token = bot.token;
  const botId = botIdFromToken(token) ?? (await tgApiQuick<{ id: number }>(token, 'getMe', {})).id;
  return Promise.all(listTelegramGroups(db).map(async (g) => {
    const m = await tgApiQuick<any>(token, 'getChatMember', { chat_id: g.channelRef, user_id: botId }).catch(() => null);
    const creator = m?.status === 'creator', admin = creator || m?.status === 'administrator';
    return { chatRef: g.chatRef, channelRef: g.channelRef, admin, canPost: creator || (admin && m?.can_post_messages !== false), canDelete: creator || (admin && !!m?.can_delete_messages) };
  }));
}
// Instagram: har 5 daqiqada — belgilangan soatda post (admin yoqqan bo'lsa), har 6 soatda tahlil. Token Railway'da (INSTAGRAM_ACCESS_TOKEN).
{
  let igBusy = false;
  setInterval(() => {
    const cfg = igConfigFromEnv();
    if (!cfg || igBusy) return; igBusy = true;
    void igTick(db, { cfg }).then((r) => { if (r.posted) console.log('[instagram] posted'); if (r.story) console.log('[instagram] story posted'); })
      .catch((e) => console.warn('[instagram]', (e as Error).message)).finally(() => { igBusy = false; });
  }, 5 * 60_000).unref();
}
if (bot) {
  let groupRewardBusy = false;
  const tickGroupRewards = async () => {
    if (groupRewardBusy) return;
    groupRewardBusy = true;
    try { const days = await reconcileTelegramGroupRewards(db, (m, b) => tgApi(bot.token, m, b)); if (days) console.log('[telegram-group] Starter mukofoti berildi: %d kun', days); }
    catch (e) { console.error('[telegram-group] reward reconcile:', (e as Error).message); }
    finally { groupRewardBusy = false; }
  };
  setTimeout(() => void tickGroupRewards(), 60_000).unref();
  setInterval(() => void tickGroupRewards(), 3_600_000).unref();
  // Haftalik taklif g'oliblari e'loni (admin yoqqan bo'lsa, belgilangan kun va soatda)
  // So'rovnomalar: rejadagi qoralamani yuborish, vaqti o'tganini yopish (har 5 daqiqada)
  setInterval(() => {
    const api = (m: string, b: Record<string, unknown>) => tgApi(bot.token, m, b);
    void postScheduledPolls(db, api, listTelegramGroups(db)[0]?.channelRef).catch(() => 0)
      .then(() => closeDuePolls(db, api)).then((n) => { if (n) console.log('[telegram-poll] vaqti o‘tgan so‘rovnoma yopildi: %d', n); }).catch(() => undefined);
  }, 5 * 60_000).unref();
  // «Tez tarjima» o'yini: 20 soniyasi tugagan so'zni yopib, keyingisiga o'tkazadi
  let raceBusy = false;
  setInterval(() => { if (raceBusy) return; raceBusy = true; void raceTick(db, (m, b) => tgApi(bot.token, m, b)).catch(() => undefined).finally(() => { raceBusy = false; }); }, 5_000).unref();
  setInterval(() => { void announceWinnersTick(db, (m, b) => tgApi(bot.token, m, b)).then((n) => { if (n) console.log('[telegram-group] g‘oliblar e’lon qilindi: %d guruh', n); }).catch(() => undefined); }, 15 * 60_000).unref();
  // Kanal va guruhga kunlik chorlov xabari (admin paneldagi soatda, standart 20:00 Toshkent vaqti)
  let dailyBusy = false;
  setInterval(() => {
    if (dailyBusy) return; dailyBusy = true;
    void dailyTick(db, dailyDeps(), listTelegramGroups(db)).then((n) => { if (n) console.log('[daily-post] kunlik xabar yuborildi: %d', n); })
      .then(() => igSettings(db).videos ? channelVideoTick(db, dailyDeps().api, listTelegramGroups(db).filter((g) => g.enabled && g.channelRef).map((g) => g.channelRef), bot.publicUrl, botUsername) : 0)
      .then((n) => { if (n) console.log('[channel-video] kanalga video yuborildi: %d', n); })
      .catch((e) => console.warn('[daily-post]', (e as Error).message)).finally(() => { dailyBusy = false; });
  }, 5 * 60_000).unref();
  // Kanalga har kuni o'yinlar posti (admin paneldagi soatda, standart 10:00 Toshkent vaqti)
  let gamesBusy = false;
  const tickGames = () => {
    if (gamesBusy) return; gamesBusy = true;
    void channelGamesTick(db, () => postChannelGames(db, (m, b) => tgApi(bot.token, m, b)))
      .then((ok) => { if (ok) console.log('[channel-games] kunlik o‘yinlar posti kanalga chiqdi'); })
      .catch((e) => console.warn('[channel-games] yuborilmadi, 5 daqiqadan keyin qayta uriniladi: %s', (e as Error).message.slice(0, 200)))
      .finally(() => { gamesBusy = false; });
  };
  setTimeout(tickGames, 45_000).unref();
  setInterval(tickGames, 5 * 60_000).unref();
  // Ishga tushganda: bot kanalga yoza oladimi (yo'q bo'lsa kunlik xabar kanalga chiqmaydi) — logda ko'rinadi
  setTimeout(() => { void dailyRights().then((r) => { for (const x of r) console.log('[daily-post] %s: kanal %s — admin: %s, yozish: %s, o‘chirish: %s', x.chatRef, x.channelRef, x.admin, x.canPost, x.canDelete); }).catch(() => undefined); }, 120_000).unref();
  // Qayta ishga tushganda qolib ketgan vaqtinchalik guruh xabarlari va eski versiya qo'ygan «yozish taqiqi» (bir marta)
  setTimeout(() => {
    void sweepTempMessages(db, (m, b) => tgApi(bot.token, m, b)).catch(() => undefined);
    void liftLegacyMutes(db, (m, b) => tgApi(bot.token, m, b))
      .then((n) => { if (n) console.log('[telegram-group] eski yozish cheklovi olindi: %d a’zo', n); })
      .catch((e) => console.error('[telegram-group] legacy unmute:', (e as Error).message));
  }, 90_000).unref();
}
const tts = ttsConfigFromEnv(process.env.TTS_CACHE_DIR ?? `${dirname(DB_FILE)}/tts-cache`);

let shuttingDown = false; // SIGTERM kelgach true (salomatlik tekshiruvi 503 qaytaradi)

// Oddiy so'rov tezligi cheklovi (IP bo'yicha; standart daqiqada 120 ta). Admin panel → "Xarajat himoyasi" yoki API_RATE_PER_MIN orqali o'zgaradi
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  return ++h.n > settingValue('API_RATE_PER_MIN');
}

// /r/<kod> uchun alohida (API cheklovidan mustaqil) tezlik chegarasi: bir manbadan daqiqada 60 ta; undan ko'pi yozilmaydi (skaner jadvalni to'ldirmasin)
const rhits = new Map<string, { n: number; reset: number }>();
function rlimited(ip: string): boolean {
  const now = Date.now(); const h = rhits.get(ip);
  if (!h || h.reset < now) { if (rhits.size > 50_000) rhits.clear(); rhits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  return ++h.n > 60;
}

// Mijoz xatolari jurnali uchun alohida chegara: bir manbadan soatiga 20 ta (sindirilgan sahifa jurnalni to'ldirib yubormasin)
const cehits = new Map<string, { n: number; reset: number }>();
function clientErrLimited(ip: string): boolean {
  const now = Date.now(); const h = cehits.get(ip);
  if (!h || h.reset < now) { if (cehits.size > 20_000) cehits.clear(); cehits.set(ip, { n: 1, reset: now + 3_600_000 }); return false; }
  return ++h.n > 20;
}

let langsCache: { at: number; langs: string[] } | null = null; // tayyor tillar ro'yxati (5 daqiqa kesh)
/** So'rov tili: ilova sarlavhasi (x-lang), bo'lmasa brauzer tili. */
const reqLang = (req: IncomingMessage): string => String(req.headers['x-lang'] ?? String(req.headers['accept-language'] ?? '').split(/[,;-]/)[0] ?? '').toLowerCase();
const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'strict-transport-security': 'max-age=15552000' });
  res.end(JSON.stringify(body));
};

/** Chegaradan oshgan so'rov: qolgan qismi o'qilmay tashlanadi (ulanish uzilmaydi) — mijoz 502 emas, aniq 413 javobini oladi. */
const overflow = (req: IncomingMessage) => { req.removeAllListeners('data'); req.removeAllListeners('end'); req.resume(); };

/** Hamyon callbacklari: urlencoded, JSON yoki multipart/form-data maydonlari. */
function readForm(req: IncomingMessage, limit = 8192): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > limit) { reject(new ApiError(413, 'So‘rov juda katta')); overflow(req); return; } chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const ct = String(req.headers['content-type'] ?? '');
      const out: Record<string, string> = {};
      if (ct.includes('json')) { try { for (const [k, v] of Object.entries(JSON.parse(raw || '{}') as Record<string, unknown>)) out[k] = String(v); } catch { reject(new ApiError(400, 'JSON xato')); return; } }
      else if (ct.includes('multipart')) { for (const m of raw.matchAll(/name="([^"]+)"\r?\n\r?\n([^\r\n]*)/g)) out[m[1]] = m[2]; }
      else for (const [k, v] of new URLSearchParams(raw)) out[k] = v;
      resolve(out);
    });
    req.on('error', reject);
  });
}

function readRaw(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > limit) { reject(new ApiError(413, 'Fayl juda katta')); overflow(req); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const MEDIA_DIR = `${dirname(DB_FILE)}/media`;
const certProfile = (id: number) => { const p = profileOf(db, id); return { fullName: p.fullName, photoUrl: p.photo ? `/media/${p.photo}` : null }; };

function readJson(req: IncomingMessage, limit = 2048): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) { reject(new ApiError(413, 'So‘rov juda katta')); overflow(req); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new ApiError(400, 'JSON xato')); }
    });
    req.on('error', reject);
  });
}

const httpServer = createServer(async (req, res) => {
  try {
    // Proksi (Railway va boshqalar) orqasida haqiqiy IP birinchi X-Forwarded-For qiymatida
    const ip = clientIp(req, TRUST_PROXY); // Railway: X-Real-IP (X-Forwarded-For'ning birinchi qiymatini mijoz soxtalashtira oladi)
    // Skanerlar (hodisa 2026-12-14): ko'p 404 bergan IP 1 soat bloklanadi; ochiq skaner dasturlari darhol rad etiladi
    const shielded = !isPrivateIp(ip); // proksi manzili (TRUST_PROXY o'chiq) hech qachon bloklanmaydi — aks holda hamma bloklanadi
    if (shielded && isBlockedIp(ip, BLOCKED_IPS)) { res.writeHead(403, { 'content-type': 'text/plain' }); return void res.end('Forbidden'); } // doimiy blok (hujumchi manzillari)
    if (shielded && probeShield.isBanned(ip)) { res.writeHead(429, { 'retry-after': '3600', 'content-type': 'text/plain' }); return void res.end('Too many requests'); }
    if (isScannerUa(req.headers['user-agent'])) { if (shielded && probeShield.miss(ip)) console.warn(`[shield] scanner blocked: ${ip}`); res.writeHead(403, { 'content-type': 'text/plain' }); return void res.end('Forbidden'); }
    if (shielded) res.on('finish', () => { if (res.statusCode === 404 && probeShield.miss(ip)) console.warn(`[shield] too many 404s, IP blocked for 1h: ${ip}`); });
    // Chegara faqat API uchun: sahifa, skript va shrift fayllari sanalmaydi (aks holda bir necha marta yangilash sahifani to'sib qo'yadi)
    if ((req.url ?? '').startsWith('/api/') && limited(ip)) return send(res, 429, { error: trServer(db, reqLang(req), 'Juda ko‘p so‘rov') });
    // Buzuq manzil (skanerlar: "//%2e%2e%2f.env" kabi) — 500 emas, 400
    let url: URL;
    try { url = new URL(req.url ?? '/', 'http://x'); } catch { return send(res, 400, { error: 'Bad request' }); }
    if (req.method === 'POST' && url.pathname === '/api/event') {
      const b = await readJson(req, 256);
      recordEvent(db, b.name, ip, b.vid); // anonim identifikator xeshlanadi; IP faqat xotirada (suiiste'mol chegarasi)
      if (b.cid !== undefined) recordClickEvent(db, b.cid, b.name); // creator linkidan kelgan click bilan bog'liq hodisa (ro'yxatdagi nomlargina, bir click — bir marta)
      res.writeHead(204); return void res.end();
    }
    // Mijozdagi sahifa xatosi (src/components/PageBoundary): jurnalga bir qator, bazaga yozilmaydi. IP bo'yicha soatiga 20 ta.
    if (req.method === 'POST' && url.pathname === '/api/client-error') {
      const b = await readJson(req, 2048);
      if (!clientErrLimited(ip)) {
        const clean = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, n);
        console.warn(`[client-error] ${clean(b.route, 120)} :: ${clean(b.msg, 300)} :: ${clean(b.stack, 600)}`);
      }
      res.writeHead(204); return void res.end();
    }
    // «Hozir onlayn»: har ~40 soniyada mijoz yo'lini yuboradi (token ixtiyoriy: mehmon ham sanaladi). Bazaga yozilmaydi.
    if (req.method === 'POST' && url.pathname === '/api/presence') {
      const b = await readJson(req, 512);
      const tok = String(req.headers['x-token'] ?? '');
      let pid: number | null = null;
      try { pid = tok ? byToken(db, tok).id || null : null; } catch { /* token eskirgan — mehmon sifatida sanaladi */ }
      const nick = pid ? (db.prepare('SELECT nickname FROM players WHERE id = ?').get(pid) as { nickname: string } | undefined)?.nickname ?? null : null;
      presenceBeat({ pid, nickname: nick, vid: cleanVid(b.vid), route: b.route });
      try { logBeat(db, { pid, vid: cleanVid(b.vid), route: cleanRoute(b.route) }); } catch (e) { console.warn('[activity]', (e as Error).message); }
      res.writeHead(204); return void res.end();
    }
    // Kirgan o'quvchining hodisasi (Analytics 2.0): token majburiy, bir kunda bir hodisa bir marta sanaladi
    if (req.method === 'POST' && url.pathname === '/api/uevent') {
      const b = await readJson(req, 256);
      const pid = byToken(db, String(req.headers['x-token'] ?? '')).id;
      recordUserEvent(db, pid, b.name);
      res.writeHead(204); return void res.end();
    }
    // Konkurs e'loni rasmi (faqat Telegram yuklash ishlamay qolganda, bir necha daqiqaga)
    {
      const pm = req.method === 'GET' ? url.pathname.match(/^\/api\/contest\/poster\/([a-f0-9]{32})\.jpg$/) : null;
      if (pm) {
        const p = posterLinks.get(pm[1]!);
        if (!p || p.until < Date.now()) return send(res, 404, { error: 'not found' });
        res.writeHead(200, { 'content-type': p.type, 'content-length': p.bytes.length, 'cache-control': 'no-store' });
        return void res.end(p.bytes);
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/config') return send(res, 200, { phone: true, google: GOOGLE_CLIENT_ID ? { clientId: GOOGLE_CLIENT_ID } : null, telegram: bot && botUsername ? { bot: botUsername, host: bot.publicUrl ? new URL(bot.publicUrl).host : null } : null }); // host — BotFather domeni (PUBLIC_URL): vidjet faqat shu manzilda ishlaydi
    if (req.method === 'POST' && (url.pathname === '/api/auth/telegram' || url.pathname === '/api/auth/telegram/webapp')) {
      if (!bot) throw new ApiError(503, 'Telegram orqali kirish hali sozlanmagan');
      const b = await readJson(req, 8192);
      let u;
      try { u = url.pathname.endsWith('/webapp') ? verifyInitData(String(b.initData ?? ''), bot.token) : verifyWidget((b.user ?? {}) as Record<string, unknown>, bot.token); }
      catch (e) { if (e instanceof TgAuthError) throw new ApiError(401, e.message); throw e; }
      const r = loginTelegram(db, u.id, nickFrom(u), typeof b.link === 'string' ? b.link : undefined, Date.now(), u.username ?? '');
      const pid = byToken(db, r.token).id;
      if (u.photo_url !== undefined) db.prepare('UPDATE players SET photo_url = ? WHERE id = ?').run(u.photo_url, pid); // Telegram rasmi (har kirishda yangilanadi)
      if (r.created) attachAttribution(db, pid, { ref: b.ref ?? getBotRef(db, u.id), ref0: b.ref0, cid: b.cid }, clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')), Date.now()); // taklif havolasi orqali kelgan bo'lsa (botda /start ref_ ham)
      claimBotPhone(db, u.id, pid); // botda ulashilgan raqam lidga o'tadi
      return send(res, 200, { token: r.token, nickname: r.nickname, linked: r.linked, created: r.created, photo: u.photo_url ?? null });
    }
    // ---- Telefon raqam + parol ----
    if (req.method === 'POST' && (url.pathname === '/api/auth/phone/register' || url.pathname === '/api/auth/phone/login')) {
      const b = await readJson(req, 2048);
      const phone = normPhone(b.phone);
      if (!phone) throw new ApiError(400, 'Telefon raqam noto‘g‘ri (masalan, +998 90 123 45 67)');
      const password = typeof b.password === 'string' ? b.password : '';
      ipFails.check(ip);
      if (url.pathname.endsWith('/register')) {
        const bad = passwordProblem(password, phone); if (bad) throw new ApiError(400, bad);
        signupsByIp.check(ip); signupsByIp.fail(ip);
        const r = registerPhone(db, phone, await hashPassword(password), b.nickname, typeof b.link === 'string' ? b.link : undefined);
        if (!r.linked) attachAttribution(db, byToken(db, r.token).id, { ref: b.ref, ref0: b.ref0, cid: b.cid }, clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')));
        return send(res, 200, { token: r.token, nickname: r.nickname, linked: r.linked, created: !r.linked });
      }
      phoneFails.check(phone);
      const rec = phoneRecord(db, phone);
      if (!(await verifyPassword(password, rec?.pass_hash)) || !rec) { phoneFails.fail(phone); ipFails.fail(ip); throw new ApiError(401, 'Telefon raqam yoki parol noto‘g‘ri'); }
      phoneFails.ok(phone);
      return send(res, 200, { token: sessionFor(db, rec.id), nickname: rec.nickname, linked: false, created: false });
    }
    // ---- Google bilan kirish (ID token serverda tekshiriladi) ----
    if (req.method === 'POST' && url.pathname === '/api/auth/google') {
      if (!GOOGLE_CLIENT_ID) throw new ApiError(503, 'Google orqali kirish hali sozlanmagan');
      const b = await readJson(req, 8192);
      ipFails.check(ip);
      let g;
      try { g = await verifyGoogleIdToken(b.credential, GOOGLE_CLIENT_ID); } catch (e) { if (e instanceof GoogleAuthError) { ipFails.fail(ip); throw new ApiError(401, e.message); } throw e; }
      const r = loginGoogle(db, g.sub, g.name ?? '', typeof b.link === 'string' ? b.link : undefined);
      if (r.created) attachAttribution(db, byToken(db, r.token).id, { ref: b.ref, ref0: b.ref0, cid: b.cid }, clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')));
      return send(res, 200, { token: r.token, nickname: r.nickname, linked: r.linked, created: r.created, photo: null });
    }
    if (req.method === 'POST' && url.pathname === '/api/me/erase') {
      const me = byToken(db, String(req.headers['x-token'] ?? ''));
      const b = await readJson(req);
      if (b.confirm !== true) throw new ApiError(400, 'Tasdiqlash kerak');
      const r = erasePlayer(db, me.id);
      audit(db, null, 'account.erase', `player:${me.id}`, { tables: Object.keys(r.tables).length });
      return send(res, 200, { ok: true });
    }
    // Parolni tiklash: kalit faqat botdan (Telegram tasdiqlagan raqam) keladi; 15 daqiqa, bir martalik
    if (req.method === 'GET' && url.pathname === '/api/auth/reset') return send(res, 200, { valid: resetValid(db, url.searchParams.get('t')) });
    if (req.method === 'POST' && url.pathname === '/api/auth/reset') {
      resetFails.check(ip);
      const b = await readJson(req, 1024);
      const bad = passwordProblem(b.password); if (bad) throw new ApiError(400, bad);
      try { return send(res, 200, consumeReset(db, b.token, await hashPassword(String(b.password)))); } catch (e) { resetFails.fail(ip); throw e; }
    }
    // Brauzerga o'tkazish (ilovani o'rnatish uchun): kirgan o'quvchi bir martalik kod oladi, yangi brauzer uni sessiyaga almashtiradi
    if (req.method === 'POST' && url.pathname === '/api/auth/handoff') return send(res, 200, { code: createHandoff(db, String(req.headers['x-token'] ?? '')) });
    if (req.method === 'POST' && url.pathname === '/api/auth/handoff/redeem') { const b = await readJson(req, 512); return send(res, 200, redeemHandoff(db, b.code)); }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      revokeSession(db, String(req.headers['x-token'] ?? '')); // shu qurilma tokeni endi ishlamaydi
      return send(res, 200, { ok: true });
    }
    // ---- Admin: yozishmalar pochta qutisi (har o'quvchi alohida suhbat) ----
    if (url.pathname.startsWith('/api/admin/support')) {
      requireRole(db, String(req.headers['x-token'] ?? ''), []); // faqat admin
      const parts = url.pathname.split('/'); // ['', 'api', 'admin', 'support', sub, id, action]
      const sub = parts[4]; const pid = Number(parts[5]);
      if (req.method === 'GET' && !sub) { const f = url.searchParams.get('filter'); return send(res, 200, { threads: listThreads(db, f === 'all' || f === 'done' ? f : 'waiting'), waiting: waitingCount(db) }); }
      if (req.method === 'GET' && sub === 'count') return send(res, 200, { waiting: waitingCount(db) });
      if (sub === 'thread' && Number.isInteger(pid)) {
        if (req.method === 'GET' && !parts[6]) return send(res, 200, adminThread(db, pid));
        if (req.method === 'POST' && parts[6] === 'reply') { const b = await readJson(req, 4096); return send(res, 200, { message: await adminReply(db, supportDeps(), pid, String(b.text ?? '')) }); }
        if (req.method === 'POST' && parts[6] === 'resend') return send(res, 200, await resendUndelivered(db, supportDeps(), pid));
        if (req.method === 'POST' && parts[6] === 'done') { const b = await readJson(req, 256); setDone(db, pid, b.done !== false); return send(res, 200, { ok: true }); }
        if (req.method === 'GET' && parts[6] === 'file') {
          const f = adminFileOf(db, pid, Number(parts[7]));
          if (!f || !bot) throw new ApiError(404, 'Topilmadi');
          const info = await tgApi<{ file_path?: string }>(bot.token, 'getFile', { file_id: f.fileId });
          if (!info.file_path) throw new ApiError(404, 'Topilmadi');
          const r = await fetch(`https://api.telegram.org/file/bot${bot.token}/${info.file_path}`);
          if (!r.ok) throw new ApiError(404, 'Topilmadi');
          const ext = info.file_path.split('.').pop()?.toLowerCase() ?? '';
          const type = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' } as Record<string, string>)[ext] ?? 'application/octet-stream';
          res.writeHead(200, { 'content-type': type, 'content-disposition': `${f.kind === 'photo' ? 'inline' : 'attachment'}; filename="${(f.name ?? `fayl.${ext}`).replace(/"/g, '')}"`, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
          return void res.end(Buffer.from(await r.arrayBuffer()));
        }
      }
      throw new ApiError(404, 'Topilmadi');
    }
    // ---- Adminga yozish (sayt chati ↔ Telegram): o'quvchi yozadi, admin Telegramda reply qiladi ----
    if (url.pathname.startsWith('/api/support/')) {
      const me = byToken(db, String(req.headers['x-token'] ?? ''));
      const sub = url.pathname.split('/')[3];
      if (req.method === 'GET' && sub === 'config') return send(res, 200, { telegram: supportUsername(), bot: !!bot, unread: unreadCount(db, me.id) });
      if (req.method === 'GET' && sub === 'unread') return send(res, 200, { unread: unreadCount(db, me.id) });
      if (req.method === 'GET' && sub === 'messages') return send(res, 200, { messages: listMessages(db, me.id, Math.max(0, Number(url.searchParams.get('after')) || 0)) });
      if (req.method === 'POST' && sub === 'send') {
        if (!bot) throw new ApiError(503, 'Adminga yozish vaqtincha ishlamayapti');
        if (!isPrivateIp(ip)) { supportByIp.check(ip); supportByIp.fail(ip); }
        const b = await readJson(req, 4_500_000);
        let file: { name: string; type: string; bytes: Uint8Array } | undefined;
        if (b.file && typeof b.file === 'object') {
          const f = b.file as Record<string, unknown>;
          const name = String(f.name ?? 'fayl').replace(/[^\w.\- ()]/g, '_').slice(0, 80) || 'fayl';
          file = { name, type: String(f.type ?? ''), bytes: Buffer.from(String(f.data ?? ''), 'base64') };
        }
        const msg = await sendToAdmins(db, supportDeps(), me.id, { text: typeof b.text === 'string' ? b.text : '', file });
        return send(res, 200, { message: msg });
      }
      if (req.method === 'POST' && sub === 'ask') {
        if (ai.provider === 'none') throw new ApiError(503, 'AI yoqilmagan');
        const b = await readJson(req, 8192);
        const now = Date.now();
        const question = String(b.text ?? '').trim().slice(0, 500);
        if (!question) throw new ApiError(400, 'Savol bo‘sh');
        useGlobalAi(db, COACH_GLOBAL_DAILY(), now);
        try { useAi(db, String(req.headers['x-token'] ?? ''), now, 20, 'help', 'Bugungi yordamchi savollari tugadi. Adminga yozishingiz mumkin.'); } catch (e) { refundGlobalAi(db, now); throw e; }
        try {
          const hist = Array.isArray(b.history) ? b.history.slice(-6).map((t) => ({ role: (t as { role?: unknown }).role === 'ai' ? 'ai' as const : 'user' as const, text: String((t as { text?: unknown }).text ?? '') })) : [];
          return send(res, 200, await withAiCtx({ playerId: me.id, feature: 'support' }, () => askAssistant(coachAi, question, hist, reqLang(req), `Free, Starter ${settingValue('PLAN_PRICE_GENERAL')}/month, Premium ${settingValue('PLAN_PRICE_ALL')}/month, voice minute packs: 5 min ${settingValue('PACK_VOICE5_PRICE') ?? ''}, 15 min ${settingValue('PACK_VOICE_PRICE') ?? ''}${settingValue('PASS_SALES_ENABLED') === 1 ? `, day pass ${settingValue('PASS_DAY_PRICE') || 'off'}, week pass ${settingValue('PASS_WEEK_PRICE') || 'off'}` : ' (day/week passes are not sold)'}`)));
        } catch (e) { refundAi(db, me.id, 'help', now); refundGlobalAi(db, now); throw e; }
      }
      if (req.method === 'GET' && sub === 'file') {
        const f = fileOf(db, me.id, Number(url.pathname.split('/')[4]));
        if (!f || !bot) throw new ApiError(404, 'Topilmadi');
        const info = await tgApi<{ file_path?: string }>(bot.token, 'getFile', { file_id: f.fileId });
        if (!info.file_path) throw new ApiError(404, 'Topilmadi');
        const r = await fetch(`https://api.telegram.org/file/bot${bot.token}/${info.file_path}`);
        if (!r.ok) throw new ApiError(404, 'Topilmadi');
        const ext = info.file_path.split('.').pop()?.toLowerCase() ?? '';
        const type = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' } as Record<string, string>)[ext] ?? 'application/octet-stream';
        res.writeHead(200, { 'content-type': type, 'content-disposition': `${f.kind === 'photo' ? 'inline' : 'attachment'}; filename="${(f.name ?? `fayl.${ext}`).replace(/"/g, '')}"`, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
        return void res.end(Buffer.from(await r.arrayBuffer()));
      }
      throw new ApiError(404, 'Topilmadi');
    }
    if (req.method === 'POST' && url.pathname === '/api/telegram/webhook') {
      if (!bot?.publicUrl || String(req.headers['x-telegram-bot-api-secret-token'] ?? '') !== webhookSecret(bot.token)) {
        // diagnostika: 10 daqiqada bir marta, sir qiymatlarsiz (sarlavha bormi / bot sozlanganmi)
        // Boshqa bot (boshqa token) webhook'i shu manzilga ulangan bo'lsa, qaysi bot ekanini update ichidagi bot @username'idan bilamiz
        webhookDenied++;
        if (Date.now() - lastWebhookDeny > 600_000) {
          lastWebhookDeny = Date.now();
          const seen = webhookDenied; webhookDenied = 0;
          const what = await readJson(req, 65_536).then(describeDeniedUpdate, () => 'type=? chat=? bots=-');
          console.warn(`[bot] webhook denied: header=${req.headers['x-telegram-bot-api-secret-token'] ? 'wrong' : 'none'} bot=${bot?.publicUrl ? 'set' : 'none'} src=${/^(149\.154\.(1[6-9][0-9]|17[0-5])\.|91\.108\.)/.test(ip) ? 'telegram-ip' : 'other-ip'} host=${String(req.headers.host ?? '?').replace(/[^\w.:-]/g, '').slice(0, 60)} count=${seen} ${what}`);
        }
        return send(res, 403, { error: 'Taqiqlangan' });
      }
      const upd = await readJson(req, 65_536);
      // Bot oqimi: majburiy obuna (@Sellzen_AI) → Telegram kontakti → xush kelibsiz xabari. Javoblar API orqali (bir nechta xabar).
      const api = (method: string, body: Record<string, unknown>) => tgApi(bot.token, method, body);
      try { // Telegram username — admin to'lovchiga yozishi uchun
        const fr = (upd as { message?: { from?: { id?: number; username?: string } }; callback_query?: { from?: { id?: number; username?: string } } });
        const f = fr.message?.from ?? fr.callback_query?.from;
        if (f?.id && f.username) db.prepare('UPDATE players SET tg_username = ? WHERE tg_id = ? AND COALESCE(tg_username, \'\') <> ?').run(f.username, f.id, f.username);
      } catch { /* ahamiyatsiz */ }
      const botDeps: BotDeps = {
        api, publicUrl: bot.publicUrl,
        // Til: saytda tanlangan til (bog'langan hisob bo'lsa), bo'lmasa Telegram ilovasi tili
        // Bot tili: /til da tanlangan → saytda saqlangan (players.lang) → Telegram tili → inglizcha (qo'llab-quvvatlanmaydigan til uchun xalqaro asosiy til)
        tr: (lc, tgId) => { const saved = tgId === undefined ? undefined : botLangOf(tgId); const pick = saved || (lc && /^(uz|en|ru|kk|ky|tg)$/.test(lc) ? lc : 'en'); return (t: string) => trServer(db, pick, t); },
        setLang: (tgId, lang) => { botLangMem.set(tgId, lang); try { db.prepare('UPDATE players SET lang = ? WHERE tg_id = ?').run(lang, tgId); } catch { /* o'quvchi hali yo'q: xotirada */ } },
        langOf: (tgId) => botLangOf(tgId),
        isMember: (id) => checkMember(api, CHANNEL, id),
        requireSubscribe: () => settingValue('BOT_REQUIRE_SUBSCRIBE') === 1, // admin → Limitlar → Telegram bot (standart: o'chiq)
        requirePhone: () => settingValue('BOT_REQUIRE_PHONE') === 1,
        hasPhone: (id) => hasBotPhone(db, id) || (() => { const p = db.prepare('SELECT id FROM players WHERE tg_id = ?').get(id) as { id: number } | undefined; return !!p && hasLead(db, p.id); })(),
        savePhone: (id, phone) => saveBotPhone(db, id, phone),
        setRef: (id, ref) => setBotRef(db, id, ref), getRef: (id) => getBotRef(db, id), setSource: (id, payload) => { const t = parseStartPayload(payload); if (t) recordTouch(db, { tgId: id }, t); },
        setRemind: (id, on) => setRemind(db, id, on), setRemindHour: (id, h) => setRemindHour(db, id, h),
        resetOffer: (id) => offerReset(db, id),
        dailyClick: (postId, id) => { recordDailyClick(db, postId, id); },
        stats: BOT_STATS, sendPhoto: (msg) => sendWelcomePhoto(bot.token, msg), profile: (id) => { try { return botProfile(db, id); } catch { return null; } },
        isAdmin: (id) => isAdminTg(db, id),
        supportReply: (m) => handleAdminReply(db, supportDeps(), m as never),
        supportTopic: async (m) => (await handleGroupSetup(db, supportDeps(), m as never, isAdminTg(db, Number((m as { from?: { id?: number } }).from?.id ?? 0)))) || handleTopicMessage(db, supportDeps(), m as never),
        groupInvite: (id) => createGroupInvite(db, api, id),
        groupCampaign: () => activeTelegramReferralTerms(db),
        groupStats: (id) => activeInviterStats(db, id),
        groupVerify: (id) => verifyGroupSubscription(db, api, id),
        groupMember: (id) => groupMembership(db, api, id),
        statText: async () => {
          let members: number | null = null;
          try { members = Number(await api('getChatMemberCount', { chat_id: CHANNEL })); if (!Number.isFinite(members)) members = null; } catch { members = null; } // bot kanalda admin bo'lmasa — qator ko'rsatilmaydi
          return statText(statNumbers(db), Date.now(), members, CHANNEL);
        },
      };
      void (async () => {
        if (handlePollUpdate(db, upd)) return; // guruh so'rovnomasi natijalari
        if (await handleDailyCallback(db, api, upd)) return; // kunlik savolga javob (kanal yoki guruh)
        if (await handleContestUpdate(db, contestDeps(api), upd)) return; // rasm konkursi: bot suhbati, layklar, admin tasdig'i
        const groupHandled = await handleTelegramGroupUpdate(db, api, upd, botUsername);
        if (!groupHandled) await handleBot(upd, botDeps);
      })().catch((e) => console.error('[bot]', (e as Error).message));
      return send(res, 200, {});
    }
    if (url.pathname === '/api/admin/telegram-groups') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'GET') {
        const groups = listTelegramGroups(db);
        let webhook: { checked: boolean; configured: boolean; pendingUpdates: number; lastError: string | null; allowedUpdates: string[] } | null = null;
        if (bot) {
          // Hammasi parallel va 5 soniyalik chegara bilan: avval ketma-ket ketib, bo'lim 16 soniyagacha ochilmasdi.
          const token = bot.token;
          const webhookP = tgApiQuick<{ url: string; pending_update_count?: number; last_error_message?: string; allowed_updates?: string[] }>(token, 'getWebhookInfo', {})
            .then((info) => ({ checked: true, configured: !!info.url, pendingUpdates: Number(info.pending_update_count ?? 0), lastError: info.last_error_message ?? null, allowedUpdates: info.allowed_updates ?? [] }))
            .catch((e) => ({ checked: false, configured: false, pendingUpdates: 0, lastError: (e as Error).message.slice(0, 300), allowedUpdates: [] as string[] }));
          const rightsP = (async () => {
            try {
              const botId = botIdFromToken(token) ?? (await tgApiQuick<{ id: number }>(token, 'getMe', {})).id;
              await Promise.all(groups.map(async (g) => {
                const [groupMember, channelMember] = await Promise.all([
                  tgApiQuick<any>(token, 'getChatMember', { chat_id: g.chatRef, user_id: botId }).catch(() => null),
                  g.channelRef ? tgApiQuick<any>(token, 'getChatMember', { chat_id: g.channelRef, user_id: botId }).catch(() => null) : Promise.resolve(null),
                ]);
                g.botGroupAdmin = ['creator', 'administrator'].includes(String(groupMember?.status));
                g.canDeleteMessages = !!groupMember?.can_delete_messages || groupMember?.status === 'creator';
                g.canRestrictMembers = !!groupMember?.can_restrict_members || groupMember?.status === 'creator';
                g.canInviteUsers = !!groupMember?.can_invite_users || groupMember?.status === 'creator';
                g.botChannelAdmin = ['creator', 'administrator'].includes(String(channelMember?.status));
              }));
            } catch { /* Telegram holati vaqtincha olinmasa sozlama paneli baribir ochiladi */ }
          })();
          [webhook] = await Promise.all([webhookP, rightsP]);
        }
        return send(res, 200, { groups, webhook });
      }
      if (req.method === 'PUT') {
        const body = await readJson(req, 16_384);
        const group = updateTelegramGroup(db, (body.group ?? {}) as Record<string, unknown>);
        if (bot) await syncTelegramGroupCommands(bot.token, group.chatRef, group.enabled).catch((e) => console.warn('[telegram-group] buyruq menyusi sozlanmadi:', (e as Error).message));
        audit(db, me.id, 'telegram.group.update', group.chatRef, { enabled: group.enabled, requireSubscription: group.requireSubscription, rewardEnabled: group.rewardEnabled });
        return send(res, 200, { groups: listTelegramGroups(db) });
      }
    }
    // Kanal konkursi: sozlama, ishtirokchilar (halollik belgilari bilan), tasdiqlash/rad/chetlatish, e'lon, yakuniy tekshiruv, g'oliblar
    if (url.pathname === '/api/admin/contest' || url.pathname.startsWith('/api/admin/contest/')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const channelRef = contestChannel();
      const view = () => ({ config: contestConfig(db), channelRef, entries: listEntries(db, channelRef), top: ranking(db, channelRef).map((e) => e.id), recheck: contestRecheck, bot: botUsername });
      if (url.pathname === '/api/admin/contest') {
        if (req.method === 'GET') return send(res, 200, view());
        if (req.method === 'PUT') { const c = updateContestConfig(db, await readJson(req, 8192)); audit(db, me.id, 'contest.config', null, { active: c.active, autoApprove: c.autoApprove, endsAt: c.endsAt, title: c.title, topic: c.topic, winners: c.winners }); return send(res, 200, view()); }
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/contest/new-round') {
        const c = startNewRound(db, await readJson(req, 8192));
        contestRecheck = { running: false, at: null, checked: 0, left: 0 };
        audit(db, me.id, 'contest.new_round', String(c.round), { title: c.title, topic: c.topic, endsAt: c.endsAt, winners: c.winners });
        return send(res, 200, view());
      }
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const api = (m: string, b: Record<string, unknown>) => tgApi(bot.token, m, b);
      const deps = contestDeps(api);
      const pm = url.pathname.match(/^\/api\/admin\/contest\/photo\/(\d+)$/);
      if (pm && req.method === 'GET') {
        const id = Number(pm[1]);
        const e = db.prepare('SELECT file_id FROM contest_entries WHERE id=?').get(id) as { file_id: string } | undefined;
        if (!e) throw new ApiError(404, 'Topilmadi');
        // Kesh: avval har bir rasm har ochilishda Telegram'dan qayta yuklanardi (13 soniyagacha).
        let hit = contestPhotoCache.get(e.file_id);
        if (!hit) {
          const info = await tgApiQuick<{ file_path?: string }>(bot.token, 'getFile', { file_id: e.file_id }, 8000);
          if (!info.file_path) throw new ApiError(404, 'Topilmadi');
          const r = await fetch(`https://api.telegram.org/file/bot${bot.token}/${info.file_path}`, { signal: AbortSignal.timeout(20_000) });
          if (!r.ok) throw new ApiError(404, 'Topilmadi');
          const ext = info.file_path.split('.').pop()?.toLowerCase() ?? '';
          hit = { type: ({ png: 'image/png', webp: 'image/webp' } as Record<string, string>)[ext] ?? 'image/jpeg', body: Buffer.from(await r.arrayBuffer()) };
          contestPhotoCache.set(e.file_id, hit);
          let total = 0;
          for (const [k, v] of [...contestPhotoCache.entries()].reverse()) { total += v.body.length; if (total > 40 * 1024 * 1024) contestPhotoCache.delete(k); }
        } else { contestPhotoCache.delete(e.file_id); contestPhotoCache.set(e.file_id, hit); }
        res.writeHead(200, { 'content-type': hit.type, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
        return void res.end(hit.body);
      }
      const em = url.pathname.match(/^\/api\/admin\/contest\/entries\/(\d+)\/(approve|reject|disqualify|restore)$/);
      if (em && req.method === 'POST') {
        const id = Number(em[1]), act = em[2]!;
        const body = await readJson(req, 2048);
        if (act === 'approve') await approveEntry(db, deps, id);
        else if (act === 'reject') await rejectEntry(db, deps, id, String(body.reason ?? ''));
        else await setDisqualified(db, deps, id, act === 'disqualify', String(body.reason ?? ''));
        audit(db, me.id, `contest.entry.${act}`, String(id), {});
        return send(res, 200, view());
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/contest/announce') {
        const body = await readJson(req, 12_000_000);
        let image: { bytes: Uint8Array; type: string } | null = null;
        if (typeof body.imageBase64 === 'string' && body.imageBase64) {
          const type = String(body.mime ?? 'image/jpeg');
          if (!/^image\/(jpeg|png|webp)$/.test(type)) throw new ApiError(400, 'Faqat JPG, PNG yoki WEBP rasm');
          const bytes = Buffer.from(body.imageBase64.replace(/^data:[^,]*,/, ''), 'base64');
          if (bytes.length < 100 || bytes.length > 9_000_000) throw new ApiError(400, 'Rasm hajmi 9 MB dan oshmasin');
          image = { bytes, type };
        }
        let toTgId: number | null = null;
        if (body.toMe === true) {
          toTgId = Number((db.prepare('SELECT tg_id FROM players WHERE id=?').get(me.id) as { tg_id: number | null } | undefined)?.tg_id ?? 0) || null;
          if (!toTgId) throw new ApiError(400, 'Hisobingiz Telegram bilan bog‘lanmagan, oldindan ko‘rish uchun Telegram orqali kiring');
        }
        console.log('[contest] e’lon: %s, rasm %s', toTgId ? 'adminga' : 'kanalga', image ? `${Math.round(image.bytes.length / 1024)} KB` : 'yo‘q');
        const r = await postAnnouncement(db, deps, (m, f, file) => uploadOrLink(bot.token, bot.publicUrl ?? undefined, m, f, file), { image, toTgId });
        console.log('[contest] e’lon yuborildi: %s, xabar %d', r.target, r.messageId);
        audit(db, me.id, 'contest.announce', r.target, { messageId: r.messageId });
        return send(res, 200, { ...r, ...view() });
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/contest/recheck') {
        if (!contestRecheck.running) {
          contestRecheck = { running: true, at: Date.now(), checked: 0, left: 0 };
          void recheckTopLikers(db, api, channelRef).then((r) => { contestRecheck = { running: false, at: Date.now(), ...r }; }).catch(() => { contestRecheck = { ...contestRecheck, running: false }; });
          audit(db, me.id, 'contest.recheck', null, {});
        }
        return send(res, 200, view());
      }
      if (req.method === 'POST' && url.pathname === '/api/admin/contest/winners') {
        const r = await postWinners(db, deps);
        audit(db, me.id, 'contest.winners', String(r.messageId), {});
        return send(res, 200, { ...r, ...view() });
      }
      throw new ApiError(404, 'Topilmadi');
    }
    // Guruh so'rovnomalari: ro'yxat/yaratish, tahrirlash/o'chirish, yuborish, yopish, nusxa, ovoz berganlar (anonim bo'lmasa)
    if (url.pathname === '/api/admin/telegram-polls' || url.pathname.startsWith('/api/admin/telegram-polls/')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const pollGroup = listTelegramGroups(db)[0];
      const chatRef = pollGroup?.chatRef;
      if (!chatRef) throw new ApiError(404, 'Guruh sozlanmagan');
      const tgCall = (m: string, b: Record<string, unknown>) => { if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan'); return tgApi(bot.token, m, b); };
      if (url.pathname === '/api/admin/telegram-polls') {
        if (req.method === 'GET') return send(res, 200, { polls: listPolls(db, chatRef) });
        if (req.method === 'POST') { const p = createPoll(db, chatRef, await readJson(req, 8192)); audit(db, me.id, 'telegram.poll.create', p.id, { question: p.question }); return send(res, 200, { poll: p, polls: listPolls(db, chatRef) }); }
      }
      const pm = url.pathname.match(/^\/api\/admin\/telegram-polls\/([a-f0-9]{16})(?:\/(post|close|duplicate|voters))?$/);
      if (pm) {
        const [, id, act] = pm;
        if (!act && req.method === 'PUT') { const p = updatePoll(db, id!, await readJson(req, 8192)); audit(db, me.id, 'telegram.poll.update', id!, {}); return send(res, 200, { poll: p, polls: listPolls(db, chatRef) }); }
        if (!act && req.method === 'DELETE') { deletePoll(db, id!); audit(db, me.id, 'telegram.poll.delete', id!, {}); return send(res, 200, { polls: listPolls(db, chatRef) }); }
        if (act === 'voters' && req.method === 'GET') return send(res, 200, { voters: pollVoters(db, id!) });
        if (act && req.method === 'POST') {
          const p = act === 'post' ? await postPoll(db, tgCall, id!, Date.now(), pollGroup?.channelRef) : act === 'close' ? await closePoll(db, tgCall, id!) : duplicatePoll(db, id!);
          audit(db, me.id, `telegram.poll.${act}`, id!, {});
          return send(res, 200, { poll: p, polls: listPolls(db, chatRef) });
        }
      }
      throw new ApiError(404, 'Topilmadi');
    }
    // Kunlik chorlov xabari: GET — sozlama, bugungi namuna va botning kanaldagi huquqi; PUT — yoqish/o'chirish, soat, qayerga
    if (url.pathname === '/api/admin/telegram-groups/daily' && (req.method === 'GET' || req.method === 'PUT')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const chatRef = listTelegramGroups(db)[0]?.chatRef;
      if (!chatRef) throw new ApiError(404, 'Guruh sozlanmagan');
      if (req.method === 'PUT') {
        const s = updateDailySettings(db, chatRef, await readJson(req, 1024));
        audit(db, me.id, 'telegram.group.daily', chatRef, s);
      }
      const rights = await dailyRights().then((r) => r.find((x) => x.chatRef === chatRef) ?? null).catch(() => null);
      return send(res, 200, { settings: dailySettings(db, chatRef), preview: dailyPreview(db, chatRef, botUsername, Date.now(), dailyDeps().rewardLine(chatRef)), stats: dailyStats(db, chatRef), rights });
    }
    // Instagram: GET — ulanish, navbatdagi post va stories namunasi, tahlil; PUT — yoqish va soatlar; POST sync — hozir tekshirish; POST post / story — hozir bitta
    if (url.pathname.startsWith('/api/admin/instagram')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const cfg = igConfigFromEnv();
      const act = url.pathname.slice('/api/admin/instagram'.length);
      if (act === '/sync' && req.method === 'POST') {
        if (!cfg) throw new ApiError(400, 'INSTAGRAM_ACCESS_TOKEN sozlanmagan');
        try { await syncInsights(db, { cfg }); await syncStories(db, { cfg }).catch((e) => console.warn('[instagram] admin story sync failed: %s', (e as Error).message.slice(0, 300))); } catch (e) {
          console.warn('[instagram] admin sync failed (%s): %s', tokenInfo(cfg.token), (e as Error).message.slice(0, 300));
          throw new ApiError(400, `Instagram: ${(e as Error).message.slice(0, 300)}`);
        }
      } else if (act === '/post' && req.method === 'POST') {
        if (!cfg) throw new ApiError(400, 'INSTAGRAM_ACCESS_TOKEN sozlanmagan');
        const r = await igPostNow(db, { cfg });
        audit(db, me.id, 'instagram.post', r.mediaId ?? null, { ok: r.posted, error: r.error ?? null });
        if (!r.posted) throw new ApiError(400, `Instagram: ${(r.error ?? '').slice(0, 300)}`);
      } else if (act === '/story' && req.method === 'POST') {
        if (!cfg) throw new ApiError(400, 'INSTAGRAM_ACCESS_TOKEN sozlanmagan');
        const r = await igStoryNow(db, { cfg });
        audit(db, me.id, 'instagram.story', r.mediaId ?? null, { ok: r.posted, error: r.error ?? null });
        if (!r.posted) throw new ApiError(400, `Instagram: ${(r.error ?? '').slice(0, 300)}`);
      } else if (act === '' && req.method === 'PUT') {
        const s = updateIgSettings(db, await readJson(req, 512));
        audit(db, me.id, 'instagram.settings', null, s);
      } else if (!(act === '' && req.method === 'GET')) throw new ApiError(404, 'Topilmadi');
      return send(res, 200, { ...igAdminView(db, cfg), videoSeries: videoSeriesView(db), bioLink: botUsername ? `https://t.me/${botUsername}?start=src-instagram-bio` : null });
    }
    // Taklif g'oliblari: GET — ko'rib chiqish (guruhga hech narsa yozilmaydi), POST — hozir e'lon qilish
    if (url.pathname === '/api/admin/telegram-groups/winners' && (req.method === 'GET' || req.method === 'POST')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const chatRef = listTelegramGroups(db)[0]?.chatRef;
      if (!chatRef) throw new ApiError(404, 'Guruh sozlanmagan');
      if (req.method === 'GET') return send(res, 200, buildWinnersPost(db, chatRef));
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const r = await publishWinners(db, (m, b) => tgApi(bot.token, m, b), chatRef, `manual:${Date.now()}`);
      audit(db, me.id, 'telegram.group.winners', chatRef, r);
      return send(res, 200, r);
    }
    // Guruhda quiz savolini boshlash (buyruqsiz, admin paneldagi tugma)
    if (req.method === 'POST' && url.pathname === '/api/admin/telegram-groups/quiz') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const r = await startGroupQuiz(db, (m, b) => tgApi(bot.token, m, b));
      audit(db, me.id, 'telegram.group.quiz', r.id, { number: r.number });
      return send(res, 200, r);
    }
    // Guruhda «Tez tarjima» o'yinini boshlash (admin paneldagi tugma)
    if (req.method === 'POST' && url.pathname === '/api/admin/telegram-groups/race') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const r = await startGroupRace(db, (m, b) => tgApi(bot.token, m, b));
      audit(db, me.id, 'telegram.group.race', r.id, { words: r.words });
      return send(res, 200, r);
    }
    // Guruhga «Do'stni taklif qilish» tugmali e'lon (buyruq yozmasdan ishlatish uchun), xohlansa tepaga qadaladi
    if (req.method === 'POST' && url.pathname === '/api/admin/telegram-groups/menu') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const chatRef = listTelegramGroups(db)[0]?.chatRef;
      if (!chatRef) throw new ApiError(404, 'Guruh sozlanmagan');
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const body = await readJson(req, 1024);
      const r = await postGroupMenu(db, (m, b) => tgApi(bot.token, m, b), chatRef, body.pin === true);
      audit(db, me.id, 'telegram.group.menu', chatRef, r);
      return send(res, 200, r);
    }
    // Kanalga o'yinlar postining avtomatik vaqti: GET — sozlama va oxirgi post, PUT — yoqish/o'chirish va soat
    if (url.pathname === '/api/admin/telegram-groups/channel-games/auto' && (req.method === 'GET' || req.method === 'PUT')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'PUT') { const s = updateChannelGamesSettings(db, await readJson(req, 256)); audit(db, me.id, 'telegram.channel.games_auto', null, s); }
      return send(res, 200, { settings: channelGamesSettings(db), last: lastChannelGamesPost(db) });
    }
    // Kanalga o'yinlar posti: o'yin postning o'zida boradi, faqat kanal obunachilari o'ynaydi
    if (req.method === 'POST' && url.pathname === '/api/admin/telegram-groups/channel-games') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (!bot) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const r = await postChannelGames(db, (m, b) => tgApi(bot.token, m, b));
      audit(db, me.id, 'telegram.channel.games', r.channelRef, { messageId: r.messageId });
      return send(res, 200, r);
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/telegram-groups/webhook') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (!bot || !bot.publicUrl) throw new ApiError(503, 'Telegram bot yoki PUBLIC_URL sozlanmagan');
      await tgApi(bot.token, 'setWebhook', {
        url: `${bot.publicUrl}/api/telegram/webhook`,
        secret_token: webhookSecret(bot.token),
        allowed_updates: ['message', 'edited_message', 'callback_query', 'chat_member', 'my_chat_member', 'poll', 'poll_answer'],
        drop_pending_updates: false,
      });
      const info = await tgApi<{ url: string; pending_update_count?: number; last_error_message?: string; allowed_updates?: string[] }>(bot.token, 'getWebhookInfo', {});
      audit(db, me.id, 'telegram.webhook.refresh', 'sellzenbot', { configured: !!info.url, pendingUpdates: Number(info.pending_update_count ?? 0) });
      return send(res, 200, { webhook: { checked: true, configured: !!info.url, pendingUpdates: Number(info.pending_update_count ?? 0), lastError: info.last_error_message ?? null, allowedUpdates: info.allowed_updates ?? [] } });
    }
    // ---- Jalb qilish manbasi (UTM): mijoz birinchi va oxirgi teginishni yuboradi (hisob ochilgach / kirgach) ----
    if (req.method === 'POST' && url.pathname === '/api/acq') {
      const me = byToken(db, String(req.headers['x-token'] ?? ''));
      const b = await readJson(req, 2048);
      // Mijoz ma'lumoti: tozalanadi; birinchi teginish faqat yangi yozuvda qabul qilinadi (mavjudini o'zgartirib bo'lmaydi), takror — yozilmaydi
      const last = sanitizeTouch(b.last), f = sanitizeTouch(b.first);
      const first = f ? { ...f, ts: (b.first as { ts?: unknown } | null)?.ts } : undefined;
      if (last) recordTouch(db, { playerId: me.id }, last, Date.now(), first);
      return send(res, 200, { ok: !!last });
    }
    if (req.method === 'POST' && url.pathname === '/api/join') {
      // Telegram ulangach yangi hisob faqat Telegram orqali ochiladi (OD-05); mavjud hisoblar ishlashda davom etadi
      if (bot) throw new ApiError(410, 'Hisob endi Telegram orqali ochiladi');
      const b = await readJson(req);
      const jr = join(db, String(b.nickname ?? ''));
      attachAttribution(db, byToken(db, jr.token).id, { ref: b.ref, ref0: b.ref0, cid: b.cid }, clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')));
      return send(res, 200, jr);
    }
    // ---- Darslar kontenti: o'quvchilar uchun e'lon qilingan versiya ----
    if (req.method === 'GET' && url.pathname === '/api/content') {
      const v = contentVersion(db);
      if (url.searchParams.get('v') === String(v)) return send(res, 200, { version: v, units: null }); // o'zgarmagan
      return send(res, 200, { version: v, units: publishedUnits(db) });
    }
    // ---- Tarjimalar (ochiq): /api/i18n — tayyor tillar (qamrov ≥ 98%), /api/i18n/ru — lug'at ----
    if (req.method === 'GET' && url.pathname === '/api/i18n') {
      if (!langsCache || Date.now() - langsCache.at > 300_000) {
        const cov = coverage(db);
        langsCache = { at: Date.now(), langs: ['uz', ...Object.entries(cov).filter(([, c]) => langReady(c)).map(([l]) => l)] };
      }
      return send(res, 200, { langs: langsCache.langs });
    }
    const i18nM = url.pathname.match(/^\/api\/i18n\/([a-z]{2})$/);
    if (req.method === 'GET' && i18nM) {
      if (!isTarget(i18nM[1])) return send(res, 404, { error: 'Topilmadi' });
      const d = dictFor(db, i18nM[1]);
      if (url.searchParams.get('v') === d.v) { res.writeHead(304); return void res.end(); }
      return send(res, 200, d);
    }
    // Til kursi lug'ati (faqat kurs sahifasida yuklanadi): /api/i18n/ru/course/de
    const i18nC = url.pathname.match(/^\/api\/i18n\/([a-z]{2})\/course\/([a-z]{2})$/);
    if (req.method === 'GET' && i18nC) {
      if (!isTarget(i18nC[1])) return send(res, 404, { error: 'Topilmadi' });
      const d = courseDictFor(db, i18nC[1], i18nC[2]!);
      if (!d) return send(res, 404, { error: 'Topilmadi' });
      if (url.searchParams.get('v') === d.v) { res.writeHead(304); return void res.end(); }
      return send(res, 200, d);
    }
    // ---- Til kurslarini ochish: do'stlar (har til alohida) yoki to'lov; «Tillar»/All Access — hammasi ochiq ----
    if (req.method === 'GET' && url.pathname === '/api/lang/status') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      return send(res, 200, { ...unlockStatus(db, p.id), full: hasLangAccess(db, p.id), code: refCodeOf(db, p.id), bot: botUsername });
    }
    if (req.method === 'POST' && url.pathname === '/api/lang/unlock') {
      const b = (await readJson(req)) as { lang?: unknown; level?: unknown };
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      return send(res, 200, { ...unlockWithFriends(db, p.id, b.lang, b.level), full: hasLangAccess(db, p.id) });
    }
    // ---- Referal: taklif kodi va statistika ----
    if (req.method === 'GET' && url.pathname === '/api/referral') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      const campaign = telegramReferralCampaign(db, p.id);
      let groupInviteUrl: string | null = null, inGroup: boolean | null = null, groupUrl: string | null = null;
      const tgId = Number((db.prepare('SELECT tg_id FROM players WHERE id=?').get(p.id) as { tg_id: number | null }).tg_id ?? 0);
      if (campaign && bot && tgId) {
        try { groupInviteUrl = await createGroupInvite(db, (m, body) => tgApi(bot.token, m, body), tgId); } catch { /* guruh bot huquqlari berilmaguncha oddiy Sellzen havolasi ishlayveradi */ }
        // Taklif eslatmalari faqat guruh ichida chiqadi: guruhda bo'lmasa, sahifada qo'shilish kerakligi aytiladi
        if (groupInviteUrl) { const gm = await groupMembership(db, (m, body) => tgApi(bot.token, m, body), tgId); inGroup = gm.member; groupUrl = gm.url; }
      }
      return send(res, 200, { ...refStats(db, p.id), campaign, groupInviteUrl, inGroup, groupUrl, bot: botUsername });
    }
    // Qisqa havola: sellzen.uz/ilova → «Ilovani o'rnatish» sahifasi (bot, kanal, reklama). Faqat `src` belgisi saqlanadi (qaysi joydan kelgani).
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/ilova\/?$/.test(url.pathname)) {
      const src = (url.searchParams.get('src') ?? '').replace(/[^\w-]/g, '').slice(0, 20);
      res.writeHead(302, { location: `/${src ? `?src=${src}` : ''}#/ilova`, 'cache-control': 'no-store' }); return void res.end();
    }
    // ---- Hamkor kabineti (rol: creator; admin — barcha hamkorlar) ----
    // Qisqa tracking link: /r/<kod> — click yoziladi, yengil bridge sahifa ko'rsatiladi (web yoki Telegram). Noma'lum/yopiq kod — oddiy bosh sahifaga (404 emas).
    {
      const rm = req.method === 'GET' || req.method === 'HEAD' ? url.pathname.match(/^\/r\/([a-z2-9]{6,10})\/?$/) : null;
      if (rm) {
        const ua = String(req.headers['user-agent'] ?? '');
        const c = rlimited(ip) ? null : recordClick(db, rm[1]!, { ip, ua, method: req.method }, Date.now());
        if (!c) { res.writeHead(302, { location: '/', 'cache-control': 'no-store' }); return void res.end(); }
        const bl = pickBridgeLang(c.link.lang, String(req.headers['accept-language'] ?? ''));
        const html = bridgeHtml({ lang: bl, code: rm[1]!, clickId: c.clickId, bot: botUsername, tr: (x) => trServer(db, bl, x) });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
        return void res.end(req.method === 'HEAD' ? undefined : html);
      }
    }
    // Bridge sahifasi JS bajarilgach: haqiqiy ko'rish (landing_view) — botlar JS bajarmaydi
    if (req.method === 'POST' && url.pathname === '/api/creator/ping') {
      const b = await readJson(req, 256);
      if (isClickId(b.cid)) recordClickEvent(db, b.cid, 'landing_view');
      res.writeHead(204); return void res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/creator') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['creator']);
      if (me.role === 'creator') noteCreatorDevice(db, me.id, clientFingerprint(db, ip, String(req.headers['user-agent'] ?? ''))); // o'z-o'zini taklif qilishni aniqlash uchun qurilma izi
      return send(res, 200, { me: creatorStats(db, me.id), all: me.role === 'admin' ? creatorsOverview(db) : null, bot: botUsername });
    }
    // ---- Guruhlar (B2B): o'qituvchi — yaratish va hisobot; o'quvchi — kod bilan qo'shilish ----
    if (url.pathname === '/api/groups' || url.pathname.startsWith('/api/groups/')) {
      const tk = String(req.headers['x-token'] ?? '');
      const gp = url.pathname.split('/').slice(3); // ['', 'join'] | [id] | [id, 'members', pid]
      if (req.method === 'POST' && gp[0] === 'join') { const b = await readJson(req); return send(res, 200, joinGroup(db, byToken(db, tk).id, String(b.code ?? ''))); }
      if (req.method === 'GET' && gp[0] === 'mine') return send(res, 200, { groups: joinedGroups(db, byToken(db, tk).id) });
      if (req.method === 'POST' && gp[0] === 'leave') { const b = await readJson(req); leaveGroup(db, byToken(db, tk).id, Number(b.id)); return send(res, 200, { ok: true }); }
      const me = requireRole(db, tk, ['teacher']);
      const admin = me.role === 'admin';
      if (req.method === 'GET' && gp.length === 0) return send(res, 200, { groups: myGroups(db, me.id) });
      if (req.method === 'POST' && gp.length === 0) { const b = await readJson(req); return send(res, 200, createGroup(db, me.id, String(b.name ?? ''))); }
      const gid = Number(gp[0]);
      if (!Number.isInteger(gid)) throw new ApiError(404, 'Topilmadi');
      if (req.method === 'GET' && gp.length === 1) return send(res, 200, groupReport(db, gid, me.id, admin));
      if (req.method === 'DELETE' && gp.length === 1) { archiveGroup(db, gid, me.id, admin); return send(res, 200, { ok: true }); }
      if (req.method === 'DELETE' && gp[1] === 'members') { removeMember(db, gid, me.id, admin, Number(gp[2])); return send(res, 200, { ok: true }); }
      throw new ApiError(404, 'Topilmadi');
    }
    // ---- Band o'lchovi: mock va rasmiy IELTS natijalari (o'sishni isbotlash uchun) ----
    if (url.pathname === '/api/bands' || url.pathname.startsWith('/api/bands/')) {
      const me = byToken(db, String(req.headers['x-token'] ?? ''));
      const id = Number(url.pathname.split('/')[3]);
      if (req.method === 'POST' && url.pathname === '/api/bands') { addBand(db, me.id, await readJson(req)); }
      else if (req.method === 'DELETE' && Number.isInteger(id)) deleteBand(db, me.id, id);
      else if (req.method !== 'GET') throw new ApiError(404, 'Topilmadi');
      const records = listBands(db, me.id);
      return send(res, 200, { records, summary: bandSummary(records) });
    }
    // ---- Hozir onlayn va foydalanuvchi tarixi (admin) ----
    if (req.method === 'GET' && url.pathname === '/api/admin/online') { requireRole(db, String(req.headers['x-token'] ?? ''), []); res.setHeader('cache-control', 'no-store'); return send(res, 200, presenceSnapshot()); }
    { const tm = url.pathname.match(/^\/api\/admin\/users\/(\d{1,12})\/timeline$/); if (req.method === 'GET' && tm) { requireRole(db, String(req.headers['x-token'] ?? ''), []); return send(res, 200, userTimeline(db, Number(tm[1]))); } }
    // ---- Faollik, AI xarajat va moliya (admin) ----
    if (req.method === 'GET' && url.pathname === '/api/admin/activity') { requireRole(db, String(req.headers['x-token'] ?? ''), []); return send(res, 200, activityReport(db, Number(url.searchParams.get('days')))); }
    if (req.method === 'GET' && url.pathname === '/api/admin/costs') { requireRole(db, String(req.headers['x-token'] ?? ''), []); const p = url.searchParams; return send(res, 200, costReport(db, { days: Number(p.get('days')), feature: p.get('feature') ?? '', plan: (p.get('plan') as 'all' | 'free' | 'paid') ?? 'all', q: p.get('q') ?? '' })); }
    if (req.method === 'GET' && url.pathname === '/api/admin/finance') { requireRole(db, String(req.headers['x-token'] ?? ''), []); const p = url.searchParams; return send(res, 200, financeReport(db, { days: Number(p.get('days')), usdRate: Number(p.get('rate')), fixedMonthlyUzs: Number(p.get('fixed')) })); }
    if (req.method === 'GET' && url.pathname === '/api/admin/flow') { requireRole(db, String(req.headers['x-token'] ?? ''), []); return send(res, 200, flowReport(db, { days: Number(url.searchParams.get('days')) || 30 })); }
    // ---- Admin analitikasi ----
    if (req.method === 'GET' && url.pathname === '/api/admin/analytics') {
      requireRole(db, String(req.headers['x-token'] ?? ''), []); // faqat admin
      const span = Math.min(90, Math.max(7, Number(url.searchParams.get('days')) || 30)), nowA = Date.now(), fromA = tzDayStart(nowA) - (span - 1) * 86_400_000;
      return send(res, 200, { ...analytics(db, nowA, span), cohort2: cohortReport(db, fromA, nowA + 1, nowA), definitions: DEFINITIONS, bands: bandStats(db), walls: wallStats(db), backup: backupStatus(), sources: sourceFunnel(db, fromA, nowA + 1, 'first'), sourcesLast: sourceFunnel(db, fromA, nowA + 1, 'last') });
    }
    // ---- Limitlar va narxlar (faqat admin) ----
    if (url.pathname === '/api/admin/settings') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'GET') return send(res, 200, { items: listSettings(db) });
      if (req.method === 'PUT') { const b = await readJson(req, 8192); return send(res, 200, { items: updateSettings(db, (b.values ?? {}) as Record<string, unknown>, me.id) }); }
    }
    // ---- Davra hamkorligi: kodlar partiyasi (mashina-mashina, API kalit) va admin ko'rinishi ----
    if (req.method === 'POST' && url.pathname === '/api/partner/davra/codes') {
      partnerFails.check(ip);
      try { checkPartnerKey(req.headers['x-partner-key']); } catch (e) { if (e instanceof ApiError && e.status === 401) partnerFails.fail(ip); throw e; }
      const b = await readJson(req, 4096); const r = issueBatch(db, b);
      if (!r.replay) audit(db, null, 'partner.davra.batch', r.batchId, { prize: r.prize, count: r.codes.length, days: r.days });
      return send(res, 200, r);
    }
    if (req.method === 'GET' && url.pathname === '/api/partner/davra/reconcile') {
      partnerFails.check(ip);
      try { checkPartnerKey(req.headers['x-partner-key']); } catch (e) { if (e instanceof ApiError && e.status === 401) partnerFails.fail(ip); throw e; }
      return send(res, 200, partnerReconcile(db));
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/partner/davra') { requireRole(db, String(req.headers['x-token'] ?? ''), []); return send(res, 200, partnerStats(db)); }
    // ---- O'z karta-to'lov moduli: sozlama, kartalar, holat (faqat admin) ----
    if (req.method === 'POST' && url.pathname === '/api/promo/redeem') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      promoFails.check(ip);
      try { const r = redeemCode(db, p.id, (await readJson(req, 512)).code); return send(res, 200, r); } catch (e) { if (e instanceof ApiError && e.status === 404) promoFails.fail(ip); throw e; }
    }
    // Amaldagi promo-chegirma (narx ko'rsatish uchun; to'lov summasini baribir server hisoblaydi)
    if (req.method === 'GET' && url.pathname === '/api/promo/discount') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      return send(res, 200, { discount: activeDiscount(db, p.id), now: Date.now() });
    }
    if (url.pathname === '/api/admin/promo-codes' && (req.method === 'GET' || req.method === 'POST')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'POST') { const c = createCode(db, await readJson(req, 1024)); audit(db, me.id, 'promo.create', null, { code: c.code, days: c.days, percent: c.percent, maxUses: c.maxUses }); return send(res, 200, { codes: listCodes(db), created: c.code }); }
      return send(res, 200, { codes: listCodes(db) });
    }
    const pcm = url.pathname.match(/^\/api\/admin\/promo-codes\/([A-Za-z0-9]{4,20})\/active$/);
    if (pcm && req.method === 'POST') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const on = (await readJson(req, 64)).active === true; setCodeActive(db, pcm[1]!, on); audit(db, me.id, 'promo.active', null, { code: pcm[1], on });
      return send(res, 200, { codes: listCodes(db) });
    }
    if (url.pathname === '/api/admin/broadcast' && (req.method === 'GET' || req.method === 'POST')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'GET') return send(res, 200, { recent: recentBroadcasts(db), enabled: !!bot?.publicUrl, counts: { all: audienceOf(db, 'all', Date.now()).length, free: audienceOf(db, 'free', Date.now()).length, inactive: audienceOf(db, 'inactive', Date.now()).length } });
      if (!bot?.publicUrl) throw new ApiError(503, 'Telegram bot sozlanmagan');
      const b = await readJson(req, 2048); const input = parseBroadcast(b); const count = audienceOf(db, input.audience, Date.now()).length;
      if (b.confirm !== true) return send(res, 200, { count });
      assertCanSend(db, Date.now());
      audit(db, me.id, 'broadcast', null, { audience: input.audience, route: input.route, count });
      void runBroadcast(db, input, me.id, (m) => tgApi(bot.token, 'sendMessage', m).then(() => undefined), (route) => appUrl(bot.publicUrl!, route), (lang, t) => trServer(db, lang ?? undefined, t)).then((r) => console.log('broadcast done: %j', r)).catch((e) => console.warn('broadcast failed', (e as Error).message));
      return send(res, 200, { started: true, count });
    }
    const apr = url.pathname.match(/^\/api\/admin\/payments\/([a-f0-9]{8,40})\/approve$/);
    if (apr && req.method === 'POST') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const body = await readJson(req, 256).catch(() => ({} as Record<string, unknown>));
      // TezCheck to'lovi: avval TezCheck'ning o'zidan so'raladi. To'langan bo'lsa obuna shu yo'l bilan yoqiladi;
      // to'lanmagan bo'lsa admin ikkinchi marta tasdiqlamaguncha (force) obuna berilmaydi.
      const pRow = getPayment(db, apr[1]!);
      if (pRow && methodOf(pRow) === 'tez' && tzApi && pRow.status !== 'success') {
        const st = await settleFromProvider(db, tzApi, pRow).catch(() => null);
        if (st === 'paid') {
          audit(db, me.id, 'pay.approve', apr[1]!, { result: 'provider-paid' });
          return send(res, 200, { result: 'delivered', provider: 'paid' });
        }
        if (body.force !== true) return send(res, 409, { error: st ? `TezCheck bu to‘lovni to‘lanmagan deb ko‘rsatyapti (holat: ${st}).` : 'TezCheck’dan holatni olib bo‘lmadi.', code: 'provider_unpaid', provider: st });
      }
      const r = approveManually(db, apr[1]!);
      if (r === 'missing') throw new ApiError(404, 'To‘lov topilmadi');
      if (r === 'not-allowed') throw new ApiError(409, 'Bu holatdagi to‘lovni tasdiqlab bo‘lmaydi');
      audit(db, me.id, 'pay.approve', apr[1]!, { result: r, ...(body.force === true ? { force: true } : {}) });
      if (r === 'delivered' && bot) { // o'quvchi chek yuborgan bo'lsa, natijani kutib o'tirmasin: botdan xabar
        const u = db.prepare('SELECT pl.tg_id AS tg, pl.lang AS lang FROM payments p JOIN players pl ON pl.id = p.player_id WHERE p.id = ?').get(apr[1]!) as { tg: number | null; lang: string | null } | undefined;
        if (u?.tg) void tgApi(bot.token, 'sendMessage', { chat_id: u.tg, text: trServer(db, u.lang ?? undefined, '✅ To‘lovingiz tasdiqlandi. Obunangiz yoqildi.'), ...(bot.publicUrl ? { reply_markup: { inline_keyboard: [[{ text: trServer(db, u.lang ?? undefined, '📚 Darslarni boshlash'), web_app: { url: appUrl(bot.publicUrl, '/') } }]] } } : {}) }).catch(() => undefined);
      }
      return send(res, 200, { result: r });
    }
    if (url.pathname === '/api/admin/pass-promo' && (req.method === 'GET' || req.method === 'PUT')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      if (req.method === 'PUT') { const b = await readJson(req, 512); const w = setPromo(db, b.startsAt, b.endsAt); audit(db, me.id, 'pass.promo', null, w); return send(res, 200, w); }
      return send(res, 200, getPromo(db));
    }
    if (url.pathname === '/api/admin/pay/own' || url.pathname === '/api/admin/pay/own/config' || url.pathname === '/api/admin/pay/cards' || /^\/api\/admin\/pay\/tg\/(start|code|password|logout)$/.test(url.pathname) || /^\/api\/admin\/pay\/cards\/[a-f0-9]{12}$/.test(url.pathname)) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const cid = url.pathname.match(/^\/api\/admin\/pay\/cards\/([a-f0-9]{12})$/)?.[1];
      const tgStep = url.pathname.match(/^\/api\/admin\/pay\/tg\/(start|code|password|logout)$/)?.[1];
      if (tgStep && req.method === 'POST') {
        if (tgStep === 'start') return send(res, 200, await tgLogin.start(me.id, String((await readJson(req, 512)).phone ?? '')));
        if (tgStep === 'code') return send(res, 200, await tgLogin.code(me.id, String((await readJson(req, 512)).code ?? '')));
        if (tgStep === 'password') return send(res, 200, await tgLogin.password(me.id, String((await readJson(req, 512)).password ?? '')));
        const cur = tgSessionNow();
        if (cur?.source === 'env') throw new ApiError(400, 'Sessiya Railway’da (TG_SESSION) — uni Railway’dan o‘chiring');
        if (cur && tgApiReady) { try { await gramTerminate(tgKeys, cur.session); } catch { /* Telegram tomonida tugatib bo'lmadi — baza yozuvi baribir o'chiriladi */ } }
        clearSession(db); auditPay(db, me.id, 'pay.tg.disconnect', null);
        return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi });
      }
      if (url.pathname === '/api/admin/pay/own' && req.method === 'GET') return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi });
      if (url.pathname === '/api/admin/pay/own/config' && req.method === 'PUT') { setCardPayConfig(db, await readJson(req, 2048), me.id); return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi }); }
      if (url.pathname === '/api/admin/pay/cards' && req.method === 'POST') { addCard(db, await readJson(req, 2048), me.id); return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi }); }
      if (cid && req.method === 'PUT') { editCard(db, cid, await readJson(req, 2048), me.id); return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi }); }
      if (cid && req.method === 'DELETE') { removeCard(db, cid, me.id); return send(res, 200, { ...cardPayOverview(db, tgInfo()), offered: cardOffered(), tezcheck: !!tzApi }); }
    }
    // ---- Creator Growth: tracking linklar va voronka (rol: creator; faqat O'Z linklari/statistikasi — admin ham o'zinikini ko'radi) ----
    if (url.pathname === '/api/creator/links' || url.pathname === '/api/creator/overview' || /^\/api\/creator\/links\/[a-z2-9]{6,10}\/active$/.test(url.pathname)) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['creator']);
      if (url.pathname === '/api/creator/links' && req.method === 'POST') { const b = await readJson(req, 1024); return send(res, 200, { link: createLink(db, me.id, b) }); }
      if (url.pathname === '/api/creator/links' && req.method === 'GET') return send(res, 200, { links: linksOf(db, me.id) });
      const am = url.pathname.match(/^\/api\/creator\/links\/([a-z2-9]{6,10})\/active$/);
      if (am && req.method === 'POST') { const b = await readJson(req, 256); return send(res, 200, { link: setLinkActive(db, am[1]!, b.active === true, { id: me.id, admin: false }) }); }
      if (url.pathname === '/api/creator/overview' && req.method === 'GET') {
        const now = Date.now(); const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
        const q = { from: now - days * 86_400_000, to: now + 1, kind: url.searchParams.get('kind') || undefined, lang: url.searchParams.get('lang') || undefined, campaignId: url.searchParams.get('campaign') ? Number(url.searchParams.get('campaign')) : undefined };
        scanClickBursts(db, now);
        const links = linksOf(db, me.id);
        const rows = links.filter((l) => (!q.kind || l.kind === q.kind) && (!q.lang || l.lang === q.lang) && (q.campaignId === undefined || l.campaignId === q.campaignId)).map((l) => {
          const f = creatorFunnel(db, { creatorId: me.id, linkCode: l.code, from: q.from, to: q.to }, now);
          return { ...l, clicks: f.clicks, uniqueClicks: f.uniqueClicks, signups: f.signups, activated: f.activated, paid: f.paid, netRevenue: f.netRevenue };
        });
        return send(res, 200, { days, funnel: creatorFunnel(db, { creatorId: me.id, ...q }, now), links: rows });
      }
      return send(res, 405, { error: 'Method not allowed' });
    }
    // ---- Creator Growth: profil, kampaniya, post, mukofot (creator FAQAT o'zinikini ko'radi) ----
    if (url.pathname.startsWith('/api/creator/') && !/^\/api\/creator\/(links|overview|ping)/.test(url.pathname)) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['creator']);
      const sub = url.pathname.slice('/api/creator/'.length);
      if (sub === 'profile') { if (req.method === 'POST') { const b = await readJson(req, 2048); return send(res, 200, { profile: selfSetProfile(db, me.id, b) }); } return send(res, 200, { profile: creatorProfileOf(db, me.id) }); }
      if (sub === 'campaigns' && req.method === 'GET') return send(res, 200, { campaigns: listCampaigns(db, false) });
      if (sub === 'posts' && req.method === 'GET') return send(res, 200, { posts: postsOf(db, me.id) });
      if (sub === 'posts' && req.method === 'POST') { const b = await readJson(req, 4096); return send(res, 200, { post: savePost(db, me.id, b) }); }
      if (sub === 'elchi' && req.method === 'GET') return send(res, 200, elchiInfo(db, me.id));
      if (sub === 'rewards' && req.method === 'GET') return send(res, 200, { ...creatorEarnings(db, me.id), video: videoPayOf(db, me.id) });
      if (sub === 'ranking' && req.method === 'GET') return send(res, 200, creatorRanking(db));
      return send(res, 404, { error: 'Topilmadi' });
    }
    // ---- Creator CRM (faqat admin; rol bo'yicha) ----
    if (url.pathname.startsWith('/api/creatoradmin/')) {
      const adm = requireRole(db, String(req.headers['x-token'] ?? ''), ['admin']);
      if (adm.role !== 'admin') throw new ApiError(403, 'Bu bo‘lim uchun ruxsat yo‘q');
      const sub = url.pathname.slice('/api/creatoradmin/'.length); const now = Date.now();
      const range = () => { const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30)); return { from: now - days * 86_400_000, to: now + 1, days }; };
      if (sub === 'list' && req.method === 'GET') {
        const r = range(); scanClickBursts(db, now);
        const rows = adminCreators(db, { text: url.searchParams.get('q') || undefined, status: url.searchParams.get('status') || undefined, locale: url.searchParams.get('locale') || undefined, campaignId: url.searchParams.get('campaign') ? Number(url.searchParams.get('campaign')) : undefined, from: r.from, to: r.to }, now);
        return send(res, 200, { days: r.days, creators: rows, kpis: programKpis(db, r.from, r.to, now), attribution: creditMode(), rules: ruleUsage(db), costs: creatorCosts(db), balances: balances(db), campaigns: listCampaigns(db, true, now) });
      }
      if (sub === 'export.csv' && req.method === 'GET') {
        const r = range(); audit(db, adm.id, 'creator.export', 'summary', { days: r.days });
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="sellzen-creators.csv"', 'cache-control': 'no-store' });
        return void res.end(creatorsCsv(adminCreators(db, { from: r.from, to: r.to }, now)));
      }
      if (sub === 'profile' && req.method === 'POST') { const b = await readJson(req, 4096); return send(res, 200, { profile: adminSetProfile(db, adm.id, b.nickname, b) }); }
      if (sub === 'campaigns' && req.method === 'GET') return send(res, 200, { campaigns: listCampaigns(db, true) });
      if (sub === 'campaigns' && req.method === 'POST') { const b = await readJson(req, 8192); return send(res, 200, { campaign: createCampaign(db, adm.id, b) }); }
      const cm = sub.match(/^campaigns\/(\d+)$/);
      if (cm && req.method === 'POST') { const b = await readJson(req, 4096); return send(res, 200, { campaign: updateCampaign(db, adm.id, Number(cm[1]), b) }); }
      if (sub === 'posts' && req.method === 'GET') return send(res, 200, { posts: postsForAdmin(db, url.searchParams.get('status') || undefined) });
      const pm = sub.match(/^posts\/(\d+)\/review$/); if (pm && req.method === 'POST') { const b = await readJson(req, 4096); return send(res, 200, { post: reviewPost(db, adm.id, Number(pm[1]), b) }); }
      if (sub === 'flags' && req.method === 'GET') return send(res, 200, { flags: listFlags(db, url.searchParams.get('resolved') === '1') });
      const fm = sub.match(/^flags\/(\d+)\/resolve$/); if (fm && req.method === 'POST') { resolveFlag(db, adm.id, Number(fm[1])); return send(res, 200, { ok: true }); }
      const lm = sub.match(/^links\/([a-z2-9]{6,10})\/active$/); if (lm && req.method === 'POST') { const b = await readJson(req, 256); return send(res, 200, { link: setLinkActive(db, lm[1]!, b.active === true, { id: adm.id, admin: true }) }); }
      // Mukofot qoidalari (standart o'chiq; yoqish — egasi tasdig'i + byudjet bilan)
      if (sub === 'rules' && req.method === 'GET') return send(res, 200, { rules: ruleUsage(db) });
      if (sub === 'rules' && req.method === 'POST') { const b = await readJson(req, 2048); return send(res, 200, { rule: createRule(db, adm.id, b) }); }
      const rm2 = sub.match(/^rules\/(\d+)(?:\/(enable|disable))?$/);
      if (rm2 && req.method === 'POST') {
        const b = await readJson(req, 2048); const rid = Number(rm2[1]);
        return send(res, 200, { rule: rm2[2] === 'enable' ? enableRule(db, adm.id, rid, b) : rm2[2] === 'disable' ? disableRule(db, adm.id, rid) : updateRule(db, adm.id, rid, b) });
      }
      if (sub === 'costs' && req.method === 'GET') return send(res, 200, { costs: creatorCosts(db), rules: ruleUsage(db), balances: balances(db) });
      if (sub === 'manual' && req.method === 'POST') { const b = await readJson(req, 1024); return send(res, 200, { entry: addManualEntry(db, adm.id, b) }); }
      if (sub === 'ledger' && req.method === 'GET') return send(res, 200, { entries: adminLedger(db, url.searchParams.get('status') || undefined), balances: balances(db), rules: listRules(db), attribution: creditMode() });
      const dm = sub.match(/^ledger\/(\d+)\/(decision|paid|history)$/);
      if (dm && req.method === 'GET' && dm[2] === 'history') return send(res, 200, { history: ledgerHistory(db, Number(dm[1])) });
      if (dm && req.method === 'POST') { const b = await readJson(req, 1024); if (dm[2] === 'paid') return send(res, 200, { entry: markPaid(db, adm.id, Number(dm[1]), b.ref) });
        // Qaror va elchi to'lovi bitta tranzaksiyada: to'lov yozilmasa — qaror ham qaytariladi (admin qayta bosa oladi)
        const r = tx(db, () => { const entry = decideEntry(db, adm.id, Number(dm[1]), b.decision, b.note); return { entry, elchi: entry.status === 'approved' ? onVideoApproved(db, Number(dm[1])) : null }; });
        return send(res, 200, r); }
      if (sub === 'refund' && req.method === 'POST') { const b = await readJson(req, 1024); return send(res, 200, recordRefund(db, adm.id, b.paymentId, b.amountMinor, b.note)); }
      if (sub === 'accrue' && req.method === 'POST') return send(res, 200, accrueRewards(db));
      // Video uchun to'lov: shartlar (admin tahrirlaydi), navbat va 15-kun hisob-kitobi
      if (sub === 'video-terms' && req.method === 'GET') return send(res, 200, { terms: videoTerms(db) });
      if (sub === 'video-terms' && req.method === 'POST') { const b = await readJson(req, 4096); return send(res, 200, { terms: setVideoTerms(db, adm.id, b) }); }
      if (sub === 'videos' && req.method === 'GET') return send(res, 200, { terms: videoTerms(db), videos: videoQueue(db) });
      const vm = sub.match(/^videos\/(\d+)\/settle$/); if (vm && req.method === 'POST') { const b = await readJson(req, 1024); return send(res, 200, { entry: settleVideo(db, adm.id, Number(vm[1]), b) }); }
      const vr = sub.match(/^videos\/(\d+)\/return$/); if (vr && req.method === 'POST') { const b = await readJson(req, 2048); returnVideoForEdit(db, adm.id, Number(vr[1]), b.note); return send(res, 200, { ok: true }); }
      return send(res, 404, { error: 'Topilmadi' });
    }
    // ---- Metodist kabineti (rol: methodologist yoki admin) ----
    if (url.pathname.startsWith('/api/studio/')) {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['methodologist']);
      const by = me.nickname;
      const p = url.pathname.slice('/api/studio/'.length).split('/');
      if (req.method === 'GET' && p[0] === 'tree') return send(res, 200, { units: studioTree(db), role: me.role });
      // Tarjimalar: qamrov, ro'yxat, qo'lda tuzatish (metodist), AI tarjima (faqat admin — xarajatli)
      if (p[0] === 'i18n') {
        if (req.method === 'GET' && !p[1]) return send(res, 200, { coverage: coverage(db), course: courseCoverage(db), courseJob, ai: ai.provider !== 'none', rejected: Object.fromEntries(lastRejected) });
        if (req.method === 'POST' && p[1] === 'translate-courses') {
          if (me.role !== 'admin') throw new ApiError(403, 'Faqat admin');
          if (ai.provider === 'none') throw new ApiError(503, 'AI sozlanmagan');
          const started = startCourseJob(db, translateConfig(ai), I18N_TARGETS, (chars) => recordAiCost(db, { playerId: me.id, feature: 'i18n', provider: ai.provider, model: ai.model, units: Math.round(chars / 3), unitKind: 'tokens', costUsd: (chars / 3) * 6e-6, estimated: true }));
          return send(res, 200, { started, job: courseJob });
        }
        const b = req.method === 'GET' ? Object.fromEntries(url.searchParams) : await readJson(req, 20_000);
        const lang = String(b.lang ?? '');
        if (!isTarget(lang)) throw new ApiError(400, 'Til noto‘g‘ri');
        if (req.method === 'GET' && p[1] === 'list') return send(res, 200, { items: listTranslations(db, lang, String(b.q ?? ''), 60, b.missing === '1') });
        if (req.method === 'PUT' && p[1] === 'item') {
          const src = String(b.src ?? ''), text = String(b.text ?? '').trim().slice(0, 4000);
          if (!src || !text) throw new ApiError(400, 'Matn bo‘sh');
          setTranslation(db, lang, src, text, 'human');
          return send(res, 200, { ok: true });
        }
        if (req.method === 'POST' && p[1] === 'translate') {
          if (me.role !== 'admin') throw new ApiError(403, 'Faqat admin');
          if (ai.provider === 'none') throw new ApiError(503, 'AI sozlanmagan');
          const r = await translateMissing(db, ai, lang, { pool: b.pool === 'course' ? 'course' : 'app', onCost: (chars) => recordAiCost(db, { playerId: me.id, feature: 'i18n', provider: ai.provider, model: ai.model, units: Math.round(chars / 3), unitKind: 'tokens', costUsd: (chars / 3) * 6e-6, estimated: true }) });
          return send(res, 200, r);
        }
      }
      // Fayl yuklash: hujjat → matn → (AI) → qoralama darslar; video → media URL
      if (req.method === 'POST' && p[0] === 'upload') {
        const name = String(url.searchParams.get('name') ?? '').slice(0, 120);
        const buf = await readRaw(req, MAX_VIDEO + 1024);
        if (isVideo(name)) return send(res, 200, { media: { kind: /\.(m4a|mp3)$/i.test(name) ? 'audio' : 'video', url: saveMedia(MEDIA_DIR, name, buf) } });
        return send(res, 200, { text: await extractText(name, buf) });
      }
      if (req.method === 'POST' && p[0] === 'import') {
        const b = await readJson(req, 300_000);
        const unitId = String(b.unitId ?? '');
        const unit = studioTree(db).find((u) => u.id === unitId);
        if (!unit) throw new ApiError(404, 'Bo‘lim topilmadi');
        const text = String(b.text ?? '').trim();
        if (text.length < 20) throw new ApiError(400, 'Matn juda qisqa');
        if (ai.provider === 'none') throw new ApiError(503, 'AI yordamchi ulanmagan: matn ajratib olindi, uni darsga qo‘lda kiriting (Tahrirlash).');
        useGlobalAi(db, COACH_GLOBAL_DAILY()); // umumiy AI chegarasi (xarajat nazorati)
        const media = b.media && typeof b.media === 'object' ? b.media as { kind: 'video' | 'audio'; url: string } : null;
        const drafts = await aiDraftLessons(ai, text, { level: unit.level, unitTitle: unit.data.titleUz, note: typeof b.note === 'string' ? b.note : undefined }, () => '');
        const created = drafts.map((d) => {
          const lesson = media && /^\/media\/[\w.-]+$/.test(media.url) ? { ...d.lesson, media: [{ kind: media.kind === 'audio' ? 'audio' as const : 'video' as const, url: media.url, transcript: text.slice(0, 20_000) }] } : d.lesson;
          const r = createLesson(db, unitId, lesson, by);
          return { id: r.id, title: lesson.titleUz, errors: r.errors };
        });
        return send(res, 200, { created });
      }
      // Testlar (Reading/Listening): matn formatida yoziladi, xatosiz bo'lsa e'lon qilinadi
      if (p[0] === 'tests') {
        if (req.method === 'GET' && !p[1]) return send(res, 200, { tests: listStudioTests(db) });
        const tb = await readJson(req, 80_000);
        if (req.method === 'POST' && !p[1]) return send(res, 200, saveStudioTest(db, null, String(tb.source ?? ''), by));
        if (req.method === 'PUT' && p[1] && !p[2]) return send(res, 200, saveStudioTest(db, p[1], String(tb.source ?? ''), by));
        if (req.method === 'POST' && p[1] && ['publish', 'archive', 'restore'].includes(p[2] ?? '')) { setStudioTestStatus(db, p[1], p[2] as 'publish', by); return send(res, 200, { ok: true }); }
      }
      if (req.method === 'GET' && p[0] === 'history' && p[1]) return send(res, 200, { history: history(db, p[1]) });
      const b = req.method === 'GET' ? {} : await readJson(req, 262_144);
      if (req.method === 'POST' && p[0] === 'unit' && !p[1]) return send(res, 200, createUnit(db, String(b.level ?? ''), (b.data ?? {}) as { titleUz?: string }, by));
      if (req.method === 'PUT' && p[0] === 'unit' && p[1]) { saveUnit(db, p[1], (b.data ?? {}) as { titleUz?: string }, by); return send(res, 200, { ok: true }); }
      if (req.method === 'POST' && p[0] === 'lesson' && !p[1]) return send(res, 200, createLesson(db, String(b.unitId ?? ''), b.data, by));
      if (req.method === 'PUT' && p[0] === 'lesson' && p[1]) return send(res, 200, saveLesson(db, p[1], b.data, by));
      if (req.method === 'POST' && p[1] && ['publish', 'archive', 'restore'].includes(p[2] ?? '')) {
        ({ publish, archive, restore } as const)[p[2] as 'publish' | 'archive' | 'restore'](db, p[1], by);
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p[0] === 'lesson' && p[1] && p[2] === 'voice') {
        const el = elevenLabsFromEnv();
        if (!el) throw new ApiError(503, 'Ovozlashtirish kaliti sozlanmagan');
        // Kabinet uchun alohida kunlik chegara (belgi), umumiy AI xarajatlar jurnaliga yoziladi
        const day = `studio-voice:${tzDay(Date.now())}`;
        const used = (db.prepare('SELECT calls FROM ai_global_usage WHERE day = ?').get(day) as { calls: number } | undefined)?.calls ?? 0;
        const left = Math.max(0, STUDIO_VOICE_DAILY_CHARS - used);
        const voice = String(b.voice ?? 'us') === 'uk' ? 'y1LQSw6x4O5I1qZEI77j' : 'WZlYpi1yf6zJhNWXih74'; // Sarah (UK) / Hope (US) — egasi tanlagan ovozlar
        const r = await voiceLesson(db, p[1], by, async (text) => {
          const audio = await elSynthesize(el, { text, voiceId: voice, modelId: 'eleven_v4_turbo', outputFormat: 'mp3_22050_32' });
          mkdir(MEDIA_DIR, { recursive: true });
          const file = `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.mp3`;
          writeFile(`${MEDIA_DIR}/${file}`, audio);
          return `/media/${file}`;
        }, left);
        if (r.chars) {
          db.prepare('INSERT INTO ai_global_usage (day, calls) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET calls = calls + excluded.calls').run(day, r.chars);
          recordAiCost(db, { playerId: me.id, feature: 'studio_voice', provider: 'elevenlabs', model: 'eleven_v4_turbo', units: r.chars, unitKind: 'chars', costUsd: r.chars * 0.5 * 0.00022, estimated: true });
        }
        return send(res, 200, r);
      }
      if (req.method === 'POST' && p[0] === 'reorder') { reorder(db, (b.ids ?? []) as string[], by); return send(res, 200, { ok: true }); }
      return send(res, 404, { error: 'Topilmadi' });
    }
    // Bepul tarif (B varianti): har kursda kuniga 1 ta yangi dars (birinchi kuni 3 ta); obunachiga cheklov yo'q
    if (req.method === 'GET' && url.pathname === '/api/free') return send(res, 200, freeStatus(db, String(req.headers['x-token'] ?? ''), freeLimitsFromEnv()));
    if (req.method === 'POST' && url.pathname === '/api/free/reset') { const b = await readJson(req); return send(res, 200, resetWithFriends(db, String(req.headers['x-token'] ?? ''), b.course, freeLimitsFromEnv())); }
    if (req.method === 'POST' && url.pathname === '/api/free/unlock') { const b = await readJson(req); return send(res, 200, unlockLesson(db, String(req.headers['x-token'] ?? ''), b.course, b.lessonId, freeLimitsFromEnv())); }
    if (req.method === 'GET' && url.pathname === '/api/mock/tests') { byToken(db, String(req.headers['x-token'] ?? '')); return send(res, 200, publicStudioTests(db)); } // kabinetda e'lon qilingan testlar (javobsiz), faqat hisob bilan
    if (req.method === 'POST' && url.pathname === '/api/mock/grade') {
      const b = await readJson(req, 16_384);
      const tk = String(req.headers['x-token'] ?? '');
      const graded = gradeRequest(db, tk, b, String(b.testId ?? '').startsWith('st-') ? publishedStudioTests(db) : [], Date.now(), MEDIA_DIR);
      try { maybeRewardReferral(db, byToken(db, tk).id); } catch (e) { console.error('[referral]', (e as Error).message); } // taklif qilingan o'quvchi mazmunli mock topshirgan bo'lsa — bir martalik mukofot
      return send(res, 200, graded);
    }
    // ---- Sertifikatlar ----
    if (url.pathname.startsWith('/api/certificates/verify/') && req.method === 'GET') return send(res, 200, publicCertificate(db, decodeURIComponent(url.pathname.slice('/api/certificates/verify/'.length))));
    if (url.pathname === '/api/certificates' && req.method === 'GET') { const p = byToken(db, String(req.headers['x-token'] ?? '')); return send(res, 200, { certificates: myCertificates(db, p.id), profile: certProfile(p.id) }); }
    if (url.pathname === '/api/certificates/claim' && req.method === 'POST') { const p = byToken(db, String(req.headers['x-token'] ?? '')); return send(res, 200, { issued: claimAll(db, p.id, MEDIA_DIR), certificates: myCertificates(db, p.id) }); }
    const fs = url.pathname.match(/^\/api\/exam\/full\/([a-f0-9]{24})$/);
    if (fs && req.method === 'GET') { const p = byToken(db, String(req.headers['x-token'] ?? '')); return send(res, 200, sessionStatus(db, p.id, fs[1]!)); }
    if (url.pathname === '/api/exam/full/start' && req.method === 'POST') {
      const p = byToken(db, String(req.headers['x-token'] ?? '')); const b = await readJson(req, 512);
      return send(res, 200, startFullSession(db, p.id, String(b.listeningId ?? ''), String(b.readingId ?? '')));
    }
    if (url.pathname === '/api/exam/full' && req.method === 'POST') {
      const p = byToken(db, String(req.headers['x-token'] ?? '')); const b = await readJson(req);
      // Faqat server sessiyasi: mijoz yuborgan vaqt/testlar bilan yig'ish (eski yo'l) yopilgan — natijani turli urinishlardan yig'ib bo'lmaydi
      if (typeof b.sessionId !== 'string' || !/^[a-f0-9]{24}$/.test(b.sessionId)) throw new ApiError(410, 'Imtihon yangilandi: to‘liq imtihonni qaytadan boshlang');
      const r = composeFullSession(db, p.id, b.sessionId);
      const iss = issueFor(db, p.id, r.id, MEDIA_DIR);
      return send(res, 200, { resultId: r.id, overall: r.overall, skills: r.skills, certificates: iss.issued, certMissing: iss.missing });
    }
    if (url.pathname === '/api/profile/cert') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      if (req.method === 'GET') return send(res, 200, certProfile(p.id));
      if (req.method === 'PUT') { const b = await readJson(req); setFullName(db, p.id, b.fullName); return send(res, 200, certProfile(p.id)); }
    }
    if (url.pathname === '/api/profile/photo' && req.method === 'POST') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      savePhoto(db, p.id, await readRaw(req, PHOTO_MAX), MEDIA_DIR);
      return send(res, 200, certProfile(p.id));
    }
    if (url.pathname.startsWith('/api/certadmin/')) {
      const adm = requireRole(db, String(req.headers['x-token'] ?? ''), []); // faqat admin
      const sub = url.pathname.slice('/api/certadmin/'.length);
      if (sub === 'list' && req.method === 'GET') return send(res, 200, { certificates: searchCertificates(db, url.searchParams.get('q') ?? '') });
      if (sub === 'revoke' && req.method === 'POST') { const b = await readJson(req); return send(res, 200, revokeCertificate(db, adm.id, String(b.id ?? ''), String(b.reason ?? ''))); }
      if (sub === 'rules') { if (req.method === 'PUT') { const b = await readJson(req); setRule(db, adm.id, b as Parameters<typeof setRule>[2]); } return send(res, 200, { rules: certRules(db) }); }
      if (sub === 'settings') { if (req.method === 'PUT') { const b = await readJson(req); setCertSettings(db, adm.id, b); } return send(res, 200, certSettings(db)); }
      if (sub === 'audit' && req.method === 'GET') return send(res, 200, { audit: auditLog(db, Number(url.searchParams.get('limit') ?? 100) || 100) });
      return send(res, 404, { error: 'Topilmadi' });
    }
    if (req.method === 'POST' && url.pathname === '/api/xp') {
      const b = await readJson(req, 16_384);
      const tk = String(req.headers['x-token'] ?? '');
      const out = submitXp(db, tk, b.events, Date.now(), knownContent(db));
      maybeRewardReferral(db, byToken(db, tk).id); // taklif qilingan o'quvchi birinchi darsni bajargan bo'lsa — ikkalasiga XP
      const serverXp = (db.prepare('SELECT xp FROM players WHERE id = ?').get(byToken(db, tk).id) as { xp: number }).xp;
      return send(res, 200, { ...out, xp: serverXp });
    }
    if (url.pathname === '/api/progress') {
      const token = String(req.headers['x-token'] ?? '');
      if (req.method === 'GET') return send(res, 200, getProgress(db, token));
      if (req.method === 'PUT') { const b = await readJson(req, PROGRESS_BODY_MAX); return send(res, 200, putProgress(db, token, b.data, Number(b.rev))); }
    }
    if (req.method === 'POST' && url.pathname === '/api/sync') {
      const b = await readJson(req);
      return send(res, 200, sync(db, String(b.token ?? ''), Number(b.xp), Number(b.streak)));
    }
    if (req.method === 'GET' && url.pathname === '/api/league') return send(res, 200, leagueView(db, byToken(db, String(req.headers['x-token'] ?? '')).id));
    if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
      const period = url.searchParams.get('period') === 'all' ? 'all' : 'week';
      const token = req.headers['x-token'];
      return send(res, 200, leaderboard(db, period, typeof token === 'string' ? token : undefined));
    }
    // IQ test (Davra'dan): kalit va urug' faqat serverda; chaqiruv havolasi ma'lumoti mehmonga ham ochiq
    if (req.method === 'POST' && url.pathname === '/api/iq/start') {
      const b = await readJson(req);
      return send(res, 200, startIq(db, String(b.token ?? ''), typeof b.challenge === 'string' ? b.challenge.slice(0, 40) : null, b.name, ip));
    }
    if (req.method === 'POST' && url.pathname === '/api/iq/submit') {
      const b = await readJson(req, 16_384);
      return send(res, 200, submitIq(db, String(b.token ?? ''), String(b.id ?? ''), b.answers, b.times));
    }
    if (req.method === 'GET' && url.pathname === '/api/iq/rating') {
      const token = req.headers['x-token'];
      return send(res, 200, iqRating(db, typeof token === 'string' ? token : undefined));
    }
    const iqc = url.pathname.match(/^\/api\/iq\/challenge\/([\w-]{6,40})$/);
    if (iqc && req.method === 'GET') return send(res, 200, iqChallengeInfo(db, iqc[1]!));
    // Til o'yinlari (Blits, So'z top, kunlik chaqiruv, duel): bepul, mehmonga ham ochiq; reyting faqat hisobi borlarga
    if (req.method === 'POST' && url.pathname === '/api/games/start') {
      const b = await readJson(req, 1024);
      return send(res, 200, startRound(db, String(b.token ?? ''), b, ip));
    }
    if (req.method === 'POST' && url.pathname === '/api/games/submit') {
      const b = await readJson(req, 32_768);
      return send(res, 200, submitRound(db, String(b.token ?? ''), String(b.id ?? ''), b));
    }
    if (req.method === 'GET' && url.pathname === '/api/games/rating') {
      const token = req.headers['x-token'];
      return send(res, 200, roundRating(db, typeof token === 'string' ? token : undefined, url.searchParams.get('game'), url.searchParams.get('lang'), url.searchParams.get('level')));
    }
    const grc = url.pathname.match(/^\/api\/games\/challenge\/([\w-]{6,40})$/);
    if (grc && req.method === 'GET') return send(res, 200, roundChallengeInfo(db, grc[1]!));
    if (req.method === 'POST' && url.pathname === '/api/games/duel') {
      const b = await readJson(req, 512);
      return send(res, 200, createGameDuel(db, String(b.token ?? ''), b.kind, b.play, ip));
    }
    if (req.method === 'POST' && url.pathname === '/api/games/name') {
      const b = await readJson(req, 512);
      return send(res, 200, setPlayName(db, b.kind, b.id, b.name));
    }
    // Natija kartasi Telegram'da (Mini App «Do'stlarga yuborish»): rasm + taklif + havola bitta xabar
    if (req.method === 'POST' && url.pathname === '/api/games/share-prepared') {
      if (!bot || !bot.publicUrl) throw new ApiError(503, 'Telegram hali sozlanmagan');
      const b = await readJson(req, 1_000_000);
      let u;
      try { u = verifyInitData(String(b.initData ?? ''), bot.token); } catch (e) { if (e instanceof TgAuthError) throw new ApiError(401, e.message); throw e; }
      const link = ownLink(b.url, [new URL(bot.publicUrl).host, 'sellzen.uz', 'www.sellzen.uz']);
      if (!link) throw new ApiError(400, 'Havola noto‘g‘ri');
      const key = shareCards.put(Buffer.from(String(b.image ?? ''), 'base64'));
      if (!key) throw new ApiError(400, 'Rasm noto‘g‘ri');
      const saved = await tgApi<{ id: string }>(bot.token, 'savePreparedInlineMessage', preparedBody(u.id, key, `${bot.publicUrl}/api/games/share-card/${key}.jpg`, { text: b.text, url: link, button: b.button }));
      return send(res, 200, { id: saved.id });
    }
    const gsc = url.pathname.match(/^\/api\/games\/share-card\/([\w-]{16})\.jpg$/);
    if (gsc && req.method === 'GET') {
      const img = shareCards.get(gsc[1]!);
      if (!img) return send(res, 404, { error: 'Topilmadi' });
      res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': img.length, 'cache-control': 'public, max-age=86400' });
      return void res.end(img);
    }
    const gdc = url.pathname.match(/^\/api\/games\/duel\/([A-Za-z0-9]{6})$/);
    if (gdc && req.method === 'GET') return send(res, 200, getGameDuel(db, gdc[1]!));
    if (req.method === 'POST' && url.pathname === '/api/duel/create') {
      const b = await readJson(req);
      return send(res, 200, createDuel(db, String(b.token ?? '')));
    }
    const dm = url.pathname.match(/^\/api\/duel\/([A-Za-z0-9]{4,8})(\/submit)?$/);
    if (dm && req.method === 'GET' && !dm[2]) {
      const token = req.headers['x-token'];
      return send(res, 200, getDuel(db, dm[1], typeof token === 'string' ? token : undefined));
    }
    if (dm && req.method === 'POST' && dm[2]) {
      const b = await readJson(req);
      return send(res, 200, submitDuel(db, String(b.token ?? ''), dm[1], Number(b.score), Number(b.correct), Number(b.ms)));
    }
    if (req.method === 'GET' && url.pathname === '/api/ai/status') return send(res, 200, { enabled: ai.provider !== 'none' && COACH_GLOBAL_DAILY() > 0, coach: ai.provider !== 'none' && COACH_GLOBAL_DAILY() > 0, configured: ai.provider !== 'none', stt: !!stt && sttHealthy(), live: !!live && COACH_GLOBAL_DAILY() > 0 });
    if (req.method === 'GET' && url.pathname === '/api/coach/minutes') {
      const tk = String(req.headers['x-token'] ?? ''); const pid = byToken(db, tk).id; const sub = entitlements(db, tk).plan !== null; const mr = roleOf(db, pid); const open = sub || mr === 'admin' || mr === 'methodologist';
      const planNow = sub ? entitlements(db, String(req.headers['x-token'] ?? '')).plan : null;
      if (!sub && !open) {
        const tv = tasteView(db, pid); const bought = packLeft(db, pid, 'voice');
        // Bepul o'quvchi sotib olgan ovoz paketi (2026-12-15): ustoz ochiq, qolgan daqiqa = paket (+ bir martalik sinov qoldig'i)
        if (bought >= 5) { const sec = bought + tv.voiceSec; return send(res, 200, { subscribed: false, open: true, pack: true, total: Math.round(sec / 60), left: Math.floor(sec / 60), leftSec: Math.round(sec) }); }
        if (tv.voiceSec >= 5) return send(res, 200, { subscribed: false, open: true, taste: true, total: Math.round(tv.voiceSec / 60), left: Math.floor(tv.voiceSec / 60), leftSec: tv.voiceSec });
      }
      if (planNow === 'premium') return send(res, 200, { subscribed: true, open, premium: true, total: Math.round(premiumDailySeconds() / 60), left: Math.floor(voiceLeft(db, pid, planNow) / 60) });
      if (planNow === 'general' && isPassOnly(db, pid, Date.now())) return send(res, 200, { subscribed: true, open, total: Math.round(passVoice(db, pid, Date.now()).total / 60), left: Math.floor(voiceLeft(db, pid, planNow) / 60) }); // Kun/Hafta pass
      return send(res, 200, { subscribed: sub, open, total: Math.round(planMonthSeconds(planNow) / 60), left: Math.floor((sub ? voiceLeft(db, pid, planNow) : callLeft(db, pid, false)) / 60) });
    }
    // Nutqni tanish: brauzer yozib olgan bitta navbat (ovoz) → matn. Ovoz saqlanmaydi.
    if (req.method === 'POST' && url.pathname === '/api/ai/stt') {
      if (!stt) throw new ApiError(503, 'Ovozli tanish sozlanmagan');
      if (!sttHealthy()) throw new ApiError(503, 'Ovozli tanish vaqtincha ishlamayapti. Yozib yuboring.');
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      sttAllowed(db, stt, p.id);
      const audio = await readRaw(req, MAX_AUDIO + 1024);
      const xl = String(req.headers['x-lang'] ?? 'uz').slice(0, 2);
      const r = await transcribeLearner(stt, audio, String(req.headers['content-type'] ?? ''), NATIVE_STT_CODE[xl] ?? 'uzb', expectOf(req.headers['x-expect']));
      const secs = r.seconds || audio.length / 4000; // so'z vaqti bo'lmasa — hajmdan taxmin
      const billed = Math.max(secs, r.billedSeconds || 0); // past ishonch/sekin javobda parallel Scribe so'rovi ham haq olinadi
      recordStt(db, p.id, secs);
      console.log(`[stt] ${secs.toFixed(1)}s til=${r.lang ?? '?'}${r.forced ? ' (inglizcha qayta tanildi)' : ''} ishonch=${r.score === null || r.score === undefined ? '?' : r.score.toFixed(2)} belgi=${r.text.length}`); // matnning o'zi yozilmaydi
      // Tarifdagi «ovozli suhbat daqiqalari» — Sellzen ustoz bilan suhbat uchun. Inglizcha mashqlar (x-expect: en: dars «Gapir», Shadow, Speaking imtihoni, Challenge)
      // bu daqiqalardan AYIRILMAYDI: ular uchun alohida kunlik tanish limiti (STT_DAILY_MINUTES) bor.
      if (expectOf(req.headers['x-expect']) === 'any') addCall(db, p.id, secs); // til kursi mashqlari ham ustoz daqiqalaridan ayirilmaydi
      recordAiCost(db, { playerId: p.id, feature: 'stt', provider: 'elevenlabs', model: stt.model, units: Math.round(billed), unitKind: 'seconds', costUsd: (billed / 3600) * stt.pricePerHour, estimated: true });
      return send(res, 200, { text: r.text, lang: r.lang, score: r.score ?? null, weak: r.weak ?? [] });
    }
    if (req.method === 'POST' && url.pathname === '/api/ai/coach') {
      if (ai.provider === 'none') throw new AiError(503, 'Sellzen hali ulanmagan');
      const b = await readJson(req, 16_384);
      const token = String(b.token ?? '');
      const player = byToken(db, token);
      const coachRole = roleOf(db, player.id); requirePaidAi(db, player.id, coachRole === 'admin' || coachRole === 'methodologist'); // bepulga yopiq (2026-12-08)
      const turnId = String(b.turnId ?? '').slice(0, 64);
      if (!/^[\w-]{8,64}$/.test(turnId)) throw new ApiError(400, 'turnId kerak');
      const mode = b.mode === 'exam' ? 'exam' : 'practice';
      const resolved = resolvePersona(String(b.persona ?? 'friendly'), { adult: b.adult === true, mode }); // adult = learner's self-declaration (OD-06b pending)
      const history = Array.isArray(b.history) ? b.history.slice(-MAX_HISTORY).map((t) => ({ role: (t as { role?: unknown }).role === 'coach' ? 'coach' as const : 'learner' as const, text: String((t as { text?: unknown }).text ?? '') })) : [];
      const text = String(b.text ?? '');
      const t0 = Date.now();
      const reply = await once(`${player.id}:${turnId}`, async () => {
        useGlobalAi(db, COACH_GLOBAL_DAILY());                       // platform ceiling first (fail-closed)
        useAi(db, token, Date.now(), COACH_DAILY_LIMIT(), 'coach', 'Bugungi Sellzen xabarlari tugadi. Yangi xabarlar ertaga 00:00 da (Toshkent vaqti). Ovozli suhbat va darslar ishlayveradi.');  // per-learner daily limit
        return withAiCtx({ playerId: player.id, feature: 'coach' }, () => coachTurn(coachAi, resolved.id, history, text, { level: typeof b.level === 'string' ? b.level : null, mode, native: nativeOf(req.headers['x-lang']), adult: b.adult === true }));
      });
      console.log(`[coach] ${Date.now() - t0}ms ${resolved.id} adult=${b.adult === true}`); // javob matni yozilmaydi
      return send(res, 200, { ...reply, persona: resolved.id, notice: resolved.downgraded });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/ai/')) {
      if (ai.provider === 'none') throw new AiError(503, 'AI yoqilmagan');
      // Speaking baholash ovoz bilan kelsa (base64) katta: tokenni AVVAL sarlavhadan tekshirib, keyin o'qiymiz (begonaga 9 MB o'qitilmaydi)
      const bigBody = url.pathname === '/api/ai/speaking' && !!req.headers['x-token'];
      if (bigBody) byToken(db, String(req.headers['x-token']));
      const b = await readJson(req, bigBody ? SPEAKING_AUDIO_BODY_MAX : 16_384);
      const token = String(b.token ?? req.headers['x-token'] ?? '');
      const now = Date.now();
      if (url.pathname === '/api/ai/followup') {
        const player = byToken(db, token);
        const fuRole = roleOf(db, player.id); requirePaidAi(db, player.id, fuRole === 'admin' || fuRole === 'methodologist');
        useGlobalAi(db, COACH_GLOBAL_DAILY(), now);   // platforma kunlik chegarasi (belgilanmagan bo'lsa — yopiq)
        useAi(db, token, now);                      // o'quvchining kunlik limiti
        try {
          const lv = Math.max(0, Math.min(3, Math.floor(Number(b.level) || 0)));
          const ctx = { playerId: player.id, feature: 'followup' };
          if (lv === 0) return send(res, 200, { question: await withAiCtx(ctx, () => followUp(ai, String(b.question ?? ''), String(b.answer ?? ''))), reaction: null });
          return send(res, 200, await withAiCtx(ctx, () => followUpPersona(ai, String(b.question ?? ''), String(b.answer ?? ''), lv as 1 | 2 | 3, undefined, nativeOf(req.headers['x-lang']))));
        } catch (e) { refundAi(db, player.id, '', now); refundGlobalAi(db, now); throw e; }
      }
      if (url.pathname === '/api/ai/lesson') {
        // Dars ichidagi qisqa yozma topshiriq: bitta qisqa AI so'rovi (tezkor model). Kiritishni pul sarflashdan OLDIN tekshiramiz.
        const player = byToken(db, token);
        const lfRole = roleOf(db, player.id); requirePaidAi(db, player.id, lfRole === 'admin' || lfRole === 'methodologist');
        const text = String(b.text ?? '').trim().slice(0, 600);
        const target = String(b.target ?? '').trim().slice(0, 300);
        if (text.split(/\s+/).filter(Boolean).length < 2) throw new ApiError(400, 'Fikr olish uchun kamida bitta gap yozing');
        const limit = settingValue('LESSON_FEEDBACK_DAILY');
        if (limit <= 0) throw new ApiError(503, 'Dars fikri hozir o‘chirilgan');
        useGlobalAi(db, COACH_GLOBAL_DAILY(), now);
        let used = 0;
        try { used = useAi(db, token, now, limit, 'lessonfb', 'Bugungi Sellzen fikrlari limiti tugadi. Yangi limit ertaga 00:00 da (Toshkent).'); } catch (e) { refundGlobalAi(db, now); throw e; }
        try {
          const lv = /^(A1|A2|B1|B2|C1|C2)$/.test(String(b.level ?? '')) ? String(b.level) : null;
          const r = await withAiCtx({ playerId: player.id, feature: 'lesson_feedback' }, () => lessonFeedback(coachAi, target, text, nativeOf(req.headers['x-lang']), lv));
          return send(res, 200, { ...r, left: Math.max(0, limit - used) });
        } catch (e) { refundAi(db, player.id, 'lessonfb', now); refundGlobalAi(db, now); throw e; }
      }
      if (url.pathname === '/api/ai/speaking' || url.pathname === '/api/ai/writing') {
        const kind = url.pathname.endsWith('writing') ? 'writing' : 'speaking';
        // Kiritishni pul sarflashdan OLDIN tekshiramiz
        const turns = Array.isArray(b.turns) ? b.turns.slice(0, 12).map((t) => ({ q: String((t as { q?: unknown }).q ?? '').slice(0, 500), text: String((t as { text?: unknown }).text ?? '').slice(0, 3000) })) : [];
        const text = String(b.text ?? '').slice(0, 8000);
        if (kind === 'speaking' && !turns.some((t) => t.text.trim().length > 10)) throw new ApiError(400, 'Baholash uchun javoblar yetarli emas');
        if (kind === 'writing' && text.trim().split(/\s+/).length < 30) throw new ApiError(400, 'Matn juda qisqa (kamida 30 so‘z)');
        const q = useAssessment(db, token, kind, now);  // server obunasi + oylik kvota (EXAM 10, ALL 20)
        try { useGlobalAi(db, COACH_GLOBAL_DAILY(), now); } catch (e) { refundAssessment(db, q.playerId, kind, now, q.pack); throw e; }
        try {
          const nat = nativeOf(req.headers['x-lang']);
          const audio = kind === 'speaking' ? parseSpeakingAudio(b.audio, turns.length) : [];
          const r = await withAiCtx({ playerId: q.playerId, feature: `${kind}_eval` }, () => (kind === 'speaking' ? evaluateSpeaking(ai, turns, undefined, nat, audio) : evaluateWriting(ai, Number(b.task) === 1 ? 1 : 2, String(b.prompt ?? '').slice(0, 2000), text, undefined, nat)));
          // Server natijasi (to'liq imtihon va sertifikat uchun): band AI baholashdan, mijozdan emas
          const att = /^[\w:.-]{6,60}$/.test(String(b.attemptId ?? '')) ? String(b.attemptId) : randomUUID();
          const rec = recordResult(db, q.playerId, { module: 'ai', kind, testId: `ai-${kind}`, title: kind === 'writing' ? 'Writing' : 'Speaking', attemptKey: `ai:${kind}:${att}`, band: r.overall,
            // to'liq imtihonga faqat Writing Task 2 kiradi
            examSessionId: kind === 'writing' && Number(b.task) === 1 ? null : sessionForPart(db, q.playerId, b.examSessionId, kind, `ai-${kind}`, now) }, now);
          return send(res, 200, { ...r, quota: { used: q.used, limit: q.limit }, resultId: rec.result.id });
        } catch (e) { refundAssessment(db, q.playerId, kind, now, q.pack); refundGlobalAi(db, now); throw e; }
      }
      return send(res, 404, { error: 'Topilmadi' });
    }
    if (req.method === 'GET' && url.pathname === '/api/tts/status') return send(res, 200, { enabled: tts.provider !== 'none', expressive: tts.provider === 'elevenlabs' });
    if (req.method === 'POST' && url.pathname === '/api/tts') {
      if (tts.provider === 'none') throw new TtsError(503, 'Ovoz xizmati yoqilmagan');
      const b = await readJson(req, 2048);
      const text = cleanText(b.text);
      const token = String(b.token ?? '');
      const player = byToken(db, token);
      const opts = { rate: Number(b.rate) || 1, pitch: Number(b.pitch) || 0, emotion: isEmotion(b.emotion) ? b.emotion : undefined };
      const now = Date.now();
      // ElevenLabs: limit faqat yangi (xarajatli) javobga — kuniga VOICE_DAILY_ANSWERS ta + platforma kunlik belgilar chegarasi (OD-25).
      // Speaking imtihonchisi (AI savollari): tayyor klipdagi bilan BIR XIL inglizcha ovoz (Alice); brauzer ovozi ishlatilmaydi
      const isExam = b.feature === 'exam' && tts.provider === 'elevenlabs';
      const ttsX = isExam ? { ...tts, voice: EXAMINER_VOICE } : tts;
      const paid = tts.provider === 'elevenlabs' && !isCached(ttsX, text, opts);
      const reserve = text.length + 16;
      // Sellzen suhbati: obunachi oylik daqiqalari tugaguncha va xodimlar (admin, metodist — sinov uchun) kunlik chegarasiz;
      // obunasiz o'quvchining suhbat ovozi — alohida kunlik chegara (COACH_FREE_DAILY_ANSWERS), boshqa ovozli javoblar bilan aralashmaydi
      const isCoach = b.feature === 'coach';
      const contPart = Number.isInteger(b.part) && Number(b.part) >= 1 && Number(b.part) <= 8;
      const staffRole = roleOf(db, player.id);
      if (isCoach) requirePaidAi(db, player.id, staffRole === 'admin' || staffRole === 'methodologist', now); // Sellzen ovozi bepulga yopiq (2026-12-08)
      const coachCall = isCoach && paid && (staffRole === 'admin' || staffRole === 'methodologist' || voiceLeft(db, player.id, entitlements(db, token, now).plan, now) > 0);
      const bucket = tts.provider === 'elevenlabs' ? (isCoach ? 'coachvoice' : isExam ? 'examvoice' : 'voice') : 'tts';
      if (tts.provider !== 'elevenlabs') useAi(db, token, now, TTS_DAILY_LIMIT, 'tts');
      else if (paid && coachCall) useGlobalVoiceChars(db, tts.globalDailyChars ?? 0, reserve, now);
      else if (paid && isCoach && contPart) useGlobalVoiceChars(db, tts.globalDailyChars ?? 0, reserve, now); // javobning davomi — bitta javob bir marta sanaladi
      else if (paid) { useAi(db, token, now, isCoach ? COACH_FREE_DAILY_ANSWERS() : isExam ? EXAM_VOICE_DAILY : VOICE_DAILY_ANSWERS, bucket); try { useGlobalVoiceChars(db, tts.globalDailyChars ?? 0, reserve, now); } catch (e) { refundAi(db, player.id, bucket, now); throw e; } }
      let out: Awaited<ReturnType<typeof synthesize>>;
      try { out = await synthesize(ttsX, text, opts); } catch (e) {
        if (paid) { if (!coachCall && !(isCoach && contPart)) refundAi(db, player.id, bucket, now); refundGlobalVoiceChars(db, reserve, now); }
        throw e;
      }
      const { audio, cached, chars } = out;
      if (b.feature === 'coach') addCall(db, player.id, ttsSeconds(chars || text.length), now);
      if (!cached) recordAiCost(db, { playerId: player.id, feature: b.feature === 'coach' ? 'tts_coach' : isExam ? 'tts_exam' : 'tts_feedback', provider: tts.provider, model: tts.model ?? tts.voice, units: chars, unitKind: 'chars', costUsd: estimateCostUsd(tts, chars) }, now);
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': audio.length, 'cache-control': 'private, max-age=86400', 'x-cache': cached ? 'hit' : 'miss' });
      return void res.end(audio);
    }
    // ---------------- To'lov (Hamyon) ----------------
    if (req.method === 'GET' && url.pathname === '/api/pay/config') {
      return send(res, 200, { enabled: payReady(), demo: DEMO, methods: { tez: !!tzApi, card: cardOffered() }, admin: supportUsername(), limits: publicLimits(), packs: publicPacks(), promo: { ...publicPromo(db), now: Date.now() }, periods: PERIODS.map((p) => ({ days: p.days, label: p.label, note: p.note ?? null, prices: Object.fromEntries(PLAN_IDS.map((t) => [t, priceFor(t, p.days)])) })) });
    }
    if (req.method === 'GET' && url.pathname === '/api/me') { const tk = String(req.headers['x-token'] ?? ''); const e = entitlements(db, tk); const pid = byToken(db, tk).id; const xl = reqLang(req); if (/^(uz|en|ru|kk|ky|tg)$/.test(xl)) db.prepare('UPDATE players SET lang = ? WHERE id = ?').run(xl, pid); return send(res, 200, { ...e, ai: assessmentUsage(db, pid), taste: tasteView(db, pid), role: roleOf(db, pid), photo: (db.prepare('SELECT photo_url FROM players WHERE id = ?').get(pid) as { photo_url: string | null } | undefined)?.photo_url ?? null }); }
    if (req.method === 'POST' && url.pathname === '/api/pay/create') {
      if (!payReady()) throw new ApiError(503, 'To‘lov hali ulanmagan');
      if (!isPrivateIp(ip)) payByIp.check(ip);
      const b = await readJson(req);
      // Usul: o'quvchi tanlagani; tanlangan usul ulanmagan bo'lsa — ulanganiga
      const method = (b.method === 'tez' && tzApi) || (!cardOffered() && tzApi) ? 'tez' : 'card';
      const t0 = Date.now();
      const created = await createPayment(db, method === 'tez' && tzApi ? tzApi : payApi, String(b.token ?? ''), String(b.track ?? ''), Number(b.days), t0, process.env, method);
      const cid = (created as { id?: unknown }).id;
      if (!isPrivateIp(ip) && typeof cid === 'string' && Number((db.prepare('SELECT created_at FROM payments WHERE id = ?').get(cid) as { created_at?: number } | undefined)?.created_at ?? 0) >= t0) payByIp.fail(ip);
      if (typeof cid === 'string') payNotice('started', cid);
      return send(res, 200, withHolder(created));
    }
    // «Men o'tkazdim» belgisi (diagnostika: to'ladim degan, lekin tushmagan to'lovlar admin tekshiruvida)
    const pc = url.pathname.match(/^\/api\/pay\/claim\/([a-f0-9]{8,40})$/);
    // Egasi, 2026-12-15: «To'ladim» faqat chek rasmi bilan — chek o'quvchining admin chatiga (Telegram) boradi, admin tekshirib qo'lda ochadi.
    if (pc && req.method === 'POST') {
      const tk = String(req.headers['x-token'] ?? '');
      const me = byToken(db, tk);
      if (!isPrivateIp(ip)) { supportByIp.check(ip); supportByIp.fail(ip); }
      const b = await readJson(req, 4_500_000);
      const f = (b.file && typeof b.file === 'object' ? b.file : null) as Record<string, unknown> | null;
      const type = String(f?.type ?? '');
      if (!f || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(type)) throw new ApiError(400, 'Chek rasmini (skrinshot) yuklang');
      const bytes = Buffer.from(String(f.data ?? ''), 'base64');
      if (!bytes.length) throw new ApiError(400, 'Chek rasmini (skrinshot) yuklang');
      if (bytes.length > 3 * 1024 * 1024) throw new ApiError(413, 'Rasm 3 MB dan kichik bo‘lsin');
      const ok = markClaimed(db, tk, pc[1]!);
      if (!ok) return send(res, 200, { ok, sent: false });
      const pay = db.prepare('SELECT track, days, amount, hamyon_amount FROM payments WHERE id = ?').get(pc[1]!) as { track: string; days: number; amount: number; hamyon_amount: number | null };
      const name = String(f.name ?? 'chek.jpg').replace(/[^\w.\- ()]/g, '_').slice(0, 80) || 'chek.jpg';
      let sent = false;
      if (bot) {
        try {
          const sum = String(Math.round(pay.hamyon_amount ?? pay.amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
          await sendToAdmins(db, supportDeps(), me.id, { text: `🧾 To‘lov cheki: ${trackLabel(pay.track, pay.days)} · ${sum} so‘m · ID ${pc[1]!.slice(0, 8)}`, file: { name, type, bytes } });
          sent = true;
        } catch (e) { console.error('[pay] chek adminga yuborilmadi:', (e as Error).message); }
      }
      payNotice('claimed', pc[1]!);
      return send(res, 200, { ok, sent });
    }
    const ps = url.pathname.match(/^\/api\/pay\/(status|cancel)\/([a-f0-9]{8,40})$/);
    if (ps && req.method === (ps[1] === 'status' ? 'GET' : 'POST')) {
      const tok = String(req.headers['x-token'] ?? '');
      return send(res, 200, ps[1] === 'status' ? withHolder(await statusFor(db, anyPayApi, hcfg?.shopId ?? '', tok, ps[2])) : await cancelPayment(db, anyPayApi, tok, ps[2], Date.now(), ((await readJson(req, 256).catch(() => ({}))) as { why?: unknown }).why));
    }
    if (req.method === 'POST' && (url.pathname === '/api/pay/hamyon/prepare' || url.pathname === '/api/pay/hamyon/complete')) {
      if (!hcfg) throw new ApiError(503, 'To‘lov hali ulanmagan');
      const f = await readForm(req);
      if (!verifySign(hcfg, f)) { console.warn('Hamyon: imzo xato (order=%s)', f.order_id); return send(res, 403, { error: 'sign' }); }
      const p = findByCallback(db, f);
      if (url.pathname.endsWith('/prepare')) { if (p) markPrepared(db, p.id, f.payment_id); return send(res, 200, { result: 'ok' }); }
      if (!p) return send(res, 200, { result: 'ok' }); // qayta urinishni to'xtatish uchun 200
      const outcome = callbackOutcome(f.status);
      const amt = Math.round(Number(f.amount));
      console.log('Hamyon complete: order=%s status=%s amount=%s', p.id, f.status, f.amount);
      if (!outcome) return send(res, 200, { result: 'ok' }); // noma'lum holat: to'lov ochiq qoladi (status so'rovi/reconcile hal qiladi)
      try { applyResult(db, p.id, outcome, { paidAmount: outcome === 'paid' ? (Number.isFinite(amt) ? amt : -1) : undefined, reason: f.reason }); } catch (e) { console.error(e); return send(res, 500, { error: 'retry' }); }
      return send(res, 200, { result: 'ok' });
    }
    // TezCheck webhook: imzo tekshiriladi, takror (tana id'si) e'tiborsiz; natija TezCheck'ning o'zidan so'rab tasdiqlanadi
    if (req.method === 'POST' && url.pathname === '/api/pay/tezcheck/webhook') {
      if (!tzApi || !tzCfg?.webhookSecret) return send(res, 503, { error: 'off' });
      const raw = await readRaw(req, 65_536);
      const h = (k: string): string => String(req.headers[k] ?? '');
      const hook = checkWebhook(tzCfg.webhookSecret, { timestamp: h('x-checkout-timestamp'), delivery: h('x-checkout-delivery'), signature: h('x-checkout-signature') }, raw);
      if (hook !== 'ok') {
        console.warn('TezCheck webhook rejected: %s (delivery=%s)', hook, h('x-checkout-delivery').slice(0, 64));
        return hook === 'stale' ? send(res, 400, { error: 'timestamp' }) : send(res, 401, { error: 'signature' });
      }
      let ev: { id?: unknown; type?: unknown; data?: { external_reference?: unknown; bill_id?: unknown; state?: unknown; environment?: unknown } };
      try { ev = JSON.parse(raw.toString('utf8')) as typeof ev; } catch { return send(res, 400, { error: 'json' }); }
      const act = webhookAction(ev, tzCfg.allowTest);
      if (act === 'ignore') return send(res, 200, { ok: true }); // «Tekshirish» tugmasi va boshqa hodisalar — pul yo'q
      if (!firstDelivery(db, String(ev.id ?? ''))) return send(res, 200, { ok: true, duplicate: true });
      const ref = String(ev.data?.external_reference ?? ''), billId = String(ev.data?.bill_id ?? '');
      console.log('TezCheck webhook: %s order=%s state=%s env=%s', String(ev.type ?? ''), ref.slice(0, 12), String(ev.data?.state ?? ''), String(ev.data?.environment ?? ''));
      if (act === 'test') return send(res, 200, { ok: true, test: true }); // sinov to'lovi — haqiqiy pul emas, tarif yoqilmaydi
      const p = /^[a-f0-9]{8,40}$/.test(ref) ? (db.prepare('SELECT * FROM payments WHERE id = ?').get(ref) as PaymentRow | undefined) : undefined;
      send(res, 200, { ok: true }); // 10 soniya ichida javob: holat TezCheck'dan qayta so'raladi (to'langan + live + summa mos bo'lsa yoqiladi)
      if (p && p.hamyon_payment_id === `tz_${billId}`) settleTez(p.id, 0);
      return;
    }
    // Admin akkaunti (rol 'admin') ham metodist rolini bera oladi
    if (req.method === 'GET' && url.pathname === '/api/staff') { requireRole(db, String(req.headers['x-token'] ?? ''), ['admin']); return send(res, 200, { staff: staffList(db) }); }
    if (req.method === 'POST' && url.pathname === '/api/staff/role') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['admin']);
      const b = await readJson(req);
      // role: 'methodologist' | 'creator' | 'teacher' (true — eski mijozlar uchun metodist), false/null — olib tashlash; admin faqat ADMIN_NICKNAMES orqali
      const want = b.role === true ? 'methodologist' : typeof b.role === 'string' && ['methodologist', 'creator', 'teacher', 'sales'].includes(b.role) ? b.role as 'methodologist' | 'creator' | 'teacher' | 'sales' : null;
      const out = setRole(db, String(b.nickname ?? ''), want);
      audit(db, me.id, 'role.set', String(b.nickname ?? ''), { role: want });
      return send(res, 200, out);
    }
    // Lidlar: o'quvchi o'zi raqam qoldiradi (rozilik bilan); operator (rol: sales) va admin ro'yxatni ko'radi
    // Hamkorlik: ochiq shartlar (faqat yoqilgan qoidalar) va ariza — mehmon ham yubora oladi; ko'rib chiqish — admin
    if (req.method === 'GET' && url.pathname === '/api/partners/terms') { const ec = url.searchParams.get('elchi'); return send(res, 200, { ...publicTerms(db), open: partnersOpen(), ...(ec ? { elchiOk: elchiByCode(db, ec) !== null } : {}) }); }
    if (req.method === 'POST' && (url.pathname === '/api/partners/apply' || url.pathname === '/api/partners/join') && !partnersOpen()) throw new ApiError(403, 'Hamkorlik bo‘limi hozircha yopiq');
    if (req.method === 'POST' && url.pathname === '/api/partners/apply') {
      const b = await readJson(req, 4096);
      let pid: number | null = null; try { const tk = String(req.headers['x-token'] ?? ''); if (tk) pid = byToken(db, tk).id; } catch { /* mehmon */ }
      return send(res, 200, submitApplication(db, b, { ip, playerId: pid, fp: clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')) }));
    }
    // Tasdiqsiz boshlash: kirgan har bir foydalanuvchi bir bosishda bloger/elchi bo'ladi (tekshiruv — daromadni tasdiqlashda)
    if (req.method === 'POST' && url.pathname === '/api/partners/join') {
      const b = await readJson(req, 2048);
      return send(res, 200, joinPartner(db, byToken(db, String(req.headers['x-token'] ?? '')).id, b, { ip, fp: clientFingerprint(db, ip, String(req.headers['user-agent'] ?? '')) }));
    }
    if (req.method === 'GET' && url.pathname === '/api/staff/partners') { requireRole(db, String(req.headers['x-token'] ?? ''), []); return send(res, 200, { apps: listApplications(db, url.searchParams.get('status')) }); }
    if (req.method === 'POST' && url.pathname === '/api/staff/partners') { requireRole(db, String(req.headers['x-token'] ?? ''), []); const b = await readJson(req); setApplicationStatus(db, Number(b.id), b.status, b.note); return send(res, 200, { ok: true }); }
    if (url.pathname === '/api/lead') {
      const p = byToken(db, String(req.headers['x-token'] ?? ''));
      if (req.method === 'GET') return send(res, 200, { has: hasLead(db, p.id), bot: botUsername });
      if (req.method === 'POST') { const b = await readJson(req); return send(res, 200, saveLead(db, p.id, { phone: b.phone, consent: b.consent, source: 'form', goal: b.goal, level: b.level, minutes: b.minutes })); }
    }
    if (req.method === 'GET' && url.pathname === '/api/staff/leads') { requireRole(db, String(req.headers['x-token'] ?? ''), ['sales']); return send(res, 200, { leads: listLeads(db, url.searchParams.get('status'), Math.max(1, Math.min(2000, Number(url.searchParams.get('limit') ?? 200) || 200))) }); }
    if (req.method === 'POST' && url.pathname === '/api/staff/leads') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), ['sales']);
      const b = await readJson(req);
      updateLead(db, Number(b.playerId), { status: b.status, note: b.note }, me.nickname);
      return send(res, 200, { ok: true });
    }
    // Admin kabineti (rol: admin): foydalanuvchi qidirish, to'lovlar, qo'lda obuna berish (har biri audit jurnalida)
    if (req.method === 'GET' && url.pathname === '/api/staff/users') { requireRole(db, String(req.headers['x-token'] ?? ''), []); const sp = url.searchParams; return send(res, 200, searchUsers(db, sp.get('q') ?? '', Number(sp.get('limit') ?? 20) || 20, { filter: sp.get('filter') ?? '', sort: sp.get('sort') ?? '' })); }
    if (req.method === 'GET' && url.pathname === '/api/staff/payments') { requireRole(db, String(req.headers['x-token'] ?? ''), []); const sp = url.searchParams; if (!sp.toString()) return send(res, 200, { payments: recent(db, 100) }); return send(res, 200, listPayments(db, { group: sp.get('group') ?? '', track: sp.get('track') ?? '', q: sp.get('q') ?? '', days: Number(sp.get('days') ?? 0) || 0, limit: Number(sp.get('limit') ?? 300) || 300 })); }
    if (req.method === 'POST' && url.pathname === '/api/staff/grant') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const b = await readJson(req);
      const nick = String(b.nickname ?? ''), track = String(b.track ?? ''), days = Number(b.days);
      const reason = String(b.reason ?? '').trim().slice(0, 200);
      if (reason.length < 3) throw new ApiError(400, 'Sababini yozing (kamida 3 belgi)');
      // Ikki marta bosish himoyasi: bir xil admin shu foydalanuvchiga shu tarifni 15 soniya ichida qayta bermaydi
      const dup = db.prepare("SELECT 1 FROM admin_audit WHERE actor_id = ? AND action = 'subscription.grant' AND target = ? AND ts > ? AND json_extract(detail, '$.track') = ? AND json_extract(detail, '$.days') = ? LIMIT 1").get(me.id, nick, Date.now() - 15_000, track, days);
      if (dup) throw new ApiError(409, 'Bu obuna hozirgina berilgan — qayta bosmang');
      const before = (db.prepare('SELECT MAX(s.until) AS u FROM subscriptions s JOIN players p ON p.id = s.player_id WHERE lower(p.nickname) = lower(?)').get(nick) as { u: number | null } | undefined)?.u ?? null;
      const until = grant(db, nick, track, days);
      audit(db, me.id, 'subscription.grant', nick, { track, days, reason, before, until });
      return send(res, 200, { until });
    }
    // Qo'shimcha AI ustoz daqiqasi (paket qoldig'iga, muddatsiz): sabab majburiy, audit jurnalida, ikki marta bosishdan himoya
    if (req.method === 'POST' && url.pathname === '/api/staff/voice-minutes') {
      const me = requireRole(db, String(req.headers['x-token'] ?? ''), []);
      const b = await readJson(req);
      const nick = String(b.nickname ?? ''), minutes = Math.floor(Number(b.minutes));
      const reason = String(b.reason ?? '').trim().slice(0, 200);
      if (reason.length < 3) throw new ApiError(400, 'Sababini yozing (kamida 3 belgi)');
      const dup = db.prepare("SELECT 1 FROM admin_audit WHERE actor_id = ? AND action = 'voice.grant' AND lower(target) = lower(?) AND ts > ? AND json_extract(detail, '$.minutes') = ? LIMIT 1").get(me.id, nick, Date.now() - 15_000, minutes);
      if (dup) throw new ApiError(409, 'Bu daqiqalar hozirgina berilgan — qayta bosmang');
      const r = grantVoiceMinutes(db, { nickname: nick }, minutes);
      audit(db, me.id, 'voice.grant', r.nickname, { minutes, reason, leftMin: r.leftMin });
      return send(res, 200, { leftMin: r.leftMin });
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (!adminTokenOk(req.headers['x-admin'])) throw new ApiError(403, 'Taqiqlangan');
      if (req.method === 'GET' && url.pathname === '/api/admin/payments') return send(res, 200, { payments: recent(db, 100), claimed: claimedUnpaid(db) });
      if (req.method === 'GET' && url.pathname === '/api/admin/pay/notices') return send(res, 200, { mode: getCardCfg().mode, notices: recentNotices(db, 100), shadow: shadowReport(db, Date.now() - 7 * 86_400_000) });
      if (req.method === 'GET' && url.pathname === '/api/admin/ai-costs') return send(res, 200, aiCostSummary(db, Number(url.searchParams.get('days') ?? 30) || 30));
      if (req.method === 'POST' && url.pathname === '/api/admin/role') { const b = await readJson(req); audit(db, null, 'role.set', String(b.nickname ?? ''), { role: b.role ?? null }); return send(res, 200, setRole(db, String(b.nickname ?? ''), b.role === null || b.role === '' ? null : String(b.role) as 'admin' | 'methodologist')); }
      if (req.method === 'POST' && url.pathname === '/api/admin/grant') { const b = await readJson(req); const until = grant(db, String(b.nickname ?? ''), String(b.track ?? ''), Number(b.days)); audit(db, null, 'subscription.grant', String(b.nickname ?? ''), { track: b.track, days: b.days }); return send(res, 200, { until }); }
    }
    if (req.method === 'GET' && url.pathname.startsWith('/media/')) {
      const file = url.pathname.slice('/media/'.length);
      if (!/^[\w.-]+$/.test(file) || !existsSync(`${MEDIA_DIR}/${file}`)) return send(res, 404, { error: 'Topilmadi' });
      const full = `${MEDIA_DIR}/${file}`; const size = statSync(full).size;
      const type = ({ mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4a: 'audio/mp4', mp3: 'audio/mpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as Record<string, string>)[file.split('.').pop()!] ?? 'application/octet-stream';
      const m = String(req.headers.range ?? '').match(/bytes=(\d+)-(\d*)/);
      if (m) {
        const start = Number(m[1]); const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (start >= size) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1, 'cache-control': 'public, max-age=86400' });
        return createReadStream(full, { start, end }).pipe(res);
      }
      res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=86400' });
      return createReadStream(full).pipe(res);
    }
    // Yangi versiya tekshiruvi: mijoz o'z skript xeshini shu bilan solishtiradi (sekin internetda eski keshlangan sahifa ochilib qolishi mumkin)
    if (url.pathname === '/api/build') {
      res.setHeader('cache-control', 'no-store');
      return send(res, 200, { build: currentBuild() });
    }
    if (url.pathname === '/api/health') {
      // O'chirilayotganda 503 (yangi so'rovlar boshqa nusxaga o'tsin); aks holda baza javob berishini ham tekshiramiz
      if (shuttingDown) return send(res, 503, { ok: false, shuttingDown: true });
      try { db.prepare('SELECT 1').get(); } catch { return send(res, 503, { ok: false, db: false }); }
      return send(res, 200, { ok: true });
    }
    // Domenlararo 301 yo'naltirish YO'Q: brauzerlar 301 ni doimiy eslab qoladi va qarama-qarshi yo'naltirishlar bilan cheksiz aylanish
    // (2026-11-23 hodisasi) bo'ladi. Ikkala domen ham saytni beradi; asosiy manzil canonical teg orqali (sellzen.uz) ko'rsatiladi.
    if (!url.pathname.startsWith('/api/') && serveStatic(req, res, DIST)) return;
    return send(res, 404, { error: 'Topilmadi' });
  } catch (e) {
    if (e instanceof ApiError || e instanceof AiError || e instanceof TtsError) return send(res, e.status, { error: trServer(db, reqLang(req), e.message) });
    // Mijoz so'rov o'rtasida uzildi (sahifa yopildi, tarmoq uzildi) — javob beradigan odam yo'q, logni ifloslantirmaymiz
    if ((e as NodeJS.ErrnoException)?.code === 'ECONNRESET' || (e as Error)?.message === 'aborted' || req.destroyed) { if (!res.headersSent) res.destroy(); return; }
    console.error(e);
    return send(res, 500, { error: 'Server xatosi' });
  }
});
// Matn AI xarajati: har javobdagi haqiqiy token soni × narx (AI_PRICE_IN_PER_M / AI_PRICE_OUT_PER_M)
setUsageSink((ctx, provider, model, u) => { const p = textPrice(); recordAiCost(db, { playerId: ctx.playerId, feature: ctx.feature, provider, model, units: u.inTok + u.outTok, unitKind: 'tokens', costUsd: textCost(u, p), estimated: p.estimated }); });
// Bot xush kelibsiz rasmi: birinchi marta fayl sifatida yuklanadi (URL orqali Telegram yuklay olmagan edi), keyin file_id qayta ishlatiladi
const BOT_STATS = { lessons: STATIC_UNITS.reduce((s, u) => s + u.lessons.length, 0), ielts: IELTS_UNITS.reduce((s, u) => s + u.lessons.length, 0), mocks: listeningTests.length + readingTests.length };
async function sendWelcomePhoto(token: string, msg: Record<string, unknown>): Promise<unknown> {
  db.exec('CREATE TABLE IF NOT EXISTS bot_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const file = new URL('../public/brand/bot-welcome.jpg', import.meta.url).pathname;
  const bytes = readFileSync(file);
  const key = `bot-welcome:${token.split(':')[0]}:${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}`;
  const cached = (db.prepare('SELECT value FROM bot_meta WHERE key = ?').get(key) as { value: string } | undefined)?.value;
  if (cached) return tgApi(token, 'sendPhoto', { ...msg, photo: cached });
  const { photo: _url, ...fields } = msg; void _url; // fayl "photo" maydonining o'ziga yuklanadi (multipart)
  const r = await tgUpload<{ photo?: { file_id: string }[] }>(token, 'sendPhoto', fields, { field: 'photo', bytes, name: 'welcome.jpg', type: 'image/jpeg' });
  const id = r.photo?.[r.photo.length - 1]?.file_id;
  if (id) db.prepare('INSERT INTO bot_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, id);
  return r;
}

if (live) attachLive(httpServer, {
  db, cfg: live,
  auth: (token) => {
    try {
      const p = byToken(db, token);
      const role = roleOf(db, p.id);
      const plan = entitlements(db, token).plan;
      return { id: p.id, staff: role === 'admin' || role === 'methodologist', subscriberLeftSec: plan ? voiceLeft(db, p.id, plan) : tasteVoiceLeft(db, p.id) + packLeft(db, p.id, 'voice'), plan };
    } catch (e) { if (!(e instanceof ApiError && e.status === 401)) console.log(`[live] kirishda xato: ${String((e as Error)?.message ?? e).slice(0, 160)}`); return null; }
  },
  prompt: (o) => buildLivePrompt(o),
  native: (lang) => nativeOf(lang),
  tr: (lang, text) => trServer(db, lang, text),
  // Birinchi qo'ng'iroq — server bo'yicha (boshqa qurilmada ham to'g'ri); xotira — o'tgan qo'ng'iroqlardagi xatolar
  context: (pid) => { const m = getMemory(db, pid); return { firstCall: !db.prepare('SELECT 1 FROM live_usage WHERE player_id = ? LIMIT 1').get(pid), memory: memoryForPrompt(m), followUp: m?.followUp }; },
  kickoff: liveKickoff,
  // Ovozli suhbatda o'quvchi gapini ElevenLabs Scribe tanidi (o'zbekcha va aksentli inglizchani Gemini'dan yaxshi tushunadi), Gemini'ga matn boradi.
  // Mavjud STT integratsiyasi va uning kunlik limitlari (STT_DAILY_MINUTES / STT_GLOBAL_DAILY_MINUTES) ishlatiladi; LIVE_ASR=gemini — eski usul (ovoz Gemini'ga).
  // Limit tugasa yoki Scribe xato bersa — shu navbat ovozi Gemini'ga yuboriladi (o'quvchi javobsiz qolmaydi). Qo'ng'iroq daqiqalari qayta sanalmaydi (onEnd hisoblaydi).
  asr: stt && (process.env.LIVE_ASR ?? 'scribe').trim().toLowerCase() !== 'gemini' ? async (pid, wav, lang, prefer) => {
    sttAllowed(db, stt, pid);
    // jonli suhbatda bitta so'rov 12 s dan oshmaydi (avval 30 s — navbat uzoq qotib qolardi)
    const r = await transcribeLearner({ ...stt, timeoutMs: 12_000 }, wav, 'audio/wav', NATIVE_STT_CODE[lang] ?? 'uzb', prefer === 'en' ? 'en-first' : 'any');
    const secs = r.seconds || wav.length / 32000; // o'quvchi limiti — gapirgan vaqt (bir marta); xarajat — to'langan so'rovlar bo'yicha
    const billed = Math.max(secs, r.billedSeconds || 0);
    recordStt(db, pid, secs);
    console.log(`[stt] live ${stt.model} ${secs.toFixed(1)}s til=${r.lang ?? '?'}${prefer === 'en' ? ' (avval inglizcha)' : ''}${r.forced && prefer !== 'en' ? ' (inglizcha qayta tanildi)' : ''} ishonch=${r.score === null || r.score === undefined ? '?' : r.score.toFixed(2)} belgi=${r.text.length}`); // matnning o'zi yozilmaydi
    recordAiCost(db, { playerId: pid, feature: 'stt', provider: 'elevenlabs', model: stt.model, units: Math.round(secs), unitKind: 'seconds', costUsd: (billed / 3600) * stt.pricePerHour, estimated: true });
    return { text: r.text, lang: r.lang, score: r.score ?? null };
  } : undefined,
  onTranscript: (pid, turns, lang) => {
    if (ai.provider === 'none') return;
    // Xotira navbat orqali yoziladi: AI band bo'lsa (jurnal 2026-11-24: "AI xizmatida navbat") 1/3/10/30 daqiqadan keyin qayta uriniladi
    enqueueMemoryJob(db, pid, turns, nativeOf(lang));
    void runMemoryJobs(db, summarizeMemory);
  },
  onEnd: (pid, secs, model, usage, free) => {
    const tasteBefore = free ? tasteView(db, pid).voiceSec : 0; // bepul qo'ng'iroq: avval bir martalik sinov, keyin sotib olingan paket
    recordLive(db, pid, secs, Date.now(), free === true);
    if (!free) addCall(db, pid, secs); // oylik tarif daqiqalari faqat obuna paytidagi qo'ng'iroqlardan
    else if (secs > tasteBefore) takePack(db, pid, 'voice', secs - tasteBefore);
    // ElevenLabs agenti: daqiqa narxi bilan (PRICE_AGENT_PER_MIN; agent tokenlarni bizga qaytarmaydi)
    if (model === AGENT_MODEL) { recordAiCost(db, { playerId: pid, feature: 'live', provider: 'elevenlabs', model, units: Math.round(secs), unitKind: 'seconds', costUsd: (secs / 60) * (liveAgent?.pricePerMin ?? 0.1), estimated: true }); return; }
    // Gemini qaytargan haqiqiy tokenlar bo'yicha (audio/matn alohida narx); tokenlar kelmagan bo'lsa — daqiqa narxi bilan taxmin
    const tok = usage ? usage.textIn + usage.audioIn + usage.textOut + usage.audioOut : 0;
    const lp = livePrice();
    if (tok > 0) recordAiCost(db, { playerId: pid, feature: 'live', provider: 'gemini', model, units: tok, unitKind: 'tokens', costUsd: liveCost(usage!, lp), estimated: lp.estimated });
    // Jurnal: 1 daqiqa suhbatning haqiqiy narxi (cheksiz tarif narxini hisoblash uchun)
    if (tok > 0 && secs >= 30) { const c = liveCost(usage!, lp); console.log(`[live] narx ${pid} ${(secs / 60).toFixed(1)} daq $${c.toFixed(3)} = $${((c / secs) * 60).toFixed(4)}/daq tokenlar: matn ${usage!.textIn}+${usage!.textOut}, audio ${usage!.audioIn}+${usage!.audioOut}${lp.estimated ? ' (standart narx)' : ''}`); }
    else recordAiCost(db, { playerId: pid, feature: 'live', provider: 'gemini', model, units: Math.round(secs), unitKind: 'seconds', costUsd: (secs / 60) * live.pricePerMin, estimated: true });
  },
}, liveAgent ? agentEngine(liveAgent) : undefined);
// Til kurslari tarjimasi: yetishmagan matnlar server ishga tushgach o'zi tarjima qilinadi (admin bosishi shart emas)
autoCourseJob(db, translateConfig(ai), (chars) => recordAiCost(db, { playerId: null, feature: 'i18n', provider: ai.provider, model: ai.model, units: Math.round(chars / 3), unitKind: 'tokens', costUsd: (chars / 3) * 6e-6, estimated: true }));
// Oqim hisobotining yig'indi sonlari (shaxsiy ma'lumotsiz) — deploydan keyin loglardan tahlil qilish uchun; ishga tushishni sekinlashtirmaydi
setTimeout(() => { try { for (const d of [7, 30]) console.log(`[flow] ${JSON.stringify(flowSummary(flowReport(db, { days: d })))}`); } catch (e) { console.warn('[flow] failed:', (e as Error).message); } }, 20_000).unref();
httpServer.listen(PORT, HOST, () => console.log(`Sellzen: http://${HOST}:${PORT} (AI: ${ai.provider}${ai.backup ? ` + zaxira ${ai.backup.provider}` : ''}${aiOffReason() ? ` — ${aiOffReason()}` : ''}, TTS: ${tts.provider}, Telegram: ${bot ? 'bor' : 'yo‘q'}, To‘lov: ${hapi ? 'Hamyon' : 'yo‘q (demo)'}, Live: ${live ? `${liveAgent ? `ElevenLabs agent (zaxira ${live.model})` : `${live.model}/${live.voice}`}` : 'yo‘q'})`));

// Yo'qolgan callbacklar uchun xavfsizlik to'ri: har 90 soniyada ochiq to'lovlar Hamyondan tekshiriladi
// Seriya eslatmalari (Telegram): sukut bo'yicha yoqilgan (o'chirish: TG_REMINDERS=0); har 10 daqiqada tekshiradi; o'quvchi soatini /remind 19 bilan tanlaydi (standart 20:00 Toshkent)
if (bot?.publicUrl && process.env.TG_REMINDERS !== '0') setInterval(() => { runLeagueNotices(db, (b) => tgApi(bot.token, 'sendMessage', b).then(() => undefined), appUrl(bot.publicUrl!, '/league'), Date.now(), (lang, t) => trServer(db, lang ?? undefined, t)).then((n) => { if (n) console.log('Liga natijasi yuborildi: %s ta', n); }).catch((e) => console.warn('liga xabari xato', (e as Error).message)); }, 10 * 60_000);
if (bot?.publicUrl && process.env.TG_REMINDERS !== '0') setInterval(() => { runReminders(db, (b) => tgApi(bot.token, 'sendMessage', b).then(() => undefined), appUrl(bot.publicUrl!, '/learn'), Date.now(), (lang, t) => trServer(db, lang ?? undefined, t)).then((n) => { if (n) console.log('Eslatma yuborildi: %s ta', n); }).catch((e) => console.warn('eslatma xato', (e as Error).message)); }, 10 * 60_000);
// Bepul limitga urilgan o'quvchiga qisqa taklif (Kun/Hafta pass + promo kod): kuniga 1 marta, 9:00–22:00 Toshkent. O'chirish: TG_WALL_OFFERS=0
if (bot?.publicUrl && process.env.TG_WALL_OFFERS !== '0') setInterval(() => { runWallOffers(db, (b) => tgApi(bot.token, 'sendMessage', b).then(() => undefined), appUrl(bot.publicUrl!, '/pricing'), Date.now(), (lang, t) => trServer(db, lang ?? undefined, t)).then((n) => { if (n) console.log('wall offers sent: %s', n); }).catch((e) => console.warn('wall offer failed', (e as Error).message)); }, 5 * 60_000);
// To'lov yarim qoldi + obuna tugashi eslatmalari (30 daqiqa / 3 va 1 kun / tugagach): har 5 daqiqada, 8:00–22:00 Toshkent. O'chirish: TG_PAY_REMINDERS=0
if (bot?.publicUrl && process.env.TG_PAY_REMINDERS !== '0') setInterval(() => { runPayReminders(db, (b) => tgApi(bot.token, 'sendMessage', b).then(() => undefined), appUrl(bot.publicUrl!, '/pricing'), Date.now(), (lang, t) => trServer(db, lang ?? undefined, t)).then((n) => { if (n) console.log('pay reminders sent: %s', n); }).catch((e) => console.warn('[payReminders]', (e as Error).message)); }, 5 * 60_000).unref();
// Karta xabarlari tahlili tuzatilgach: oxirgi 24 soatdagi «summa topilmadi» xabarlarni qayta o'qiydi (bir marta, ishga tushgach)
setTimeout(() => { try { const r = reprocessNotices(db, getCardCfg(), Date.now()); if (r.checked) console.log('[cardpay] qayta tekshirildi: %j', r); } catch (e) { console.warn('[cardpay.reprocess]', (e as Error).message); } }, 45_000).unref();
// Aloqa xabarlari (Telegram): har bir ulangan o'quvchiga kamida 2–3 kunda bitta (18:00–21:00 Toshkent). O'chirish: TG_NUDGES=0
if (bot?.publicUrl && process.env.TG_NUDGES !== '0') setInterval(() => { runNudges(db, (b) => tgApi(bot.token, 'sendMessage', b).then(() => undefined), (route) => appUrl(bot.publicUrl!, route), Date.now(), (lang, t) => trServer(db, lang ?? undefined, t), process.env.TG_REMINDERS !== '0').then((n) => { if (n) console.log('nudges sent: %s', n); }).catch((e) => console.warn('nudge failed', (e as Error).message)); }, 10 * 60_000);
setInterval(() => { void runMemoryJobs(db, summarizeMemory); }, 60_000).unref(); // xotira navbati: qayta urinishlar
setInterval(() => { reconcile(db, anyPayApi, hcfg?.shopId ?? '').then((n) => { if (n) console.log('To‘lov reconcile: %s ta to‘lov yakunlandi', n); }).catch((e) => console.warn('reconcile xato', e)); }, 90_000);
// Karta-xabarlari (Telegram): TG_API_ID/TG_API_HASH/TG_SESSION berilgan bo'lsa kuzatuvchi ishga tushadi, lekin rejim off bo'lsa Telegram'ga ulanmaydi
const cardWatch = startCardWatch({ db, cfg: getCardCfg, creds: tgCredsNow, log: (m) => console.log(m) }); // sessiya yo'q bo'lsa kutadi; admin panelda ulangach o'zi ulanadi
if (getCardCfg().mode !== 'off') console.log(`[cardpay] rejim: ${getCardCfg().mode}${tgCredsNow() ? '' : ' (Telegram not connected yet: admin panel, Payments)'}`);
// Karta xabarlari 12 soatdan ko'p kelmasa — adminga bir marta ogohlantirish (2026-12-15 dan 18 gacha xabar kelmay, hech kim sezmagan)
if (bot) setInterval(() => {
  try {
    const s = staleNoticeAlert(db, getCardCfg());
    if (s) void notifyAdminText(db, (m, b) => tgApi(bot.token, m, b), staleNoticeText(s.lastAt)).then((ok) => { if (ok) markStaleAlerted(db, s.lastAt); }).catch((e) => console.warn('[cardpay.stale]', (e as Error).message));
  } catch (e) { console.warn('[cardpay.stale]', (e as Error).message); }
}, 30 * 60_000).unref();
setInterval(() => { try { pruneNotices(db, 30 * 86_400_000); } catch (e) { console.warn('[cardpay.prune]', (e as Error).message); } }, 6 * 3_600_000).unref(); // karta xabarlari 30 kun saqlanadi

// Railway yangi versiyani ishga tushirganda eskisiga SIGTERM yuboradi: so'rovlarni tugatib, bazani yopib, toza chiqamiz
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] ${sig}: draining (no new connections)`);
    const watchStopped = cardWatch ? cardWatch.stop().catch(() => undefined) : Promise.resolve(); // Telegram sessiyasi bo'shatiladi: yangi nusxa darhol ulana oladi
    httpServer.close(() => { void watchStopped.then(() => { try { db.close(); } catch { /* allaqachon yopilgan */ } process.exit(0); }); });
    httpServer.closeIdleConnections(); // bo'sh keep-alive ulanishlar darhol yopiladi (aks holda yopilish 5 soniyagacha cho'zilardi)
    setTimeout(() => httpServer.closeAllConnections(), 5000).unref(); // uzoq (WebSocket, AI) ulanishlar 5 soniyadan keyin uziladi
    setTimeout(() => process.exit(0), 8000).unref(); // Railway: RAILWAY_DEPLOYMENT_DRAINING_SECONDS=10 dan oldin tugaydi
  });
}
