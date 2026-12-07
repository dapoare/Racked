import type { FrameResult, Player } from '../game/types';
import Avatar from './Avatar';
import Overlay from './Overlay';
import Trophy from './Trophy';

interface Props {
  result: FrameResult;
  /** Online: which player this device is. */
  me: Player | null;
  /** A practice frame against the AI: unranked. */
  practice?: boolean;
  onNext: () => void;
  onMenu: () => void;
}

export default function FrameEnd({ result: r, me, practice, onNext, onMenu }: Props) {
  const loser = r.winner === 0 ? 1 : 0;
  const youWon = me !== null && r.winner === me;
  const title = practice
    ? (youWon ? 'You took the practice frame' : `${r.names[r.winner]} took the practice frame`)
    : me !== null
    ? r.matchWon ? (youWon ? 'You win the match!' : `${r.names[r.winner]} wins the match`) : (youWon ? 'You win the frame!' : `Frame to ${r.names[r.winner]}`)
    : r.matchWon ? `${r.names[r.winner]} wins the match!` : `Frame to ${r.names[r.winner]}`;
  const how = r.how === 'concede'
    ? `${me === loser ? 'You' : r.names[loser]} conceded.`
    : `Won ${r.scores[r.winner]}–${r.scores[loser]} on the black.`;
  return (
    <Overlay className={`end${me !== null && !youWon ? ' lost' : ''}`}>
      <div className="end-burst" aria-hidden="true" />
      {/* The winner gets the gold cup; a player who lost on this device sees a silver runner-up cup. */}
      {me !== null && !youWon
        ? <Trophy label="RUNNER-UP" silver />
        : <Trophy label={r.matchWon ? 'CHAMPION' : 'WINNER'} />}
      {practice && <span className="practice-badge">Practice · Unranked</span>}
      <h2>{title}</h2>
      <p className="lead">{how}</p>
      <div className="res">
        {([0, 1] as const).map((i) => (
          <div key={i} className={`res-p${i === r.winner ? ' win' : ''}`}>
            <Avatar id={r.avatars[i]} size={72} />
            <span className="res-name">{r.names[i]}{me === i && <em className="you">You</em>}</span>
            <strong>{r.scores[i]}</strong>
            <span className="res-hb">High break {r.highBreak[i]}</span>
          </div>
        ))}
        <div className="mid"><b>{r.frames[0]}</b><span>frames</span><b>{r.frames[1]}</b></div>
      </div>
      <div className="acts">
        <button className="btn" onClick={onMenu}>{me !== null ? 'Leave' : 'Main menu'}</button>
        <button className="btn pri" onClick={onNext}>{practice ? 'Play again' : r.matchWon ? 'Rematch' : 'Next frame'}</button>
      </div>
      {practice
        ? <p className="fine">Practice only. Nothing is ranked or saved.</p>
        : me !== null && <p className="fine">Either player can start the next one.</p>}
    </Overlay>
  );
}
