import { ArrowRight } from 'lucide-react';
import { gamesList } from '../../components/gamesList';
import { GameIcon } from '../../components/gameLook';
import '../../games.css';
import { vocabForLevel } from '../../content/vocab';
import { isDue, isMastered } from '../../lib/srs';
import { useProfile } from '../../lib/store';
import { Illo } from '../../components/Illo';
import { L } from '../../i18n';


export default function GamesHub() {
  const p = useProfile();
  const vocab = vocabForLevel(p.level);
  const now = Date.now();
  const mastered = vocab.filter((w) => isMastered(p.srs[w.id])).length;
  const due = vocab.filter((w) => p.srs[w.id] && isDue(p.srs[w.id], now)).length;
  const fresh = vocab.filter((w) => !p.srs[w.id]).length;
  const topics = [...new Set(vocab.map((w) => w.topic))];
  return (
    <div>
      <div className="card page-head with-illo t-pink">
        <h2>{L('So‘z o‘yinlari')}</h2><Illo kind="star" size={124} />
        <p>{L('Bepul va cheksiz.')}</p>
        <div className="stat-pills">
          <span><b>{fresh}</b>{L('Yangi')}</span>
          <span><b>{due}</b>{L('Takrorlash')}</span>
          <span><b>{mastered}</b>{L('Yodlangan')}</span>
        </div>
      </div>
      <div className="game-list">
        {gamesList().map((g) => (
          <a key={g.href} className="gm-row" href={g.href}><GameIcon look={g.look} /><span className="gtx"><b>{g.title}</b><small>{g.text}</small></span><ArrowRight size={18} /></a>
        ))}
      </div>
      <details className="card fold">
        <summary><h3 style={{ display: 'inline', margin: 0 }}>{L('Mavzular bo‘yicha')} · {mastered}/{vocab.length}</h3></summary>
        <div className="topic-grid">
        {topics.map((t) => {
          const list = vocab.filter((w) => w.topic === t);
          const m = list.filter((w) => isMastered(p.srs[w.id])).length;
          return (
            <div key={t} style={{ margin: '8px 0' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span>{t}</span><span className="evidence">{m} / {list.length}</span></div>
              <div className="bar"><i style={{ width: `${(m / list.length) * 100}%` }} /></div>
            </div>
          );
        })}
        </div>
      </details>
    </div>
  );
}
