import { useEffect, useRef } from 'react';
import Logo from '../brand/Logo';
import { CUE_PULL, POCKETS, R } from '../game/constants';
import { cueById } from '../game/cues';
import { drawScene } from '../game/render';
import { displayName, useSettings } from '../game/settings';
import { posed } from '../game/table';
import { themeById } from '../game/themes';
import { fitCanvas } from '../game/view';
import Avatar from './Avatar';

const balls = posed();

/** Cue lined up so the first red goes into the top-right corner. */
function heroAngle() {
  const red = balls[1], cue = balls[0], [px, py] = POCKETS[2];
  const dx = px - red.x, dy = py - red.y, l = Math.hypot(dx, dy);
  return Math.atan2(red.y - (dy / l) * 2 * R - cue.y, red.x - (dx / l) * 2 * R - cue.x);
}

/** Background table: the cue slowly draws back and forth, like a player feathering a shot. */
function HeroTable({ theme, cue }: { theme?: string; cue: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const a = heroAngle(), t = themeById(theme), skin = cueById(cue);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let view = fitCanvas(cv, false), raf = 0;
    const ro = new ResizeObserver(() => { view = fitCanvas(cv, false); if (still) paint(0); });
    const paint = (now: number) => {
      const gap = CUE_PULL * (0.3 + 0.22 * Math.sin(now / 520));
      drawScene(cv, view, balls, { theme: t, cue: skin, aim: { a, gap }, guide: 'full' });
    };
    const loop = (now: number) => { paint(now); raf = requestAnimationFrame(loop); };
    ro.observe(cv);
    if (still) paint(0); else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [theme, cue]);
  return <canvas ref={ref} aria-hidden="true" />;
}

interface Props {
  onOnline: () => void;
  onLocal: () => void;
  onRules: () => void;
  onSettings: () => void;
}

export const SlidersIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M4 7h9M19 7h1M4 17h3M13 17h7" />
    <circle cx="16" cy="7" r="2.6" />
    <circle cx="10" cy="17" r="2.6" />
  </svg>
);

const Chevron = () => (
  <svg className="mode-go" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function Home({ onOnline, onLocal, onRules, onSettings }: Props) {
  const s = useSettings();
  return (
    <section className="home">
      <div className="home-bg"><HeroTable theme={s.theme} cue={s.cue} /></div>

      <header className="home-top">
        <button className="me-chip" onClick={onSettings} aria-label="Your profile and settings">
          <Avatar id={s.avatar} size={36} />
          <span>{displayName(s)}</span>
        </button>
        <button className="ib" onClick={onSettings} aria-label="Settings">
          <SlidersIcon />
        </button>
      </header>

      <div className="home-fg">
        <Logo className="home-logo" animate />
        <p className="home-sub">Head-to-head snooker. Play a friend online or on one screen.</p>

        <div className="modes">
          <button className="mode online" onClick={onOnline} autoFocus>
            <span className="mode-ic" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            </span>
            <span className="mode-txt">
              <b>Play online</b>
              <span>Invite a friend with a 5-digit code</span>
            </span>
            <Chevron />
          </button>
          <button className="mode" onClick={onLocal}>
            <span className="mode-ic" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24"><circle cx="8" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="16.5" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M2.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5M11 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </span>
            <span className="mode-txt">
              <b>Same device</b>
              <span>Take turns on this screen</span>
            </span>
            <Chevron />
          </button>
        </div>

        <nav className="home-links">
          <button className="btn slim" onClick={onRules}>How to play</button>
          <button className="btn slim" onClick={onSettings}>Settings</button>
        </nav>
      </div>
    </section>
  );
}
