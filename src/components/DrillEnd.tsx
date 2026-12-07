import type { DrillResult } from '../game/engine';
import Overlay from './Overlay';
import { PracticeBadge } from './Practice';
import Trophy from './Trophy';

interface Props {
  result: DrillResult;
  onAgain: () => void;
  onPractice: () => void;
  onMenu: () => void;
}

export default function DrillEnd({ result: r, onAgain, onPractice, onMenu }: Props) {
  return (
    <Overlay className="end drill-end">
      <div className="end-burst" aria-hidden="true" />
      <Trophy label="DRILL DONE" />
      <PracticeBadge />
      <h2>{r.name}: done</h2>
      <p className="lead">{r.headline}</p>
      <div className="drill-sum">
        {r.stats.map((s) => (
          <div key={s.label}><strong>{s.value}</strong><span>{s.label}</span></div>
        ))}
      </div>
      <div className="acts">
        <button className="btn" onClick={onPractice}>Other drills</button>
        <button className="btn pri" onClick={onAgain}>Go again</button>
      </div>
      <button className="btn ghost slim" onClick={onMenu}>Main menu</button>
      <p className="fine">Practice only. Nothing is ranked or saved.</p>
    </Overlay>
  );
}
