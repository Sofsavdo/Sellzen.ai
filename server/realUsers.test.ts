import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { realPlayer, subPayment } from './realUsers';

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE players (id INTEGER PRIMARY KEY, nickname TEXT, role TEXT); CREATE TABLE payments (id INTEGER PRIMARY KEY, track TEXT)");
db.exec("INSERT INTO players (nickname, role) VALUES ('ali', NULL), ('boss', 'admin'), ('deleted-7', NULL), ('Owner', NULL), ('o''neil', NULL)");
const names = (env: NodeJS.ProcessEnv) => (db.prepare(`SELECT nickname FROM players p WHERE ${realPlayer('p', env)} ORDER BY id`).all() as { nickname: string }[]).map((r) => r.nickname);
assert.deepEqual(names({}), ['ali', 'Owner', "o'neil"]);
assert.deepEqual(names({ ADMIN_NICKNAMES: 'owner, x' }), ['ali', "o'neil"]);
assert.deepEqual(names({ ADMIN_NICKNAMES: "o'neil" }), ['ali', 'Owner']);
db.exec("INSERT INTO payments (track) VALUES ('general'), ('all'), ('pack_voice5'), ('lang_a1_ru'), ('pass_week'), ('premium')");
const subs = (db.prepare(`SELECT track FROM payments y WHERE ${subPayment('y')} ORDER BY id`).all() as { track: string }[]).map((r) => r.track);
assert.deepEqual(subs, ['general', 'all', 'pass_week', 'premium']);
console.log('realUsers: OK');
