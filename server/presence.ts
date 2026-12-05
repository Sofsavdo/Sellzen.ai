// Hozir saytda kim bor: xotirada saqlanadigan yengil «yurak urishi» (heartbeat). Bazaga yozilmaydi, qayta ishga tushganda tozalanadi.
// Kirgan o'quvchi — laqabi bilan, mehmon — faqat soni va bo'limi (anonim). Admin «Hozir onlayn» panelida ko'radi.
export interface Beat { key: string; pid: number | null; nickname: string | null; route: string; at: number; since: number; routeSince: number }
const beats = new Map<string, Beat>();
export const ONLINE_MS = 90_000;      // shundan keyin «onlayn emas»
const KEEP_MS = 10 * 60_000;          // xotirada saqlash
const MAX = 5000;

/** Yo'l faqat xavfsiz belgilardan: «#/learn/b1-u1-l1» ko'rinishida; boshqa narsa — «/». */
export function cleanRoute(raw: unknown): string {
  const s = String(raw ?? '').trim();
  return /^#?\/[A-Za-z0-9_\-./]{0,70}$/.test(s) ? (s.startsWith('#') ? s : `#${s}`) : '#/';
}
export const cleanVid = (raw: unknown): string => { const s = String(raw ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); return s; };

export function beat(o: { pid: number | null; nickname: string | null; vid: string; route: unknown }, now = Date.now()): void {
  const key = o.pid ? `p${o.pid}` : o.vid ? `g${o.vid}` : '';
  if (!key) return;
  const route = cleanRoute(o.route);
  const prev = beats.get(key);
  beats.set(key, { key, pid: o.pid, nickname: o.nickname, route, at: now, since: prev && now - prev.at < ONLINE_MS * 2 ? prev.since : now, routeSince: prev && prev.route === route && now - prev.at < ONLINE_MS * 2 ? prev.routeSince : now });
  if (beats.size > MAX || Math.random() < 0.02) for (const [k, v] of beats) if (now - v.at > KEEP_MS) beats.delete(k);
  if (beats.size > MAX) beats.delete(beats.keys().next().value as string);
}

/** Yo'ldan bo'lim nomi (admin ko'radigan kalit; matnga mijoz tarjima qiladi). */
export function sectionOf(route: string): string {
  const seg = route.replace(/^#\//, '').split('/')[0] ?? '';
  const map: Record<string, string> = { '': 'home', learn: 'learn', til: 'lang', lang: 'lang', coach: 'coach', sellzen: 'coach', speaking: 'exam', exam: 'exam', mocks: 'exam', results: 'exam', tools: 'exam', pricing: 'pricing', pay: 'pricing', profile: 'profile', games: 'games', mistakes: 'mistakes', grammar: 'learn', placement: 'learn', login: 'auth', start: 'auth', welcome: 'auth', admin: 'admin', groups: 'groups', skills: 'learn', partners: 'partners', challenge: 'games', duel: 'games', help: 'support' };
  return map[seg] ?? 'other';
}

export interface OnlineView { now: number; total: number; users: number; guests: number; bySection: Record<string, number>; list: { playerId: number; nickname: string; route: string; section: string; seenAgo: number; onlineFor: number; inRouteFor: number }[] }
export function snapshot(now = Date.now()): OnlineView {
  const live = [...beats.values()].filter((b) => now - b.at <= ONLINE_MS);
  const bySection: Record<string, number> = {};
  for (const b of live) { const s = sectionOf(b.route); bySection[s] = (bySection[s] ?? 0) + 1; }
  const list = live.filter((b) => b.pid).sort((a, b) => b.at - a.at).slice(0, 200).map((b) => ({ playerId: b.pid!, nickname: b.nickname ?? `#${b.pid}`, route: b.route, section: sectionOf(b.route), seenAgo: Math.round((now - b.at) / 1000), onlineFor: Math.round((now - b.since) / 1000), inRouteFor: Math.round((now - b.routeSince) / 1000) }));
  return { now, total: live.length, users: live.filter((b) => b.pid).length, guests: live.filter((b) => !b.pid).length, bySection, list };
}
export const _reset = (): void => beats.clear();
