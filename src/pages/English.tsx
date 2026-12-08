// Ingliz tili — BITTA ro'yxat sahifasi (egasi, 2026-12-08): "hamma asl o'zagi baribir ingliz tili". Yuqorida menyu emas:
// tillar bloki kabi ketma-ket kartalar — kerakli darsni yoki mashqni tanlab o'qiydi. Har bir funksiya shu yerdan topiladi.
import { BookOpenCheck, Clapperboard, ClipboardList, Gamepad2, GraduationCap, ListChecks, PenLine, Puzzle } from 'lucide-react';
import { Tile } from '../components/Tile';
import { UNITS } from '../content/lessons';
import { loadProgress } from '../lib/lessons';
import { useProfile } from '../lib/store';
import { L } from '../i18n';

const GE = 'General English', SHADOW_NAME = 'Shadowing';

export default function English() {
  const p = useProfile();
  const progress = loadProgress();
  const total = UNITS.reduce((s, u) => s + u.lessons.length, 0);
  const passed = UNITS.flatMap((u) => u.lessons).filter((l) => progress[l.id]?.passedAt).length;
  return (
    <div className="eng">
      <div className="section-title"><h2>{L('Darslar')}</h2></div>
      <div className="grid eng-list">
        <Tile href="#/learn" icon={BookOpenCheck} tone="blue" title={GE} text={`${L('A1 dan C2 gacha')} · ${L('{0}/{1} dars o‘tildi', [passed, total])}${p.level ? ` · ${L('Daraja {0}', [p.level])}` : ''}`} />
        <Tile href="#/grammar" icon={Puzzle} tone="green" title={L('Grammatika')} text={L('Qoida, misollar va mashqlar')} />
        <Tile href="#/ielts" icon={GraduationCap} tone="orange" title={L('IELTS kursi')} text={L('Imtihon uchun dars va strategiyalar')} />
        <Tile href="#/cefr" icon={GraduationCap} tone="purple" title={L('CEFR kursi')} text={L('Multilevel imtihoniga tayyorgarlik')} />
        <Tile href="#/sat" icon={GraduationCap} tone="yellow" title={L('SAT kursi')} text={L('Reading & Writing')} />
      </div>
      <div className="section-title"><h2>{L('Mashq')}</h2></div>
      <div className="grid eng-list">
        <Tile href="#/shadow" icon={Clapperboard} tone="red" title={SHADOW_NAME} text={L('Eshit va takrorla: sahnalar, ovoz va subtitr')} />
        <Tile href="#/practice" icon={PenLine} tone="blue" title={L('Gap tuzish')} text={L('So‘zlardan gap tuzish va yozish mashqlari')} />
        <Tile href="#/games" icon={Gamepad2} tone="green" title={L('O‘yinlar')} text={L('So‘z o‘yinlari: tez va qiziqarli')} />
        <Tile href="#/mistakes" icon={ClipboardList} tone="orange" title={L('Xatolarim')} text={L('Qilgan xatolaringizni qayta ishlang')} />
        <Tile href="#/homework" icon={ListChecks} tone="purple" title={L('Uyga vazifa')} text={L('O‘qituvchi bergan vazifalar')} />
      </div>
    </div>
  );
}
