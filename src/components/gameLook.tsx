// O'yinlarning ko'rinishi (Davra'dan, egasi 2026-12-14): har o'yinning o'z rangi (gradient) va 3D rasmi.
// GameIcon — ro'yxatdagi kvadrat belgi; GameHero — o'yin sahifasining tepasidagi rangli tasma (rasm, halqalar, tog' cho'qqilari).
// Rasmlar public/games/*.webp (Davra'ning /art rasmlari).
import type { ReactNode } from 'react';

export type GameLook = 'blitz' | 'wordtop' | 'daily' | 'duel' | 'iq' | 'rush' | 'pairs' | 'spell' | 'challenge' | 'games' | 'result';

const LOOKS: Record<GameLook, { art: string; tone: string }> = {
  blitz: { art: 'blitz', tone: 'ocean' },
  wordtop: { art: 'wordTop', tone: 'mint' },
  daily: { art: 'daily', tone: 'sunrise' },
  duel: { art: 'duel', tone: 'coral' },
  iq: { art: 'start', tone: 'night' },
  rush: { art: 'rooms', tone: 'grape' },
  pairs: { art: 'memory', tone: 'grape' },
  spell: { art: 'letters', tone: 'rose' },
  challenge: { art: 'create', tone: 'grape' },
  games: { art: 'externalGames', tone: 'ocean' },
  result: { art: 'milestone', tone: 'gold' },
};

export const gameArt = (look: GameLook): string => `/games/${LOOKS[look].art}.webp`;

/** Ro'yxatdagi o'yin belgisi: o'yin rangidagi yumaloq kvadrat va uning rasmi. */
export function GameIcon({ look, size = 'md' }: { look: GameLook; size?: 'sm' | 'md' | 'lg' }) {
  const px = { sm: 34, md: 48, lg: 58 }[size];
  return (
    <span className={`g-icon g-${size} tone-${LOOKS[look].tone}`} aria-hidden="true">
      <img src={gameArt(look)} alt="" width={px} height={px} decoding="async" />
    </span>
  );
}

/** O'yin sahifasining tepasi: rangli tasma, o'rtada o'yin rasmi; ostida sarlavha va qisqa izoh. */
export function GameHero({ look, title, children }: { look: GameLook; title: string; children?: ReactNode }) {
  return (
    <header className="game-hero">
      <div className={`route-art tone-${LOOKS[look].tone}`} aria-hidden="true">
        <span className="ra-glow" />
        <span className="ra-ring r1" />
        <span className="ra-ring r2" />
        <img className="ra-art" src={gameArt(look)} alt="" width={96} height={96} />
        <svg className="ra-ridge" viewBox="0 0 400 60" preserveAspectRatio="none"><path d="M0 60V38l40-14 34 10 46-26 38 20 30-12 52 24 40-18 36 16 40-22 44 26v38z" /></svg>
      </div>
      <h1>{title}</h1>
      {children && <p className="game-hero-text">{children}</p>}
    </header>
  );
}
