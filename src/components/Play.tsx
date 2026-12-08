import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { Game, Hud } from '../game/engine';
import { ballOnLabel, goalText } from '../game/rules';
import { isRotated } from '../game/rotate';
import type { Player } from '../game/types';
import Avatar from './Avatar';
import BallChip from './BallChip';
import { AimWheel, PowerBar, SpinPad } from './Controls';
import Toast, { type ToastState } from './Toast';

/**
 * Which layout fits the space the game actually has (measured, so it is also right when the
 * interface is turned sideways on an upright phone):
 *  - land: phones in landscape. Slim top bar, no bottom bar, the table as big as it can be.
 *  - compact: narrow upright windows (desktop). Bottom dock with the controls.
 *  - wide: tablets and desktops. Side rails plus a bottom bar.
 */
type Layout = 'wide' | 'land' | 'compact';
const pickLayout = (w: number, h: number): Layout => (h <= 540 && w >= h * 1.25 ? 'land' : w <= 600 || w / h < 0.8 ? 'compact' : 'wide');
function useLayout(el: RefObject<HTMLElement>) {
  const [layout, setLayout] = useState<Layout>(() => {
    const w = window.innerWidth, h = window.innerHeight;
    return isRotated() ? pickLayout(h, w) : pickLayout(w, h);
  });
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const ro = new ResizeObserver(([e]) => setLayout(pickLayout(e.contentRect.width, e.contentRect.height)));
    ro.observe(node);
    return () => ro.disconnect();
  }, [el]);
  return layout;
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

type LockableOrientation = ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
/** Full screen + landscape lock where the browser allows it (Android); iOS just ignores it. */
async function goLandscape() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape');
  } catch { /* not supported (iOS) or no user gesture: the interface is turned sideways instead (see App) */ }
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
  const root = useRef<HTMLElement>(null);
  const layout = useLayout(root);
  const compact = layout === 'compact', land = layout === 'land';
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    game.attach(cv);
    return () => game.detach();
  }, [game]);

  // Phones: go full screen and lock to landscape where the browser allows it (Android), straight away
  // while the Start tap still counts as a gesture. Elsewhere the app turns the interface sideways itself.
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

  if (!hud) return <section className="play" ref={root} />;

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
  const spin = <SpinPad spin={hud.spin} size={compact ? 52 : land ? 58 : 76} disabled={hud.busy || waiting} onChange={(x, y) => game.setSpin(x, y)} />;

  const pause = (
    <button className="ib" onClick={onPause} aria-label="Pause menu">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M5 3v12M13 3v12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
    </button>
  );
  const rulesBtn = <button className="ib rules-ib" onClick={onRules} aria-label="How to play">?</button>;
  const undoIcon = <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  const canPlace = hud.inHand && !hud.busy && !waiting;
  const status = (
    <>
      <span className="pill">{hud.drill?.id === 'long' ? 'Run' : 'Break'} <b>{hud.brk}</b></span>
      <span className="pill">On <b><BallChip on={hud.on} />{ballOnLabel(hud.on)}</b></span>
      <span className="pill">{hud.drill?.id === 'long' ? 'Shots left' : 'Left'} <b>{hud.remaining}</b></span>
    </>
  );

  const header = hud.drill ? (
    <header className="hud drill-hud">
      <PlayerTag hud={hud} i={0} />
      <div className="fr drill-fr">
        <span className="practice-badge">Practice · Unranked</span>
        <b className="drill-title">{hud.drill.name}</b>
        {land && <div className="land-st">{status}</div>}
      </div>
      <div className="drill-stats" aria-label="Drill stats">
        {hud.drill.stats.map((st) => (
          <div key={st.label}><strong key={st.value}>{st.value}</strong><span>{st.label}</span></div>
        ))}
      </div>
    </header>
  ) : (
    <header className="hud">
      <PlayerTag hud={hud} i={0} />
      <div className="fr" aria-label="Frames">
        <div className="fr-row"><b>{hud.frames[0]}</b><span>{hud.practice ? 'Practice' : `Best of ${hud.bestOf}`}</span><b>{hud.frames[1]}</b></div>
        {land && <div className="land-st">{status}</div>}
      </div>
      <PlayerTag hud={hud} i={1} />
    </header>
  );

  const table = (
    <div
      ref={stage}
      className={`stage${hud.inHand && !waiting ? ' hand' : ''}${hud.busy || waiting ? ' busy' : ''}`}
      onPointerDown={(e) => { if (game.pointerDown(e.clientX, e.clientY, e.pointerType === 'mouse')) stage.current?.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => game.pointerMove(e.clientX, e.clientY, e.pointerType === 'mouse')}
      onPointerUp={() => game.pointerUp()}
      onPointerCancel={() => game.pointerCancel()}
      onWheel={(e) => game.nudgeAim(Math.sign(e.deltaY) * (e.shiftKey ? Math.PI / 180 : Math.PI / 1440))}
    >
      <canvas ref={canvas} aria-label="Snooker table: press and drag to aim" />
      {/* Message lane: above the table on big screens, over its top cushion on phones. */}
      <div className="lane">
        <span className={`hint${toast.show || hud.busy ? ' hide' : ''}${waiting ? ' think' : hud.inHand ? ' hot' : ''}`} aria-live="polite">{hint}</span>
        <Toast state={toast} />
      </div>
      {land && canPlace && (
        <button className="btn pri place land-place" onPointerDown={(e) => e.stopPropagation()} onClick={() => game.placeCueBall()}>Place ball</button>
      )}
    </div>
  );

  // Phones in landscape: everything in the two side rails and a slim top bar, so the table gets the rest.
  if (land) {
    return (
      <section className="play land" ref={root}>
        {header}
        <div className="arena">
          <aside className="rail l">
            <div className="rail-btns">
              {pause}
              {rulesBtn}
              {hud.practice && <button className="ib undo-ib" disabled={!hud.canUndo} onClick={() => game.undo()} aria-label="Take back your last shot">{undoIcon}</button>}
            </div>
            {power}
          </aside>
          {table}
          <aside className="rail r">
            {spin}
            {wheel}
          </aside>
        </div>
      </section>
    );
  }

  return (
    <section className={`play${compact ? ' compact' : ''}`} ref={root}>
      {header}

      <div className="arena">
        {!compact && <aside className="rail l">{power}<span className="rail-cap">Power</span></aside>}
        {table}
        {!compact && (
          <aside className="rail r">
            {spin}
            <div className="rail-group">{wheel}<span className="rail-cap">Fine aim</span></div>
          </aside>
        )}
      </div>

      <footer className="bar">
        {pause}
        {rulesBtn}
        {hud.practice && (
          <button className="btn slim undo" disabled={!hud.canUndo} onClick={() => game.undo()} aria-label="Take back your last shot">
            {undoIcon}
            Take back
          </button>
        )}
        <div className="st">
          {hud.practice && !hud.drill && <span className="pill practice-pill">Practice · Unranked</span>}
          {status}
        </div>
        {!compact && canPlace && (
          <button className="btn pri place" onClick={() => game.placeCueBall()}>Place ball</button>
        )}
        {compact && (
          <div className="dock">
            {spin}
            <div className="dock-main">
              {wheel}
              {canPlace
                ? <button className="btn pri place dock-place" onClick={() => game.placeCueBall()}>Place ball</button>
                : power}
            </div>
          </div>
        )}
      </footer>
    </section>
  );
}
