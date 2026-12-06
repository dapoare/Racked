import type { CSSProperties, ReactNode } from 'react';
import './logos.css';

export interface LogoDef {
  id: number;
  name: string;
  font: string;
  mood: string;
  render: () => ReactNode;
}

/** Splits a word into letters so each can be animated (staggered via --i). */
const L = ({ t }: { t: string }) => <>{t.split('').map((ch, i) => <span key={i} className="ch" style={{ '--i': i } as CSSProperties}>{ch}</span>)}</>;

const RedBall = ({ size = '1em' }: { size?: string }) => <i className="lg-ball" style={{ width: size, height: size }} />;

/** 15-ball triangle, used by the Rack logo. */
function RackSvg() {
  const balls: JSX.Element[] = [];
  const r = 7, rows = 5, w = r * 2 * rows + 12, h = rows * r * 1.75 + r * 2 + 10;
  for (let row = 0; row < rows; row++) {
    for (let j = 0; j <= row; j++) {
      const cx = w / 2 + (j - row / 2) * 2 * r;
      const cy = 7 + r + row * r * 1.75;
      balls.push(<circle key={`${row}-${j}`} cx={cx} cy={cy} r={r - 0.4} fill="url(#lgRed)" />);
    }
  }
  return (
    <svg className="lg-rack-svg" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs>
        <radialGradient id="lgRed" cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ff8a95" /><stop offset=".45" stopColor="#d0142f" /><stop offset="1" stopColor="#5a0714" />
        </radialGradient>
      </defs>
      <path d={`M${w / 2} 1 L${w - 1} ${h - 1} L1 ${h - 1} Z`} fill="none" stroke="#c8a24a" strokeWidth="3" strokeLinejoin="round" />
      {balls}
    </svg>
  );
}

export const LOGOS: LogoDef[] = [
  {
    id: 1, name: 'Strike', font: 'Russo One', mood: 'Bold and sporty, cue underline with a red ball',
    render: () => (
      <span className="lg lg-strike">
        <span className="w"><L t="RACKED" /></span>
        <span className="cue"><RedBall size=".3em" /></span>
      </span>
    ),
  },
  {
    id: 2, name: 'Neon Sign', font: 'Audiowide', mood: 'Late-night club sign glowing over the table',
    render: () => (
      <span className="lg lg-neon">
        <span className="w"><L t="RACKED" /></span>
        <span className="s">SNOOKER</span>
      </span>
    ),
  },
  {
    id: 3, name: 'Arcade', font: 'Press Start 2P', mood: 'Retro cabinet, pixel shadows, 1P vs 2P',
    render: () => (
      <span className="lg lg-arcade">
        <span className="w"><L t="RACKED" /></span>
        <span className="s">1P VS 2P</span>
      </span>
    ),
  },
  {
    id: 4, name: 'The Rack', font: 'Bungee', mood: 'Emblem: the 15-red triangle above a chunky wordmark',
    render: () => (
      <span className="lg lg-rack">
        <RackSvg />
        <span className="w"><L t="RACKED" /></span>
      </span>
    ),
  },
  {
    id: 5, name: 'League Shield', font: 'Teko + Russo One', mood: 'Esports team crest',
    render: () => (
      <span className="lg lg-shield">
        <svg viewBox="0 0 80 96" aria-hidden="true">
          <defs>
            <linearGradient id="lgSh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a73cc" /><stop offset="1" stopColor="#0c2a55" /></linearGradient>
          </defs>
          <path d="M40 3 L76 14 V46 C76 70 60 85 40 93 C20 85 4 70 4 46 V14 Z" fill="url(#lgSh)" stroke="#e8c05c" strokeWidth="4" />
          <text x="40" y="64" textAnchor="middle" fontFamily="'Russo One'" fontSize="48" fill="#fff">R</text>
          <circle cx="58" cy="30" r="7" fill="#d0142f" />
        </svg>
        <span className="t"><span className="w"><L t="RACKED" /></span><span className="s">1V1 SNOOKER</span></span>
      </span>
    ),
  },
  {
    id: 6, name: 'Chrome', font: 'Orbitron', mood: 'Eighties chrome over a sunset horizon',
    render: () => (
      <span className="lg lg-chrome">
        <span className="w"><L t="RACKED" /></span>
        <span className="sun" />
      </span>
    ),
  },
  {
    id: 7, name: 'Velocity', font: 'Racing Sans One', mood: 'Fast, hot gradient, speed lines and a cue ball',
    render: () => (
      <span className="lg lg-velo">
        <span className="lines" />
        <span className="w"><L t="RACKED" /></span>
        <i className="cb" />
      </span>
    ),
  },
  {
    id: 8, name: 'Triangle A', font: 'Rubik Mono One', mood: 'The A becomes the rack, with a red ball inside',
    render: () => (
      <span className="lg lg-tri">
        <span>R</span>
        <svg viewBox="0 0 60 54" aria-hidden="true">
          <path d="M30 3 L57 51 H3 Z" fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" />
          <circle cx="30" cy="35" r="9" fill="#e63946" />
        </svg>
        <span>CKED</span>
      </span>
    ),
  },
  {
    id: 9, name: 'Glitch', font: 'Chakra Petch', mood: 'Streamer style RGB split',
    render: () => (
      <span className="lg lg-glitch" data-t="RACKED">RACKED</span>
    ),
  },
  {
    id: 10, name: 'Comic Burst', font: 'Bangers', mood: 'Loud and playful, pop-art burst',
    render: () => (
      <span className="lg lg-comic">
        <svg className="burst" viewBox="0 0 200 120" aria-hidden="true" preserveAspectRatio="none">
          <path d="M100 2 L116 28 L150 10 L146 40 L196 38 L164 60 L196 84 L146 82 L150 112 L116 94 L100 118 L84 94 L50 112 L54 82 L4 84 L36 60 L4 38 L54 40 L50 10 L84 28 Z" fill="#e63946" stroke="#111" strokeWidth="4" strokeLinejoin="round" />
        </svg>
        <span className="w"><L t="RACKED!" /></span>
      </span>
    ),
  },
  {
    id: 11, name: 'Stencil Tape', font: 'Black Ops One', mood: 'Tough, military stencil on red tape',
    render: () => (
      <span className="lg lg-stencil">
        <span className="w"><L t="RACKED" /></span>
        <span className="s">1V1 SNOOKER</span>
      </span>
    ),
  },
  {
    id: 12, name: 'Cue Ball', font: 'Saira Stencil One', mood: 'Clean badge: a spotted cue ball and a stencil wordmark',
    render: () => (
      <span className="lg lg-badge">
        <i className="cue" />
        <span className="t"><span className="w"><L t="RACKED" /></span><span className="s">SNOOKER</span></span>
      </span>
    ),
  },
];

export const LOGO_KEY = 'racked.logo.v2';
/** The official RACKED logo: 11, Stencil Tape. */
export const OFFICIAL_LOGO = 11;
export const DEFAULT_LOGO = OFFICIAL_LOGO;

export function savedLogo(): number {
  try {
    const n = Number(localStorage.getItem(LOGO_KEY));
    return LOGOS.some((l) => l.id === n) ? n : DEFAULT_LOGO;
  } catch {
    return DEFAULT_LOGO;
  }
}

/** `animate`: letters drop in one by one, then a wave runs through them every few seconds. */
export default function Logo({ id, className = '', animate = false }: { id?: number; className?: string; animate?: boolean }) {
  const def = LOGOS.find((l) => l.id === (id ?? savedLogo())) ?? LOGOS[0];
  return <span className={`logo${animate ? ' anim' : ''} ${className}`} role="img" aria-label="RACKED">{def.render()}</span>;
}
