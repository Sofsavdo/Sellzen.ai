import assert from 'node:assert/strict';
import { blockedIps, clientIp, isBlockedIp, isPrivateIp, isScannerUa, partnersOpen, ProbeShield } from './shield';

// ---- Mijoz IP'si: X-Real-IP ustun, X-Forwarded-For'ning birinchi (soxtalashtiriladigan) qiymati olinmaydi ----
const req = (headers: Record<string, string>, remote = '10.0.0.1') => ({ headers, socket: { remoteAddress: remote } }) as unknown as Parameters<typeof clientIp>[0];
assert.equal(clientIp(req({ 'x-real-ip': '87.192.233.125', 'x-forwarded-for': '1.2.3.4, 87.192.233.125' }), true), '87.192.233.125');
assert.equal(clientIp(req({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }), true), '5.6.7.8');
assert.equal(clientIp(req({ 'x-real-ip': '9.9.9.9' }), false), '10.0.0.1');
assert.equal(clientIp(req({}), true), '10.0.0.1');

// ---- Skaner User-Agent ----
for (const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) feroxbuster/2.10.4', 'Fuzz Faster U Fool v2.1.0-dev', 'Mozilla/5.0 (compatible; Nuclei - Open-source project (github.com/projectdiscovery/nuclei))', 'sqlmap/1.8', 'SSTImap/1.2']) assert.equal(isScannerUa(ua), true, ua);
for (const ua of ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', 'TelegramBot (like TwitterBot)', 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36', '', undefined]) assert.equal(isScannerUa(ua), false, String(ua));

// ---- 404 terish: chegaradan oshsa IP vaqtincha bloklanadi, vaqt o'tgach ochiladi ----
const s = new ProbeShield(3, 60_000, 3_600_000);
assert.equal(s.miss('a', 0), false);
assert.equal(s.miss('a', 1), false);
assert.equal(s.miss('b', 2), false);
assert.equal(s.isBanned('a', 3), false);
assert.equal(s.miss('a', 4), true);
assert.equal(s.isBanned('a', 5), true);
assert.equal(s.isBanned('b', 5), false);
assert.equal(s.bannedCount(5), 1);
assert.equal(s.isBanned('a', 3_600_005), false);
// Oyna tashqarisidagi eski 404'lar hisoblanmaydi
const w = new ProbeShield(3, 1000, 10_000);
w.miss('c', 0); w.miss('c', 10);
assert.equal(w.miss('c', 5000), false);

// ---- Proksi (ichki) manzillari bloklanmaydi ----
for (const ip of ['10.0.0.1', '100.64.3.2', '172.20.1.1', '192.168.1.5', '127.0.0.1', '::1', '::ffff:10.1.2.3', 'fd12:3456::1', 'x']) assert.equal(isPrivateIp(ip), true, ip);
for (const ip of ['87.192.233.125', '213.230.64.1', '172.32.0.1', '100.128.0.1', '2a02:6b8::1']) assert.equal(isPrivateIp(ip), false, ip);

// ---- Hamkorlik bo'limi faqat PARTNERS_OPEN=1 bo'lsa ochiq ----
assert.equal(partnersOpen({}), false);
assert.equal(partnersOpen({ PARTNERS_OPEN: '0' }), false);
assert.equal(partnersOpen({ PARTNERS_OPEN: '1' }), true);

// ---- Doimiy blok: hujumchi IP'lari va BLOCKED_IPS ----
const bl = blockedIps({ BLOCKED_IPS: ' 1.2.3.4 ,, 5.6.7.8' } as NodeJS.ProcessEnv);
for (const ip of ['87.192.233.106', '87.192.233.125', '::ffff:87.192.233.106', '1.2.3.4', '5.6.7.8']) assert.equal(isBlockedIp(ip, bl), true, ip);
for (const ip of ['87.192.233.107', '10.0.0.1', '']) assert.equal(isBlockedIp(ip, bl), false, ip);
assert.equal(blockedIps({} as NodeJS.ProcessEnv).size, 2);

console.log('shield: OK');
