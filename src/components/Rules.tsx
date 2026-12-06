import { VAL } from '../game/constants';
import type { Colour } from '../game/types';
import BallChip from './BallChip';
import Overlay from './Overlay';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Overlay onDismiss={onClose} className="rules">
      <h2>How to play</h2>
      <h3>Scoring</h3>
      <p>Pot a red, then a colour of your choice, and keep alternating. Colours go back on their spots while reds remain.</p>
      <div className="vals">
        {(Object.keys(VAL) as Colour[]).map((c) => (
          <span key={c}><BallChip on={c} />{cap(c)} {VAL[c]}</span>
        ))}
      </div>
      <h3>Clearing the table</h3>
      <p>Once the reds are gone, pot the colours in order from yellow to black. Highest score when the black drops wins the frame.</p>
      <h3>Fouls</h3>
      <p>
        Missing the ball on, potting the wrong ball or the cue ball gives your opponent at least 4 points, or the value of the
        ball involved if higher. After potting a red, the first colour you hit counts as your nominated colour. Pot the cue
        ball and your opponent places it anywhere in the D.
      </p>
      <h3>Controls</h3>
      <ul>
        <li><b>Aim:</b> press and drag anywhere on the table. The cue points where your finger or mouse is.</li>
        <li><b>Fine aim:</b> drag the ribbed wheel, tap its arrows, or use the mouse wheel over the table.</li>
        <li><b>Shoot:</b> pull the power bar (down on desktop, right on mobile) and let go. Slide back to the start to cancel.</li>
        <li><b>Spin:</b> drag the dot on the cue ball. Top for follow, bottom for screw back, sides for side spin off the cushions. Double-click to centre.</li>
        <li><b>Ball in hand:</b> drag the cue ball inside the D, then let go or press Place ball.</li>
        <li><kbd>←</kbd> <kbd>→</kbd> fine aim (<kbd>Shift</kbd> for bigger steps), hold <kbd>Space</kbd> to charge and release to shoot, <kbd>Esc</kbd> pause.</li>
      </ul>
      <div className="acts"><button className="btn pri" onClick={onClose}>Got it</button></div>
    </Overlay>
  );
}
