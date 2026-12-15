// Skaner va bot himoyasi (hodisa 2026-12-14: ikki IP'dan feroxbuster/ffuf/nuclei/SSTImap bilan ~350 ming so'rov,
// soxta hisoblar, admin chatiga va to'lov bildirishnomalariga ma'nosiz «kod» xabarlar, yopiq hamkorlik bo'limiga arizalar).
// Hammasi xotirada (qayta ishga tushganda nolga tushadi) — oddiy o'quvchiga ta'sir qilmaydigan chegaralar.
import type { IncomingMessage } from 'node:http';

/** Haqiqiy mijoz IP'si. Railway chekkasi X-Real-IP'ga mijoz manzilini yozadi; X-Forwarded-For'ning BIRINCHI qiymatini mijoz o'zi
 *  yuborishi mumkin (soxtalashtirib, IP chegaralarini chetlab o'tadi), shuning uchun u faqat X-Real-IP bo'lmasa va oxirgi qiymat olinadi. */
export function clientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>, trustProxy: boolean): string {
  if (trustProxy) {
    const real = String(req.headers['x-real-ip'] ?? '').trim();
    if (real) return real;
    const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (fwd.length) return fwd[fwd.length - 1]!;
  }
  return req.socket?.remoteAddress ?? 'x';
}

/** Ichki tarmoq manzili (proksi o'zi). TRUST_PROXY o'chiq bo'lsa barcha foydalanuvchilar shu manzil bilan keladi —
 *  bunday IP'ni bloklash butun saytni yopib qo'yadi, shuning uchun himoya chegaralari unga qo'llanmaydi. */
export const isPrivateIp = (ip: string): boolean => /^(::ffff:)?(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || /^(::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip) || ip === 'x';

/** Ochiq skaner dasturlari (User-Agent). Soxtalashtirish oson, lekin shovqinning katta qismini kesadi. */
const SCANNER_UA = /(feroxbuster|fuzz faster u fool|\bffuf\b|nuclei|sstimap|sqlmap|nikto|gobuster|dirbuster|dirsearch|wfuzz|wpscan|masscan|zgrab|nmap|acunetix|netsparker|burp ?collaborator|recon-diff|katana)/i;
export const isScannerUa = (ua: unknown): boolean => typeof ua === 'string' && SCANNER_UA.test(ua);

/** Bir IP'dan qisqa vaqtda ko'p 404 (mavjud bo'lmagan manzillarni terib chiqish) — shu IP vaqtincha to'liq bloklanadi. */
export class ProbeShield {
  private misses = new Map<string, number[]>();
  private banned = new Map<string, number>();
  constructor(private maxMisses = 40, private windowMs = 60_000, private banMs = 60 * 60_000) {}
  isBanned(ip: string, now = Date.now()): boolean {
    const until = this.banned.get(ip);
    if (until === undefined) return false;
    if (until > now) return true;
    this.banned.delete(ip); return false;
  }
  ban(ip: string, now = Date.now()): void { this.banned.set(ip, now + this.banMs); this.misses.delete(ip); }
  /** Javob 404 bo'lganda chaqiriladi; true — IP endi bloklandi. */
  miss(ip: string, now = Date.now()): boolean {
    const a = (this.misses.get(ip) ?? []).filter((t) => now - t < this.windowMs);
    a.push(now); this.misses.set(ip, a);
    if (this.misses.size > 20_000) for (const [k, v] of this.misses) if (!v.some((t) => now - t < this.windowMs)) this.misses.delete(k);
    if (a.length >= this.maxMisses) { this.ban(ip, now); return true; }
    return false;
  }
  bannedCount(now = Date.now()): number { let n = 0; for (const u of this.banned.values()) if (u > now) n++; return n; }
}

/** Hamkorlik (bloger/elchi/o'qituvchi) arizalari: egasi bo'limni yopgan (2026-12-14). Qayta ochish — PARTNERS_OPEN=1. */
/** Doimiy bloklangan IP'lar: 2026-12-14 hujumi manzillari + Railway'dagi BLOCKED_IPS (vergul bilan). */
export const ATTACKER_IPS = ['87.192.233.106', '87.192.233.125'];
export function blockedIps(env: NodeJS.ProcessEnv = process.env): Set<string> {
  return new Set([...ATTACKER_IPS, ...(env.BLOCKED_IPS ?? '').split(',').map((x) => x.trim()).filter(Boolean)]);
}
export const isBlockedIp = (ip: string, list: Set<string>): boolean => list.has(ip.replace(/^::ffff:/, ''));

export const partnersOpen = (env: NodeJS.ProcessEnv = process.env): boolean => env.PARTNERS_OPEN === '1';
