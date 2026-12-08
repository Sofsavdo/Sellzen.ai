// Bosh sahifadagi tezkor kirish: ovozli ustoz, grammatika, o'yinlar, duel, natijalar, xatolar. Kurslar (tillar, IELTS, CEFR, SAT, Mock) alohida «Tillar» kartasida — bu yerda takrorlanmaydi.
import { Bot, ClipboardList, Gamepad2, LineChart, Puzzle, Swords, type LucideIcon } from 'lucide-react';
import { useT, type Key } from '../i18n';

const LINKS: { href: string; label: Key; icon: LucideIcon; tone: string }[] = [
  { href: '#/coach', label: 'nav.coach', icon: Bot, tone: 'pink' },
  { href: '#/grammar', label: 'nav.grammar', icon: Puzzle, tone: 'lilac' },
  { href: '#/games', label: 'nav.games', icon: Gamepad2, tone: 'mint' },
  { href: '#/duel', label: 'nav.duel', icon: Swords, tone: 'coral' },
  { href: '#/results', label: 'nav.results', icon: LineChart, tone: 'butter' },
  { href: '#/mistakes', label: 'nav.mistakes', icon: ClipboardList, tone: 'sky' },
];

export function QuickLinks() {
  const t = useT();
  return (
    <nav className="quick" aria-label={t('nav.quick')}>
      {LINKS.map((l) => <a key={l.href} href={l.href} className={`q-${l.tone}`}><span><l.icon size={22} /></span>{t(l.label)}</a>)}
    </nav>
  );
}
