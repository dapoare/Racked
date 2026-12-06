import type { FrameResult } from '../game/types';
import Avatar from './Avatar';
import Overlay from './Overlay';

export default function FrameEnd({ result: r, onNext, onMenu }: { result: FrameResult; onNext: () => void; onMenu: () => void }) {
  const loser = r.winner === 0 ? 1 : 0;
  const title = r.matchWon ? `${r.names[r.winner]} wins the match!` : `Frame to ${r.names[r.winner]}`;
  const how = r.how === 'concede'
    ? `${r.names[loser]} conceded.`
    : `Won ${r.scores[r.winner]}–${r.scores[loser]} on the black.`;
  return (
    <Overlay className="end">
      <div className="end-burst" aria-hidden="true" />
      <h2>{title}</h2>
      <p className="lead">{how}</p>
      <div className="res">
        {([0, 1] as const).map((i) => (
          <div key={i} className={`res-p${i === r.winner ? ' win' : ''}`}>
            <Avatar id={r.avatars[i]} size={72} />
            <span className="res-name">{r.names[i]}</span>
            <strong>{r.scores[i]}</strong>
            <span className="res-hb">High break {r.highBreak[i]}</span>
          </div>
        ))}
        <div className="mid"><b>{r.frames[0]}</b><span>frames</span><b>{r.frames[1]}</b></div>
      </div>
      <div className="acts">
        <button className="btn" onClick={onMenu}>Main menu</button>
        <button className="btn pri" onClick={onNext}>{r.matchWon ? 'Rematch' : 'Next frame'}</button>
      </div>
    </Overlay>
  );
}
