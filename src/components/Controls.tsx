import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { framePoint, localPoint } from '../game/rotate';

/**
 * Pull-to-shoot power bar. Press anywhere on it, pull (down when vertical, right when horizontal),
 * release to strike. Pulling back to the start cancels.
 */
export function PowerBar({ vertical, power, charging, disabled, onCharge, onRelease }: {
  vertical: boolean; power: number; charging: boolean; disabled: boolean;
  onCharge: (p: number) => void; onRelease: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  const pos = (e: RPointerEvent) => { const p = framePoint(e.clientX, e.clientY); return vertical ? p.y : p.x; };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled || !track.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = pos(e);
    onCharge(0);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (start.current === null || !track.current) return;
    const r = localPoint(track.current, e.clientX, e.clientY);
    const len = (vertical ? r.h : r.w) * 0.8;
    onCharge(Math.max(0, Math.min(1, (pos(e) - start.current) / len)));
  };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    onRelease();
  };

  const pct = Math.round(power * 100);
  const hot = pct > 80 ? ' hot' : pct > 50 ? ' warm' : '';
  return (
    <div
      ref={track}
      className={`power ${vertical ? 'v' : 'h'}${charging ? ' charging' : ''}${disabled ? ' off' : ''}${hot}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      role="slider" aria-label="Shot power: pull and release to shoot" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
    >
      {/* the gradient is sized to the whole track, so colours stay put as the fill grows */}
      <div className="power-fill" style={vertical
        ? { height: `${pct}%`, backgroundSize: `100% ${pct ? 10000 / pct : 100}%` }
        : { width: `${pct}%`, backgroundSize: `${pct ? 10000 / pct : 100}% 100%` }} />
      <div className="power-cue" style={vertical ? { transform: `translateY(${power * 80}%)` } : { transform: `translateX(${power * 80}%)` }} />
      <span className="power-label">{charging ? `${pct}%` : vertical ? 'Pull' : 'Pull to shoot'}</span>
      {!charging && !disabled && <span className="power-hint" aria-hidden="true" />}
    </div>
  );
}

/** Ribbed wheel for fine aim. Drag along it, or tap the arrow ends for tiny steps. */
export function AimWheel({ vertical, disabled, onTurn }: { vertical: boolean; disabled: boolean; onTurn: (rad: number) => void }) {
  const [offset, setOffset] = useState(0);
  const last = useRef<number | null>(null);
  const pos = (e: RPointerEvent) => { const p = framePoint(e.clientX, e.clientY); return vertical ? p.y : p.x; };
  const STEP = Math.PI / 1440; // 0.125°

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = pos(e);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (last.current === null) return;
    const p = pos(e), d = p - last.current;
    last.current = p;
    setOffset((o) => o + d);
    onTurn(d * 0.0011);
  };
  const up = () => { last.current = null; };

  return (
    <div className={`wheel ${vertical ? 'v' : 'h'}${disabled ? ' off' : ''}`}>
      <button type="button" className="wheel-btn" onClick={() => onTurn(-STEP * 2)} disabled={disabled} aria-label="Nudge aim anticlockwise">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d={vertical ? 'M5 15l7-7 7 7' : 'M15 5l-7 7 7 7'} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div
        className="wheel-grip"
        style={{ backgroundPosition: vertical ? `0 ${offset}px` : `${offset}px 0` }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="slider" aria-label="Fine aim: drag to rotate the cue" aria-valuenow={0}
      />
      <button type="button" className="wheel-btn" onClick={() => onTurn(STEP * 2)} disabled={disabled} aria-label="Nudge aim clockwise">
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d={vertical ? 'M5 9l7 7 7-7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
}

/** Cue ball face: press or drag to choose where the tip strikes. Double-click to centre. */
export function SpinPad({ spin, size, disabled, onChange }: {
  spin: { x: number; y: number }; size: number; disabled: boolean; onChange: (x: number, y: number) => void;
}) {
  const dragging = useRef(false);
  const set = (e: RPointerEvent<HTMLDivElement>) => {
    const p = localPoint(e.currentTarget, e.clientX, e.clientY);
    onChange((p.x / p.w) * 2 - 1, (p.y / p.h) * 2 - 1);
  };
  return (
    <div className="spinwrap">
      <div
        className={`spin${disabled ? ' off' : ''}`} style={{ width: size, height: size }}
        onPointerDown={(e) => { if (disabled) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
        onPointerMove={(e) => { if (dragging.current) set(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onDoubleClick={() => onChange(0, 0)}
        role="slider" aria-label="Spin: where the cue tip strikes the cue ball" aria-valuetext={spinLabel(spin)}
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Backspace') onChange(0, 0); }}
      >
        <span className="spin-cross" />
        <i style={{ left: `${50 + spin.x * 50}%`, top: `${50 + spin.y * 50}%` }} />
      </div>
      <span className="spin-label">{spinLabel(spin)}</span>
    </div>
  );
}

function spinLabel({ x, y }: { x: number; y: number }) {
  if (Math.hypot(x, y) < 0.12) return 'Centre';
  const v = y < -0.15 ? 'Follow' : y > 0.15 ? 'Screw' : '';
  const s = x < -0.15 ? 'left' : x > 0.15 ? 'right' : '';
  if (v && s) return `${v}, ${s}`;
  return v || (s === 'left' ? 'Left side' : 'Right side');
}
