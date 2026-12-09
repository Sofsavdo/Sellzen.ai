import assert from 'node:assert/strict';
import { createDb } from './db';
import { ensureTasteTable, refundTaste, takeTaste, tasteVoiceLeft, tasteView } from './taste';
import { refundAssessment, useAssessment } from './entitle';

const db = createDb(); ensureTasteTable(db);
db.exec('CREATE TABLE IF NOT EXISTS live_usage (day TEXT NOT NULL, player_id INTEGER NOT NULL, seconds REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, player_id))');
const add = (n: string, tg: number | null) => Number(db.prepare('INSERT INTO players (token, nickname, created_at, updated_at, tg_id) VALUES (?, ?, 1, 1, ?)').run((n === 'ali' ? 'a' : 'b').repeat(48), n, tg).lastInsertRowid);
const guest = add('guest', null), ali = add('ali', 5);
// mehmon (tasdiqlanmagan) — sinov yo'q
assert.equal(takeTaste(db, guest, 'writing'), false); assert.equal(tasteVoiceLeft(db, guest), 0);
// tasdiqlangan — bir marta
assert.equal(takeTaste(db, ali, 'writing'), true); assert.equal(takeTaste(db, ali, 'writing'), false);
refundTaste(db, ali, 'writing'); assert.equal(takeTaste(db, ali, 'writing'), true, 'xato bo‘lsa qaytariladi');
assert.deepEqual(tasteView(db, ali), { writing: false, speaking: true, voiceSec: 180 });
// useAssessment: bepul tarifda tatib ko'rish, ikkinchisi 402
assert.equal(useAssessment(db, 'a'.repeat(48), 'speaking').limit, 1);
assert.throws(() => useAssessment(db, 'a'.repeat(48), 'speaking'), /tarif bilan/);
assert.throws(() => useAssessment(db, 'b'.repeat(48), 'writing'), /tarif bilan/);
refundAssessment(db, ali, 'speaking'); assert.equal(tasteView(db, ali).speaking, true);
// ovoz: 180 s dan ishlatilgani ayriladi
assert.equal(tasteVoiceLeft(db, ali), 180);
db.prepare("INSERT INTO live_usage (day, player_id, seconds) VALUES ('2026-12-09', ?, 100)").run(ali);
assert.equal(tasteVoiceLeft(db, ali), 80);
db.prepare("UPDATE live_usage SET seconds = 178 WHERE player_id = ?").run(ali);
assert.equal(tasteVoiceLeft(db, ali), 0, 'tugadi');
console.log('taste.test: ok');
