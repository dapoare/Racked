import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AVATARS } from '../game/avatars';
import { drawScene } from '../game/render';
import { rack } from '../game/table';
import { THEMES, type TableTheme } from '../game/themes';
import type { MatchConfig, Player } from '../game/types';
import { fitCanvas } from '../game/view';
import Avatar, { avatarName } from './Avatar';

const STORE = 'racked.setup';
const LENGTHS = [1, 3, 5, 7, 9];

interface Saved { names: [string, string]; avatars: [number, number]; bestOf: number; theme: string }

export function loadSetup(): Saved {
  const fallback: Saved = { names: ['', ''], avatars: [0, 2], bestOf: 3, theme: 'classic' };
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return {
      names: Array.isArray(s.names) ? [String(s.names[0] ?? ''), String(s.names[1] ?? '')] : fallback.names,
      avatars: Array.isArray(s.avatars) ? [Number(s.avatars[0]) || 0, Number(s.avatars[1]) || 0] : fallback.avatars,
      bestOf: LENGTHS.includes(s.bestOf) ? s.bestOf : 3,
      theme: THEMES.some((t) => t.id === s.theme) ? s.theme : 'classic',
    };
  } catch {
    return fallback;
  }
}

const previewBalls = rack();

function ThemePreview({ theme }: { theme: TableTheme }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const paint = () => drawScene(cv, fitCanvas(cv, false), previewBalls, { theme });
    const ro = new ResizeObserver(paint);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [theme]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function PlayerCard({ idx, name, avatar, taken, onName, onAvatar }: {
  idx: Player; name: string; avatar: number; taken: number;
  onName: (v: string) => void; onAvatar: (id: number) => void;
}) {
  const n = AVATARS.length;
  const cycle = (dir: number) => {
    let next = (avatar + dir + n) % n;
    if (next === taken) next = (next + dir + n) % n;
    onAvatar(next);
  };
  return (
    <div className={`pcard p${idx}`}>
      <span className="pcard-label">Player {idx + 1}</span>
      <Avatar id={avatar} size={96} className="pcard-av" key={avatar} />
      <div className="pcard-pick">
        <button type="button" className="arrow" onClick={() => cycle(-1)} aria-label={`Previous avatar for player ${idx + 1}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <span className="pcard-tag">{avatarName(avatar)}</span>
        <button type="button" className="arrow" onClick={() => cycle(1)} aria-label={`Next avatar for player ${idx + 1}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <input
        id={`name-${idx + 1}`} className="pcard-name" maxLength={16} placeholder={`Player ${idx + 1}`} value={name}
        onChange={(e) => onName(e.target.value)} aria-label={`Player ${idx + 1} name`} autoFocus={idx === 0}
      />
    </div>
  );
}

export default function Setup({ onBack, onStart }: { onBack: () => void; onStart: (cfg: MatchConfig) => void }) {
  const [init] = useState(loadSetup);
  const [names, setNames] = useState<[string, string]>(init.names);
  const [avatars, setAvatars] = useState<[number, number]>(init.avatars[0] === init.avatars[1] ? [init.avatars[0], (init.avatars[0] + 1) % AVATARS.length] : init.avatars);
  const [bestOf, setBestOf] = useState(init.bestOf);
  const [theme, setTheme] = useState(init.theme);
  const [breaker, setBreaker] = useState<'0' | '1' | 'toss'>('toss');

  const shown: [string, string] = [names[0].trim() || 'Player 1', names[1].trim() || 'Player 2'];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try { localStorage.setItem(STORE, JSON.stringify({ names: shown, avatars, bestOf, theme })); } catch { /* storage unavailable */ }
    const b: Player = breaker === 'toss' ? (Math.random() < 0.5 ? 0 : 1) : breaker === '0' ? 0 : 1;
    onStart({ names: shown, avatars, bestOf, breaker: b, theme });
  };

  const setName = (i: Player, v: string) => setNames((n) => (i === 0 ? [v, n[1]] : [n[0], v]));
  const setAvatar = (i: Player, v: number) => setAvatars((a) => (i === 0 ? [v, a[1]] : [a[0], v]));

  return (
    <section className="setup">
      <form className="sheet wide" onSubmit={submit} autoComplete="off">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back to menu">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Match setup</h2>
        </div>

        <div className="versus">
          <PlayerCard idx={0} name={names[0]} avatar={avatars[0]} taken={avatars[1]} onName={(v) => setName(0, v)} onAvatar={(v) => setAvatar(0, v)} />
          <span className="vs" aria-hidden="true">VS</span>
          <PlayerCard idx={1} name={names[1]} avatar={avatars[1]} taken={avatars[0]} onName={(v) => setName(1, v)} onAvatar={(v) => setAvatar(1, v)} />
        </div>

        <div className="two">
          <div className="fld">
            <span className="lb">Match length, best of</span>
            <div className="seg" role="group" aria-label="Match length">
              {LENGTHS.map((n) => (
                <button key={n} type="button" aria-pressed={bestOf === n} onClick={() => setBestOf(n)}>{n}</button>
              ))}
            </div>
          </div>
          <div className="fld">
            <span className="lb">First to break</span>
            <div className="seg" role="group" aria-label="First to break">
              {(['0', '1', 'toss'] as const).map((v, i) => (
                <button key={v} type="button" aria-pressed={breaker === v} onClick={() => setBreaker(v)}>
                  {i < 2 ? shown[i] : 'Toss up'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="fld">
          <span className="lb">Table style</span>
          <div className="themes" role="radiogroup" aria-label="Table style">
            {THEMES.map((t) => (
              <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} className={`theme${theme === t.id ? ' on' : ''}`} onClick={() => setTheme(t.id)}>
                <span className="theme-pv"><ThemePreview theme={t} /></span>
                <span className="theme-name">{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <button type="submit" className="btn pri big full">Start match</button>
      </form>
    </section>
  );
}
