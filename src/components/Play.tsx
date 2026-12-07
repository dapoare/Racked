import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Game, Hud } from '../game/engine';
import { ballOnLabel, goalText } from '../game/rules';
import type { Player } from '../game/types';
import Avatar from './Avatar';
import BallChip from './BallChip';
import { AimWheel, PowerBar, SpinPad } from './Controls';
import Toast, { type ToastState } from './Toast';

/** Portrait phones/tablets and very narrow windows get a bottom dock; landscape phones keep the side rails. */
function useCompact() {
  const q = '(max-width: 600px), (max-aspect-ratio: 4/5)';
  const [compact, setCompact] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setCompact(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return compact;
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

type LockableOrientation = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
/** Full screen + landscape lock where the browser allows it (Android); iOS just ignores it. */
async function goLandscape() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch { /* not supported or no user gesture: the rotate prompt covers it */ }
}

/** The table is landscape, so a phone held upright is asked to turn sideways. */
function RotatePrompt({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="rotate" role="dialog" aria-label="Turn your phone sideways">
      <svg className="rotate-phone" width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
        <rect x="31" y="14" width="30" height="58" rx="6" fill="none" stroke="currentColor" strokeWidth="4" />
        <circle cx="46" cy="64" r="2.5" fill="currentColor" />
        <path d="M74 36a30 30 0 0 0-14-20" fill="none" stroke="var(--gold)" strokeWidth="4" strokeLinecap="round" />
        <path d="M60 9l1 8-8 1" fill="none" stroke="var(--gold)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h2>Turn your phone sideways</h2>
      <p>The table plays in landscape, with the power bar and aim controls along the sides.</p>
      <button className="btn pri" onClick={() => void goLandscape()}>Go full screen</button>
      <button className="btn ghost slim" onClick={onSkip}>Stay upright</button>
    </div>
  );
}

function PlayerTag({ hud, i }: { hud: Hud; i: Player }) {
  const on = hud.turn === i;
  const remote = hud.me !== null && hud.me !== i;
  const status = !on ? (hud.me === i ? 'You' : ' ') : remote ? (hud.busy ? 'Shooting' : 'Thinking…') : hud.inHand ? 'Ball in hand' : hud.me !== null ? 'Your turn' : 'To play';
  return (
    <div className={`pl${i ? ' r' : ''}${on ? ' on' : ''}${on && remote && !hud.busy ? ' think' : ''}`}>
      <div className="who">
        <span className="av-ring"><Avatar id={hud.avatars[i]} size={46} /></span>
        <span className="nm">
          <span className="name">{hud.names[i]}{hud.me === i && <em className="you">You</em>}</span>
          <span className="turn">{status}</span>
        </span>
      </div>
      <span className="sc" key={hud.scores[i]}>{hud.scores[i]}</span>
    </div>
  );
}

export default function Play({ game, active, toast, onPause, onRules }: { game: Game; active: boolean; toast: ToastState; onPause: () => void; onRules: () => void }) {
  const hud = useSyncExternalStore(game.subscribe, game.getHud);
  const compact = useCompact();
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [upright, setUpright] = useState(false);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    game.attach(cv);
    return () => game.detach();
  }, [game]);

  // Phones: try landscape full screen straight away (works while the Start tap still counts as a gesture).
  useEffect(() => {
    if (!TOUCH) return;
    void goLandscape();
    return () => {
      try { (screen.orientation as LockableOrientation | undefined)?.unlock?.(); } catch { /* unsupported */ }
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  // Keyboard: arrows fine-aim, hold Space to charge and release to shoot.
  useEffect(() => {
    if (!active) return;
    let raf = 0, t0 = 0;
    const ramp = (now: number) => {
      game.charge(Math.min(1, (now - t0) / 1500));
      raf = requestAnimationFrame(ramp);
    };
    const onDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT') return;
      const fine = e.shiftKey ? Math.PI / 180 : Math.PI / 1440;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { game.nudgeAim(-fine); e.preventDefault(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { game.nudgeAim(fine); e.preventDefault(); }
      else if (e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        const h = game.getHud();
        if (!h?.myTurn) return;
        if (h.inHand) { game.placeCueBall(); return; }
        t0 = performance.now();
        raf = requestAnimationFrame(ramp);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
      game.release();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); cancelAnimationFrame(raf); };
  }, [active, game]);

  if (!hud) return <section className="play" />;

  const waiting = !hud.myTurn;
  const lockShot = hud.busy || hud.inHand || waiting;
  const who = hud.me === null ? `${hud.names[hud.turn]}: ` : 'Your turn: ';
  // The goal ("Pot a red: 1 point") is always shown; how to use the controls only for the first couple of shots.
  const goal = goalText(hud.on);
  const how = compact ? 'Drag the table to aim, pull the bar to shoot.' : 'Drag on the table to aim, pull the power bar to shoot.';
  const hint = waiting
    ? <>{hud.names[hud.turn]} is {hud.inHand ? 'placing the white' : 'thinking'}<span className="dots" aria-hidden="true"><i /><i /><i /></span></>
    : hud.inHand
      ? `${who}drag the white ball inside the D, then let go`
      : <>{who}<b className="goal">{goal}</b>{hud.learning && <span className="how"> · {how}</span>}</>;
  const power = (
    <PowerBar vertical={!compact} power={hud.power} charging={hud.charging} disabled={lockShot}
      onCharge={(p) => game.charge(p)} onRelease={() => game.release()} />
  );
  const wheel = <AimWheel vertical={!compact} disabled={lockShot} onTurn={(r) => game.nudgeAim(r)} />;
  const spin = <SpinPad spin={hud.spin} size={compact ? 52 : 76} disabled={hud.busy || waiting} onChange={(x, y) => game.setSpin(x, y)} />;

  return (
    <section className={`play${compact ? ' compact' : ''}${upright ? ' upright-ok' : ''}`}>
      {TOUCH && !upright && <RotatePrompt onSkip={() => setUpright(true)} />}
      {hud.drill ? (
        <header className="hud drill-hud">
          <PlayerTag hud={hud} i={0} />
          <div className="fr drill-fr">
            <span className="practice-badge">Practice · Unranked</span>
            <b className="drill-title">{hud.drill.name}</b>
          </div>
          <div className="drill-stats" aria-label="Drill stats">
            {hud.drill.stats.map((s) => (
              <div key={s.label}><strong key={s.value}>{s.value}</strong><span>{s.label}</span></div>
            ))}
          </div>
        </header>
      ) : (
        <header className="hud">
          <PlayerTag hud={hud} i={0} />
          <div className="fr" aria-label="Frames">
            <b>{hud.frames[0]}</b><span>{hud.practice ? 'Practice' : `Best of ${hud.bestOf}`}</span><b>{hud.frames[1]}</b>
          </div>
          <PlayerTag hud={hud} i={1} />
        </header>
      )}

      <div className="arena">
        {!compact && <aside className="rail l">{power}<span className="rail-cap">Power</span></aside>}
        <div
          ref={stage}
          className={`stage${hud.inHand && !waiting ? ' hand' : ''}${hud.busy || waiting ? ' busy' : ''}`}
          onPointerDown={(e) => { if (game.pointerDown(e.clientX, e.clientY)) stage.current?.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => game.pointerMove(e.clientX, e.clientY, e.pointerType === 'mouse')}
          onPointerUp={() => game.pointerUp()}
          onPointerCancel={() => game.pointerCancel()}
          onWheel={(e) => game.nudgeAim(Math.sign(e.deltaY) * (e.shiftKey ? Math.PI / 180 : Math.PI / 1440))}
        >
          <canvas ref={canvas} aria-label="Snooker table: press and drag to aim" />
          {/* Message lane: sits above the table so tips and call-outs never cover play. */}
          <div className="lane">
            <span className={`hint${toast.show || hud.busy ? ' hide' : ''}${waiting ? ' think' : hud.inHand ? ' hot' : ''}`} aria-live="polite">{hint}</span>
            <Toast state={toast} />
          </div>
        </div>
        {!compact && (
          <aside className="rail r">
            {spin}
            <div className="rail-group">{wheel}<span className="rail-cap">Fine aim</span></div>
          </aside>
        )}
      </div>

      <footer className="bar">
        <button className="ib" onClick={onPause} aria-label="Pause menu">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M5 3v12M13 3v12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
        </button>
        <button className="ib rules-ib" onClick={onRules} aria-label="How to play">?</button>
        {hud.practice && (
          <button className="btn slim undo" disabled={!hud.canUndo} onClick={() => game.undo()} aria-label="Take back your last shot">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Take back
          </button>
        )}
        <div className="st">
          {hud.practice && !hud.drill && <span className="pill practice-pill">Practice · Unranked</span>}
          <span className="pill">{hud.drill?.id === 'long' ? 'Run' : 'Break'} <b>{hud.brk}</b></span>
          <span className="pill">On <b><BallChip on={hud.on} />{ballOnLabel(hud.on)}</b></span>
          <span className="pill">{hud.drill?.id === 'long' ? 'Shots left' : 'Left'} <b>{hud.remaining}</b></span>
        </div>
        {!compact && hud.inHand && !hud.busy && !waiting && (
          <button className="btn pri place" onClick={() => game.placeCueBall()}>Place ball</button>
        )}
        {compact && (
          <div className="dock">
            {spin}
            <div className="dock-main">
              {wheel}
              {hud.inHand && !hud.busy && !waiting
                ? <button className="btn pri place dock-place" onClick={() => game.placeCueBall()}>Place ball</button>
                : power}
            </div>
          </div>
        )}
      </footer>
    </section>
  );
}
