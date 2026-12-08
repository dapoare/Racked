import { sfx } from '../game/audio';
import { CUES } from '../game/cues';
import { updateSettings, useSettings } from '../game/settings';
import CueStick from './CueStick';

/**
 * Choose your cue before a match. The choice is saved as your cue everywhere (same as Settings).
 * On phones it is a swipeable row; tapping a cue plays its strike sound.
 */
export default function CuePicker() {
  const s = useSettings();
  const current = CUES.some((c) => c.id === s.cue) ? s.cue : 'classic';
  return (
    <div className="fld">
      <span className="lb">Your cue</span>
      <div className="cue-row" role="radiogroup" aria-label="Your cue">
        {CUES.map((c) => (
          <button
            key={c.id} type="button" role="radio" aria-checked={current === c.id}
            className={`cue-pick${current === c.id ? ' on' : ''}`}
            onClick={() => { sfx.unlock(); sfx.strike(0.55, c.tone); updateSettings({ cue: c.id }); }}
          >
            <CueStick id={c.id} />
            <span className="cue-name">{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
