// O'yinlar ro'yxati: bosh sahifadagi «O'yinlar» bloki va #/games sahifasi bir xil ro'yxatdan foydalanadi.
import { L } from '../i18n';
import type { GameLook } from './gameLook';

export interface GameEntry { href: string; look: GameLook; title: string; text: string; closed?: boolean }

/** Hamma o'yinlar ingliz tilida (egasi, 2026-12-14). Har birining Davra'dagidek o'z rangi va rasmi bor (gameLook). */
export const gamesList = (): GameEntry[] => allGames().filter((g) => !g.closed);

const allGames = (): GameEntry[] => [
  { href: '#/games/blitz', look: 'blitz', title: L('Blits'), text: L('60 soniya: inglizcha so‘z va 4 variant') },
  { href: '#/games/iq', look: 'iq', title: L('IQ test'), text: L('25 ta mantiq topshirig‘i, sertifikat va reyting') },
  { href: '#/games/wordtop', look: 'wordtop', title: L('So‘z top'), text: L('Harflardan inglizcha so‘z yig‘ing') },
  { href: '#/games/daily', look: 'daily', title: L('Kunlik chaqiruv'), text: L('Har kuni hamma uchun bir xil 10 savol') },
  { href: '#/games/duel', look: 'duel', title: L('Duel'), text: L('Do‘stlar bilan bir xil savollarda, ro‘yxatsiz ham') },
  // «Jim qolma! — Minora» vaqtincha yopilgan (egasi, 2026-12-14): ro'yxatda ko'rinmaydi, kod va #/challenge sahifasi saqlanadi. Qaytarish: closed belgisini olib tashlang.
  { href: '#/challenge', look: 'challenge', title: L('Jim qolma! — Minora'), text: L('Inglizcha gapiring, minora o‘sadi'), closed: true },
  { href: '#/games/rush', look: 'rush', title: L('So‘z poygasi'), text: L('60 soniya, 3 jon, kombo ball') },
  { href: '#/games/pairs', look: 'pairs', title: L('Juftlik'), text: L('So‘z va ma’noni juftlang') },
  { href: '#/games/spell', look: 'spell', title: L('Imlo sinovi'), text: L('Ma’noga qarab inglizcha so‘zni yozing') },
];

const OPEN_KEY = 'sz.gamesOpen';
const BACK_KEY = 'sz.gamesBack';
/** Bosh sahifadagi blok ochiq/yopiqligi shu tab sessiyasida eslab qolinadi. */
export const gamesOpen = (): boolean => { try { return sessionStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };
export const setGamesOpen = (open: boolean): void => { try { sessionStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch { /* sessiya xotirasi yo'q */ } };
/** «O'yinlardan chiqish»: bosh sahifaga, o'yinlar bloki ochiq holda va unga aylantirilgan holda qaytadi. */
export const markGamesBack = (): void => { setGamesOpen(true); try { sessionStorage.setItem(BACK_KEY, '1'); } catch { /* */ } };
export const takeGamesBack = (): boolean => { try { const v = sessionStorage.getItem(BACK_KEY) === '1'; sessionStorage.removeItem(BACK_KEY); return v; } catch { return false; } };
/** O'yin sahifalari: tepada «O'yinlardan chiqish» tugmasi ko'rinadi. */
export const GAME_ROUTE = /^#\/(games(\/[\w-]+){0,2}(\?.*)?|challenge|duel(\/[A-Za-z0-9]{4,12})?)$/;
