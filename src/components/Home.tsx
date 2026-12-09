import { useEffect, useRef, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import Logo from '../brand/Logo';
import { CUE_PULL, POCKETS, R } from '../game/constants';
import { cueById } from '../game/cues';
import { drawScene } from '../game/render';
import { displayName, useSettings } from '../game/settings';
import { posed } from '../game/table';
import { themeById } from '../game/themes';
import { fitCanvas } from '../game/view';
import Avatar from './Avatar';
import Credit from './Credit';
import ForceField from '../fx/ForceField';
import { useAccount } from '../net/account';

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

export const SlidersIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M4 7h9M19 7h1M4 17h3M13 17h7" />
    <circle cx="16" cy="7" r="2.6" />
    <circle cx="10" cy="17" r="2.6" />
  </svg>
);

/** Two balls passing data back and forth along a live link. */
function OnlineArt() {
  return (
    <svg className="art art-online" viewBox="0 0 120 80" aria-hidden="true">
      <defs>
        <radialGradient id="oa-w" cx="35%" cy="30%"><stop offset="0" stopColor="#fff" /><stop offset=".55" stopColor="#efe8d6" /><stop offset="1" stopColor="#8f8775" /></radialGradient>
        <radialGradient id="oa-r" cx="35%" cy="30%"><stop offset="0" stopColor="#ff9aa8" /><stop offset=".5" stopColor="#e3172f" /><stop offset="1" stopColor="#6d0614" /></radialGradient>
        <path id="oa-link" d="M26 52 C 44 14, 76 14, 94 52" />
      </defs>
      <use href="#oa-link" className="oa-track" />
      <use href="#oa-link" className="oa-flow" />
      {[0, 0.6, 1.2].map((d) => (
        <circle key={d} r="3" className="oa-bit">
          <animateMotion dur="1.8s" begin={`${d}s`} repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#oa-link" /></animateMotion>
        </circle>
      ))}
      <circle className="oa-ring" cx="26" cy="56" r="14" />
      <circle className="oa-ring b" cx="94" cy="56" r="14" />
      <circle cx="26" cy="56" r="12" fill="url(#oa-w)" />
      <circle cx="94" cy="56" r="12" fill="url(#oa-r)" />
      <g className="oa-code" fontFamily="Oxanium, sans-serif" fontWeight="700" fontSize="12" textAnchor="middle">
        <text x="60" y="11">48213</text>
      </g>
    </svg>
  );
}

/** A robot head that bobs, blinks and lines up a cue. */
function BotArt() {
  return (
    <svg className="art art-bot" viewBox="0 0 120 80" aria-hidden="true">
      <g className="ab-head">
        <line x1="60" y1="16" x2="60" y2="6" stroke="#8b93a7" strokeWidth="3" />
        <circle className="ab-antenna" cx="60" cy="6" r="4.5" />
        <rect x="34" y="16" width="52" height="42" rx="12" fill="#dfe3ec" />
        <rect x="34" y="16" width="52" height="9" rx="4.5" fill="#fff" opacity=".55" />
        <rect x="28" y="30" width="7" height="15" rx="3" fill="#8b93a7" />
        <rect x="85" y="30" width="7" height="15" rx="3" fill="#8b93a7" />
        <rect x="41" y="26" width="38" height="19" rx="8" fill="#141824" />
        <g className="ab-eyes">
          <rect x="47" y="31" width="8" height="8" rx="3" />
          <rect x="65" y="31" width="8" height="8" rx="3" />
        </g>
        <rect className="ab-mouth" x="50" y="49" width="20" height="3.5" rx="1.75" />
      </g>
      <g className="ab-cue">
        <rect x="6" y="68" width="74" height="4" rx="2" fill="#c9995c" />
        <rect x="6" y="68" width="28" height="4" rx="2" fill="#2b1d16" />
        <rect x="78" y="68" width="3" height="4" fill="#3f86c4" />
      </g>
      <circle className="ab-ball" cx="98" cy="70" r="6" fill="#f3ecdc" />
    </svg>
  );
}

/** A ball rolling along a dotted line into a target: practice makes perfect. */
function PracticeArt() {
  return (
    <svg className="art art-practice" viewBox="0 0 120 80" aria-hidden="true">
      <circle className="ap-ring" cx="92" cy="40" r="26" />
      <circle className="ap-ring b" cx="92" cy="40" r="17" />
      <circle className="ap-bull" cx="92" cy="40" r="8" />
      <path className="ap-path" d="M14 52 L 84 42" />
      <circle className="ap-ball" cx="14" cy="52" r="7" fill="#f3ecdc" />
    </svg>
  );
}

/** Big game-mode tile: tilts toward the pointer, a light follows it, the art animates. */
function ModeTile({ kind, title, sub, cta, art, badge, onClick, autoFocus }: {
  kind: string; title: string; sub: string; cta: string; art: ReactNode; badge?: string; onClick: () => void; autoFocus?: boolean;
}) {
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    e.currentTarget.style.setProperty('--mx', `${x * 100}%`);
    e.currentTarget.style.setProperty('--my', `${y * 100}%`);
    e.currentTarget.style.setProperty('--ry', `${(x - 0.5) * 10}deg`);
    e.currentTarget.style.setProperty('--rx', `${(0.5 - y) * 8}deg`);
  };
  const leave = (e: RPointerEvent<HTMLButtonElement>) => {
    e.currentTarget.style.setProperty('--ry', '0deg');
    e.currentTarget.style.setProperty('--rx', '0deg');
  };
  return (
    <button className={`tile ${kind}`} onClick={onClick} onPointerMove={move} onPointerLeave={leave} autoFocus={autoFocus}>
      <span className="tile-bg" aria-hidden="true" />
      <span className="tile-art">{art}</span>
      <span className="tile-txt">
        {badge && <span className="practice-badge">{badge}</span>}
        <b>{title}</b>
        <span>{sub}</span>
      </span>
      <span className="tile-cta">{cta}<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
    </button>
  );
}

const DRIFT = [
  { c: '#e3172f', x: 8, y: 22, s: 18, d: 0 }, { c: '#f3ecdc', x: 88, y: 18, s: 22, d: 1.4 }, { c: '#1f7a3a', x: 14, y: 78, s: 14, d: 2.2 },
  { c: '#ff8cb0', x: 82, y: 72, s: 16, d: 0.7 }, { c: '#2154c8', x: 50, y: 92, s: 12, d: 3 }, { c: '#111', x: 94, y: 46, s: 15, d: 1.9 },
  { c: '#e8c440', x: 4, y: 50, s: 13, d: 2.7 },
];

interface Props {
  onOnline: () => void;
  onBot: () => void;
  onPractice: () => void;
  onRules: () => void;
  onSettings: () => void;
}

export default function Home({ onOnline, onBot, onPractice, onRules, onSettings }: Props) {
  const s = useSettings();
  const me = useAccount();
  return (
    <section className="home">
      <div className="home-bg"><HeroTable theme={s.theme} cue={s.cue} /></div>
      <div className="home-fx" aria-hidden="true">
        <span className="sweep" />
        {DRIFT.map((b, i) => (
          <i key={i} className="drift" style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.s, height: b.s, ['--c' as string]: b.c, animationDelay: `${-b.d}s` }} />
        ))}
      </div>
      <ForceField className="home-field" color={[1, 0.21, 0.33]} intensity={0.75} cellScale={14} vignette={0.8} chargeRadius={160} />

      <header className="home-top">
        <button className="me-chip" onClick={onSettings} aria-label="Your profile and settings">
          <span className="me-chip-av"><Avatar id={s.avatar} size={36} /></span>
          <span className="me-chip-txt">
            <b>{displayName(s)}</b>
            <small>{me ? `Rating ${me.rating}` : 'Profile'}</small>
          </span>
          <svg className="me-chip-go" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button className="ib" onClick={onSettings} aria-label="Settings"><SlidersIcon /></button>
      </header>

      <div className="home-fg">
        <Logo className="home-logo" animate />

        <div className="tiles">
          <ModeTile kind="t-online" title="Play online" sub="Share a 5-digit code with a friend" cta="Invite" art={<OnlineArt />} onClick={onOnline} />
          <ModeTile kind="t-bot" title="Play vs Bot" sub="Three levels, from Rookie to Shark" cta="Play" art={<BotArt />} onClick={onBot} />
          <ModeTile kind="t-practice" title="Practice" sub="Solo drills or a friendly AI frame. Take shots back, restart anytime." cta="Train" badge="Unranked" art={<PracticeArt />} onClick={onPractice} />
        </div>

        <nav className="home-links">
          <button className="btn ghost slim" onClick={onRules}>How to play</button>
          <button className="btn ghost slim" onClick={onSettings}>Settings</button>
        </nav>
      </div>
      <Credit footer />
    </section>
  );
}
