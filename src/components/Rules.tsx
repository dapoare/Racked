import { ORDER, VAL } from '../game/constants';
import type { Colour } from '../game/types';
import BallChip from './BallChip';
import Overlay from './Overlay';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Overlay onDismiss={onClose} className="rules">
      <h2>How to play</h2>
      <p className="rules-tip"><span className="glow-dot" aria-hidden="true" />Balls with a <b>glowing ring</b> are the ones you're allowed to hit. The line above the table always says what to do next.</p>

      <ol className="rules-steps">
        <li>
          <span className="step-n">1</span>
          <div><b>Pot a red</b><span>Worth 1 point. You must hit a red first.</span></div>
        </li>
        <li>
          <span className="step-n">2</span>
          <div><b>Then pot any colour</b><span>Worth 2 to 7 points. The colour comes back to its spot.</span></div>
        </li>
        <li>
          <span className="step-n">3</span>
          <div><b>Keep going: red, colour, red…</b><span>Your turn lasts as long as you keep potting. Miss, and the other player is up.</span></div>
        </li>
        <li>
          <span className="step-n">4</span>
          <div><b>Reds gone? Colours in order</b><span>Yellow, green, brown, blue, pink, then black. Most points when the black drops wins.</span></div>
        </li>
      </ol>

      <div className="vals">
        {(['red', ...ORDER] as Colour[]).map((c) => (
          <span key={c}><BallChip on={c} />{cap(c)} <b>{VAL[c]}</b></span>
        ))}
      </div>

      <h3>Fouls: the other player gets points</h3>
      <ul className="rules-fouls">
        <li>Hitting the wrong ball first, or missing everything</li>
        <li>Potting the wrong ball, or the white</li>
      </ul>
      <p className="fine-print">A foul gives your opponent at least 4 points (more for a higher ball) and ends your turn. Pot the white and they place it in the D.</p>

      <h3>Controls</h3>
      <ul>
        <li><b>Aim:</b> press and drag on the table.</li>
        <li><b>Shoot:</b> pull the power bar and let go. Slide back to the start to cancel.</li>
        <li><b>Fine aim:</b> the ribbed wheel or its arrows, or the mouse wheel.</li>
        <li><b>Spin:</b> drag the dot on the cue ball. Top for follow, bottom to screw back.</li>
        <li><kbd>←</kbd> <kbd>→</kbd> fine aim, hold <kbd>Space</kbd> to shoot, <kbd>Esc</kbd> pause.</li>
      </ul>
      <div className="acts"><button className="btn pri" onClick={onClose}>Got it</button></div>
    </Overlay>
  );
}
