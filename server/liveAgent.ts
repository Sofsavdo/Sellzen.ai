// ElevenLabs Agents — jonli ovozli ustozning yangi dvigateli (audit 2026-12-13, "B variant").
// Brauzer avvalgidek bizning serverga (/api/ai/live) ulanadi va protokol o'zgarmaydi (src/lib/liveCall.ts): server ElevenLabs Conversational AI
// WebSocket'iga proksi qiladi. API kalit brauzerga chiqmaydi — server kalit bilan bir martalik imzolangan manzil (signed URL) oladi.
// Afzalligi: nutqni tanish oqimda (scribe_v3_live, navbat tugashini kutmaydi), o'zbekcha ovoz (Mirzaev), navbat aniqlash tez — "qotib qolish" yo'q.
// Agent ulana olmasa (kalit, kredit, tarmoq, 8 s ichida tayyor bo'lmasa) — shu mijoz eski Gemini Live yo'liga o'tkaziladi (o'quvchi sezmaydi).
// Sozlash: ELEVENLABS_AGENT_ID (+ ELEVENLABS_AGENT_KEY yoki ELEVENLABS_API_KEY). LIVE_ENGINE=gemini — eski yo'lga qaytarish.
// Kalit boshqa ElevenLabs hisobiga almashtirilsa ham ishlaydi: server agentni ID bo'yicha, topilmasa nomi bo'yicha qidiradi,
// u hisobda yo'q bo'lsa o'zi yaratadi (AGENT_TEMPLATE). Shuning uchun Railway'da faqat kalitni almashtirish yetarli.
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocket, type RawData } from 'ws';
import { emotionOf, clampStyle, type LiveEmotion } from './coach';
import {
  activeCalls, openCall, quotaMessage, wrongLanguage, navIntent, navRoute, sanitizeCtx, ctxPrompt, continueKick, statLine, HOLD_MS,
  type LearnerCtx, type LiveDeps, type LiveEngine,
} from './live';

export interface AgentConfig {
  key: string;
  agentId: string;
  /** erkak ustoz ovozi (standart: agentning o'z ovozi) */
  voiceMale: string | null;
  /** ayol ustoz ovozi (?voice=f) */
  voiceFemale: string | null;
  /** 1 daqiqa narxi (USD, xarajat jurnali uchun taxmin) */
  pricePerMin: number;
  /** https://api.elevenlabs.io (testlarda — soxta server) */
  baseUrl: string;
  /** agent shu vaqtda tayyor bo'lmasa — Gemini'ga o'tiladi (ms) */
  readyTimeoutMs: number;
  /** false — agent ishlamasa Gemini'ga o'tilmaydi (xato ko'rsatiladi) */
  fallback: boolean;
  /** o'quvchi ham, ustoz ham shuncha soniya jim qolsa — suhbat tugatiladi (agent daqiqasi behuda yonmasin). 0 — o'chiq; standart 45 */
  idleSec?: number;
  fetchImpl?: typeof fetch;
  /** shu kalit uchun topilgan/yaratilgan agent ID (ichki kesh) */
  resolved?: Promise<string> | null;
  resolveFailedAt?: number;
  resolveError?: Error;
  /** shu kalit uchun avval topilgan/yaratilgan agent ID'sini saqlash (qayta ishga tushganda dublikat yaratmaslik uchun) */
  store?: { get(): string | null; set(id: string): void };
}

/** Agent ID'sini bazada kalit izi (sha256, 16 belgi) bo'yicha saqlaydi — kalitning o'zi saqlanmaydi. */
export function agentIdStore(db: DatabaseSync, key: string): NonNullable<AgentConfig['store']> {
  db.exec('CREATE TABLE IF NOT EXISTS live_agent_ids (key_hash TEXT PRIMARY KEY, agent_id TEXT NOT NULL, updated_at INTEGER NOT NULL)');
  const h = createHash('sha256').update(key).digest('hex').slice(0, 16);
  return {
    get: () => (db.prepare('SELECT agent_id FROM live_agent_ids WHERE key_hash = ?').get(h) as { agent_id?: string } | undefined)?.agent_id ?? null,
    set: (id) => { db.prepare('INSERT INTO live_agent_ids (key_hash, agent_id, updated_at) VALUES (?, ?, ?) ON CONFLICT(key_hash) DO UPDATE SET agent_id = excluded.agent_id, updated_at = excluded.updated_at').run(h, id, Date.now()); },
  };
}

/** LIVE_AGENT_IDLE_SEC: 0 — o'chiq, aks holda 15–600 s oralig'ida; berilmasa 45 s. */
export function idleSecFromEnv(raw: string | undefined): number {
  const v = (raw ?? '').trim();
  if (v === '') return DEFAULT_IDLE_SEC;
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_IDLE_SEC;
  return n <= 0 ? 0 : Math.min(600, Math.max(15, n));
}
export const DEFAULT_IDLE_SEC = 45;

/** Kalit va (ELEVENLABS_AGENT_ID yoki LIVE_ENGINE=elevenlabs) bo'lsa — yoqiq; LIVE_ENGINE=gemini o'chiradi. */
export function agentConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AgentConfig | null {
  const engine = (env.LIVE_ENGINE ?? '').trim().toLowerCase();
  if (engine === 'gemini') return null;
  const agentId = (env.ELEVENLABS_AGENT_ID ?? '').trim();
  const key = ((env.ELEVENLABS_AGENT_KEY ?? '').trim() || (env.ELEVENLABS_API_KEY ?? '').trim());
  if (!key || (!agentId && engine !== 'elevenlabs')) return null;
  return {
    key, agentId,
    voiceMale: (env.ELEVENLABS_AGENT_VOICE ?? '').trim() || null,
    voiceFemale: (env.ELEVENLABS_AGENT_VOICE_FEMALE ?? '').trim() || null,
    pricePerMin: Number(env.PRICE_AGENT_PER_MIN ?? 0.1) || 0.1,
    baseUrl: (env.ELEVENLABS_BASE_URL ?? '').trim() || 'https://api.elevenlabs.io',
    readyTimeoutMs: Math.min(20_000, Math.max(2000, Number(env.LIVE_AGENT_READY_MS ?? 8000) || 8000)),
    fallback: (env.LIVE_AGENT_FALLBACK ?? '1').trim() !== '0',
    idleSec: idleSecFromEnv(env.LIVE_AGENT_IDLE_SEC),
  };
}

/** Agent uchun xarajat yozuvidagi "model" nomi (onEnd'da provayderni ajratish uchun). */
export const AGENT_MODEL = 'elevenlabs-agent';

/** Agent nomi: kalit boshqa hisobga almashtirilganda shu nom bo'yicha topiladi. */
export const AGENT_NAME = 'Sellzen ustoz (ovozli suhbat)';
const RESOLVE_RETRY_MS = 60_000;

/** Yangi hisobda yaratiladigan agent sozlamasi (2026-12-13'da qo'lda sozlangan agentning nusxasi). Ko'rsatma har suhbatda server tomonidan almashtiriladi. */
export const AGENT_TEMPLATE = {
  name: AGENT_NAME,
  tags: ['sellzen', 'tutor'],
  conversation_config: {
    agent: {
      first_message: '',
      language: 'uz',
      prompt: {
        prompt: 'You are Sellzen, a friendly English tutor for learners from Central Asia inside the Sellzen app. You speak ONLY English and the learner\'s own language (Uzbek by default). Keep every reply short: one to three sentences, then hand the turn back with one question or one small speaking task. React to what the learner actually said first, fix at most one English mistake per turn (say the correct version, explain why in one sentence in their language, let them say it again), and adapt to their level. Never call yourself an AI unless asked. Note: the Sellzen server replaces this prompt at the start of every call with the full lesson-aware tutor prompt; this text is only a fallback.',
        llm: 'gemini-3.5-flash', temperature: 0.5, max_tokens: 300, reasoning_effort: 'minimal', timezone: 'Asia/Samarkand',
      },
    },
    tts: {
      model_id: 'eleven_v4_turbo', voice_id: 'RaNVfTYq3HYeFPLng6XN',
      agent_output_audio_format: 'pcm_24000', optimize_streaming_latency: 3, stability: 0.5, similarity_boost: 0.75, speed: 1,
    },
    asr: { quality: 'high', provider: 'scribe_v3_live', user_input_audio_format: 'pcm_16000' },
    turn: {
      turn_timeout: 10, turn_eagerness: 'eager', speculative_turn: true,
      // “Hmm…” at 1.5s sounded like a deliberate thinking pause. Disable the filler;
      // the per-call override below applies this to agents that already exist too.
      soft_timeout_config: { timeout_seconds: -1, message: 'Hmm...', disable_until_first_user_message: true },
    },
    conversation: { max_duration_seconds: 600, client_events: ['audio', 'interruption', 'agent_response', 'user_transcript', 'agent_response_correction', 'agent_tool_response'] },
  },
  platform_settings: {
    overrides: {
      conversation_config_override: {
        agent: { first_message: true, language: true, prompt: { prompt: true } },
        tts: { voice_id: true },
        asr: { keywords: true },
        conversation: { max_duration_seconds: true, text_only: true },
        turn: { soft_timeout_config: { timeout_seconds: true } },
      },
    },
  },
};

type Fetch = typeof fetch;
const elGet = (cfg: AgentConfig, path: string, timeoutMs = 5000) => (cfg.fetchImpl ?? fetch)(`${cfg.baseUrl}${path}`, { headers: { 'xi-api-key': cfg.key }, signal: AbortSignal.timeout(timeoutMs) });
const elErr = async (what: string, r: Awaited<ReturnType<Fetch>>) => new Error(`${what} HTTP ${r.status}: ${(await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)}`);

async function findOrCreateAgent(cfg: AgentConfig, log: (m: string) => void): Promise<string> {
  const id = await findOrCreateAgentInner(cfg, log);
  try { cfg.store?.set(id); } catch (e) { log(`[live] agent ID saqlanmadi: ${(e as Error).message.slice(0, 80)}`); }
  return id;
}

async function findOrCreateAgentInner(cfg: AgentConfig, log: (m: string) => void): Promise<string> {
  // 1) avval shu kalit uchun saqlangan ID (qayta ishga tushganda har safar yangi agent yaratilmasin)
  let saved: string | null = null;
  try { saved = cfg.store?.get() ?? null; } catch { saved = null; }
  if (saved && saved !== cfg.agentId) {
    const r = await elGet(cfg, `/v1/convai/agents/${encodeURIComponent(saved)}`);
    if (r.ok) return saved;
    if (r.status !== 404 && r.status !== 400 && r.status !== 403) throw await elErr('agent', r);
  }
  if (cfg.agentId) {
    const r = await elGet(cfg, `/v1/convai/agents/${encodeURIComponent(cfg.agentId)}`);
    if (r.ok) return cfg.agentId;
    if (r.status !== 404 && r.status !== 400 && r.status !== 403) throw await elErr('agent', r); // kredit/tarmoq xatosida yangisini yaratmaymiz
    log(`[live] agent ${cfg.agentId} bu kalit hisobida yo'q (HTTP ${r.status}) — nomi bo'yicha qidirilmoqda`);
  }
  // 2) nomi bo'yicha: avval qidiruv bilan, topilmasa butun ro'yxatdan (qidiruv parametri nomni har doim topmaydi)
  type Listed = { agent_id: string; name?: string; created_at_unix_secs?: number };
  for (const q of [`&search=${encodeURIComponent(AGENT_NAME)}`, '']) {
    const l = await elGet(cfg, `/v1/convai/agents?page_size=100${q}`);
    if (!l.ok) throw await elErr('agents list', l);
    const mine = (((await l.json()) as { agents?: Listed[] }).agents ?? []).filter((a) => a.name === AGENT_NAME)
      .sort((a, b) => (a.created_at_unix_secs ?? 0) - (b.created_at_unix_secs ?? 0)); // eng eskisi — dublikatlar bo'lsa ham bitta tanlanadi
    if (mine[0]) { log(`[live] agent nomi bo'yicha topildi: ${mine[0].agent_id}${mine.length > 1 ? ` (yana ${mine.length - 1} ta nusxa bor, o'chirish mumkin)` : ''}`); return mine[0].agent_id; }
  }
  const create = (body: unknown) => (cfg.fetchImpl ?? fetch)(`${cfg.baseUrl}/v1/convai/agents/create`, {
    method: 'POST', headers: { 'xi-api-key': cfg.key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000),
  });
  let c = await create(AGENT_TEMPLATE);
  if (!c.ok && c.status >= 400 && c.status < 500 && c.status !== 401 && c.status !== 402) {
    // ovoz yoki yangi maydon bu hisobda qabul qilinmasa — standart ovoz bilan qayta urinamiz
    log(`[live] agent yaratish rad etildi (${(await elErr('create', c)).message}) — standart ovoz bilan qayta urinish`);
    const { voice_id: _v, ...tts } = AGENT_TEMPLATE.conversation_config.tts;
    c = await create({ ...AGENT_TEMPLATE, conversation_config: { ...AGENT_TEMPLATE.conversation_config, tts } });
  }
  if (!c.ok) throw await elErr('agent create', c);
  const id = ((await c.json()) as { agent_id?: string }).agent_id;
  if (!id) throw new Error('agent create: javobda agent_id yo‘q');
  log(`[live] yangi ElevenLabs agent yaratildi: ${id} (Railway'da ELEVENLABS_AGENT_ID'ni shunga almashtirish mumkin, shart emas)`);
  return id;
}

/** Validate configured gender-specific voices against this key; never silently route female to male. */
async function resolveVoice(cfg: AgentConfig, gender: 'male' | 'female', log: (m: string) => void): Promise<void> {
  const key = gender === 'female' ? 'voiceFemale' : 'voiceMale';
  const current = cfg[key];
  if (current) {
    try {
      const check = await elGet(cfg, `/v1/voices/${encodeURIComponent(current)}`);
      if (check.ok) {
        const body = await check.json() as { labels?: Record<string, string>; sharing?: { labels?: Record<string, string> } };
        const actual = String(body.labels?.gender ?? body.sharing?.labels?.gender ?? '').toLowerCase();
        if (actual === gender) return;
        log(`[live] sozlangan ${gender} ovoz jins mos emas yoki tasdiqlanmadi; hisobdan ${gender} ovoz qidiriladi`);
      } else log(`[live] sozlangan ${gender} ovoz ID’si hisobda tasdiqlanmadi (HTTP ${check.status}); yangisi qidiriladi`);
    } catch (e) { log(`[live] sozlangan ${gender} ovozini tekshirib bo‘lmadi: ${(e as Error).message.slice(0, 100)}; hisobdan qidiriladi`); }
    cfg[key] = null;
  }
  try {
    const r = await elGet(cfg, `/v2/voices?voice_type=default&gender=${gender}&use_cases=conversational&page_size=100&include_total_count=false`);
    if (!r.ok) throw await elErr('voices', r);
    const voices = ((await r.json()) as { voices?: { voice_id?: string; name?: string; labels?: Record<string, string>; sharing?: { labels?: Record<string, string> } }[] }).voices ?? [];
    const voice = voices.find((v) => v.voice_id && String(v.labels?.gender ?? v.sharing?.labels?.gender ?? '').toLowerCase() === gender) ?? voices.find((v) => !!v.voice_id);
    if (!voice?.voice_id) { log(`[live] ElevenLabs hisobida ${gender} ovoz topilmadi; agentning standart ovozi ishlaydi`); return; }
    cfg[key] = voice.voice_id;
    log(`[live] ${gender} ovozi topildi: ${String(voice.name ?? voice.voice_id).slice(0, 60)}`);
  } catch (e) { log(`[live] ${gender} ovozini topib bo‘lmadi: ${(e as Error).message.slice(0, 120)}`); }
}

/** Hide ElevenLabs speaker labels accidentally emitted as transcript markup, while keeping the spoken words. */
export function cleanAgentResponse(raw: unknown): string {
  return String(raw ?? '').replace(/<\/?(?:Dilzoda|speaker_id_\d+)>/giu, '').replace(/\s+/gu, ' ').trim();
}

/** Existing agents were created before soft-timeout overrides were allowed. Migrate their setting and
 * override allowlist while preserving the rest of the account's current agent configuration. */
async function ensureAgentNoThinkingFiller(cfg: AgentConfig, agentId: string, log: (m: string) => void): Promise<void> {
  try {
    const get = await elGet(cfg, `/v1/convai/agents/${encodeURIComponent(agentId)}`);
    if (!get.ok) throw await elErr('agent config', get);
    const current = await get.json() as Record<string, any>;
    const conversation = current.conversation_config ?? {};
    const turn = conversation.turn ?? {};
    const tts = conversation.tts ?? {};
    const soft = turn.soft_timeout_config ?? {};
    const platform = current.platform_settings ?? {};
    const overrides = platform.overrides ?? {};
    const callOverrides = overrides.conversation_config_override ?? {};
    const turnOverrides = callOverrides.turn ?? {};
    const hasSpeakerLabels = Array.isArray(tts.supported_voices) && tts.supported_voices.length > 0;
    if (Number(soft.timeout_seconds) <= 0 && turnOverrides.soft_timeout_config?.timeout_seconds === true && !hasSpeakerLabels) return;
    const { supported_voices: _speakerLabels, ...cleanTts } = tts;
    const updatedConversation = {
      ...conversation,
      tts: cleanTts,
      turn: { ...turn, soft_timeout_config: { ...soft, timeout_seconds: -1 } },
    };
    const updatedPlatform = {
      ...platform,
      overrides: {
        ...overrides,
        conversation_config_override: {
          ...callOverrides,
          turn: { ...turnOverrides, soft_timeout_config: { ...(turnOverrides.soft_timeout_config ?? {}), timeout_seconds: true } },
        },
      },
    };
    const patch = await (cfg.fetchImpl ?? fetch)(`${cfg.baseUrl}/v1/convai/agents/${encodeURIComponent(agentId)}`, {
      method: 'PATCH', headers: { 'xi-api-key': cfg.key, 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_config: updatedConversation, platform_settings: updatedPlatform }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!patch.ok) throw await elErr('agent config update', patch);
    log('[live] existing agent updated: thinking filler disabled');
  } catch (e) { log(`[live] existing agent filler sozlamasi yangilanmadi: ${(e as Error).message.slice(0, 120)}`); }
}

/** Shu kalit hisobidagi agent ID: berilgan ID → nomi bo'yicha → yangisini yaratish. Natija keshlanadi; xatodan keyin 60 s kutiladi. */
export function resolveAgent(cfg: AgentConfig, log: (m: string) => void = console.log): Promise<string> {
  if (cfg.resolved) return cfg.resolved;
  if (cfg.resolveFailedAt && Date.now() - cfg.resolveFailedAt < RESOLVE_RETRY_MS && cfg.resolveError) return Promise.reject(cfg.resolveError);
  const p = findOrCreateAgent(cfg, log).then(async (id) => { await Promise.all([ensureAgentNoThinkingFiller(cfg, id, log), resolveVoice(cfg, 'male', log), resolveVoice(cfg, 'female', log)]); return id; });
  cfg.resolved = p;
  p.catch((e: Error) => { if (cfg.resolved === p) { cfg.resolved = null; cfg.resolveFailedAt = Date.now(); cfg.resolveError = e; } });
  return p;
}

/** Server kalit bilan bir martalik imzolangan WebSocket manzilini oladi (kalit brauzerga ham, WS manziliga ham tushmaydi). */
export async function signedUrl(cfg: AgentConfig, timeoutMs = 5000, log: (m: string) => void = console.log): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const id = await resolveAgent(cfg, log);
    const r = await elGet(cfg, `/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(id)}`, timeoutMs);
    if (r.status === 404 && attempt === 0) { cfg.resolved = null; if (id === cfg.agentId) cfg.agentId = ''; continue; } // agent o'chirilgan — qayta topamiz/yaratamiz
    if (!r.ok) throw await elErr('signed-url', r);
    const j = await r.json() as { signed_url?: string };
    if (!j.signed_url || !/^wss?:\/\//.test(j.signed_url)) throw new Error('signed-url: javobda manzil yo‘q');
    return j.signed_url;
  }
}

/** O'quvchi interfeysi tili → agent tili (ASR/TTS). Ingliz interfeysi — o'zbekcha (Sellzen standarti, NATIVE_STT_CODE bilan bir xil). */
export function agentLanguage(lang: string): string {
  return ['uz', 'ru', 'kk', 'ky', 'tg'].includes(lang) ? lang : 'uz';
}

/** Ovozli agent uchun qo'shimcha: javoblar qisqa bo'lsin (kechikish ham, xarajat ham qisqaradi). */
export const AGENT_BREVITY = 'VOICE AGENT NOTE: Aim for 8–24 spoken words in a normal turn. Answer the learner fully first, then add at most one useful correction, joke, or follow-up. Use an open question only when it naturally advances the conversation; never reduce a meaningful answer to “yes/no”, and never pad the reply with greetings, repeated praise, filler, or a second explanation. Go longer only when the learner asks for an explanation, story, or example. Keep the selected character unmistakable within this length.';

/** Bosib-gapirish rejimida tugma qo'yilgach agentga jimlik yuboriladi (100 ms, 16 kHz PCM16 = 3200 bayt): navbat tugashi tez aniqlanadi. */
const SILENCE = Buffer.alloc(3200);
const SILENCE_B64 = SILENCE.toString('base64');
/** Ustoz ovozining oxirgi bo'lagidan keyin shuncha ms yangi bo'lak kelmasa — javob tugadi deb hisoblanadi (mijozga `turn`). */
export const TURN_GAP_MS = 900;

export function agentEngine(cfg: AgentConfig): LiveEngine {
  return (client, url, token, d, log, fallback) => handleAgentClient(cfg, client, url, token, d, log, fallback);
}

function handleAgentClient(cfg: AgentConfig, client: WebSocket, url: URL, token: string, d: LiveDeps, log: (m: string) => void, fallback: () => void): void {
  const gate = openCall(client, url, token, d, log);
  if (!gate) return;
  const { who, allowance, lang, tr, send } = gate;
  const ptt = url.searchParams.get('ptt') === '1';
  const ctx = d.context?.(who.id) ?? { firstCall: false, memory: '' };
  const adult = url.searchParams.get('adult') === '1';
  const style = clampStyle(url.searchParams.get('style') ?? (adult ? 2 : 0), adult);
  const female = url.searchParams.get('voice') === 'f';
  const cont = url.searchParams.get('cont') === '1';
  // asr: true — agentga o'quvchi gapi matn bo'lib boradi (ElevenLabs o'zi tanidi), ko'rsatma shunga mos
  const systemText = `${d.prompt({ adult, native: d.native(lang), level: url.searchParams.get('level'), firstCall: ctx.firstCall, memory: ctx.memory, style, ptt, asr: true })}\n\n${AGENT_BREVITY}`;

  const turns: { who: 'learner' | 'coach'; text: string }[] = [];
  const addText = (w: 'learner' | 'coach', t: string) => { const last = turns[turns.length - 1]; if (last && last.who === w) last.text = `${last.text} ${t}`.slice(-600); else turns.push({ who: w, text: t.slice(0, 600) }); if (turns.length > 80) turns.shift(); };
  let learnerCtx: LearnerCtx | null = null;
  let ctxResolve: () => void = () => undefined;
  const ctxWait: Promise<void> = url.searchParams.get('ctx') === '1' ? new Promise<void>((r) => { ctxResolve = r; const t = setTimeout(r, 800); t.unref?.(); }) : Promise.resolve();
  const early: RawData[] = []; // tayyor bo'lguncha kelgan JSON xabarlar — Gemini'ga o'tilsa qayta beriladi
  const pending: Buffer[] = []; // tayyor bo'lguncha kelgan ovoz (qo'lsiz rejim)

  let upstream: WebSocket | null = null, ready = false, closed = false, handedOver = false;
  let readyTimer: NodeJS.Timeout | null = null, pump: NodeJS.Timeout | null = null, actTimer: NodeJS.Timeout | null = null, holdTimer: NodeJS.Timeout | null = null, activityPing: NodeJS.Timeout | null = null, turnTimer: NodeJS.Timeout | null = null, idleTimer: NodeJS.Timeout | null = null;
  let inAct = false, actMsgs = 0, wrapSent = false, navSent = false, learnerBuf = '';
  // Ustoz javobi: agentning event_id raqamlari. dropUpTo — shu raqamgacha bo'lgan ovoz tashlanadi (o'quvchi to'xtatdi / noto'g'ri til)
  let speaking = false, lastAudioId = -1, dropUpTo = -1, emo: LiveEmotion = 'neutral', wrongCount = 0;
  let releasedAt = 0, playEnd = 0, conversationId = '';
  const st = { acts: 0, taps: 0, replies: 0, replyWords: 0, maxReplyWords: 0, replyChars: 0, audioSec: 0, emo: {} as Record<string, number>, waits: [] as number[], asrMs: [] as number[], gaps: 0, leadMs: 0, srvGaps: 0, interrupts: 0 };
  const started = Date.now();

  const up = (o: Record<string, unknown>) => { if (upstream?.readyState === WebSocket.OPEN) upstream.send(JSON.stringify(o)); };
  const say = (text: string) => up({ type: 'user_message', text });
  const clearTimers = () => {
    for (const t of [readyTimer, pump, actTimer, holdTimer, activityPing, turnTimer, idleTimer, wrapTimer, capWait]) if (t) clearTimeout(t);
    clearTimeout(cap);
    readyTimer = pump = actTimer = holdTimer = activityPing = turnTimer = idleTimer = null;
  };
  const finish = (why: string) => {
    if (closed) return;
    closed = true;
    if (activeCalls.get(who.id) === finish) activeCalls.delete(who.id);
    clearTimers();
    try { upstream?.close(); } catch { /* */ }
    try { client.close(); } catch { /* */ }
    const secs = ready ? (Date.now() - started) / 1000 : 0;
    if (secs > 0) d.onEnd(who.id, secs, AGENT_MODEL, undefined, !who.staff && !who.plan);
    if (turns.filter((t) => t.who === 'learner').length >= 3) { try { d.onTranscript?.(who.id, turns, lang); } catch { /* xotira ixtiyoriy */ } }
    const avgWords = st.replies ? (st.replyWords / st.replies).toFixed(1) : '0';
    log(`[live] ${who.id} ${secs.toFixed(0)}s ${AGENT_MODEL}${conversationId ? ` ${conversationId}` : ''} (${why}) javob=${st.replies} so‘z=${st.replyWords} o‘rtacha=${avgWords} max=${st.maxReplyWords} belgi=${st.replyChars} audio=${st.audioSec.toFixed(1)}s hissiyot=${Object.entries(st.emo).map(([k, v]) => `${k}:${v}`).join(',') || '-'}${wrongCount ? ` til-xato:${wrongCount}` : ''}${ptt ? ` navbat=${st.acts} tegish=${st.taps}` : ''}${st.interrupts ? ` bo‘lindi=${st.interrupts}` : ''}${statLine(st)}`);
  };
  /** Agent tayyor bo'lmasdan ishlamay qoldi: shu mijoz Gemini yo'liga beriladi (o'quvchi qayta ulanmaydi). */
  const handOver = (why: string) => {
    if (closed || handedOver) return;
    log(`[live] agent ishlamadi (${why}) — Gemini'ga o'tildi`);
    if (!cfg.fallback || client.readyState !== WebSocket.OPEN) { send({ type: 'error', code: 503, message: 'Ovozli suhbat hozir ishlamayapti.' }); finish(`agent ${why}`); return; }
    handedOver = true; closed = true;
    if (activeCalls.get(who.id) === finish) activeCalls.delete(who.id);
    clearTimers();
    try { upstream?.removeAllListeners(); upstream?.close(); } catch { /* */ }
    client.removeListener('message', onClientMessage); client.removeListener('close', onClientClose); client.removeListener('error', onClientError);
    fallback();
    for (const m of early) client.emit('message', m, false); // kontekst (ctx) yangi yo'lga ham yetib borsin
  };

  // Chegara (Gemini yo'li bilan bir xil): sessiya — ustoz gapini tugatguncha kutiladi va mijoz o'zi davom ettiradi; daqiqa tugasa — suhbat tugaydi
  const capKind = allowance >= d.cfg.maxSessionSec ? 'session' : 'quota';
  let capWait: NodeJS.Timeout | null = null, capDue = false;
  const capNow = () => { if (closed) return; send({ type: 'limit', kind: capKind, resume: capKind === 'session', message: capKind === 'session' ? tr(lang, 'Suhbat vaqti tugadi — yangi suhbatni boshlashingiz mumkin.') : quotaMessage(tr, lang, who.plan ?? null, false) }); finish('limit'); };
  const cap = setTimeout(() => { if (capKind === 'session' && speaking) { capDue = true; capWait = setTimeout(capNow, 20_000); capWait.unref?.(); return; } capNow(); }, Math.max(1000, allowance * 1000));
  const wrapLead = d.cfg.wrapLeadSec ?? 25;
  const wrapTimer = capKind === 'quota' && allowance > wrapLead + 1 ? setTimeout(() => { if (ready && !closed) { wrapSent = true; say(`(System: the call ends in about ${wrapLead} seconds. Finish your current thought, give ONE short useful tip and say a warm goodbye — do not start a new topic.)`); } }, (allowance - wrapLead) * 1000) : null;
  wrapTimer?.unref?.();

  // Jimlik: o'quvchi tugmani bosmasa/gapirmasa va ustoz ham gapirmasa — agent ulanishi (daqiqasi hisoblanadi) yopiladi.
  // Ilova ochiq qolib, o'quvchi chiqib ketganda suhbat 10 daqiqagacha jimlik bilan davom etib, pul va o'quvchi daqiqasi ketardi.
  const idleMs = Math.max(0, (cfg.idleSec ?? DEFAULT_IDLE_SEC) * 1000);
  const onIdle = () => {
    idleTimer = null;
    if (closed || !ready) return;
    if (inAct || speaking) { touch(); return; }
    send({ type: 'limit', kind: 'session', resume: false, message: tr(lang, 'Suhbat vaqti tugadi — yangi suhbatni boshlashingiz mumkin.') });
    finish('idle');
  };
  /** O'quvchi yoki ustoz faol: jimlik hisobi qaytadan boshlanadi. */
  const touch = () => {
    if (!idleMs || closed) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(onIdle, idleMs); idleTimer.unref?.();
  };

  const maybeNavigate = (text: string) => {
    if (navSent) return;
    const kind = navIntent(text);
    if (!kind) return;
    navSent = true;
    send({ type: 'navigate', route: navRoute(kind, learnerCtx), kind });
  };
  /** Ustoz ovozi tugadi (oxirgi bo'lakdan keyin jimlik): mijozga `turn` — u buferdagi ovozni o'ynab bo'ladi. */
  const endTurn = () => {
    if (!speaking) return;
    speaking = false; playEnd = 0; emo = 'neutral'; learnerBuf = '';
    send({ type: 'turn' });
    if (capDue) { if (capWait) clearTimeout(capWait); capNow(); }
  };
  const armTurnEnd = (ms: number) => { if (turnTimer) clearTimeout(turnTimer); turnTimer = setTimeout(() => { turnTimer = null; endTurn(); }, ms); turnTimer.unref?.(); };
  /** O'quvchi ustozni to'xtatdi yoki javob noto'g'ri tilda: shu javobning qolgan ovozi tashlanadi. */
  const cutReply = () => {
    if (!speaking) return;
    dropUpTo = Math.max(dropUpTo, lastAudioId);
    speaking = false; playEnd = 0; st.interrupts++;
    if (turnTimer) { clearTimeout(turnTimer); turnTimer = null; }
    send({ type: 'interrupted' });
  };

  const connect = async () => {
    let wsUrl: string;
    try { wsUrl = await signedUrl(cfg, 5000, log); } catch (e) { handOver((e as Error).message.slice(0, 120)); return; }
    if (closed) return;
    const voiceId = female ? cfg.voiceFemale : cfg.voiceMale;
    log(`[live] voice selected: ${female ? 'female' : 'male'}${voiceId ? ` (${voiceId})` : ' (agent default)'}`);
    const ws = new WebSocket(wsUrl);
    upstream = ws;
    ws.on('open', () => {
      up({
        type: 'conversation_initiation_client_data',
        conversation_config_override: {
          agent: { prompt: { prompt: systemText }, first_message: '', language: agentLanguage(lang) },
          ...(voiceId ? { tts: { voice_id: voiceId } } : {}),
          turn: { soft_timeout_config: { timeout_seconds: -1 } },
          conversation: { max_duration_seconds: Math.ceil(allowance) + 30 },
        },
        dynamic_variables: { sellzen_player: String(who.id), sellzen_lang: lang },
      });
    });
    ws.on('message', (raw: RawData) => {
      let m: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      try { m = JSON.parse(raw.toString()); } catch { return; }
      switch (m.type) {
        case 'conversation_initiation_metadata': {
          if (ready) return;
          ready = true; if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
          conversationId = String(m.conversation_initiation_metadata_event?.conversation_id ?? '').slice(0, 60);
          send({ type: 'ready', capSec: Math.floor(allowance), ptt, asr: true });
          touch();
          for (const b of pending.splice(0)) up({ user_audio_chunk: b.toString('base64') });
          // Bosib-gapirish: tugma qo'yilgan paytda agentga jimlik oqadi — navbat tugashi tez aniqlanadi va ulanish faol qoladi
          if (ptt) { pump = setInterval(() => { if (!inAct) up({ user_audio_chunk: SILENCE_B64 }); }, 100); pump.unref?.(); }
          void ctxWait.then(() => {
            if (closed) return;
            const kick = cont ? continueKick(learnerCtx?.recent, d.native(lang)) : d.kickoff?.({ firstCall: ctx.firstCall, hasMemory: !!ctx.memory, plan: ctxPrompt(learnerCtx) || undefined, followUp: ctx.followUp, level: url.searchParams.get('level'), native: d.native(lang) }) ?? `(The learner just joined the voice call. Greet them in your style in one or two sentences and ask a question.)${learnerCtx ? `\n${ctxPrompt(learnerCtx)}` : ''}`;
            say(kick);
          });
          return;
        }
        case 'ping': up({ type: 'pong', event_id: m.ping_event?.event_id }); return;
        case 'audio': {
          const ev = m.audio_event ?? {};
          const id = Number(ev.event_id ?? -1);
          if (id <= dropUpTo || !ev.audio_base_64) return;
          lastAudioId = Math.max(lastAudioId, id);
          if (releasedAt) { st.waits.push(Date.now() - releasedAt); releasedAt = 0; }
          speaking = true; touch();
          const pcm = Buffer.from(String(ev.audio_base_64), 'base64');
          st.audioSec += pcm.length / 2 / 24000;
          const now = Date.now(); if (!playEnd) playEnd = now + 200; else if (now > playEnd) { st.srvGaps++; playEnd = now + 200; } playEnd += (pcm.length / 2 / 24000) * 1000;
          if (client.readyState === WebSocket.OPEN) client.send(pcm);
          armTurnEnd(TURN_GAP_MS);
          return;
        }
        case 'agent_response': {
          const text = cleanAgentResponse(m.agent_response_event?.agent_response);
          if (!text) return;
          const id = Number(m.agent_response_event?.event_id ?? -1);
          if (id >= 0 && id <= dropUpTo) return;
          // Noto'g'ri til (odatda o'quvchi gapi noto'g'ri tanilgan): javob to'xtatiladi va ustozga qayta so'rash aytiladi
          if (wrongLanguage(text, lang)) {
            wrongCount++; dropUpTo = Math.max(dropUpTo, id, lastAudioId); speaking = true; cutReply();
            const nat = d.native(lang).replace(/\s*\(.*\)\s*$/, '');
            say(`(System: your last reply was in a forbidden language — the learner's audio was misheard. Speak ONLY English or ${nat}. Now say ONE short line in ${nat}, in your style, that you did not catch that and ask them to say it again (do not tell them to speak louder).)`);
            return;
          }
          const words = text.split(/\s+/u).filter(Boolean).length;
          st.replyWords += words;
          st.maxReplyWords = Math.max(st.maxReplyWords, words);
          st.replyChars += text.length;
          st.replies++;
          send({ type: 'out', text }); addText('coach', text);
          const e = emotionOf(text);
          if (e !== 'neutral' && e !== emo) { emo = e; st.emo[e] = (st.emo[e] ?? 0) + 1; send({ type: 'emotion', value: e }); }
          if (!speaking) armTurnEnd(4000); // ovoz hali kelmagan — kelmasa ham mijoz "o'ylayapman"da qolib ketmasin
          return;
        }
        case 'agent_response_correction': {
          // O'quvchi gapni bo'ldi: ustoz aslida aytgan qism (xotira uchun)
          const t = String(m.agent_response_correction_event?.corrected_agent_response ?? '').trim();
          const last = turns[turns.length - 1];
          if (t && last?.who === 'coach') last.text = t.slice(0, 600);
          return;
        }
        case 'user_transcript': {
          const text = String(m.user_transcription_event?.user_transcript ?? '').trim();
          if (!text) { if (ptt) send({ type: 'noVoice' }); return; }
          send({ type: 'in', text }); addText('learner', text); touch();
          learnerBuf = `${learnerBuf} ${text}`.slice(-300); maybeNavigate(learnerBuf);
          return;
        }
        case 'interruption': { st.interrupts++; const id = Number(m.interruption_event?.event_id ?? lastAudioId); dropUpTo = Math.max(dropUpTo, id); if (speaking) { speaking = false; playEnd = 0; send({ type: 'interrupted' }); } return; }
        default: return;
      }
    });
    ws.on('close', (code: number, reason: Buffer) => {
      if (closed) return;
      const r = reason.toString().slice(0, 200);
      log(`[live] agent yopildi ${code}${r ? `: ${r}` : ''}`);
      if (!ready) { handOver(`close ${code}${r ? ` ${r}` : ''}`); return; }
      // Suhbat o'rtasida uzildi — mijoz o'zi qayta ulanadi va suhbat davom etadi (cont=1)
      send({ type: 'error', code: code === 1011 ? 503 : 502, resume: true, message: 'Aloqa uzildi.' });
      finish(`agent ${code}`);
    });
    ws.on('error', (e: Error) => log(`[live] agent xato: ${e.message.slice(0, 160)}`));
  };

  // Bosib-gapirish: "bosildi" — ovoz agentga oqadi (oqimli tanish), ustoz gapirayotgan bo'lsa — to'xtatiladi; "qo'yib yuborildi" — jimlik, agent darhol javob beradi.
  const setActivity = (on: boolean, discard = false, barge = false) => {
    if (!ptt || !ready || on === inAct || ++actMsgs > 400) return;
    inAct = on; touch();
    if (actTimer) { clearTimeout(actTimer); actTimer = null; }
    if (activityPing) { clearInterval(activityPing); activityPing = null; }
    if (on) {
      if (speaking && barge) cutReply();
      else if (speaking) { if (holdTimer) clearTimeout(holdTimer); holdTimer = setTimeout(() => { holdTimer = null; if (inAct) cutReply(); }, HOLD_MS); holdTimer.unref?.(); }
      // O'quvchi o'ylab, tugmani bosib turib jim qolsa — agent gapni kesib javob boshlamasin
      up({ type: 'user_activity' });
      activityPing = setInterval(() => up({ type: 'user_activity' }), 1000); activityPing.unref?.();
      actTimer = setTimeout(() => setActivity(false), 60_000); actTimer.unref?.();
      return;
    }
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; if (!discard) cutReply(); }
    if (discard) { st.taps++; return; }
    st.acts++; releasedAt = Date.now();
  };

  const onClientMessage = (data: RawData, isBinary: boolean) => {
    if (isBinary) {
      const b = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      if (ptt) { if (inAct && ready) { st.audioSec += b.length / 32000; up({ user_audio_chunk: b.toString('base64') }); } return; }
      if (ready) up({ user_audio_chunk: b.toString('base64') }); else if (pending.length < 50) pending.push(b);
      return;
    }
    if (!ready && early.length < 10) early.push(data);
    try {
      const m = JSON.parse(data.toString()) as { type?: string; on?: unknown; discard?: unknown; barge?: unknown; ctx?: unknown; gaps?: unknown; leadMs?: unknown };
      if (m.type === 'end') finish('client');
      else if (m.type === 'activity') setActivity(m.on === true, m.on !== true && m.discard === true, m.on === true && m.barge === true);
      else if (m.type === 'stats') { const g = Number(m.gaps), l = Number(m.leadMs); if (Number.isFinite(g) && g >= 0 && g < 10_000) st.gaps = Math.max(st.gaps, Math.floor(g)); if (Number.isFinite(l) && l >= 0 && l < 5000) st.leadMs = Math.round(l); }
      else if (m.type === 'ctx' && !learnerCtx) {
        learnerCtx = sanitizeCtx(m.ctx); ctxResolve();
        // Kontekst kech kelsa (kickoff yuborilgan) — agentga jimgina qo'shiladi
        if (ready && learnerCtx) { const c = ctxPrompt(learnerCtx); if (c) up({ type: 'contextual_update', text: c }); }
      }
    } catch { /* */ }
  };
  const onClientClose = () => finish('client-close');
  const onClientError = () => finish('client-error');
  client.on('message', onClientMessage);
  client.on('close', onClientClose);
  client.on('error', onClientError);
  activeCalls.set(who.id, finish);
  readyTimer = setTimeout(() => { readyTimer = null; if (!ready) handOver('ready-timeout'); }, cfg.readyTimeoutMs);
  readyTimer.unref?.();
  void connect();
}
