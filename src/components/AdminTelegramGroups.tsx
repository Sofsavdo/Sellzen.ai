import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

interface GroupConfig {
  chatRef: string; channelRef: string; enabled: boolean; deleteService: boolean; requireSubscription: boolean;
  blockLinks: boolean; blockedWords: string[]; rewardEnabled: boolean; holdDays: number; discountDays: number;
  winnersEnabled: boolean; winnersWeekday: number; winnersHour: number;
  tiers: Tier[]; quizQuestions: { prompt: string; options: string[]; answerIndex: number; explanation: string }[]; members?: number; qualified?: number;
  topInviters?: { tgId: number; name: string; joined: number; qualified: number; rewardedAt: number | null }[];
  botGroupAdmin?: boolean; canDeleteMessages?: boolean; canRestrictMembers?: boolean; canInviteUsers?: boolean; botChannelAdmin?: boolean;
}
interface Tier { members: number; days: number; voiceMin: number; discountPct: number }
type QuizQ = GroupConfig['quizQuestions'][number];
const emptyQ = (): QuizQ => ({ prompt: '', options: ['', ''], answerIndex: 0, explanation: '' });
const STARTER_PRESETS = [0, 7, 30, 90, 180];
interface WebhookStatus { checked: boolean; configured: boolean; pendingUpdates: number; lastError: string | null; allowedUpdates: string[] }

async function call<T>(init?: RequestInit, path = '/api/admin/telegram-groups'): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as T;
}

type DailyKind = 'invite' | 'mock' | 'lesson' | 'game' | 'iq' | 'blitz' | 'q_blank' | 'q_tr';
interface DailySettings { enabled: boolean; hours: number[]; group: boolean; channel: boolean }
interface DailyData {
  settings: DailySettings;
  preview: { kind: DailyKind; text: string; buttons: string[]; next: { day: string; hour: number; kind: DailyKind }[] };
  rights: { channelRef: string; admin: boolean; canPost: boolean; canDelete: boolean } | null;
  stats?: DailyStats;
}
interface DailyStats {
  days: number;
  posts: { id: string; day: string; target: 'group' | 'channel'; kind: DailyKind; at: number; answers: number; correct: number; clicks: number }[];
  kinds: { kind: DailyKind; posts: number; answers: number; clicks: number }[];
  totals: { posts: number; answers: number; correct: number; clicks: number };
}
const dailyKindLabel = (k: DailyKind): string => ({
  invite: L('Do‘st taklif qilish'), mock: L('Mock test'), lesson: L('Dars boshlash'), game: L('Guruhda o‘yin'),
  iq: L('IQ test'), blitz: L('Blits o‘yini'), q_blank: L('Savol: bo‘sh joyni to‘ldir'), q_tr: L('Savol: tarjima'),
})[k];

const isQuestion = (k: DailyKind) => k === 'q_blank' || k === 'q_tr';
/** Toshkent vaqti (UTC+5), «12-15 15:00». */
const tashTime = (at: number) => { const d = new Date(at + 5 * 3_600_000); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const perPost = (n: number, posts: number) => posts ? (n / posts).toFixed(1) : '0';

function DailyStatsBlock({ stats }: { stats: DailyStats }) {
  if (!stats.posts.length) return <p className="muted" style={{ marginTop: 12 }}>{L('Statistika: hali xabar yuborilmagan.')}</p>;
  const cell = { padding: '4px 8px', textAlign: 'left' as const, borderBottom: '1px solid var(--border, #ddd)' };
  return <div style={{ marginTop: 16 }}>
    <b>{L('Statistika (oxirgi {0} kun)', [stats.days])}</b>
    <p className="muted" style={{ fontSize: 13, margin: '4px 0 8px' }}>{L('Xabarlar: {0} · Javoblar: {1} (to‘g‘ri: {2}) · Tugma orqali kelganlar: {3}', [stats.totals.posts, stats.totals.answers, stats.totals.correct, stats.totals.clicks])}</p>
    <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>{L('«Kelganlar» — xabar tugmasini bosib botga kirgan odamlar, har biri bir xabarga bir marta sanaladi. Guruhdagi o‘yin tugmalari bu yerda sanalmaydi.')}</p>
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
        <thead><tr><th style={cell}>{L('Xabar turi')}</th><th style={cell}>{L('Xabarlar')}</th><th style={cell}>{L('Javob / xabar')}</th><th style={cell}>{L('Kelgan / xabar')}</th></tr></thead>
        <tbody>{stats.kinds.map((k) => <tr key={k.kind}><td style={cell}>{dailyKindLabel(k.kind)}</td><td style={cell}>{k.posts}</td><td style={cell}>{isQuestion(k.kind) ? perPost(k.answers, k.posts) : '—'}</td><td style={cell}>{perPost(k.clicks, k.posts)}</td></tr>)}</tbody>
      </table>
    </div>
    <div style={{ overflowX: 'auto', marginTop: 12 }}>
      <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
        <thead><tr><th style={cell}>{L('Vaqt')}</th><th style={cell}>{L('Qayerga')}</th><th style={cell}>{L('Xabar turi')}</th><th style={cell}>{L('Javoblar (to‘g‘ri)')}</th><th style={cell}>{L('Kelganlar')}</th></tr></thead>
        <tbody>{stats.posts.map((p) => <tr key={p.id}><td style={cell}>{tashTime(p.at)}</td><td style={cell}>{p.target === 'channel' ? L('Kanal') : L('Guruh')}</td><td style={cell}>{dailyKindLabel(p.kind)}</td><td style={cell}>{isQuestion(p.kind) ? `${p.answers} (${p.correct})` : '—'}</td><td style={cell}>{p.clicks}</td></tr>)}</tbody>
      </table>
    </div>
  </div>;
}

function DailyPostCard() {
  const [data, setData] = useState<DailyData | null>(null);
  const [form, setForm] = useState<DailySettings | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hoursText, setHoursText] = useState('');
  const apply = (d: DailyData) => { setData(d); setForm(d.settings); setHoursText(d.settings.hours.join(', ')); };
  useEffect(() => { void call<DailyData>(undefined, '/api/admin/telegram-groups/daily').then(apply).catch((e) => setNote({ ok: false, text: (e as Error).message })); }, []);
  const save = async () => {
    if (!form) return;
    const hours = [...new Set(hoursText.split(/[^0-9]+/).filter(Boolean).map(Number))].sort((a, b) => a - b);
    if (!hours.length || hours.length > 3 || hours.some((h) => h > 23)) { setNote({ ok: false, text: L('1 tadan 3 tagacha soat yozing, har biri 0 dan 23 gacha.') }); return; }
    setBusy(true); setNote(null);
    try { apply(await call<DailyData>({ method: 'PUT', body: JSON.stringify({ ...form, hours }) }, '/api/admin/telegram-groups/daily')); setNote({ ok: true, text: L('Sozlamalar saqlandi.') }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const flag = (key: keyof Omit<DailySettings, 'hours'>, label: string) => form && (
    <label className="limit-row" key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span><b>{label}</b></span>
      <input type="checkbox" role="switch" checked={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.checked })} />
    </label>
  );
  return <section className="card">
    <h3 style={{ marginTop: 0 }}>{L('Kunlik xabar (kanal va guruh)')}</h3>
    <p className="muted">{L('Bot har kuni belgilangan soatlarda kanal va guruhga bittadan xabar yozadi, har safar boshqa xabar: do‘st taklif qilish, mock test, dars, o‘yin, IQ test yoki bitta mini savol. Savolga javobni tugma bilan tanlaydi, to‘g‘ri yoki noto‘g‘riligi faqat bosgan odamga ko‘rinadi. Yangi xabar chiqqanda oldingisi o‘chiriladi.')}</p>
    {note && <p className={note.ok ? 'notice ok' : 'notice'} role="status">{note.text}</p>}
    {!form || !data ? (!note && <p className="muted">{L('Yuklanmoqda…')}</p>) : <>
      {data.rights
        ? <p className={data.rights.admin && data.rights.canPost ? 'muted' : 'notice'}>{L('Kanal')} {data.rights.channelRef}: {L('Kanal admini')} {data.rights.admin ? '✅' : '❌'} · {L('Xabar yozish')} {data.rights.canPost ? '✅' : '❌'} · {L('Xabar o‘chirish')} {data.rights.canDelete ? '✅' : '❌'}</p>
        : <p className="notice">{L('Bot kanaldagi huquqlarini tekshirib bo‘lmadi. Botni kanalga admin qilib, «Xabar yozish» va «Xabarlarni o‘chirish» huquqlarini bering.')}</p>}
      <div className="limit-rows">
        {flag('enabled', L('Kunlik xabarni yoqish'))}
        {flag('channel', L('Kanalga yuborish'))}
        {flag('group', L('Guruhga yuborish'))}
        <label className="limit-row"><b>{L('Soatlar (Toshkent vaqti, ko‘pi bilan 3 ta)')}</b><input value={hoursText} onChange={(e) => setHoursText(e.target.value)} placeholder="10, 15, 20" /></label>
      </div>
      <div style={{ marginTop: 12 }}><b>{L('Navbatdagi xabar: {0}', [dailyKindLabel(data.preview.kind)])}</b>
        <pre style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{data.preview.text}</pre>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{data.preview.buttons.map((b, i) => <span key={i} className="btn sm" aria-hidden="true">{b}</span>)}</div>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 12 }}>{L('Keyingi xabarlar')}: {data.preview.next.map((d) => `${d.day.slice(5)} ${String(d.hour).padStart(2, '0')}:00 ${dailyKindLabel(d.kind)}`).join(' · ')}</p>
      {data.stats && <DailyStatsBlock stats={data.stats} />}
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button></div>
    </>}
  </section>;
}

export function AdminTelegramGroups() {
  const [group, setGroup] = useState<GroupConfig | null>(null);
  const [webhook, setWebhook] = useState<WebhookStatus | null>(null);
  const [words, setWords] = useState('');
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [quiz, setQuiz] = useState<QuizQ[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ text: string; winners: number } | null>(null);

  const load = async () => {
    try {
      const data = await call<{ groups: GroupConfig[]; webhook: WebhookStatus | null }>();
      const active = data.groups[0];
      if (!active) throw new Error(L('Guruh sozlamasi topilmadi.'));
      setGroup(active); setWebhook(data.webhook); setWords(active.blockedWords.join('\n')); setTiers(active.tiers.map((t) => ({ members: t.members, days: t.days, voiceMin: t.voiceMin ?? 0, discountPct: t.discountPct ?? 0 }))); setQuiz(active.quizQuestions.map((q) => ({ ...q, options: [...q.options] })));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
  };
  useEffect(() => { void load(); }, []);

  const save = async () => {
    if (!group) return;
    const parsedTiers = tiers;
    let quizQuestions: GroupConfig['quizQuestions'];
    try {
      if (!parsedTiers.length) throw new Error(L('Kamida bitta mukofot pog‘onasi qo‘shing.'));
      if (parsedTiers.some((t) => !t.days && !t.voiceMin && !t.discountPct)) throw new Error(L('Har pog‘onada kamida bitta sovg‘a bo‘lsin.'));
      quizQuestions = quiz.map((q) => {
        const options = q.options.map((o) => o.trim());
        const answer = options[q.answerIndex] ?? '';
        const kept = options.filter(Boolean);
        return { prompt: q.prompt.trim(), options: kept, answerIndex: Math.max(0, kept.indexOf(answer)), explanation: q.explanation.trim() };
      });
      if (!quizQuestions.length) throw new Error(L('Kamida bitta quiz savoli qo‘shing.'));
      const bad = quizQuestions.findIndex((q, i) => q.prompt.length < 5 || q.options.length < 2 || !quiz[i]!.options[quiz[i]!.answerIndex]?.trim());
      if (bad >= 0) throw new Error(L('{0}-savol to‘liq emas: savol matni, kamida 2 ta javob va to‘g‘ri javob belgisi kerak.', [bad + 1]));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); return; }
    const cleanWords = words.split(/\r?\n/).map((w) => w.trim()).filter(Boolean);
    setBusy(true); setMessage(null);
    try {
      const data = await call<{ groups: GroupConfig[] }>({ method: 'PUT', body: JSON.stringify({ group: { ...group, blockedWords: cleanWords, tiers: parsedTiers, quizQuestions } }) });
      const saved = data.groups[0] ?? group;
      setGroup({ ...saved, botGroupAdmin: saved.botGroupAdmin ?? group.botGroupAdmin, canDeleteMessages: saved.canDeleteMessages ?? group.canDeleteMessages,
        canRestrictMembers: saved.canRestrictMembers ?? group.canRestrictMembers, canInviteUsers: saved.canInviteUsers ?? group.canInviteUsers, botChannelAdmin: saved.botChannelAdmin ?? group.botChannelAdmin });
      setQuiz(saved.quizQuestions.map((q) => ({ ...q, options: [...q.options] }))); setMessage({ ok: true, text: L('Sozlamalar saqlandi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const reconnectWebhook = async () => {
    setBusy(true); setMessage(null);
    try {
      const data = await call<{ webhook: WebhookStatus }>({ method: 'POST' }, '/api/admin/telegram-groups/webhook');
      setWebhook(data.webhook); setMessage({ ok: true, text: L('Webhook qayta ulandi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const winners = async (publish: boolean) => {
    if (publish && !window.confirm(L('G‘oliblar ro‘yxati hozir guruhga yuboriladi. Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      if (publish) {
        const r = await call<{ posted: boolean; winners: number }>({ method: 'POST' }, '/api/admin/telegram-groups/winners');
        setMessage({ ok: true, text: r.posted ? L('E’lon guruhga yuborildi: {0} ta g‘olib.', [r.winners]) : L('Oxirgi e’londan beri yangi g‘olib yo‘q — guruhga hech narsa yozilmadi.') });
        setPreview(null);
      } else setPreview(await call<{ text: string; winners: number }>(undefined, '/api/admin/telegram-groups/winners'));
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const [pinMenu, setPinMenu] = useState(true);
  const startQuiz = async () => {
    if (!window.confirm(L('Guruhga quiz savoli yuboriladi. Avval o‘zgarishlarni saqlang. Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      const r = await call<{ number: number; total: number }>({ method: 'POST' }, '/api/admin/telegram-groups/quiz');
      setMessage({ ok: true, text: L('Quiz guruhga yuborildi: {0}-savol ({1} tadan).', [r.number, r.total]) });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const startRaceGame = async () => {
    if (!window.confirm(L('Guruhga «Tez tarjima» o‘yini yuboriladi (8 ta so‘z, har biriga 20 soniya). Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      await call<{ id: string; words: number }>({ method: 'POST' }, '/api/admin/telegram-groups/race');
      setMessage({ ok: true, text: L('«Tez tarjima» o‘yini guruhda boshlandi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const postChannelGames = async () => {
    if (!window.confirm(L('{0} kanaliga barcha o‘yinlar tugmali post chiqadi. O‘yin shu postning o‘zida boradi, faqat kanal obunachilari o‘ynay oladi. Davom etasizmi?', [group?.channelRef ?? '']))) return;
    setBusy(true); setMessage(null);
    try {
      await call<{ messageId: number }>({ method: 'POST' }, '/api/admin/telegram-groups/channel-games');
      setMessage({ ok: true, text: L('O‘yinlar posti kanalga chiqdi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const setQ = (i: number, patch: Partial<QuizQ>) => setQuiz(quiz.map((q, j) => j === i ? { ...q, ...patch } : q));
  const postMenu = async () => {
    if (!window.confirm(L('Guruhga «Do‘stni taklif qilish» tugmali xabar yuboriladi. Davom etasizmi?'))) return;
    setBusy(true); setMessage(null);
    try {
      const r = await call<{ messageId: number; pinned: boolean }>({ method: 'POST', body: JSON.stringify({ pin: pinMenu }) }, '/api/admin/telegram-groups/menu');
      setMessage({ ok: true, text: pinMenu && !r.pinned ? L('Xabar yuborildi, lekin qadab bo‘lmadi: botga «Xabarlarni qadash» huquqini bering.') : L('Tugmali xabar guruhga yuborildi.') });
    } catch (e) { setMessage({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const toggle = (key: 'enabled' | 'deleteService' | 'requireSubscription' | 'blockLinks' | 'rewardEnabled' | 'winnersEnabled', label: string) => group && (
    <label className="limit-row" key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span><b>{L(label)}</b></span>
      <input type="checkbox" role="switch" checked={group[key]} onChange={(e) => setGroup({ ...group, [key]: e.target.checked })} />
    </label>
  );

  if (!group) return <section className="card">{message ? <p className="notice">{message.text}</p> : <p className="muted">{L('Yuklanmoqda…')}</p>}</section>;
  return <>
    {message && <p className={message.ok ? 'notice ok' : 'notice'} role="status">{message.text}</p>}
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Sellzen Telegram guruhi')}</h3>
      <p className="muted">{L('Guruh va kanal username’i yoki Telegram chat ID’si. Bot ikkalasida admin bo‘lishi kerak.')}</p>
      <p className="notice">{L('Botga guruhda xabar o‘chirish, a’zoni cheklash va taklif havolasi yaratish huquqlarini bering. Kanal a’zoligini tekshirish uchun bot kanal admini ham bo‘lsin.')}</p>
      <p className="muted">{L('Bot ruxsatlari holati')}: {L('Guruh admini')} {group.botGroupAdmin ? '✅' : '❌'} · {L('Xabar o‘chirish')} {group.canDeleteMessages ? '✅' : '❌'} · {L('A’zoni cheklash')} {group.canRestrictMembers ? '✅' : '❌'} · {L('Taklif qilish')} {group.canInviteUsers ? '✅' : '❌'} · {L('Kanal admini')} {group.botChannelAdmin ? '✅' : '❌'}</p>
      {webhook && <p className={webhook.checked && webhook.configured && !webhook.lastError ? 'notice ok' : 'notice'}>
        {L('Webhook holati')}: {!webhook.checked ? L('Telegram holatini olib bo‘lmadi') : webhook.configured ? L('Ulangan') : L('Ulanmagan')} · {L('Kutayotgan yangilanishlar')}: {webhook.pendingUpdates}
        {webhook.lastError && <> · {L('Oxirgi xato')}: {webhook.lastError}</>}
        {webhook.checked && <><br />{L('Qabul qilinadigan yangilanishlar')}: {webhook.allowedUpdates.join(', ') || '—'}</>}
      </p>}
      <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 12 }}><button className="btn sm" disabled={busy} onClick={() => void reconnectWebhook()}>{busy ? L('Ulanmoqda…') : L('Webhookni qayta ulash')}</button></div>
      <div className="limit-rows">
        <label className="limit-row"><b>{L('Guruh')}</b><input value={group.chatRef} readOnly aria-readonly="true" /></label>
        <label className="limit-row"><b>{L('Majburiy obuna kanali')}</b><input value={group.channelRef} onChange={(e) => setGroup({ ...group, channelRef: e.target.value })} /></label>
        {toggle('enabled', L('Guruh botini yoqish'))}
        {toggle('deleteService', L('A’zo kirdi/chiqdi xabarlarini o‘chirish'))}
        {toggle('requireSubscription', L('Yozish uchun kanalga obuna bo‘lish sharti'))}
        {toggle('blockLinks', L('A’zolarning havolalarini o‘chirish'))}
      </div>
      <label className="limit-row" style={{ display: 'grid', gap: 6, marginTop: 12 }}><b>{L('Bloklanadigan nomaqbul so‘zlar')}</b><small className="muted">{L('Har qatorga bitta so‘z yoki ibora yozing.')}</small>
        <textarea rows={6} value={words} onChange={(e) => setWords(e.target.value)} placeholder={L('So‘zlarni har qatorga bittadan kiriting')} />
      </label>
      <p className="muted" style={{ fontSize: 13 }}>{L('Guruh a’zolari: {0} · Shartni bajargan takliflar: {1}', [group.members ?? 0, group.qualified ?? 0])}</p>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Do‘st taklif qilish mukofotlari')}</h3>
      <p className="muted">{L('Taklif qilingan yangi a’zo guruhga qo‘shilib, belgilangan muddat (1 kun = 24 soat) guruhda qolsa sanaladi. Qayta kirganlar, o‘chirilgan va uzoq nofaol akkauntlar sanalmaydi. Har 5 ta do‘st uchun +1 daqiqa AI ustoz qo‘shimcha beriladi.')}</p>
      {toggle('rewardEnabled', L('Taklif mukofotlarini yoqish'))}
      <label className="limit-row"><b>{L('A’zoning guruhda qolish muddati, kun')}</b><input type="number" min={1} max={30} value={group.holdDays} onChange={(e) => setGroup({ ...group, holdDays: Number(e.target.value) })} /></label>
      <label className="limit-row"><b>{L('Premium chegirmasining amal qilish muddati, kun')}</b><input type="number" min={1} max={30} value={group.discountDays} onChange={(e) => setGroup({ ...group, discountDays: Number(e.target.value) })} /></label>
      <div style={{ display: 'grid', gap: 6, marginTop: 12 }}><b>{L('Mukofot pog‘onalari')}</b>
        <small className="muted">{L('Do‘stlar soniga yetganda sovg‘a beriladi. Starter kunlari jami hisoblanadi: yuqori pog‘ona oldingisi bilan farqni qo‘shadi. AI ustoz daqiqalari va Premium chegirmasi har pog‘onada alohida beriladi. Tabrik faqat o‘ziga shaxsiy xabarda boradi.')}</small>
        <div className="table-scroll"><table className="data">
          <thead><tr><th>{L('Do‘stlar')}</th><th>{L('Starter, kun')}</th><th>{L('AI ustoz, daqiqa')}</th><th>{L('Premium chegirma, %')}</th><th /></tr></thead>
          <tbody>{tiers.map((t, i) => {
            const set = (k: keyof Tier, v: number) => setTiers(tiers.map((x, j) => j === i ? { ...x, [k]: Number.isFinite(v) ? v : 0 } : x));
            return <tr key={i}>
              <td><input type="number" min={1} max={100000} value={t.members} onChange={(e) => set('members', Number(e.target.value))} aria-label={L('Do‘stlar soni')} style={{ width: 80 }} /></td>
              <td><select value={STARTER_PRESETS.includes(t.days) ? t.days : -1} onChange={(e) => { const v = Number(e.target.value); if (v >= 0) set('days', v); }} aria-label={L('Starter muddati')}>
                {STARTER_PRESETS.map((d) => <option key={d} value={d}>{d === 0 ? L('yo‘q') : d === 7 ? L('1 hafta') : d === 30 ? L('1 oy') : d === 90 ? L('3 oy') : L('6 oy')}</option>)}
                {!STARTER_PRESETS.includes(t.days) && <option value={-1}>{L('{0} kun', [t.days])}</option>}
              </select></td>
              <td><input type="number" min={0} max={600} value={t.voiceMin} onChange={(e) => set('voiceMin', Number(e.target.value))} aria-label={L('AI ustoz daqiqalari')} style={{ width: 80 }} /></td>
              <td><input type="number" min={0} max={90} value={t.discountPct} onChange={(e) => set('discountPct', Number(e.target.value))} aria-label={L('Premium chegirmasi')} style={{ width: 70 }} /></td>
              <td><button className="btn sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>{L('O‘chirish')}</button></td>
            </tr>;
          })}</tbody>
        </table></div>
        <div className="row"><button className="btn sm" disabled={tiers.length >= 12} onClick={() => { const last = tiers.at(-1); setTiers([...tiers, { members: (last?.members ?? 0) + 5, days: last?.days ?? 0, voiceMin: 0, discountPct: 0 }]); }}>{L('+ Pog‘ona qo‘shish')}</button></div>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}><button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button></div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Guruhdagi tugmalar')}</h3>
      <p className="muted">{L('A’zolar buyruq yozmaydi: «🎁 Do‘stni taklif qilish» va «📊 Mening natijam» tugmalarini bosadi. Havola va natija faqat bosgan odamga ko‘rinadi. Yangi a’zoga ham shu tugmalar faqat o‘ziga ko‘rinadigan xabarda chiqadi.')}</p>
      <label className="limit-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span><b>{L('Tepaga qadash')}</b></span>
        <input type="checkbox" role="switch" checked={pinMenu} onChange={(e) => setPinMenu(e.target.checked)} />
      </label>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button className="btn sm" disabled={busy} onClick={() => void postMenu()}>{L('Guruhga tugmali xabar yuborish')}</button>
      </div>
    </section>
    <DailyPostCard />
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('G‘oliblar e’loni')}</h3>
      <p className="muted">{L('Oxirgi e’londan beri yangi pog‘onaga yetganlar ro‘yxati guruhga ovozsiz yuboriladi: faqat ism va yutgan sovg‘asi. Boshqalarning natijasi ko‘rsatilmaydi. Yangi g‘olib bo‘lmasa, hech narsa yozilmaydi.')}</p>
      {toggle('winnersEnabled', L('Har hafta avtomatik e’lon qilish'))}
      <label className="limit-row"><b>{L('Hafta kuni')}</b><select value={group.winnersWeekday} onChange={(e) => setGroup({ ...group, winnersWeekday: Number(e.target.value) })}>
        {[L('Yakshanba'), L('Dushanba'), L('Seshanba'), L('Chorshanba'), L('Payshanba'), L('Juma'), L('Shanba')].map((d, i) => <option key={i} value={i}>{d}</option>)}
      </select></label>
      <label className="limit-row"><b>{L('Soat (Toshkent vaqti)')}</b><input type="number" min={0} max={23} value={group.winnersHour} onChange={(e) => setGroup({ ...group, winnersHour: Number(e.target.value) })} /></label>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={busy} onClick={() => void winners(false)}>{L('Ko‘rib chiqish')}</button>
        <button className="btn sm" disabled={busy} onClick={() => void winners(true)}>{L('Hozir e’lon qilish')}</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button>
      </div>
      {preview && (preview.winners ? <pre style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{preview.text}</pre> : <p className="muted" style={{ marginTop: 12 }}>{L('Hozircha yangi g‘olib yo‘q.')}</p>)}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Eng ko‘p taklif qilganlar')}</h3>
      {group.topInviters?.length ? <div className="table-scroll"><table className="data">
        <thead><tr><th>#</th><th>{L('Ism')}</th><th>{L('Qo‘shilgan')}</th><th>{L('Shartni bajargan')}</th><th>{L('Olgan pog‘ona')}</th></tr></thead>
        <tbody>{group.topInviters.map((r, i) => <tr key={r.tgId}><td>{i + 1}</td><td>{r.name || `TG ${r.tgId}`}</td><td>{r.joined}</td><td><b>{r.qualified}</b></td><td>{r.rewardedAt ? L('{0} ta do‘st', [r.rewardedAt]) : '—'}</td></tr>)}</tbody>
      </table></div> : <p className="muted">{L('Hali taklif qilingan a’zo yo‘q.')}</p>}
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Tez tarjima o‘yini')}</h3>
      <p className="muted">{L('Bot guruhga inglizcha so‘z yuboradi, a’zolar tarjimani 4 ta tugmadan tanlaydi. Birinchi 3 ta to‘g‘ri javob 3, 2 va 1 ball oladi, 3 kishi topsa yoki 20 soniya o‘tsa keyingi so‘z chiqadi. Hammasi bitta xabarda yangilanadi, oxirida o‘yin va hafta reytingi ko‘rinadi. A’zolar ham guruhdagi «Tez tarjima o‘yini» tugmasi bilan boshlay oladi (oldingi o‘yindan 10 daqiqa o‘tgach).')}</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" disabled={busy} onClick={() => void startRaceGame()}>{L('O‘yinni boshlash')}</button></div>
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Kanalda o‘yinlar')}</h3>
      <p className="muted">{L('Guruhdagi o‘yinlar kanalda ham ishlaydi. Kanalga barcha o‘yin tugmalari bilan post chiqadi: tugma bosilganda o‘yin shu postning o‘zida boradi, yangi xabar yozilmaydi. Faqat kanal obunachilari o‘ynaydi, oxirida «Do‘stlarga yuborish» tugmasi chiqadi. Haftalik viktorina faqat guruhda qoladi.')}</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" disabled={busy || !group.botChannelAdmin} onClick={() => void postChannelGames()}>{L('Kanalga o‘yinlar postini yuborish')}</button></div>
      {!group.botChannelAdmin && <p className="muted">{L('Avval botni kanalga admin qiling (xabar yozish va tahrirlash huquqi bilan).')}</p>}
      <ChannelGamesAuto />
    </section>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Guruhda quiz')}</h3>
      <p className="muted">{L('«Quizni boshlash» tugmasi savollar bankidan navbatdagi savolni guruhga yuboradi. A’zolar javobni tugma bilan tanlaydi, to‘g‘ri javob va izoh faqat o‘ziga ko‘rinadi, reyting shu xabarda yangilanadi. Guruh admini quiz ostidagi «Keyingi savol» tugmasi bilan ham davom ettira oladi.')}</p>
      <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 12 }}><button className="btn sm" disabled={busy} onClick={() => void startQuiz()}>{L('Quizni boshlash')}</button></div>
      <b>{L('Savollar banki: {0} ta', [quiz.length])}</b>
      {quiz.map((q, i) => (
        <div key={i} className="card" style={{ marginTop: 10, padding: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <b>{L('{0}-savol', [i + 1])}</b>
            <button className="btn sm" onClick={() => { if (window.confirm(L('Bu savol o‘chirilsinmi?'))) setQuiz(quiz.filter((_, j) => j !== i)); }}>{L('O‘chirish')}</button>
          </div>
          <label className="limit-row" style={{ display: 'grid', gap: 4 }}><span>{L('Savol')}</span>
            <textarea rows={2} maxLength={300} value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} /></label>
          <span className="muted">{L('Javoblar (to‘g‘ri javobni belgilang)')}</span>
          {q.options.map((o, k) => (
            <div key={k} className="row" style={{ gap: 8, alignItems: 'center', marginTop: 4 }}>
              <input type="radio" name={`ans-${i}`} checked={q.answerIndex === k} onChange={() => setQ(i, { answerIndex: k })} aria-label={L('To‘g‘ri javob')} />
              <b>{String.fromCharCode(65 + k)}.</b>
              <input style={{ flex: 1 }} maxLength={100} value={o} onChange={(e) => setQ(i, { options: q.options.map((x, m) => m === k ? e.target.value : x) })} />
              {q.options.length > 2 && <button className="btn sm" aria-label={L('Javobni olib tashlash')} onClick={() => setQ(i, { options: q.options.filter((_, m) => m !== k), answerIndex: q.answerIndex === k ? 0 : q.answerIndex > k ? q.answerIndex - 1 : q.answerIndex })}>✕</button>}
            </div>
          ))}
          {q.options.length < 4 && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setQ(i, { options: [...q.options, ''] })}>{L('+ Javob qo‘shish')}</button>}
          <label className="limit-row" style={{ display: 'grid', gap: 4, marginTop: 8 }}><span>{L('Izoh (javobdan keyin ko‘rsatiladi)')}</span>
            <input maxLength={500} value={q.explanation} onChange={(e) => setQ(i, { explanation: e.target.value })} /></label>
        </div>
      ))}
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
        <button className="btn sm" disabled={quiz.length >= 200} onClick={() => setQuiz([...quiz, emptyQ()])}>{L('+ Savol qo‘shish')}</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button>
      </div>
    </section>
  </>;
}

interface GamesAuto { settings: { enabled: boolean; hour: number }; last: { day: string; at: number } | null }
/** Har kuni belgilangan soatda kanalga o'yinlar posti avtomatik chiqadi (Toshkent vaqti). */
function ChannelGamesAuto() {
  const [d, setD] = useState<GamesAuto | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const path = '/api/admin/telegram-groups/channel-games/auto';
  useEffect(() => { void call<GamesAuto>(undefined, path).then(setD).catch((e) => setNote({ ok: false, text: (e as Error).message })); }, []);
  const save = (patch: Partial<GamesAuto['settings']>) => {
    if (!d) return;
    setD({ ...d, settings: { ...d.settings, ...patch } }); setNote(null);
    void call<GamesAuto>({ method: 'PUT', body: JSON.stringify(patch) }, path).then((x) => { setD(x); setNote({ ok: true, text: L('Saqlandi.') }); })
      .catch((e) => setNote({ ok: false, text: (e as Error).message }));
  };
  if (!d) return note ? <p className="notice">{note.text}</p> : null;
  return <div style={{ marginTop: 12 }}>
    <label className="limit-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span><b>{L('Har kuni avtomatik yuborish')}</b></span>
      <input type="checkbox" role="switch" checked={d.settings.enabled} onChange={(e) => save({ enabled: e.target.checked })} />
    </label>
    <label className="limit-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <span>{L('Soat (Toshkent vaqti)')}</span>
      <select value={d.settings.hour} onChange={(e) => save({ hour: Number(e.target.value) })}>
        {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
      </select>
    </label>
    <p className="muted">{d.last ? L('Oxirgi avtomatik post: {0}', [d.last.day]) : L('Avtomatik post hali chiqmagan.')}</p>
    {note && <p className={note.ok ? 'notice ok' : 'notice'} role="status">{note.text}</p>}
  </div>;
}
