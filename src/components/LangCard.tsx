import { ArrowRight } from 'lucide-react';
import { getLang, L } from '../i18n';
import { openExamTab, type ExamTab } from '../lib/examTab';
import { Flag, type FlagCode } from './Flags';

/** Chet tillari kartochkasi (bosh sahifa va landing): ingliz tilidan tashqari kurslarga bir bosishda o'tish. Kurs kodi alohida bo'lakda, bosilganda yuklanadi. */
export const TILES: { code: FlagCode; href: string; name: () => string }[] = [
  { code: 'en', href: '#/learn', name: () => L('Ingliz') },
  { code: 'de', href: '#/til/de', name: () => L('Nemis') },
  { code: 'ko', href: '#/til/ko', name: () => L('Koreys') },
  { code: 'ru', href: '#/til/ru', name: () => L('Rus') },
  { code: 'tr', href: '#/til/tr', name: () => L('Turkcha') },
];
/** Imtihon kurslari: IELTS, CEFR, SAT va Mock Arena — «Imtihon» bo'limiga bir bosishda (qaysi yorliq ochilishi oldindan tanlanadi). */
const EXAMS: { label: string; href: string; tab?: ExamTab }[] = [
  { label: 'IELTS', href: '#/exam', tab: 'ielts' },
  { label: 'CEFR', href: '#/exam', tab: 'cefr' },
  { label: 'SAT', href: '#/exam', tab: 'sat' },
];

export function LangCard() {
  return (
    <section className="card lang-strip" aria-labelledby="ls-h">
      <div className="ls-head"><h3 id="ls-h">{L('Tillar')}</h3><a href="#/til">{L('Hammasi')} <ArrowRight size={14} aria-hidden="true" /></a></div>
      <div className="ls-row">
        {TILES.filter((t) => !(t.code === 'ru' && getLang() === 'ru')).map((t) => ( // rus interfeysida rus tili kursi yo'q
          <a key={t.code} className="ls-tile" href={t.href}>
            <Flag code={t.code} />
            <b>{t.name()}</b>
          </a>
        ))}
      </div>
      <div className="ls-exams" role="group" aria-label={L('Mock')}>
        <span>{L('Mock')}</span>
        {EXAMS.map((e) => <a key={e.label} href={e.href} onClick={() => { if (e.tab) openExamTab(e.tab); }}>{L(e.label)}</a>)}
      </div>
    </section>
  );
}
