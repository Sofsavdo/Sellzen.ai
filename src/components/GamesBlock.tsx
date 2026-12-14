// Bosh sahifadagi «O'yinlar» bloki (egasi, 2026-12-14): menyuda emas, bugungi rejadan pastda; bosilganda ochiladi.
import { ArrowRight, ChevronDown, Gamepad2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { L } from '../i18n';
import '../games.css';
import { gamesList, gamesOpen, setGamesOpen, takeGamesBack } from './gamesList';

export function GamesBlock() {
  const [open, setOpen] = useState(gamesOpen);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!takeGamesBack()) return;
    setOpen(true);
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }, []);
  const toggle = () => setOpen((o) => { setGamesOpen(!o); return !o; });
  return (
    <section ref={ref} className={`card games-block${open ? ' open' : ''}`}>
      <button type="button" className="games-head" aria-expanded={open} aria-controls="games-block-list" onClick={toggle}>
        <span className="gico"><Gamepad2 size={24} /></span>
        <span className="gtx"><b>{L('O‘yinlar')}</b><small>{L('IQ test, so‘z o‘yinlari va duel. Bepul.')}</small></span>
        <ChevronDown size={20} className="games-chev" />
      </button>
      {open && (
        <div id="games-block-list" className="game-list">
          {gamesList().map((g) => (
            <a key={g.href} className={`gm-row ${g.cls}`} href={g.href}><span className="gico">{g.icon}</span><span className="gtx"><b>{g.title}</b><small>{g.text}</small></span><ArrowRight size={18} /></a>
          ))}
        </div>
      )}
    </section>
  );
}
