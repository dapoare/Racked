import { useEffect, useRef } from 'react';
import Logo from '../brand/Logo';
import { CUE_PULL, POCKETS, R } from '../game/constants';
import { drawScene } from '../game/render';
import { posed } from '../game/table';
import { themeById } from '../game/themes';
import { fitCanvas } from '../game/view';

const balls = posed();

/** Cue lined up so the first red goes into the top-right corner. */
function heroAngle() {
  const red = balls[1], cue = balls[0], [px, py] = POCKETS[2];
  const dx = px - red.x, dy = py - red.y, l = Math.hypot(dx, dy);
  return Math.atan2(red.y - (dy / l) * 2 * R - cue.y, red.x - (dx / l) * 2 * R - cue.x);
}

/** Background table: the cue slowly draws back and forth, like a player feathering a shot. */
function HeroTable({ theme }: { theme?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const a = heroAngle(), t = themeById(theme);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let view = fitCanvas(cv, false), raf = 0;
    const ro = new ResizeObserver(() => { view = fitCanvas(cv, false); if (still) paint(0); });
    const paint = (now: number) => {
      const gap = CUE_PULL * (0.3 + 0.22 * Math.sin(now / 520));
      drawScene(cv, view, balls, { theme: t, aim: { a, gap }, guide: true });
    };
    const loop = (now: number) => { paint(now); raf = requestAnimationFrame(loop); };
    ro.observe(cv);
    if (still) paint(0); else raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [theme]);
  return <canvas ref={ref} aria-hidden="true" />;
}

interface Props {
  theme?: string;
  onPlay: () => void;
  onRules: () => void;
  onIntro: () => void;
}

export default function Home({ theme, onPlay, onRules, onIntro }: Props) {
  return (
    <section className="home">
      <div className="home-bg"><HeroTable theme={theme} /></div>
      <div className="home-fg">
        <Logo className="home-logo" animate />
        <p className="home-sub">Head-to-head snooker for two players on one device.</p>
        <div className="home-actions">
          <button className="btn pri big" onClick={onPlay} autoFocus>
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor" /></svg>
            Play 1v1
          </button>
          <button className="btn" onClick={onRules}>How to play</button>
        </div>
        <nav className="home-links">
          <button className="link" onClick={onIntro}>Replay intro</button>
          <a className="link" href="/logos.html">Logo Lab</a>
        </nav>
      </div>
    </section>
  );
}
