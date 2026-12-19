// Admin → Ijtimoiy tarmoqlar: Instagram ulanishi, kunlik post va stories (yoqish, soatlar, namuna, hozir chiqarish) va chuqur tahlil
// (format, Reels, collab, stories, qamrov manbai, auditoriya, maslahatlar).
import { useEffect, useState } from 'react';
import { getAccount } from '../lib/account';
import { L } from '../i18n';

type Metrics = Record<string, number>;
interface MediaRow { mediaId: string; ours: boolean; kind: string | null; hook: string; type: string; permalink: string | null; postedAt: number; metrics: Metrics; saveRate: number | null; engagementRate: number | null; collab: string[] | null }
interface HookRow { hook: string; posts: number; avgReach: number; saveRate: number | null; engagementRate: number | null }
interface GroupRow { key: string; posts: number; avgReach: number; avgViews: number | null; saveRate: number | null; shareRate: number | null; engagementRate: number | null; avgWatchSec: number | null }
interface StoryRow { mediaId: string; ours: boolean; hook: string; postedAt: number; reach: number | null; views: number | null; replies: number | null; shares: number | null; follows: number | null; tapForward: number | null; tapBack: number | null; exits: number | null; exitRate: number | null }
type Bd = { key: string; value: number }[];
interface Tip { code: string; params: (string | number)[]; level: 'good' | 'warn' | 'info' }
interface View {
  configured: boolean; tokenKind: 'instagram' | 'facebook' | null; settings: { enabled: boolean; hours: number[]; stories: boolean; storyHours: number[]; videos: boolean };
  preview: { kind: string; hour: number; day: string; hook: string; caption: string; image: string };
  storyPreview: { slot: number; kind: string; hour: number; day: string; hook: string; image: string }[];
  posts: { id: string; at: number; kind: string; surface: 'feed' | 'story'; hook: string; status: string; error: string | null; permalink: string | null }[];
  videoSeries?: {
    total: number;
    ig: { published: number; failed: number; next: { n: string; hook: string } | null; last: { n: string; status: string; at: number; error: string | null; permalink: string | null } | null };
    tg: { sent: number; failed: number; last: { n: string; status: string; at: number; error: string | null; chat: string } | null };
  };
  lastError: { where: string; message: string; at: number } | null; lastSyncAt: number | null; lastStorySyncAt: number | null; bioLink: string | null;
  analytics: {
    account: { username: string; followers?: number; mediaCount?: number } | null;
    followers: { now: number | null; d7: number | null; d30: number | null };
    days: { day: string; followers: number | null; reach: number | null; views: number | null; profileViews: number | null }[];
    media: MediaRow[]; hooks: HookRow[]; kinds: { kind: string; posts: number; avgReach: number; saveRate: number | null }[];
    summary: { posts: number; measured: number; perWeek: number; avgReach: number; avgViews: number | null; saveRate: number | null; shareRate: number | null; engagementRate: number | null; follows: number; profileVisits: number };
    formats: GroupRow[]; sources: GroupRow[]; hours: { hour: number; posts: number; avgReach: number }[];
    stories: StoryRow[]; storySummary: { count: number; avgReach: number | null; exitRate: number | null; replies: number };
    reachSplit: { followers: number; nonFollowers: number; nonFollowerPct: number | null } | null;
    demographics: { age?: Bd; gender?: Bd; city?: Bd; country?: Bd; error?: string | null } | null;
    collabApi: string | null; tips: Tip[];
  };
}

async function call(init?: RequestInit, path = ''): Promise<View> {
  const res = await fetch(`/api/admin/instagram${path}`, { ...init, headers: { 'x-token': getAccount()?.token ?? '', 'content-type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? L('Xato {0}', [res.status]));
  return body as View;
}

const kindLabel = (k: string | null): string => k ? ({
  invite: L('Do‘st taklif qilish'), mock: L('Mock test'), lesson: L('Dars boshlash'), game: L('Guruhda o‘yin'),
  iq: L('IQ test'), blitz: L('Blits o‘yini'), q_blank: L('Savol: bo‘sh joyni to‘ldir'), q_tr: L('Savol: tarjima'),
  feature: L('Sellzen imkoniyati'), fact: L('Foydali fakt'),
  s_fact: L('Stories: foydali fakt'), s_q: L('Stories: savol'), s_feature: L('Stories: imkoniyat'), s_answer: L('Stories: savol javobi'), s_follow: L('Stories: kuzatishga chorlov'),
} as Record<string, string>)[k] ?? k : '—';
const fmtLabel = (k: string): string => ({ IMAGE: L('Rasm'), CAROUSEL_ALBUM: L('Karusel'), REELS: 'Reels' } as Record<string, string>)[k] ?? k;
const srcLabel = (k: string): string => ({ auto: L('Sellzen avtomatik'), manual: L('O‘zingiz joylagan'), collab: 'Collab' } as Record<string, string>)[k] ?? k;
const genderLabel = (k: string): string => ({ F: L('Ayol'), M: L('Erkak'), U: L('Noma’lum') } as Record<string, string>)[k] ?? k;
const statusLabel = (s: string): string => ({ published: L('chiqdi'), failed: L('chiqmadi'), unknown: L('noma’lum'), pending: L('kutilmoqda') } as Record<string, string>)[s] ?? s;
const tashTime = (at: number) => { const d = new Date(at + 5 * 3_600_000); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const n = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString('ru-RU');
const pct = (v: number | null | undefined) => v == null ? '—' : `${v}%`;
const diff = (now: number | null, then: number | null) => now == null || then == null ? '—' : `${now - then >= 0 ? '+' : ''}${now - then}`;
const hh = (h: number | string) => `${String(h).padStart(2, '0')}:00`;
const cell = { padding: '4px 8px', textAlign: 'left' as const, borderBottom: '1px solid var(--border, #ddd)', verticalAlign: 'top' as const };
const tbl = { borderCollapse: 'collapse' as const, fontSize: 13, width: '100%', marginTop: 6 };

/** Maslahat matni: server kod va qiymat beradi, matn shu yerda (tarjima bilan). */
function tipText(t: Tip): string {
  const p = t.params.map(String);
  switch (t.code) {
    case 'gap': return Number(p[0]) > 0 ? L('Oxirgi postdan beri {0} kun o‘tdi. Har kuni yoki kamida haftasiga 4–5 marta chiqaring: algoritm muntazam profillarni ko‘proq ko‘rsatadi.', [p[0]]) : L('Profilda hali post yo‘q.');
    case 'no_data': return L('Hali o‘lchangan post kam ({0} ta). Aniq xulosa uchun kamida 3–5 ta post kerak.', [p[0]]);
    case 'reels_few': return L('Oxirgi 30 kunda {1} ta postdan faqat {0} tasi Reels. Yangi odamlarga eng ko‘p Reels yetib boradi: haftasiga kamida 3 ta qisqa video qo‘ying.', [p[0], p[1]]);
    case 'format_best': return L('«{0}» formati boshqalaridan {1} barobar ko‘proq qamrov olyapti. Shu formatni ko‘paytiring.', [fmtLabel(p[0] ?? ''), p[1]]);
    case 'watch_low': return L('Reels o‘rtacha {0} soniya ko‘rilyapti. Birinchi 1–2 soniyada savol yoki natijani ko‘rsating va videoni qisqartiring.', [p[0]]);
    case 'save_low': return L('Saqlash ulushi {0}% (taxminan 2% dan yuqori bo‘lsa yaxshi). Ro‘yxat, qoida, «xato → to‘g‘ri» kabi keyin kerak bo‘ladigan kontent qo‘ying va «saqlab qo‘ying» deb yozing.', [p[0]]);
    case 'share_low': return L('Ulashish ulushi {0}%. Do‘stga yuborgisi keladigan kontent qiling: kulgili xatolar, «do‘stingizni belgilang» chaqirig‘i.', [p[0]]);
    case 'best_hour': return L('Eng yaxshi qamrov {0} atrofida chiqqan postlarda. Muhim postlarni shu vaqtga qo‘ying.', [hh(p[0] ?? '')]);
    case 'profile_conv': return L('Profilga kirganlarning faqat {0}% i obuna bo‘lyapti. Bio’da aniq foyda yozing (masalan, «har kuni 1 foydali dars»), profil rasmi va qadalgan 3 ta postni yangilang.', [p[0]]);
    case 'caption_hook_long': return L('Postlaringiz birinchi qatori o‘rtacha {0} belgi. Lentada faqat boshi ko‘rinadi: birinchi qatorni 60 belgigacha qisqa savol yoki va’da qiling.', [p[0]]);
    case 'hashtags_many': return L('Postlarda o‘rtacha {0} ta hashtag. 3–5 ta aniq mavzuli hashtag yetadi.', [p[0]]);
    case 'collab_none': return L('Oxirgi 90 kunda collab post yo‘q. Ta’lim bloggerlari yoki o‘quv markazlari bilan collab qiling: post ikkala profil obunachilariga chiqadi.');
    case 'collab_good': return L('Collab postlar o‘zingiznikidan {0} barobar ko‘proq qamrov olyapti. Collablarni muntazam qiling.', [p[0]]);
    case 'non_followers_low': return L('Qamrovning faqat {0}% i obuna bo‘lmaganlardan. Yangi odamlarga chiqish uchun Reels, trend audio va collab kerak.', [p[0]]);
    case 'followers_flat': return L('Obunachilar 30 kunda o‘smadi ({0}). Reels va collablarni ko‘paytiring, stories’da kuzatishga chaqiring.', [p[0]]);
    case 'story_none': return L('Oxirgi 7 kunda stories yo‘q. Stories obunachilar bilan aloqani ushlab turadi: kuniga 3–5 ta yetadi.');
    case 'story_exits': return L('Stories’dan chiqib ketish ulushi {0}%. Birinchi stories’ni eng qiziqarlisi qiling va matnni kamaytiring.', [p[0]]);
    case 'story_replies_low': return L('Stories’ga javob yozilmayapti. Instagram ilovasida savol stikeri yoki so‘rovnoma qo‘shib ko‘ring.');
    default: return t.code;
  }
}
const tipMark = (l: Tip['level']) => l === 'good' ? '✅' : l === 'warn' ? '⚠️' : 'ℹ️';

function VideoSeriesBlock({ s }: { s: NonNullable<View['videoSeries']> }) {
  const st = (x: string) => x === 'published' || x === 'sent' ? L('chiqdi') : x === 'failed' ? L('xato') : x === 'pending' ? L('jarayonda') : x;
  return <div style={{ marginTop: 12, padding: 12, borderRadius: 14, background: 'var(--surface-2)' }}>
    <b>{L('Video seriya holati')}</b>
    <div className="kpis three" style={{ marginTop: 8 }}>
      <div className="kpi2"><span>{L('Instagram Reels')}</span><b>{s.ig.published}/{s.total}</b>{s.ig.failed > 0 && <small>{L('xato: {0}', [s.ig.failed])}</small>}</div>
      <div className="kpi2"><span>{L('Telegram kanal')}</span><b>{s.tg.sent}/{s.total}</b>{s.tg.failed > 0 && <small>{L('xato: {0}', [s.tg.failed])}</small>}</div>
      <div className="kpi2"><span>{L('Keyingisi')}</span><b>{s.ig.next ? `#${s.ig.next.n}` : '—'}</b><small>{s.ig.next ? L('bugun yoki ertaga 19:00') : L('seriya tugadi')}</small></div>
    </div>
    {s.ig.next && <p className="muted" style={{ fontSize: 13, margin: '8px 0 0', overflowWrap: 'anywhere' }}>{s.ig.next.hook}</p>}
    {s.ig.last && <p style={{ fontSize: 13, margin: '6px 0 0', overflowWrap: 'anywhere' }}>{L('Instagram oxirgisi: #{0} · {1} · {2}', [s.ig.last.n, tashTime(s.ig.last.at), st(s.ig.last.status)])}{s.ig.last.error ? ` · ${s.ig.last.error}` : ''}</p>}
    {s.tg.last && <p style={{ fontSize: 13, margin: '4px 0 0', overflowWrap: 'anywhere' }}>{L('Telegram oxirgisi: #{0} · {1} · {2}', [s.tg.last.n, tashTime(s.tg.last.at), st(s.tg.last.status)])}{s.tg.last.error ? ` · ${s.tg.last.error}` : ''}</p>}
  </div>;
}

function GroupTable({ title, rows, label, watch }: { title: string; rows: GroupRow[]; label: (k: string) => string; watch?: boolean }) {
  if (!rows.length) return null;
  return <div style={{ overflowX: 'auto', marginTop: 12 }}>
    <b>{title}</b>
    <table style={tbl}>
      <thead><tr><th style={cell}></th><th style={cell}>{L('Postlar')}</th><th style={cell}>{L('O‘rtacha qamrov')}</th><th style={cell}>{L('O‘rtacha ko‘rish')}</th>
        <th style={cell}>{L('Saqlash %')}</th><th style={cell}>{L('Ulashish %')}</th><th style={cell}>{L('Faollik %')}</th>{watch && <th style={cell}>{L('Ko‘rish vaqti')}</th>}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td style={cell}>{label(r.key)}</td><td style={cell}>{r.posts}</td><td style={cell}>{n(r.avgReach)}</td><td style={cell}>{n(r.avgViews)}</td>
        <td style={cell}>{pct(r.saveRate)}</td><td style={cell}>{pct(r.shareRate)}</td><td style={cell}>{pct(r.engagementRate)}</td>
        {watch && <td style={cell}>{r.avgWatchSec == null ? '—' : L('{0} s', [r.avgWatchSec])}</td>}</tr>)}</tbody>
    </table>
  </div>;
}
const Bars = ({ title, rows, label = (k: string) => k }: { title: string; rows?: Bd; label?: (k: string) => string }) => {
  if (!rows?.length) return null;
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return <div style={{ flex: '1 1 200px' }}>
    <b style={{ fontSize: 13 }}>{title}</b>
    {rows.map((r) => <div key={r.key} style={{ fontSize: 13, marginTop: 4 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><span>{label(r.key)}</span><span>{Math.round((r.value / total) * 100)}%</span></div>
      <div style={{ height: 6, borderRadius: 3, background: 'var(--border, #ddd)' }}><div style={{ height: 6, borderRadius: 3, width: `${(r.value / total) * 100}%`, background: 'var(--accent, #6b5bd2)' }} /></div>
    </div>)}
  </div>;
};

export function AdminInstagram() {
  const [v, setV] = useState<View | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [hoursText, setHoursText] = useState('');
  const [stories, setStories] = useState(true);
  const [storyHoursText, setStoryHoursText] = useState('');
  const [videos, setVideos] = useState(true);

  const apply = (x: View) => {
    setV(x); setEnabled(x.settings.enabled); setHoursText(x.settings.hours.join(', '));
    setStories(x.settings.stories); setStoryHoursText(x.settings.storyHours.join(', ')); setVideos(x.settings.videos);
  };
  useEffect(() => { void call().then(apply).catch((e) => setNote({ ok: false, text: (e as Error).message })); }, []);

  const run = async (fn: () => Promise<View>, ok: string) => {
    setBusy(true); setNote(null);
    try { apply(await fn()); setNote({ ok: true, text: ok }); } catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };
  const nums = (t: string) => t.split(/[,\s]+/).filter(Boolean).map(Number);
  const save = () => run(() => call({ method: 'PUT', body: JSON.stringify({ enabled, hours: nums(hoursText), stories, storyHours: nums(storyHoursText), videos }) }), L('Sozlamalar saqlandi.'));
  const postNow = () => {
    if (!window.confirm(L('Post hozir Instagram profilingizga chiqadi va uni hamma ko‘radi. Davom etasizmi?'))) return;
    return run(() => call({ method: 'POST' }, '/post'), L('Post Instagramga chiqdi.'));
  };
  const storyNow = () => {
    if (!window.confirm(L('Stories hozir Instagram profilingizga chiqadi va uni obunachilar ko‘radi. Davom etasizmi?'))) return;
    return run(() => call({ method: 'POST' }, '/story'), L('Stories Instagramga chiqdi.'));
  };

  if (!v) return <section className="card"><h3 style={{ marginTop: 0 }}>{'Instagram'}</h3>{note ? <p className="notice" role="status">{note.text}</p> : <p className="muted">{L('Yuklanmoqda…')}</p>}</section>;
  const a = v.analytics;
  const last7 = a.days.slice(-7);
  const reach7 = last7.reduce((s, d) => s + (d.reach ?? 0), 0);
  const s = a.summary, ss = a.storySummary;
  const collabs = a.media.filter((m) => m.collab?.length);
  const demo = a.demographics;

  return <>
    <section className="card">
      <h3 style={{ marginTop: 0 }}>{'Instagram'}</h3>
      {note && <p className={note.ok ? 'notice ok' : 'notice'} role="status">{note.text}</p>}
      {!v.configured
        ? <p className="notice">{L('Instagram ulanmagan: Railway’da INSTAGRAM_ACCESS_TOKEN o‘zgaruvchisini qo‘ying, keyin bu sahifani yangilang.')}</p>
        : <p>{a.account ? <><b>@{a.account.username}</b> · {L('Obunachilar: {0}', [n(a.followers.now)])} · {L('Postlar: {0}', [n(a.account.mediaCount)])}</> : L('Token qo‘yilgan, akkaunt hali tekshirilmagan.')}</p>}
      {v.lastError && <p className="notice">{L('Oxirgi xato ({0}): {1}', [tashTime(v.lastError.at), v.lastError.message])}</p>}
      {v.configured && !a.account && <p className="muted">{L('Token turi: {0}', [v.tokenKind === 'facebook' ? 'Facebook (EAA…)' : 'Instagram (IG…)'])}
        {v.tokenKind === 'facebook' && <> {L('Bu Facebook tokeni. Meta ilovasining Instagram bo‘limida yaratilgan, IG bilan boshlanadigan tokenni qo‘ying yoki Railway’da INSTAGRAM_USER_ID qo‘shing.')}</>}</p>}
      {v.bioLink && <p className="muted" style={{ fontSize: 13 }}>{L('Profil (bio) havolasi: {0}. Shu havola orqali kelganlar «Analitika» dagi manbalarda instagram bo‘lib ko‘rinadi.', [v.bioLink])}</p>}
      {v.configured && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn" disabled={busy} onClick={() => void run(() => call({ method: 'POST' }, '/sync'), L('Instagram ma’lumotlari yangilandi.'))}>{L('Tekshirish va yangilash')}</button></div>}
    </section>

    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Instagramga kunlik post va stories')}</h3>
      <p className="muted">{L('Har kuni lentaga 1 ta post va 5 ta stories chiqadi. Mavzular almashib turadi: Sellzen imkoniyatlari, ko‘p uchraydigan xatolar, iboralar, talaffuz, kun savoli va kuzatishga chorlov. Savolga javob keyingi postda yoki o‘sha kuni stories’da ko‘rsatiladi.')}</p>
      <div className="limit-rows">
        <label className="limit-row"><b>{L('Avtomatik chiqarishni yoqish')}</b><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /></label>
        <label className="limit-row"><b>{L('Post soatlari (Toshkent vaqti, ko‘pi bilan 3 ta)')}</b><input value={hoursText} onChange={(e) => setHoursText(e.target.value)} placeholder="20" /></label>
        <label className="limit-row"><b>{L('Stories ham chiqsin')}</b><input type="checkbox" checked={stories} onChange={(e) => setStories(e.target.checked)} /></label>
        <label className="limit-row"><b>{L('Stories soatlari (ko‘pi bilan 8 ta)')}</b><input value={storyHoursText} onChange={(e) => setStoryHoursText(e.target.value)} placeholder="9, 12, 15, 18, 21" /></label>
        <label className="limit-row"><b>{L('Video seriya: har kuni 1 ta Reels (19:00), shu video story’da (19:30) va Telegram kanalda')}</b><input type="checkbox" checked={videos} onChange={(e) => setVideos(e.target.checked)} /></label>
      </div>
      {v.videoSeries && <VideoSeriesBlock s={v.videoSeries} />}
      <div style={{ marginTop: 12 }}>
        <b>{L('Navbatdagi post: {0}, {1} soat {2}:00', [kindLabel(v.preview.kind), v.preview.day.slice(5), String(v.preview.hour).padStart(2, '0')])}</b>
        <div className="row" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginTop: 8 }}>
          <img src={v.preview.image} alt="" width={216} height={270} style={{ borderRadius: 12, objectFit: 'cover' }} />
          <pre style={{ whiteSpace: 'pre-wrap', margin: 0, flex: '1 1 260px', fontSize: 13 }}>{v.preview.caption}</pre>
        </div>
      </div>
      {v.storyPreview.length > 0 && <div style={{ marginTop: 12 }}>
        <b>{L('Stories navbati ({0})', [v.storyPreview[0]!.day.slice(5)])}</b>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-start' }}>
          {v.storyPreview.map((x) => <figure key={x.slot} style={{ margin: 0, width: 108 }}>
            <img src={x.image} alt="" width={108} height={192} style={{ borderRadius: 10, objectFit: 'cover', display: 'block' }} />
            <figcaption className="muted" style={{ fontSize: 11, marginTop: 4 }}>{hh(x.hour)} · {kindLabel(x.kind)}</figcaption>
          </figure>)}
        </div>
        <p className="muted" style={{ fontSize: 12 }}>{L('Instagram API orqali chiqarilgan stories’ga so‘rovnoma, savol va havola stikerlarini qo‘shib bo‘lmaydi, shuning uchun savol va javob kartaning o‘zida yozilgan.')}</p>
      </div>}
      {v.posts.length > 0 && <div style={{ marginTop: 12, overflowX: 'auto' }}>
        <b>{L('Oxirgi chiqarilganlar')}</b>
        <table style={tbl}><tbody>
          {v.posts.map((p) => <tr key={p.id}><td style={cell}>{tashTime(p.at)}</td><td style={cell}>{kindLabel(p.kind)}</td>
            <td style={cell}>{p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer">{statusLabel(p.status)}</a> : statusLabel(p.status)}{p.error ? ` · ${p.error}` : ''}</td></tr>)}
        </tbody></table>
      </div>}
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn" disabled={busy || !v.configured} onClick={() => void storyNow()}>{L('Hozir bitta stories')}</button>
        <button className="btn" disabled={busy || !v.configured} onClick={() => void postNow()}>{L('Hozir bitta post chiqarish')}</button>
        <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? L('Saqlanmoqda…') : L('Saqlash')}</button>
      </div>
    </section>

    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Nima qilsangiz yaxshilanadi')}</h3>
      {a.tips.length ? <ul style={{ paddingLeft: 18, margin: 0 }}>{a.tips.map((t, i) => <li key={i} style={{ marginBottom: 6 }}>{tipMark(t.level)} {tipText(t)}</li>)}</ul>
        : <p className="muted">{L('Hozircha jiddiy kamchilik ko‘rinmayapti.')}</p>}
      <p className="muted" style={{ fontSize: 12 }}>{L('Maslahatlar profilingizdagi oxirgi 30 kunlik raqamlardan chiqariladi. Chegaralar taxminiy, umumiy tajribaga asoslangan.')}</p>
    </section>

    <section className="card">
      <h3 style={{ marginTop: 0 }}>{L('Instagram tahlili')}</h3>
      {!a.media.length && !a.stories.length ? <p className="muted">{L('Tahlil hali yo‘q: Instagram ulangach bir necha daqiqada yig‘iladi, keyin har 6 soatda yangilanadi.')}</p> : <>
        <p>{L('Obunachilar: {0} · 7 kunda: {1} · 30 kunda: {2}', [n(a.followers.now), diff(a.followers.now, a.followers.d7), diff(a.followers.now, a.followers.d30)])}{last7.length ? ` · ${L('Oxirgi 7 kun qamrovi: {0}', [n(reach7)])}` : ''}</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {[[L('Postlar (30 kun)'), `${s.posts} · ${L('haftasiga {0}', [s.perWeek])}`], [L('O‘rtacha qamrov'), n(s.avgReach)], [L('O‘rtacha ko‘rish'), n(s.avgViews)],
            [L('Saqlash %'), pct(s.saveRate)], [L('Ulashish %'), pct(s.shareRate)], [L('Faollik %'), pct(s.engagementRate)],
            [L('Postdan profilga kirish'), n(s.profileVisits)], [L('Postdan obuna'), n(s.follows)],
            [L('Yangi odamlarga qamrov'), a.reachSplit ? pct(a.reachSplit.nonFollowerPct) : '—']].map(([k, val]) =>
            <div key={k} style={{ flex: '1 1 140px', padding: 8, border: '1px solid var(--border, #ddd)', borderRadius: 10 }}><div className="muted" style={{ fontSize: 12 }}>{k}</div><b>{val}</b></div>)}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>{L('Faollik % = (layk + izoh + saqlash + ulashish) / qamrov. Saqlash % kontent foydali ekanining eng yaxshi belgisi. Ma’lumot har 6 soatda yangilanadi{0}.', [v.lastSyncAt ? `, ${L('oxirgisi {0}', [tashTime(v.lastSyncAt)])}` : ''])}</p>

        <GroupTable title={L('Format bo‘yicha: rasm, karusel, Reels')} rows={a.formats} label={fmtLabel} watch />
        <GroupTable title={L('Kim joylagan: o‘zingiz, Sellzen avtomatik, collab')} rows={a.sources} label={srcLabel} />
        {a.collabApi === 'unsupported' && <p className="muted" style={{ fontSize: 12 }}>{L('Bu token bilan Instagram collab hammualliflarini bermayapti, shuning uchun collab postlar alohida ajratilmadi.')}</p>}
        {collabs.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Collab postlar')}</b>
          <table style={tbl}>
            <thead><tr><th style={cell}>{L('Sana')}</th><th style={cell}>{L('Hammualliflar')}</th><th style={cell}>{L('Hook (birinchi qator)')}</th><th style={cell}>{L('Qamrov')}</th><th style={cell}>{L('Faollik %')}</th></tr></thead>
            <tbody>{collabs.map((m) => <tr key={m.mediaId}><td style={cell}>{tashTime(m.postedAt)}</td><td style={cell}>{m.collab!.map((u) => `@${u}`).join(', ')}</td>
              <td style={cell}>{m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer">{m.hook || '—'}</a> : (m.hook || '—')}</td><td style={cell}>{n(m.metrics.reach)}</td><td style={cell}>{pct(m.engagementRate)}</td></tr>)}</tbody>
          </table>
        </div>}
        <p className="muted" style={{ fontSize: 12 }}>{L('Boshqa akkaunt egasi bo‘lgan collab postlar Instagram API orqali har doim ham kelmaydi.')}</p>

        {a.hours.length > 0 && <div style={{ marginTop: 12 }}>
          <b>{L('Post chiqqan soat va qamrov')}</b>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {a.hours.map((h) => <span key={h.hour} className="chip" style={{ fontSize: 12, padding: '2px 8px', border: '1px solid var(--border, #ddd)', borderRadius: 12 }}>{hh(h.hour)} · {n(h.avgReach)} ({h.posts})</span>)}
          </div>
        </div>}

        <div style={{ marginTop: 12 }}>
          <b>{L('Stories (oxirgi 14 kun)')}</b>
          {!a.stories.length ? <p className="muted" style={{ fontSize: 13 }}>{L('Stories ma’lumoti yo‘q. Stories faqat 24 soat ko‘rinadi, shuning uchun ko‘rsatkichlar har soatda olinadi.')}</p> : <>
            <p style={{ fontSize: 13 }}>{L('Stories: {0} ta · o‘rtacha qamrov {1} · chiqib ketish {2} · javoblar {3}', [ss.count, n(ss.avgReach), pct(ss.exitRate), ss.replies])}</p>
            <div style={{ overflowX: 'auto' }}>
              <table style={tbl}>
                <thead><tr><th style={cell}>{L('Sana')}</th><th style={cell}>{L('Mavzu')}</th><th style={cell}>{L('Qamrov')}</th><th style={cell}>{L('Ko‘rishlar')}</th><th style={cell}>{L('Javoblar')}</th>
                  <th style={cell}>{L('Keyingisiga o‘tdi')}</th><th style={cell}>{L('Orqaga qaytdi')}</th><th style={cell}>{L('Chiqib ketdi')}</th><th style={cell}>{L('Chiqish %')}</th></tr></thead>
                <tbody>{a.stories.map((x) => <tr key={x.mediaId}><td style={cell}>{tashTime(x.postedAt)}{x.ours ? ' · 🤖' : ''}</td><td style={cell}>{x.hook || '—'}</td><td style={cell}>{n(x.reach)}</td><td style={cell}>{n(x.views)}</td>
                  <td style={cell}>{n(x.replies)}</td><td style={cell}>{n(x.tapForward)}</td><td style={cell}>{n(x.tapBack)}</td><td style={cell}>{n(x.exits)}</td><td style={cell}>{pct(x.exitRate)}</td></tr>)}</tbody>
              </table>
            </div>
          </>}
          {v.lastStorySyncAt && <p className="muted" style={{ fontSize: 12 }}>{L('Stories oxirgi marta {0} da tekshirildi.', [tashTime(v.lastStorySyncAt)])}</p>}
        </div>

        <div style={{ marginTop: 12 }}>
          <b>{L('Auditoriya (obunachilar)')}</b>
          {demo && (demo.age?.length || demo.gender?.length || demo.city?.length || demo.country?.length)
            ? <div className="row" style={{ gap: 16, flexWrap: 'wrap', marginTop: 6, alignItems: 'flex-start' }}>
              <Bars title={L('Yosh')} rows={demo.age} /><Bars title={L('Jins')} rows={demo.gender} label={genderLabel} /><Bars title={L('Shahar')} rows={demo.city} /><Bars title={L('Mamlakat')} rows={demo.country} />
            </div>
            : <p className="muted" style={{ fontSize: 13 }}>{L('Instagram auditoriya ma’lumotini 100 tadan ko‘p obunachisi bor profillarga beradi. Ma’lumot kelishi bilan shu yerda chiqadi.')}</p>}
        </div>

        {a.hooks.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Qaysi hook ishlayapti')}</b>
          <table style={tbl}>
            <thead><tr><th style={cell}>{L('Hook (birinchi qator)')}</th><th style={cell}>{L('Postlar')}</th><th style={cell}>{L('O‘rtacha qamrov')}</th><th style={cell}>{L('Saqlash %')}</th><th style={cell}>{L('Faollik %')}</th></tr></thead>
            <tbody>{a.hooks.map((h, i) => <tr key={i}><td style={cell}>{h.hook}</td><td style={cell}>{h.posts}</td><td style={cell}>{n(h.avgReach)}</td><td style={cell}>{pct(h.saveRate)}</td><td style={cell}>{pct(h.engagementRate)}</td></tr>)}</tbody>
          </table>
        </div>}
        {a.kinds.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Avtomatik postlar turi bo‘yicha')}</b>
          <table style={tbl}>
            <thead><tr><th style={cell}>{L('Xabar turi')}</th><th style={cell}>{L('Postlar')}</th><th style={cell}>{L('O‘rtacha qamrov')}</th><th style={cell}>{L('Saqlash %')}</th></tr></thead>
            <tbody>{a.kinds.map((k) => <tr key={k.kind}><td style={cell}>{kindLabel(k.kind)}</td><td style={cell}>{k.posts}</td><td style={cell}>{n(k.avgReach)}</td><td style={cell}>{pct(k.saveRate)}</td></tr>)}</tbody>
          </table>
        </div>}
        {a.media.length > 0 && <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <b>{L('Oxirgi postlar (profildagi hammasi)')}</b>
          <table style={tbl}>
            <thead><tr><th style={cell}>{L('Sana')}</th><th style={cell}>{L('Hook (birinchi qator)')}</th><th style={cell}>{L('Qamrov')}</th><th style={cell}>{L('Ko‘rishlar')}</th><th style={cell}>{L('Layklar')}</th><th style={cell}>{L('Izohlar')}</th><th style={cell}>{L('Saqlashlar')}</th><th style={cell}>{L('Ulashishlar')}</th><th style={cell}>{L('Faollik %')}</th></tr></thead>
            <tbody>{a.media.map((m) => <tr key={m.mediaId}>
              <td style={cell}>{tashTime(m.postedAt)} · {fmtLabel(m.type)}{m.ours ? ' · 🤖' : ''}{m.collab?.length ? ' · collab' : ''}</td>
              <td style={cell}>{m.permalink ? <a href={m.permalink} target="_blank" rel="noreferrer">{m.hook || '—'}</a> : (m.hook || '—')}</td>
              <td style={cell}>{n(m.metrics.reach)}</td><td style={cell}>{n(m.metrics.views)}</td><td style={cell}>{n(m.metrics.likes)}</td><td style={cell}>{n(m.metrics.comments)}</td>
              <td style={cell}>{n(m.metrics.saved)}</td><td style={cell}>{n(m.metrics.shares)}</td><td style={cell}>{pct(m.engagementRate)}</td>
            </tr>)}</tbody>
          </table>
          <p className="muted" style={{ fontSize: 12 }}>{L('🤖 — Sellzen avtomatik chiqargan post.')}</p>
        </div>}
      </>}
    </section>
  </>;
}
