// Til o'yinlari (2–3-bosqich, egasi 2026-12-14): Blits, So'z top (tarjima va harflar), kunlik chaqiruv va duel.
// Davra'dan qoidalar (60 soniya, tezlik bonusi, imkonsiz tezlik belgisi), savollar esa Sellzen kurslari kontentidan.
// O'yinlar bepul va ro'yxatdan o'tishsiz: token bo'lmasa — mehmon o'yini; reytinglar faqat hisobi borlarga.
// Chaqiruv havolasi (?c=<id>) va duel (qisqa kod) — do'stlar xuddi shu urug' bilan, ya'ni aynan shu savollarni yechadi.
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { ApiError, byToken, playerIdOf } from './db';
import { cleanGuestName } from './iqGame';
import { buildChoice, buildLetters, buildTiles, isGameLang, isLevel, LANG_LEVELS, LETTERS_LANGS, dictFor, norm, seedFrom, type ChoiceQuestion, type GameLang, type TileQuestion } from './games/pools';
import { scoreChoice, scoreLetters, scoreTiles, type RoundOutcome } from './games/scoring';

export const ROUND_GAMES = ['blitz', 'daily', 'translate', 'letters'] as const;
export type RoundGame = (typeof ROUND_GAMES)[number];
const isGame = (v: unknown): v is RoundGame => typeof v === 'string' && (ROUND_GAMES as readonly string[]).includes(v);

/** Raund uzunligi va savollar soni (60 soniyada hech kim ulgurmaydigan darajada ko'p). */
export const SPEC: Record<RoundGame, { sec: number; n: number }> = {
  blitz: { sec: 60, n: 40 }, daily: { sec: 60, n: 10 }, translate: { sec: 60, n: 25 }, letters: { sec: 90, n: 0 },
};
/** Kunlik chaqiruv hamma uchun bir xil: ingliz tilida A2–B1, boshqa tillarda A1–A2 so'zlari. */
export const DAILY_LEVELS: Record<GameLang, string[]> = { en: ['A2', 'B1'], de: ['A1', 'A2'], ru: ['A1', 'A2'], ko: ['A1', 'A2'], tr: ['A1', 'A2'] };
export const PLAY_TTL_MS = 2 * 3_600_000;
/** O'yin boshlanadigan tillar (egasi, 2026-12-14: "o'yinlar faqat ingliz tili uchun yetarli"). */
export const PLAY_LANGS: GameLang[] = ['en'];
/** Mehmon ismini natijadan keyin yozish uchun muddat. */
const NAME_TTL_MS = 24 * 3_600_000;
/** Raund tugagach natijani yuborish uchun zaxira vaqt (sanoq, tarmoq). */
export const LATE_GRACE_SEC = 20;
const STARTS_PER_HOUR = 60;
const DUELS_PER_HOUR = 20;
const TOP = 10;
const TASHKENT_MS = 5 * 3_600_000;
/** Toshkent bo'yicha kun: kunlik chaqiruv hamma uchun mahalliy yarim tunda almashadi. */
export const dayOf = (now: number): string => new Date(now + TASHKENT_MS).toISOString().slice(0, 10);

const guestStarts = new Map<string, number[]>();
const guestLimited = (ip: string, now: number, limit: number): boolean => {
  const list = (guestStarts.get(ip) ?? []).filter((t) => t > now - 3_600_000);
  if (guestStarts.size > 50_000) guestStarts.clear();
  if (list.length >= limit) { guestStarts.set(ip, list); return true; }
  list.push(now); guestStarts.set(ip, list); return false;
};
const tryPlayer = (db: DatabaseSync, token: string): { id: number } | null => {
  if (!token) return null;
  try { return byToken(db, token); } catch { return null; }
};

export function ensureGameTables(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS game_plays (
    id TEXT PRIMARY KEY,
    game TEXT NOT NULL,
    lang TEXT NOT NULL,
    level TEXT NOT NULL,
    day TEXT,
    seed INTEGER NOT NULL,
    player_id INTEGER REFERENCES players(id),
    guest_name TEXT,
    challenge_of TEXT,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    score INTEGER,
    counted INTEGER NOT NULL DEFAULT 0,
    result TEXT
  )`);
  const cols = (db.prepare('PRAGMA table_info(game_plays)').all() as { name: string }[]).map((c) => c.name);
  // skip — shu o'yin yasalganda chetlangan so'zlar (qayta yasash bir xil chiqishi uchun), words — shu o'yinda chiqqan so'zlar
  if (!cols.includes('skip')) db.exec('ALTER TABLE game_plays ADD COLUMN skip TEXT');
  if (!cols.includes('words')) db.exec('ALTER TABLE game_plays ADD COLUMN words TEXT');
  db.exec('CREATE INDEX IF NOT EXISTS game_plays_player ON game_plays (player_id, started_at)');
  db.exec('CREATE INDEX IF NOT EXISTS game_plays_rating ON game_plays (game, lang, level, counted, finished_at)');
  db.exec('CREATE INDEX IF NOT EXISTS game_plays_challenge ON game_plays (challenge_of)');
  db.exec(`CREATE TABLE IF NOT EXISTS game_duels (
    code TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    play_id TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    player_id INTEGER
  )`);
}

/** Takrorsiz so'z tanlanadigan o'yinlar va qancha oldingi o'yin hisobga olinadi. */
const FRESH_GAMES: readonly RoundGame[] = ['blitz', 'translate'];
export const FRESH_PLAYS = 4;
const FRESH_WINDOW_MS = 3 * 86_400_000;
const parseWords = (v: unknown): string[] => { try { const a = JSON.parse(String(v ?? '[]')); return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string').slice(0, 400) : []; } catch { return []; } };
/** O'yinchining shu o'yin, til va darajadagi oxirgi FRESH_PLAYS o'yinida (3 kun ichida) chiqqan so'zlar. */
function recentWords(db: DatabaseSync, playerId: number, game: RoundGame, lang: GameLang, level: string, now: number): string[] {
  const rows = db.prepare('SELECT words FROM game_plays WHERE player_id = ? AND game = ? AND lang = ? AND level = ? AND started_at > ? AND words IS NOT NULL ORDER BY started_at DESC LIMIT ?')
    .all(playerId, game, lang, level, now - FRESH_WINDOW_MS, FRESH_PLAYS) as { words: string }[];
  return [...new Set(rows.flatMap((r) => parseWords(r.words)))];
}

/** Har o'yin turi uchun ochiq holat (mijozga) va kalit (faqat serverda) — urug'dan qayta yasaladi. */
interface Built {
  questions?: ChoiceQuestion[];
  tiles?: TileQuestion[];
  letters?: { letters: string[]; hashes: string[]; total: number; min: number };
  score: (submission: Record<string, unknown>, elapsedMs: number) => RoundOutcome & { review: Review[] };
  /** Savol bo'lib chiqqan so'zlar (keyingi o'yinlarda takrorlanmasligi uchun). */
  words?: string[];
}
export interface Review { tx: string; uz: string; found?: boolean }

const levelsOf = (game: RoundGame, lang: GameLang, level: string): string[] =>
  game === 'daily' ? DAILY_LEVELS[lang] : game === 'letters' ? [...LANG_LEVELS[lang]] : [level];

function build(game: RoundGame, seed: number, lang: GameLang, level: string, salt: string, skip?: ReadonlySet<string>): Built {
  const durationMs = SPEC[game].sec * 1000;
  if (game === 'letters') {
    const r = buildLetters(seed, lang, salt);
    if (!r) throw new ApiError(409, 'Bu tilda harflar o‘yini hozircha yo‘q. Tarjima rejimini tanlang.');
    const meaning = dictFor(lang).meaning;
    return {
      letters: { letters: r.letters, hashes: r.hashes, total: r.valid.length, min: r.min },
      score: (sub, elapsedMs) => {
        const out = scoreLetters(r.valid, r.seedWord, sub.words, r.min);
        // 90 soniyalik raundni 5 soniyada bir nechta so'z bilan tugatib bo'lmaydi
        const flags = elapsedMs < 5_000 && out.accepted.length > 2 ? ['too_fast'] : [];
        const found = new Set(out.accepted);
        const review = [...r.valid].sort((a, b) => [...b].length - [...a].length).map((w) => ({ tx: w, uz: meaning.get(w) ?? '', found: found.has(w) }));
        return { score: out.score, correct: out.accepted.length, answered: out.accepted.length + out.rejected, flags, wrong: [], review };
      },
    };
  }
  if (game === 'translate') {
    const r = buildTiles(seed, lang, levelsOf(game, lang, level), SPEC[game].n, skip);
    return {
      tiles: r.questions,
      words: Object.values(r.review).map((x) => norm(x.tx)),
      score: (sub, elapsedMs) => {
        const out = scoreTiles(r.key, sub.answers, { durationMs, elapsedMs });
        return { ...out, review: out.wrong.slice(0, 20).map((id) => r.review[id]!) };
      },
    };
  }
  const r = buildChoice(seed, lang, levelsOf(game, lang, level), SPEC[game].n, skip);
  return {
    questions: r.questions,
    words: Object.values(r.review).map((x) => norm(x.tx)),
    score: (sub, elapsedMs) => {
      const out = scoreChoice(r.key, sub.answers, { durationMs, elapsedMs });
      return { ...out, review: out.wrong.slice(0, 20).map((id) => r.review[id]!) };
    },
  };
}

export interface Challenger { nickname: string; score: number }
export interface RoundStart {
  id: string; game: RoundGame; lang: GameLang; level: string; day: string | null; durationSec: number;
  questions?: ChoiceQuestion[]; tiles?: TileQuestion[]; letters?: Built['letters'];
  challenger: Challenger | null;
}

interface PlayRow { id: string; game: RoundGame; lang: GameLang; level: string; day: string | null; seed: number; skip: string | null; player_id: number | null; challenge_of: string | null; started_at: number; finished_at: number | null; score: number | null; counted: number; nickname: string }
const PLAY_SQL = `SELECT g.*, COALESCE(p.nickname, g.guest_name, '') AS nickname FROM game_plays g LEFT JOIN players p ON p.id = g.player_id WHERE g.id = ?`;
const playRow = (db: DatabaseSync, id: unknown): PlayRow | undefined => db.prepare(PLAY_SQL).get(String(id ?? '').slice(0, 40)) as PlayRow | undefined;

/** O'yin boshlash. `challenge` — do'stning hisoblangan o'yini: xuddi shu savollar, natijalar solishtiriladi. */
export function startRound(db: DatabaseSync, token: string, body: Record<string, unknown>, ip = 'x', now = Date.now()): RoundStart {
  const p = tryPlayer(db, token);
  const recent = p ? (db.prepare('SELECT COUNT(*) AS n FROM game_plays WHERE player_id = ? AND started_at > ?').get(p.id, now - 3_600_000) as { n: number }).n : 0;
  if (p ? recent >= STARTS_PER_HOUR : guestLimited(ip, now, STARTS_PER_HOUR)) throw new ApiError(429, 'Juda ko‘p o‘yin boshlandi. Birozdan keyin qayta urinib ko‘ring.');
  let game: unknown = body.game, lang: unknown = body.lang, level: unknown = body.level;
  let seed = randomInt(1, 2 ** 31);
  let day: string | null = null;
  let challengeOf: string | null = null;
  let challenger: Challenger | null = null;
  let skip: string[] = [];
  const c = typeof body.challenge === 'string' && body.challenge ? playRow(db, body.challenge) : undefined;
  // O'z chaqiruvini o'zi qayta yechsa — oddiy yangi o'yin (bir xil savollarni yodlab ballni ko'tarib bo'lmasin)
  if (c && c.counted === 1 && (!p || c.player_id !== p.id)) {
    ({ game, lang, level, seed, day } = c);
    skip = parseWords(c.skip); // do'st aynan shu savollarni oladi
    challengeOf = c.id;
    challenger = { nickname: c.nickname, score: c.score ?? 0 };
  }
  if (!isGame(game)) throw new ApiError(400, 'O‘yin turi noma’lum');
  if (!isGameLang(lang)) throw new ApiError(400, 'Tilni tanlang');
  // O'yinlar faqat ingliz tilida (egasi, 2026-12-14): boshqa tillar so'zlari bazada qoladi, lekin o'yin boshlanmaydi
  if (!PLAY_LANGS.includes(lang)) throw new ApiError(409, 'O‘yinlar faqat ingliz tilida');
  if (game === 'letters' && !LETTERS_LANGS.includes(lang)) throw new ApiError(409, 'Bu tilda harflar o‘yini hozircha yo‘q. Tarjima rejimini tanlang.');
  if (game === 'daily' || game === 'letters') level = 'all';
  else if (!isLevel(lang, level)) throw new ApiError(400, 'Darajani tanlang');
  if (game === 'daily' && !challengeOf) { day = dayOf(now); seed = seedFrom(`daily:${day}:${lang}`); }
  // O'z o'yinida yaqinda ko'rgan so'zlari qayta chiqmasin (kunlik va chaqiruvda hamma uchun bir xil savollar qoladi)
  if (p && !challengeOf && FRESH_GAMES.includes(game)) skip = recentWords(db, p.id, game, lang, String(level), now);
  const id = randomBytes(9).toString('base64url');
  const b = build(game, seed, lang, String(level), id, skip.length ? new Set(skip) : undefined);
  db.prepare('INSERT INTO game_plays (id, game, lang, level, day, seed, player_id, guest_name, challenge_of, started_at, skip, words) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, game, lang, String(level), day, seed, p?.id ?? null, p ? null : cleanGuestName(body.name), challengeOf, now, skip.length ? JSON.stringify(skip) : null, b.words ? JSON.stringify(b.words) : null);
  return { id, game, lang, level: String(level), day, durationSec: SPEC[game].sec, questions: b.questions, tiles: b.tiles, letters: b.letters, challenger };
}

export interface RoundRating {
  top: { rank: number; nickname: string; score: number; me: boolean }[];
  me: { rank: number; score: number } | null;
  players: number;
}
export interface RoundDone {
  id: string; game: RoundGame; lang: GameLang; level: string; day: string | null;
  score: number; correct: number; answered: number; counted: boolean; flags: string[]; xp: number;
  review: Review[]; versus: (Challenger & { won: boolean | null }) | null; rating: RoundRating;
}

/** XP: hisoblangan o'yinda 5 + har to'g'ri javobga 2 (ko'pi 40); kunlik chaqiruvning birinchi urinishiga yana 10. */
export const roundXp = (correct: number, counted: boolean, daily: boolean): number => (counted ? Math.min(40, 5 + correct * 2) + (daily ? 10 : 0) : 0);

export function submitRound(db: DatabaseSync, token: string, id: string, body: Record<string, unknown>, now = Date.now()): RoundDone {
  const row = playRow(db, id);
  // Hisobli o'yinni faqat egasi yakunlaydi; mehmon o'yini tasodifiy id (72 bit) bilan topiladi
  const p = row?.player_id != null ? byToken(db, token) : null;
  if (!row || (row.player_id != null && row.player_id !== p?.id)) throw new ApiError(404, 'O‘yin topilmadi');
  if (row.finished_at !== null) throw new ApiError(409, 'Bu o‘yin allaqachon yakunlangan');
  if (now - row.started_at > PLAY_TTL_MS) throw new ApiError(410, 'O‘yin muddati tugagan. Yangisini boshlang.');
  const rowSkip = parseWords(row.skip);
  const out = build(row.game, row.seed, row.lang, row.level, row.id, rowSkip.length ? new Set(rowSkip) : undefined).score(body, now - row.started_at);
  const flags = [...out.flags];
  // Mijoz vaqt tugashi bilan o'zi yuboradi; juda kech yuborilgan natija (masalan, javoblarni qidirib o'tirgan) hisoblanmaydi
  if (now - row.started_at > (SPEC[row.game].sec + LATE_GRACE_SEC) * 1000) flags.push('late');
  // Kunlik chaqiruvda faqat kunning birinchi urinishi hisoblanadi
  if (row.game === 'daily' && row.player_id != null && row.day) {
    const before = db.prepare("SELECT 1 FROM game_plays WHERE game = 'daily' AND lang = ? AND day = ? AND player_id = ? AND counted = 1 AND id <> ? LIMIT 1").get(row.lang, row.day, row.player_id, row.id);
    if (before) flags.push('daily_repeat');
  }
  const counted = flags.length === 0;
  db.prepare('UPDATE game_plays SET finished_at = ?, score = ?, counted = ?, result = ? WHERE id = ?')
    .run(now, out.score, counted ? 1 : 0, JSON.stringify({ correct: out.correct, answered: out.answered, flags }), row.id);
  let versus: RoundDone['versus'] = null;
  if (row.challenge_of) {
    const c = playRow(db, row.challenge_of);
    if (c && c.score !== null) versus = { nickname: c.nickname, score: c.score, won: out.score === c.score ? null : out.score > c.score };
  }
  return {
    id: row.id, game: row.game, lang: row.lang, level: row.level, day: row.day,
    score: out.score, correct: out.correct, answered: out.answered, counted, flags,
    xp: roundXp(out.correct, counted, row.game === 'daily'), review: out.review, versus,
    rating: roundRating(db, token, row.game, row.lang, row.level, row.day, now),
  };
}

/** Reyting (faqat hisobi borlar): Blits va So'z top — oxirgi 7 kundagi eng yaxshi natija; kunlik — shu kunning birinchi urinishi. */
export function roundRating(db: DatabaseSync, token: string | undefined, game: unknown, lang: unknown, level: unknown, day: string | null = null, now = Date.now()): RoundRating {
  if (!isGame(game) || !isGameLang(lang)) throw new ApiError(400, 'O‘yin yoki til noma’lum');
  const meId = playerIdOf(db, token, now);
  const lv = game === 'daily' || game === 'letters' ? 'all' : String(level ?? '');
  const rows = (game === 'daily'
    ? db.prepare(`SELECT g.player_id AS pid, p.nickname, MAX(g.score) AS best, MIN(g.finished_at) AS first FROM game_plays g JOIN players p ON p.id = g.player_id
        WHERE g.game = 'daily' AND g.lang = ? AND g.day = ? AND g.counted = 1 GROUP BY g.player_id ORDER BY best DESC, first ASC`).all(lang, day ?? dayOf(now))
    : db.prepare(`SELECT g.player_id AS pid, p.nickname, MAX(g.score) AS best, MIN(g.finished_at) AS first FROM game_plays g JOIN players p ON p.id = g.player_id
        WHERE g.game = ? AND g.lang = ? AND g.level = ? AND g.counted = 1 AND g.finished_at > ? GROUP BY g.player_id ORDER BY best DESC, first ASC`).all(game, lang, lv, now - 7 * 86_400_000)
  ) as { pid: number; nickname: string; best: number }[];
  const rank = (score: number) => 1 + rows.filter((x) => x.best > score).length;
  const mine = rows.find((r) => r.pid === meId);
  return {
    top: rows.slice(0, TOP).map((r) => ({ rank: rank(r.best), nickname: r.nickname, score: r.best, me: r.pid === meId })),
    me: mine ? { rank: rank(mine.best), score: mine.best } : null,
    players: rows.length,
  };
}

/** Chaqiruv havolasi ma'lumoti (mehmonga ham ochiq): kim, qaysi o'yin, necha ball. */
export function roundChallengeInfo(db: DatabaseSync, id: string): Challenger & { game: RoundGame; lang: GameLang; level: string } {
  const c = playRow(db, id);
  if (!c || c.counted !== 1 || c.score === null) throw new ApiError(404, 'Chaqiruv topilmadi');
  return { nickname: c.nickname, score: c.score, game: c.game, lang: c.lang, level: c.level };
}

// ---------------- Duel: qisqa kod + shu o'yinni yechganlar jadvali ----------------
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export type DuelKind = 'round' | 'iq';
export interface DuelBoardRow { id: string; nickname: string; score: number }
export interface GameDuel {
  code: string; kind: DuelKind; game: RoundGame | 'iq'; lang: GameLang | null; level: string | null;
  play: string; creator: string; board: DuelBoardRow[];
}

/** Yakunlangan va hisoblangan o'yindan duel ochish: do'stlar havola orqali xuddi shu savollarni yechadi, jadvalda hamma ko'rinadi. */
export function createGameDuel(db: DatabaseSync, token: string, kind: unknown, playId: unknown, ip = 'x', now = Date.now()): GameDuel {
  if (kind !== 'round' && kind !== 'iq') throw new ApiError(400, 'Duel turi noma’lum');
  const table = kind === 'iq' ? 'iq_plays' : 'game_plays';
  const play = db.prepare(`SELECT id, player_id, counted, finished_at FROM ${table} WHERE id = ?`).get(String(playId ?? '').slice(0, 40)) as
    { id: string; player_id: number | null; counted: number; finished_at: number | null } | undefined;
  if (!play || play.finished_at === null) throw new ApiError(404, 'O‘yin topilmadi');
  if (play.player_id != null && tryPlayer(db, token)?.id !== play.player_id) throw new ApiError(404, 'O‘yin topilmadi');
  if (play.counted !== 1) throw new ApiError(409, 'Bu natija hisoblanmadi, undan duel ochib bo‘lmaydi');
  const have = db.prepare('SELECT code FROM game_duels WHERE play_id = ?').get(play.id) as { code: string } | undefined;
  if (have) return getGameDuel(db, have.code);
  const p = tryPlayer(db, token);
  const recent = p ? (db.prepare('SELECT COUNT(*) AS n FROM game_duels WHERE player_id = ? AND created_at > ?').get(p.id, now - 3_600_000) as { n: number }).n : 0;
  if (p ? recent >= DUELS_PER_HOUR : guestLimited(`duel:${ip}`, now, DUELS_PER_HOUR)) throw new ApiError(429, 'Soatiga 20 tadan ko‘p duel ochib bo‘lmaydi');
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    try {
      db.prepare('INSERT INTO game_duels (code, kind, play_id, created_at, player_id) VALUES (?, ?, ?, ?, ?)').run(code, kind, play.id, now, p?.id ?? null);
      return getGameDuel(db, code);
    } catch { /* kod band — qayta uriniladi */ }
  }
  throw new ApiError(500, 'Kod yaratib bo‘lmadi');
}

export function getGameDuel(db: DatabaseSync, code: string): GameDuel {
  const d = db.prepare('SELECT code, kind, play_id FROM game_duels WHERE code = ?').get(String(code ?? '').toUpperCase().slice(0, 12)) as { code: string; kind: DuelKind; play_id: string } | undefined;
  if (!d) throw new ApiError(404, 'Duel topilmadi');
  if (d.kind === 'iq') {
    const board = db.prepare(`SELECT q.id, COALESCE(p.nickname, q.guest_name, '') AS nickname, q.iq AS score FROM iq_plays q LEFT JOIN players p ON p.id = q.player_id
      WHERE (q.id = ? OR q.challenge_of = ?) AND q.counted = 1 ORDER BY q.iq DESC, q.finished_at ASC LIMIT 30`).all(d.play_id, d.play_id) as unknown as DuelBoardRow[];
    const creator = board.find((r) => r.id === d.play_id)?.nickname ?? '';
    return { code: d.code, kind: 'iq', game: 'iq', lang: null, level: null, play: d.play_id, creator, board };
  }
  const c = playRow(db, d.play_id);
  if (!c) throw new ApiError(404, 'Duel topilmadi');
  const board = db.prepare(`SELECT g.id, COALESCE(p.nickname, g.guest_name, '') AS nickname, g.score FROM game_plays g LEFT JOIN players p ON p.id = g.player_id
    WHERE (g.id = ? OR g.challenge_of = ?) AND g.counted = 1 ORDER BY g.score DESC, g.finished_at ASC LIMIT 30`).all(d.play_id, d.play_id) as unknown as DuelBoardRow[];
  return { code: d.code, kind: 'round', game: c.game, lang: c.lang, level: c.level, play: c.id, creator: c.nickname, board };
}

/**
 * Mehmon ismi natija sahifasida yoziladi (o'yin boshida maydon yo'q, klaviatura o'yinni to'smasin; egasi 2026-12-14).
 * Faqat mehmon o'yini (hisobli o'yinda ism — hisob nomi), tasodifiy id (72 bit) bilan topiladi, boshlangandan 24 soat ichida.
 */
export function setPlayName(db: DatabaseSync, kind: unknown, id: unknown, name: unknown, now = Date.now()): { ok: true } {
  const table = kind === 'iq' ? 'iq_plays' : kind === 'round' ? 'game_plays' : null;
  if (!table) throw new ApiError(400, 'O‘yin turi noma’lum');
  const row = db.prepare(`SELECT player_id, started_at FROM ${table} WHERE id = ?`).get(String(id ?? '').slice(0, 40)) as { player_id: number | null; started_at: number } | undefined;
  if (!row || row.player_id !== null || now - row.started_at > NAME_TTL_MS) throw new ApiError(404, 'O‘yin topilmadi');
  db.prepare(`UPDATE ${table} SET guest_name = ? WHERE id = ?`).run(cleanGuestName(name), String(id));
  return { ok: true };
}
