import { ArrowRight } from 'lucide-react';
import { L } from '../i18n';
import { Flag, type FlagCode } from './Flags';

/** Chet tillari kartochkasi (bosh sahifa va landing): ingliz tilidan tashqari kurslarga bir bosishda o'tish. Kurs kodi alohida bo'lakda, bosilganda yuklanadi. */
export const TILES: { code: FlagCode; href: string; name: () => string }[] = [
  { code: 'en', href: '#/learn', name: () => L('Ingliz') },
  { code: 'de', href: '#/til/de', name: () => L('Nemis') },
  { code: 'ko', href: '#/til/ko', name: () => L('Koreys') },
  { code: 'ru', href: '#/til/ru', name: () => L('Rus') },
  { code: 'tr', href: '#/til/tr', name: () => L('Turkcha') },
];
export function LangCard() {
  const group = (copy = false) => (
    <div className={`ls-group${copy ? ' ls-group-copy' : ''}`} aria-hidden={copy || undefined}>
      {TILES.map((t) => (
        <a key={t.code} className="ls-tile" href={t.href} tabIndex={copy ? -1 : undefined}>
          <Flag code={t.code} />
          <b>{t.name()}</b>
        </a>
      ))}
    </div>
  );
  return (
    <section className="card lang-strip" aria-labelledby="ls-h">
      <div className="ls-head"><h3 id="ls-h">{L('Tillar')}</h3><a href="#/til">{L('Hammasi')} <ArrowRight size={14} aria-hidden="true" /></a></div>
      <div className="ls-row" role="group" aria-label={L('Til kursini tanlang')}>
        <div className="ls-track">
          {group()}
          {group(true)}
        </div>
      </div>
    </section>
  );
}
