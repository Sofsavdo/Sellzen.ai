import { examSessionFor } from './fullExam';
import { getAccount } from './account';
import type { Reaction } from '../content/roasts';
import { L } from '../i18n';

export interface Evaluation {
  bands: Record<string, number | null>;
  overall: number;
  strengths: string[];
  improve: string[];
  corrections: { said: string; better: string; why?: string; criterion?: 'task' | 'coherence' | 'lexical' | 'grammar' | 'fluency' }[];
  /** Bandni eng ko'p tushirayotgan mezon va +0.5 uchun aniq qadam */
  focus?: string;
  /** Talaffuz: AI ovozni eshitib topgan aniq so'z xatolari */
  pron?: { word: string; heard?: string; target?: string; tip: string }[];
}

let statusP: Promise<boolean> | null = null;
/** Server AI yoqilganmi (kalit sozlanganmi). Natija keshlanadi. */
export function aiEnabled(): Promise<boolean> {
  statusP ??= fetch('/api/ai/status').then((r) => r.json()).then((j: { enabled?: boolean }) => !!j.enabled).catch(() => false);
  return statusP;
}

async function post<T>(path: string, body: Record<string, unknown>, timeoutMs: number): Promise<T> {
  const a = getAccount();
  if (!a) throw new Error(L('AI uchun avval hisobingizga kiring'));
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: a.token, ...body }), signal: ctl.signal });
    const j = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw Object.assign(new Error(j.error ?? L('Xato {0}', [res.status])), { status: res.status });
    return j;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error(L('AI javob bermadi'));
    throw e;
  } finally { clearTimeout(t); }
}

/** Suhbat paytida: xato bo'lsa null qaytaradi, shunda skriptdagi savol ishlatiladi. */
/** `closed` — AI savollari bu o'quvchiga yopiq (402: tarif yo'q / 429: limit tugagan): suhbat oxirigacha qayta so'ralmaydi. */
export async function aiFollowup(question: string, answer: string, level = 0): Promise<{ question: string | null; reaction: Reaction | null; closed?: boolean }> {
  try { return await post<{ question: string | null; reaction: Reaction | null }>('/api/ai/followup', { question, answer, level }, 7000); } catch (e) {
    const st = (e as { status?: number }).status;
    return { question: null, reaction: null, closed: st === 402 || st === 429 };
  }
}
/** Speaking baho. audio berilsa (javoblarning ovozi) — AI ovozni eshitib Pronunciation'ni ham baholaydi; ovoz serverda saqlanmaydi. */
export async function aiEvaluateSpeaking(turns: { q: string; text: string }[], audio?: { turn: number; mime: string; data: string }[]): Promise<Evaluation> {
  const examSessionId = examSessionFor('speaking');
  if (!audio?.length) return post('/api/ai/speaking', { turns, examSessionId }, 30_000);
  const a = getAccount();
  if (!a) throw new Error(L('AI uchun avval hisobingizga kiring'));
  const res = await fetch('/api/ai/speaking', { method: 'POST', headers: { 'content-type': 'application/json', 'x-token': a.token }, body: JSON.stringify({ turns, audio, examSessionId }), signal: AbortSignal.timeout(60_000) })
    .catch(() => { throw new Error(L('AI javob bermadi')); });
  const j = (await res.json().catch(() => ({}))) as Evaluation & { error?: string };
  if (!res.ok) throw new Error(j.error ?? L('Xato {0}', [res.status]));
  return j;
}

/** Ovoz bo'laklarini base64 ga o'giradi: har biri ≤ ~1,4 MB, jami ≤ ~5,5 MB (kattalari tashlanadi — baho matn bo'yicha ham ishlaydi). */
export async function packAudio(clips: { turn: number; blob: Blob; mime: string }[]): Promise<{ turn: number; mime: string; data: string }[]> {
  const out: { turn: number; mime: string; data: string }[] = []; let total = 0;
  for (const c of clips) {
    if (c.blob.size < 500 || c.blob.size > 1_400_000 || total + c.blob.size > 5_500_000) continue;
    const data = await new Promise<string>((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] ?? ''); r.onerror = () => resolve(''); r.readAsDataURL(c.blob); });
    if (!data) continue;
    total += c.blob.size; out.push({ turn: c.turn, mime: c.mime.split(';')[0]!, data });
  }
  return out;
}
export const aiEvaluateWriting = (task: 1 | 2, prompt: string, text: string): Promise<Evaluation> => post('/api/ai/writing', { task, prompt, text, examSessionId: examSessionFor('writing') }, 30_000);

export interface LessonFeedback { feedback: string; better: string; level: string | null; left: number }
/** Dars ichidagi yozma topshiriq uchun Sellzen fikri: bitta qisqa so'rov (server kunlik chegarasi bilan). Xatoda xabar bilan tashlaydi. */
export const aiLessonFeedback = (target: string, text: string, level?: string | null): Promise<LessonFeedback> => post('/api/ai/lesson', { target, text, level: level ?? undefined }, 20_000);
