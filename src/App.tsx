import { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/engine';
import type { FrameResult, MatchConfig } from './game/types';
import Intro from './components/Intro';
import Home from './components/Home';
import Setup, { loadSetup } from './components/Setup';
import Play from './components/Play';
import PauseMenu from './components/PauseMenu';
import FrameEnd from './components/FrameEnd';
import Rules from './components/Rules';
import Toast, { type ToastState } from './components/Toast';

type Screen = 'intro' | 'home' | 'setup' | 'play';
type OverlayName = 'pause' | 'rules' | 'end' | null;

const INTRO_SEEN = 'racked.introSeen';
function introSeen() {
  try { return sessionStorage.getItem(INTRO_SEEN) === '1'; } catch { return false; }
}

export default function App() {
  const [game] = useState(() => new Game());
  const [screen, setScreen] = useState<Screen>(() => (introSeen() ? 'home' : 'intro'));
  const [overlay, setOverlay] = useState<OverlayName>(null);
  const [rulesReturn, setRulesReturn] = useState<OverlayName>(null);
  const [result, setResult] = useState<FrameResult | null>(null);
  const [toast, setToast] = useState<ToastState>({ msg: '', show: false, id: 0 });
  const [theme, setTheme] = useState(() => loadSetup().theme);
  const toastTimer = useRef(0);

  const showToast = useCallback((msg: string, tone?: ToastState['tone']) => {
    setToast((t) => ({ msg, tone, show: true, id: t.id + 1 }));
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast((t) => ({ ...t, show: false })), tone === 'foul' ? 3600 : 2800);
  }, []);

  useEffect(() => {
    game.onEvent = (e) => { if (e.kind === 'toast') showToast(e.msg, e.tone); };
    game.onFrameEnd = (r) => { setResult(r); setOverlay('end'); };
  }, [game, showToast]);

  useEffect(() => { game.paused = overlay !== null; }, [game, overlay]);

  const openRules = useCallback((from: OverlayName) => { setRulesReturn(from); setOverlay('rules'); }, []);
  const toMenu = useCallback(() => { game.quit(); setOverlay(null); setScreen('home'); }, [game]);
  const introDone = useCallback(() => {
    try { sessionStorage.setItem(INTRO_SEEN, '1'); } catch { /* storage unavailable */ }
    setScreen('home');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (overlay === 'rules') setOverlay(rulesReturn);
      else if (overlay === 'pause') setOverlay(null);
      else if (overlay === null && screen === 'play') setOverlay('pause');
      else if (overlay === null && screen === 'setup') setScreen('home');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, rulesReturn, screen]);

  const start = (cfg: MatchConfig) => {
    setTheme(cfg.theme);
    game.startMatch(cfg);
    setScreen('play');
  };

  // Dev shortcut: /#demo jumps straight into a match (handy for testing layouts).
  useEffect(() => {
    if (!import.meta.env.DEV || !window.location.hash.startsWith('#demo')) return;
    const s = loadSetup();
    start({ names: ['Alex', 'Sam'], avatars: [1, 4], bestOf: 3, breaker: 0, theme: window.location.hash.split('-')[1] ?? s.theme });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {screen === 'intro' && <Intro theme={theme} onDone={introDone} />}
      {screen === 'home' && <Home theme={theme} onPlay={() => setScreen('setup')} onRules={() => openRules(null)} onIntro={() => setScreen('intro')} />}
      {screen === 'setup' && <Setup onBack={() => setScreen('home')} onStart={start} />}
      {screen === 'play' && <Play game={game} active={overlay === null} toast={toast} onPause={() => setOverlay('pause')} />}

      {overlay === 'pause' && (
        <PauseMenu
          game={game}
          onClose={() => setOverlay(null)}
          onRules={() => openRules('pause')}
          onRestart={() => { game.restartFrame(); setOverlay(null); }}
          onConcede={() => game.concede()}
          onQuit={toMenu}
        />
      )}
      {overlay === 'rules' && <Rules onClose={() => setOverlay(rulesReturn)} />}
      {overlay === 'end' && result && (
        <FrameEnd result={result} onNext={() => { game.nextFrame(); setOverlay(null); }} onMenu={toMenu} />
      )}
      {screen !== 'play' && <Toast state={toast} />}
    </>
  );
}
