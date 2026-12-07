import { updateSettings, useSettings } from '../game/settings';
import Overlay from './Overlay';

interface Props {
  online: boolean;
  vsBot: boolean;
  /** Solo drill: no opponent to concede to. */
  drill?: boolean;
  /** Same device: whose frame a concede gives away. */
  concedeName: string | null;
  onClose: () => void;
  onRules: () => void;
  onRestart: () => void;
  onConcede: () => void;
  onQuit: () => void;
}

export default function PauseMenu({ online, vsBot, drill, concedeName, onClose, onRules, onRestart, onConcede, onQuit }: Props) {
  const s = useSettings();
  return (
    <Overlay onDismiss={onClose}>
      <h2>{online ? 'Menu' : 'Paused'}</h2>
      {online && <p className="lead">The game keeps running for your opponent.</p>}
      <div className="menu">
        <button className="btn pri" onClick={onClose}>{online ? 'Back to the table' : 'Resume'}</button>
        {!online && <button className="btn" onClick={onRestart}>{drill ? 'Restart drill' : 'Restart frame'}</button>}
        <button className="btn" onClick={onRules}>How to play</button>
        <button className="btn" onClick={() => updateSettings({ sound: !s.sound })} aria-pressed={s.sound}>Sound: {s.sound ? 'on' : 'off'}</button>
        {s.sound && <button className="btn" onClick={() => updateSettings({ music: !s.music })} aria-pressed={s.music}>Music: {s.music ? 'on' : 'off'}</button>}
        {!drill && <button className="btn warn" onClick={onConcede}>{online || vsBot ? 'Concede this frame' : `Concede frame${concedeName ? ` (${concedeName})` : ''}`}</button>}
        <button className="btn" onClick={onQuit}>{online ? 'Leave game' : 'Quit to main menu'}</button>
      </div>
    </Overlay>
  );
}
