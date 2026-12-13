import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket, WebSocketServer } from 'ws';
import { attachLive, ensureLiveTable, liveConfigFromEnv } from './live';
import { agentConfigFromEnv, agentEngine, agentLanguage, AGENT_BREVITY, AGENT_MODEL, TURN_GAP_MS, type AgentConfig } from './liveAgent';

// Sozlama: agent ID va kalit bo'lsa yoqiq; LIVE_ENGINE=gemini — eski yo'l; kalit ELEVENLABS_API_KEY'dan ham olinadi
assert.equal(agentConfigFromEnv({}), null);
assert.equal(agentConfigFromEnv({ ELEVENLABS_AGENT_ID: 'agent_x' }), null, 'kalitsiz — o‘chiq');
const ec = agentConfigFromEnv({ ELEVENLABS_AGENT_ID: 'agent_x', ELEVENLABS_API_KEY: 'sk' })!;
assert.equal(ec.agentId, 'agent_x'); assert.equal(ec.key, 'sk'); assert.equal(ec.fallback, true); assert.equal(ec.baseUrl, 'https://api.elevenlabs.io'); assert.equal(ec.voiceFemale, null);
assert.equal(agentConfigFromEnv({ ELEVENLABS_AGENT_ID: 'agent_x', ELEVENLABS_API_KEY: 'sk', ELEVENLABS_AGENT_KEY: 'ak' })!.key, 'ak', 'alohida agent kaliti ustun');
assert.equal(agentConfigFromEnv({ ELEVENLABS_AGENT_ID: 'agent_x', ELEVENLABS_API_KEY: 'sk', LIVE_ENGINE: 'gemini' }), null, 'LIVE_ENGINE=gemini — eski yo‘l');
assert.equal(agentConfigFromEnv({ ELEVENLABS_AGENT_ID: 'agent_x', ELEVENLABS_API_KEY: 'sk', LIVE_AGENT_FALLBACK: '0' })!.fallback, false);
assert.equal(agentLanguage('ru'), 'ru'); assert.equal(agentLanguage('tg'), 'tg'); assert.equal(agentLanguage('en'), 'uz', 'ingliz interfeysi — o‘zbekcha (standart)');

// Soxta ElevenLabs: imzolangan manzil (HTTP) + agent WebSocket'i
const agentWs = new WebSocketServer({ port: 0 });
await new Promise((r) => agentWs.once('listening', r));
const agentPort = (agentWs.address() as { port: number }).port;
let signedStatus = 200; const signedKeys: string[] = [];
const elHttp = createServer((q, s) => {
  signedKeys.push(String(q.headers['xi-api-key'] ?? ''));
  if (!q.url?.startsWith('/v1/convai/conversation/get-signed-url?agent_id=agent_test')) { s.statusCode = 404; s.end(); return; }
  if (signedStatus !== 200) { s.statusCode = signedStatus; s.end('{"detail":"quota_exceeded"}'); return; }
  s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ signed_url: `ws://127.0.0.1:${agentPort}/v1/convai/conversation?agent_id=agent_test&conversation_signature=sig` }));
});
await new Promise<void>((r) => elHttp.listen(0, '127.0.0.1', () => r()));
const elPort = (elHttp.address() as { port: number }).port;

type Seen = { init?: any; userMessages: string[]; audioChunks: number; silenceChunks: number; activity: number; pongs: unknown[]; contextual: string[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
const seen: Seen[] = [];
const pcmB64 = (n: number) => Buffer.alloc(n, 1).toString('base64');
let mode: 'normal' | 'wrong' | 'slow' = 'normal';
agentWs.on('connection', (ws) => {
  const me: Seen = { userMessages: [], audioChunks: 0, silenceChunks: 0, activity: 0, pongs: [], contextual: [] }; seen.push(me);
  let eid = 0, answered = false;
  const reply = (text: string, chunks: number, gapMs = 0) => {
    const id = ++eid;
    ws.send(JSON.stringify({ type: 'agent_response', agent_response_event: { agent_response: text, event_id: id } }));
    for (let i = 0; i < chunks; i++) setTimeout(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'audio', audio_event: { audio_base_64: pcmB64(480), event_id: id } })); }, i * gapMs);
    return id;
  };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === 'conversation_initiation_client_data') {
      me.init = m;
      ws.send(JSON.stringify({ type: 'conversation_initiation_metadata', conversation_initiation_metadata_event: { conversation_id: 'conv_1', agent_output_audio_format: 'pcm_24000', user_input_audio_format: 'pcm_16000' } }));
      ws.send(JSON.stringify({ type: 'ping', ping_event: { event_id: 42, ping_ms: 10 } }));
      return;
    }
    if (m.type === 'pong') { me.pongs.push(m.event_id); return; }
    if (m.type === 'user_activity') { me.activity++; return; }
    if (m.type === 'contextual_update') { me.contextual.push(m.text); return; }
    if (m.type === 'user_message') {
      me.userMessages.push(m.text);
      if (me.userMessages.length === 1) reply(mode === 'slow' ? 'Hello my friend, tell me about your day, what did you do today, and why?' : 'Salom! Bugun nima qilding?', mode === 'slow' ? 20 : 2, mode === 'slow' ? 100 : 0);
      return;
    }
    if (m.user_audio_chunk) {
      const b = Buffer.from(m.user_audio_chunk, 'base64');
      if (b.every((x) => x === 0)) { me.silenceChunks++; return; }
      me.audioChunks++;
      if (answered) return; answered = true;
      ws.send(JSON.stringify({ type: 'user_transcript', user_transcription_event: { user_transcript: 'I go school yesterday' } }));
      if (mode === 'wrong') reply('Hola, ¿cómo estás? Muy bien, gracias', 3);
      else reply('Hahaha! Not I go — I went! Say it again?', 2);
    }
  });
});

// Soxta Gemini (zaxira yo'li): faqat sozlash va salomlashish
const gem = new WebSocketServer({ port: 0 });
await new Promise((r) => gem.once('listening', r));
const gemTexts: string[] = [];
gem.on('connection', (ws) => ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.setup) { ws.send(JSON.stringify({ setupComplete: {} })); return; }
  if (m.clientContent) gemTexts.push(m.clientContent.turns[0].parts[0].text);
}));

const db = new DatabaseSync(':memory:'); ensureLiveTable(db);
const cfg = { ...liveConfigFromEnv('AQ.k', {})!, url: `ws://127.0.0.1:${(gem.address() as { port: number }).port}`, fallbackModel: null };
const agent: AgentConfig = { key: 'sk_test', agentId: 'agent_test', voiceMale: null, voiceFemale: 'voice_f', pricePerMin: 0.1, baseUrl: `http://127.0.0.1:${elPort}`, readyTimeoutMs: 3000, fallback: true };
const ended: { pid: number; secs: number; model: string }[] = []; const logs: string[] = []; const prompts: { ptt: boolean; asr: boolean }[] = [];
const http = createServer((_q, s) => { s.end(); });
attachLive(http, {
  db, cfg,
  auth: (t) => (t === 'good' ? { id: 7, staff: false, subscriberLeftSec: 600, plan: 'exam' } : null),
  prompt: (o) => { prompts.push({ ptt: o.ptt, asr: o.asr }); return `SYS native=${o.native}`; },
  native: (l) => (l === 'ru' ? 'Russian' : 'Uzbek'),
  onEnd: (pid, secs, model) => { ended.push({ pid, secs, model }); },
  log: (m) => { logs.push(m); },
}, agentEngine(agent));
await new Promise<void>((r) => http.listen(0, '127.0.0.1', () => r()));
const port = (http.address() as { port: number }).port;
const open = (q: string) => new WebSocket(`ws://127.0.0.1:${port}/api/ai/live?${q}`, ['sellzen.v1', 'tk.good']);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 1) Bosib-gapirish: ready (asr) → salom → tugma bosiladi, ovoz agentga oqadi → tanish (in) → javob (out, hissiyot, ovoz) → turn
{
  const ws = open('lang=uz&ptt=1&level=B1&voice=f');
  const events: string[] = []; let audioBytes = 0; let turns = 0;
  await new Promise<void>((resolve) => {
    ws.on('message', (d, bin) => {
      if (bin) { audioBytes += (d as Buffer).length; return; }
      const m = JSON.parse(d.toString()); events.push(m.type);
      if (m.type === 'ready') assert.deepEqual([m.ptt, m.asr], [true, true], 'agent yo‘li: navbat serverda tanib bo‘linadi');
      if (m.type === 'turn' && ++turns === 1) { // salomdan keyin o'quvchi gapiradi
        ws.send(JSON.stringify({ type: 'activity', on: true }));
        ws.send(Buffer.alloc(3200, 7), { binary: true });
        setTimeout(() => ws.send(JSON.stringify({ type: 'activity', on: false })), 50);
      }
      if (m.type === 'turn' && turns === 2) resolve();
    });
  });
  const me = seen[0]!;
  assert.equal(signedKeys[0], 'sk_test', 'imzolangan manzil server kaliti bilan olinadi');
  const ov = me.init.conversation_config_override;
  assert.ok(ov.agent.prompt.prompt.startsWith('SYS native=Uzbek') && ov.agent.prompt.prompt.includes(AGENT_BREVITY), 'Sellzen ko‘rsatmasi + qisqa javob eslatmasi');
  assert.equal(ov.agent.language, 'uz'); assert.equal(ov.agent.first_message, ''); assert.equal(ov.tts.voice_id, 'voice_f', 'ayol ovozi');
  assert.ok(ov.conversation.max_duration_seconds >= 600);
  assert.deepEqual(prompts[0], { ptt: true, asr: true });
  assert.deepEqual(me.pongs, [42], 'ping — pong');
  assert.equal(me.userMessages.length, 1, 'ustoz suhbatni o‘zi boshlaydi (kickoff)');
  assert.equal(me.audioChunks, 1, 'bosilgan paytdagi ovoz agentga bordi');
  assert.ok(me.activity >= 1, 'bosib turilganda agent gapni kesmasin (user_activity)');
  assert.ok(events.includes('in') && events.includes('out') && events.includes('emotion'));
  assert.equal(audioBytes, 4 * 480, 'ustoz ovozi mijozga uzatildi');
  await wait(250);
  assert.ok(me.silenceChunks > 0, 'qo‘yib yuborilgach jimlik oqadi (navbat tez tugaydi)');
  ws.send(JSON.stringify({ type: 'end' }));
  await new Promise((r) => ws.on('close', r));
  await wait(30);
  assert.equal(ended.length, 1); assert.equal(ended[0]!.model, AGENT_MODEL); assert.equal(ended[0]!.pid, 7);
  assert.ok(logs.some((l) => l.includes('conv_1')), 'jurnalda suhbat raqami');
}

// 2) O'quvchi ustozni to'xtatadi (barge): mijozga `interrupted`, shu javobning qolgan ovozi tashlanadi
{
  mode = 'slow';
  const ws = open('lang=uz&ptt=1');
  let audioAfterCut = 0, cut = false, chunks = 0;
  await new Promise<void>((resolve) => {
    ws.on('message', (d, bin) => {
      if (bin) { if (cut) audioAfterCut++; else if (++chunks === 3) ws.send(JSON.stringify({ type: 'activity', on: true, barge: true })); return; }
      const m = JSON.parse(d.toString());
      if (m.type === 'interrupted') { cut = true; setTimeout(resolve, 600); }
    });
  });
  assert.equal(audioAfterCut, 0, 'to‘xtatilgan javobning ovozi endi kelmaydi');
  ws.close(); await wait(50);
}

// 3) Ustoz ruxsat etilmagan tilda javob berdi: ovoz to'xtatiladi, ustozga qayta so'rash ko'rsatmasi boradi
{
  mode = 'wrong';
  const ws = open('lang=uz&ptt=1');
  const events: string[] = []; let turns = 0;
  await new Promise<void>((resolve) => {
    ws.on('message', (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d.toString()); events.push(m.type);
      if (m.type === 'turn' && ++turns === 1) { ws.send(JSON.stringify({ type: 'activity', on: true })); ws.send(Buffer.alloc(3200, 7), { binary: true }); ws.send(JSON.stringify({ type: 'activity', on: false })); }
      if (m.type === 'interrupted') setTimeout(resolve, 300);
    });
  });
  const me = seen[seen.length - 1]!;
  assert.ok(me.userMessages.some((t) => t.includes('forbidden language')), 'qayta so‘rash ko‘rsatmasi');
  assert.ok(!events.slice(events.indexOf('interrupted')).includes('out'), 'noto‘g‘ri tildagi matn ekranga chiqmadi');
  ws.close(); await wait(50); mode = 'normal';
}

// 4) Agent ishlamadi (kredit tugagan — 402): o'quvchi sezmaydi, shu ulanish Gemini yo'liga o'tadi; kontekst (ctx) ham yetib boradi
{
  signedStatus = 402;
  const ws = open('lang=uz&ptt=1&ctx=1');
  ws.on('open', () => ws.send(JSON.stringify({ type: 'ctx', ctx: { level: 'B2', today: [], weak: [], done: [] } })));
  const m = await new Promise<Record<string, unknown>>((r) => ws.on('message', (d, bin) => { if (!bin) r(JSON.parse(d.toString())); }));
  assert.equal(m.type, 'ready', 'Gemini zaxirasi ishga tushdi');
  await wait(300);
  assert.ok(gemTexts.some((t) => t.includes('level B2')), 'kontekst Gemini yo‘liga ham uzatildi');
  assert.ok(logs.some((l) => l.includes('Gemini\'ga o\'tildi')));
  ws.close(); await wait(50);
  signedStatus = 200;
}

assert.ok(TURN_GAP_MS >= 500 && TURN_GAP_MS <= 1500);
http.close(); elHttp.close(); agentWs.close(); gem.close();
console.log('liveAgent: OK');
process.exit(0);
