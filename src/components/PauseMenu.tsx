import { useSyncExternalStore } from 'react';
import type { Game } from '../game/engine';
import Overlay from './Overlay';

interface Props {
  game: Game;
  onClose: () => void;
  onRules: () => void;
  onRestart: () => void;
  onConcede: () => void;
  onQuit: () => void;
}

export default function PauseMenu({ game, onClose, onRules, onRestart, onConcede, onQuit }: Props) {
  const hud = useSyncExternalStore(game.subscribe, game.getHud);
  const muted = hud?.muted ?? false;
  return (
    <Overlay onDismiss={onClose}>
      <h2>Paused</h2>
      <div className="menu">
        <button className="btn pri" onClick={onClose}>Resume</button>
        <button className="btn" onClick={onRestart}>Restart frame</button>
        <button className="btn" onClick={onRules}>How to play</button>
        <button className="btn" onClick={() => game.toggleMute()} aria-pressed={!muted}>Sound: {muted ? 'off' : 'on'}</button>
        <button className="btn warn" onClick={onConcede}>Concede frame{hud ? ` (${hud.names[hud.turn]})` : ''}</button>
        <button className="btn" onClick={onQuit}>Quit to main menu</button>
      </div>
    </Overlay>
  );
}
