import { useCallback, useEffect, useRef, useState } from 'react';
import { sfx } from './game/audio';
import { Game, type DrillResult } from './game/engine';
import { displayName, getSettings, useSettings } from './game/settings';
import type { BotLevel } from './game/bot';
import { CUES } from './game/cues';
import type { DrillId } from './game/drills';
import type { FrameResult, MatchConfig, Player } from './game/types';
import type { Link, LinkStatus } from './net/link';
import { setRotated } from './game/rotate';
import Intro from './components/Intro';
import Home from './components/Home';
import Setup from './components/Setup';
import Onboard, { nameProblem } from './components/Onboard';
import Lobby from './components/Lobby';
import Settings from './components/Settings';
import Play from './components/Play';
import PauseMenu from './components/PauseMenu';
import FrameEnd from './components/FrameEnd';
import Rules from './components/Rules';
import Overlay from './components/Overlay';
import MobileNav from './components/MobileNav';
import Toast, { type ToastState } from './components/Toast';
import InstallPrompt from './components/InstallPrompt';
import Practice from './components/Practice';
import DrillEnd from './components/DrillEnd';
import Account, { type AccountMode } from './components/Account';
import { onSyncError, refreshAccount, useAccount } from './net/account';
import OnlineGate from './components/OnlineGate';

type Screen = 'intro' | 'home' | 'setup' | 'practice' | 'online' | 'settings' | 'account' | 'play';
type OverlayName = 'pause' | 'rules' | 'end' | 'drillEnd' | 'left' | null;

const INTRO_SEEN = 'racked.introSeen';
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/** True while the device is held upright. */
function usePortrait() {
  const [portrait, setPortrait] = useState(() => window.matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const m = window.matchMedia('(orientation: portrait)');
    const on = () => setPortrait(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return portrait;
}
function introSeen() {
  try { return sessionStorage.getItem(INTRO_SEEN) === '1'; } catch { return false; }
}

/** An invite link looks like /?join=12345. Read it once and tidy the address bar. */
let inviteTaken: { code?: string } | null = null; // React may run the reader twice in development
function takeInviteCode() {
  if (inviteTaken) return inviteTaken.code;
  inviteTaken = { code: readInviteCode() };
  return inviteTaken.code;
}
function readInviteCode() {
  const params = new URLSearchParams(window.location.search), code = params.get('join');
  if (!code) return undefined;
  params.delete('join');
  const rest = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
  return /^\d{5}$/.test(code) ? code : undefined;
}

export default function App() {
  const [game] = useState(() => new Game());
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;
  const [invite, setInvite] = useState(takeInviteCode);
  const [screen, setScreen] = useState<Screen>(() => (invite ? 'online' : introSeen() ? 'home' : 'intro'));
  const [overlay, setOverlay] = useState<OverlayName>(null);
  const [rulesReturn, setRulesReturn] = useState<OverlayName>(null);
  const [result, setResult] = useState<FrameResult | null>(null);
  const [toast, setToast] = useState<ToastState>({ msg: '', show: false, id: 0 });
  const [online, setOnline] = useState<{ me: Player; opponent: string } | null>(null);
  const [vsBot, setVsBot] = useState(false);
  /** Practice session: null, a frame against the AI, or a solo drill. */
  const [practice, setPractice] = useState<'ai' | 'drill' | null>(null);
  const [drillResult, setDrillResult] = useState<DrillResult | null>(null);
  const [netStatus, setNetStatus] = useState<LinkStatus>('ok');
  const [onboarded, setOnboarded] = useState(() => !nameProblem(getSettings().name));
  const account = useAccount();
  const [accountMode, setAccountMode] = useState<AccountMode>('signup');
  const accountReturn = useRef<Screen>('settings');
  const openAccount = (mode: AccountMode, from: Screen) => { accountReturn.current = from; setAccountMode(mode); setScreen('account'); };
  const link = useRef<Link | null>(null);
  const settings = useSettings();
  const toastTimer = useRef(0);
  const portrait = usePortrait();
  // A match on a phone held upright: turn the whole interface sideways so the game is always landscape.
  // (Android also goes full screen and locks to landscape when it can; then the phone is no longer
  // upright and nothing needs turning.)
  const rotate = screen === 'play' && TOUCH && portrait;
  setRotated(rotate);

  // The real visible size, for the rotated layout (100vh is unreliable on phones with browser bars).
  useEffect(() => {
    const size = () => {
      document.documentElement.style.setProperty('--app-w', `${window.innerWidth}px`);
      document.documentElement.style.setProperty('--app-h', `${window.innerHeight}px`);
    };
    size();
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, []);

  const showToast = useCallback((msg: string, tone?: ToastState['tone']) => {
    setToast((t) => ({ msg, tone, show: true, id: t.id + 1 }));
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast((t) => ({ ...t, show: false })), tone === 'foul' ? 3600 : 2800);
  }, []);

  useEffect(() => {
    game.onEvent = (e) => {
      if (e.kind === 'toast') showToast(e.msg, e.tone);
      else if (e.kind === 'next') setOverlay((o) => (o === 'end' ? null : o));
    };
    game.onFrameEnd = (r) => { setResult(r); setOverlay('end'); };
    game.onDrillEnd = (r) => { setDrillResult(r); setOverlay('drillEnd'); };
  }, [game, showToast]);

  // A same-device game freezes under a menu; an online game keeps running for the other player.
  useEffect(() => { game.paused = overlay !== null && !online; }, [game, overlay, online]);

  // Button clicks: a soft tick, and the first tap unlocks audio on mobile.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      sfx.unlock();
      if (t?.closest('button, a.btn') && !t.closest('.rail, .dock, .stage')) sfx.click();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);

  const leaveOnline = useCallback(() => {
    link.current?.close();
    link.current = null;
    setOnline(null);
    setNetStatus('ok');
  }, []);

  const openRules = useCallback((from: OverlayName) => { setRulesReturn(from); setOverlay('rules'); }, []);
  const toMenu = useCallback(() => { leaveOnline(); game.quit(); setPractice(null); setOverlay(null); setScreen('home'); }, [game, leaveOnline]);
  const introDone = useCallback(() => {
    try { sessionStorage.setItem(INTRO_SEEN, '1'); } catch { /* storage unavailable */ }
    setScreen('home');
  }, []);

  // Closing the page mid-game tells the opponent straight away. A page that is only
  // being put away (persisted: app switch, back/forward cache) may come back, so it doesn't.
  useEffect(() => {
    const bye = (e: PageTransitionEvent) => { if (!e.persisted) link.current?.close(); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (overlay === 'rules') setOverlay(rulesReturn);
      else if (overlay === 'pause') setOverlay(null);
      else if (overlay === null && screen === 'play') setOverlay('pause');
      else if (overlay === null && (screen === 'setup' || screen === 'practice' || screen === 'settings')) setScreen('home');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, rulesReturn, screen]);

  const start = (cfg: MatchConfig, level: BotLevel | null, asPractice = false) => {
    leaveOnline();
    game.setNet(null);
    game.setBot(level);
    game.setPractice(asPractice);
    setVsBot(level !== null);
    setPractice(asPractice ? 'ai' : null);
    game.startMatch(cfg);
    setOverlay(null);
    setScreen('play');
  };

  const startDrill = (id: DrillId) => {
    leaveOnline();
    const s = getSettings();
    game.startDrill(id, { name: displayName(s), avatar: s.avatar, cue: CUES.some((c) => c.id === s.cue) ? s.cue : 'classic' }, s.theme);
    setVsBot(false);
    setPractice('drill');
    setOverlay(null);
    setScreen('play');
  };

  const startOnline = (l: Link, me: Player, cfg: MatchConfig) => {
    link.current = l;
    setOnline({ me, opponent: cfg.names[me === 0 ? 1 : 0] });
    setVsBot(false);
    setPractice(null);
    game.setBot(null);
    game.setPractice(false);
    game.setNet({ me, send: (m) => l.send(m) });
    l.onMessage = (m) => {
      if (m.t === 'hello' || m.t === 'start' || m.t === 'ping' || m.t === 'bye') return;
      game.receive(m);
    };
    l.onClose = () => { setNetStatus('ok'); setOverlay('left'); };
    l.onStatus = setNetStatus;
    game.startMatch(cfg);
    setOverlay(null);
    setScreen('play');
  };

  // Dev shortcut: /#demo jumps straight into a match (handy for testing layouts).
  useEffect(() => {
    if (!import.meta.env.DEV || !window.location.hash.startsWith('#demo')) return;
    const hash = window.location.hash;
    start({ names: ['Alex', 'Shark Bot'], avatars: [1, 102], cues: ['classic', 'neon'], bestOf: 3, breaker: 0, theme: hash.split('-')[1] ?? getSettings().theme }, hash.includes('bot') ? 2 : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phones get a bottom tab bar on the menu screens (CSS hides it on wider screens).
  const showNav = onboarded && (screen === 'home' || screen === 'online' || screen === 'settings' || screen === 'account' || screen === 'setup' || screen === 'practice');

  // Each screen opens at its top.
  useEffect(() => { window.scrollTo(0, 0); document.scrollingElement?.scrollTo(0, 0); }, [screen]);

  // Signed in on this device? Fetch the latest profile and stats; report profile changes that couldn't be saved.
  useEffect(() => { void refreshAccount(); return onSyncError((msg) => showToast(msg)); }, [showToast]);
  useEffect(() => { document.body.classList.toggle('has-nav', showNav); }, [showNav]);

  return (
    <div className={`app${rotate ? ' rot' : ''}`}>
      {screen === 'intro' && <Intro theme={settings.theme} onDone={introDone} />}
      {/* New players choose a username first; it's kept on this device. */}
      {!onboarded && screen !== 'intro' && screen !== 'play' && screen !== 'account' && (
        <Onboard onDone={() => setOnboarded(true)} onLogin={() => openAccount('login', 'home')} />
      )}
      {screen === 'account' && (
        <Account
          mode={accountMode}
          onMode={setAccountMode}
          onBack={() => setScreen(accountReturn.current)}
          onDone={(msg) => {
            if (!nameProblem(getSettings().name)) setOnboarded(true);
            setScreen(accountReturn.current);
            showToast(msg, 'good');
          }}
        />
      )}
      {onboarded && screen === 'home' && (
        <Home onOnline={() => setScreen('online')} onBot={() => setScreen('setup')} onPractice={() => setScreen('practice')} onRules={() => openRules(null)} onSettings={() => setScreen('settings')} />
      )}
      {onboarded && screen === 'setup' && <Setup onBack={() => setScreen('home')} onStart={start} />}
      {onboarded && screen === 'practice' && (
        <Practice onBack={() => setScreen('home')} onDrill={startDrill} onAi={(cfg, level) => start(cfg, level, true)} />
      )}
      {onboarded && screen === 'online' && !account && (
        <OnlineGate invite={invite} onAccount={(m) => openAccount(m, 'online')} onBack={() => { setInvite(undefined); setScreen('home'); }} />
      )}
      {onboarded && screen === 'online' && account && (
        <Lobby
          initialCode={invite}
          onBack={() => { setInvite(undefined); setScreen('home'); }}
          onStart={(l, me, cfg) => { setInvite(undefined); startOnline(l, me, cfg); }}
        />
      )}
      {onboarded && screen === 'settings' && <Settings onBack={() => setScreen('home')} onIntro={() => setScreen('intro')} onAccount={(m) => openAccount(m, 'settings')} />}
      {screen === 'play' && <Play game={game} active={overlay === null} toast={toast} onPause={() => setOverlay('pause')} onRules={() => openRules(null)} />}
      {screen === 'play' && online && netStatus !== 'ok' && overlay !== 'left' && (
        <div className="net-banner" role="status">
          <span className="pulse" />
          {netStatus === 'reconnecting' ? 'Connection lost. Reconnecting…' : `${online.opponent} lost connection. Waiting for them to come back…`}
        </div>
      )}
      {showNav && (
        <MobileNav
          active={screen === 'online' ? 'online' : screen === 'settings' || screen === 'account' ? 'profile' : 'home'}
          onGo={(t) => { if (t !== 'online') setInvite(undefined); setScreen(t === 'profile' ? 'settings' : t); }}
        />
      )}

      {overlay === 'pause' && (
        <PauseMenu
          online={!!online}
          vsBot={vsBot}
          drill={practice === 'drill'}
          onClose={() => setOverlay(null)}
          onRules={() => openRules('pause')}
          onRestart={() => { game.restartFrame(); setOverlay(null); }}
          onConcede={() => game.concede()}
          onQuit={toMenu}
          concedeName={online || vsBot ? null : (game.getHud()?.names[game.getHud()!.turn] ?? null)}
        />
      )}
      {overlay === 'rules' && <Rules onClose={() => setOverlay(rulesReturn)} />}
      {overlay === 'end' && result && (
        <FrameEnd result={result} me={online ? online.me : vsBot ? 0 : null} practice={practice === 'ai'} onNext={() => { game.nextFrame(); setOverlay(null); }} onMenu={toMenu} />
      )}
      {overlay === 'drillEnd' && drillResult && (
        <DrillEnd
          result={drillResult}
          onAgain={() => { game.restartFrame(); setOverlay(null); }}
          onPractice={() => { toMenu(); setScreen('practice'); }}
          onMenu={toMenu}
        />
      )}
      {overlay === 'left' && (
        <Overlay>
          <h2>{online?.opponent ?? 'Your opponent'} left</h2>
          <p className="lead">They quit, or couldn't reconnect within 90 seconds, so this game can't continue.</p>
          <div className="menu">
            <button className="btn pri" onClick={() => { toMenu(); setScreen('online'); }}>Find a new game</button>
            <button className="btn" onClick={toMenu}>Main menu</button>
          </div>
        </Overlay>
      )}
      {onboarded && screen === 'home' && !overlay && <InstallPrompt />}
      {screen !== 'play' && <Toast state={toast} />}
    </div>
  );
}
