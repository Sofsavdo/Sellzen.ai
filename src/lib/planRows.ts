// Tarif kartalari uchun bir xil qatorlar (Free · Starter · Premium · VIP): har kartada bir xil tartib — solishtirish oson.
// Raqamlar admin paneldagi limitlardan (FREE_INFO va SALE_PLANS serverdan yangilanadi), shuning uchun e'lon qilingan va haqiqiy limit bir xil.
import { BookOpen, Bot, Globe2, Target, Sparkles } from 'lucide-react';
import { FREE_INFO, SALE_PLANS, type PlanId } from '../config';
import { L } from '../i18n';

export type Tier = 'free' | PlanId;
export interface PlanRow { key: string; icon: typeof Bot; label: string; value: string; /** oldingi tarifdan yaxshiroq */ up: boolean; /** bu tarifda yo'q yoki cheklangan */ weak?: boolean }

const plan = (id: PlanId) => SALE_PLANS.find((p) => p.id === id)!;

function values(t: Tier): Record<string, { v: string; weak?: boolean }> {
  const f = FREE_INFO;
  // Limit 0 bo'lsa "haftasiga 0 Writing + 0 Speaking" emas, oddiy "yo‘q" — kartada nol imkoniyat sifatida ko'rinmasin.
  const none = { v: L('faqat tarifda'), weak: true }; // «yo‘q» — «ishlamayapti» deb o'qilardi
  const freeAi = f.writingPerWeek > 0 || f.speakingPerWeek > 0 ? { v: L('haftasiga {0} Writing + {1} Speaking', [f.writingPerWeek, f.speakingPerWeek]), weak: true } : none;
  const ai = (id: PlanId) => { const p = plan(id); return p.writing > 0 || p.speaking > 0 ? { v: L('oyiga {0} Writing + {1} Speaking', [p.writing, p.speaking]) } : freeAi; };
  const voice = (id: PlanId) => { const p = plan(id); return { v: p.voiceDaily ? L('kuniga {0} daqiqa', [p.voiceDaily]) : L('oyiga {0} daqiqa', [p.voiceMin]) }; };
  const per = f.windowHours >= 24 ? L('kuniga {0} ta yangi dars', [f.lessonsPerDay]) : L('har {0} soatda {1} ta yangi dars', [f.windowHours, f.lessonsPerDay]); // admin paneldagi oyna (ilgari «5 soat» qattiq yozilgan edi)
  // Admin bepul darslarni 0 qilsa — «har 12 soatda 0 ta yangi dars» emas: darslar faqat tarifda, imtihonda faqat mock testlar
  const noFree = f.lessonsPerDay <= 0;
  const dailyOne = noFree ? none : { v: per, weak: true };
  const examFree = { v: noFree ? L('Mock testlar') : L('mock testlar + {0}', [per]), weak: true };
  if (t === 'free') return {
    en: dailyOne, lang: { v: L('boshlanish bepul'), weak: true }, exam: examFree,
    ai: freeAi, voice: f.liveMinutesPerWeek > 0 ? { v: L('haftasiga {0} daqiqa', [f.liveMinutesPerWeek]), weak: true } : { v: L('daqiqa paketi bilan'), weak: true }, // bepul o'quvchi ham 5/15 daqiqalik paket oladi (#367)
  };
  if (t === 'general') return { en: { v: L('cheksiz') }, lang: { v: L('hammasi ochiq') }, exam: examFree, ai: ai('general'), voice: voice('general') };
  return { en: { v: L('cheksiz') }, lang: { v: L('hammasi ochiq') }, exam: { v: L('to‘liq tayyorgarlik') }, ai: ai(t), voice: voice(t) };
}

const ORDER: Tier[] = ['free', 'general', 'all', 'premium'];
const META: { key: string; icon: typeof Bot; label: () => string }[] = [
  { key: 'en', icon: BookOpen, label: () => L('Ingliz tili (A1–C2)') },
  { key: 'lang', icon: Globe2, label: () => L('Chet tillari: nemis, koreys, rus, turk') },
  { key: 'exam', icon: Target, label: () => L('Imtihonlar: IELTS, CEFR, SAT') },
  { key: 'ai', icon: Sparkles, label: () => L('AI baholash: Writing + Speaking') },
  { key: 'voice', icon: Bot, label: () => L('Sellzen ustoz: ovozli suhbat') },
];

/** Tarif qatorlari: `up` — oldingi (arzonroq) tarifdagidan farqli va yaxshiroq qiymat (kartada ajratib ko'rsatiladi). */
export function planRows(t: Tier): PlanRow[] {
  const cur = values(t);
  const i = ORDER.indexOf(t);
  const prev = i > 0 ? values(ORDER[i - 1]!) : null;
  return META.map((m) => ({ key: m.key, icon: m.icon, label: m.label(), value: cur[m.key]!.v, weak: cur[m.key]!.weak, up: !!prev && prev[m.key]!.v !== cur[m.key]!.v }));
}

/** Kim uchun (bir qator, kartaning tepasida). */
export const planFor = (t: Tier): string => ({
  free: L('Sinab ko‘rish uchun'),
  general: L('Har kuni o‘rganish va chet tillari uchun'),
  all: L('IELTS, CEFR yoki SAT topshiradiganlar uchun'),
  premium: L('Ustoz bilan har kuni gapirish uchun'),
} as Record<Tier, string>)[t];
