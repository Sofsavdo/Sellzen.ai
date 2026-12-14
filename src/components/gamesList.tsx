// O'yinlar ro'yxati: bosh sahifadagi «O'yinlar» bloki va #/games sahifasi bir xil ro'yxatdan foydalanadi.
import { BookOpen, Brain, CalendarDays, Mic, Puzzle, Swords, Timer, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { L } from '../i18n';

export interface GameEntry { href: string; icon: ReactNode; cls: string; title: string; text: string }

export const gamesList = (): GameEntry[] => [
  { href: '#/games/blitz', icon: <Timer size={26} color="#ffb02e" />, cls: 'g4', title: L('Blits'), text: L('60 soniya: 5 til, o‘z darajangizda') },
  { href: '#/games/iq', icon: <Brain size={26} color="#7b61ff" />, cls: 'g5', title: L('IQ test'), text: L('25 ta mantiq topshirig‘i, sertifikat va reyting') },
  { href: '#/games/wordtop', icon: <Puzzle size={26} color="#5cd6ff" />, cls: 'g2', title: L('So‘z top'), text: L('Harflardan so‘z yig‘ing va tuzing') },
  { href: '#/games/daily', icon: <CalendarDays size={26} color="#ff8fb1" />, cls: 'g3', title: L('Kunlik chaqiruv'), text: L('Har kuni hamma uchun bir xil 10 savol') },
  { href: '#/games/duel', icon: <Swords size={26} color="#8bff9c" />, cls: 'g4', title: L('Duel'), text: L('Do‘stlar bilan bir xil savollarda, ro‘yxatsiz ham') },
  { href: '#/challenge', icon: <Mic size={26} color="#ff6b5b" />, cls: '', title: L('Jim qolma! — Minora'), text: L('Gapiring — minora o‘sadi') },
  { href: '#/games/rush', icon: <Zap size={26} color="#ffb02e" />, cls: '', title: L('So‘z poygasi'), text: L('60 soniya, 3 jon, kombo ball') },
  { href: '#/games/pairs', icon: <Puzzle size={26} color="#5cd6ff" />, cls: 'g2', title: L('Juftlik'), text: L('So‘z va ma’noni juftlang') },
  { href: '#/games/spell', icon: <BookOpen size={26} color="#ff8fb1" />, cls: 'g3', title: L('Imlo sinovi'), text: L('Misol gapdan so‘zni yozing') },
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
