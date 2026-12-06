import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sfx } from '../game/audio';
import { AVATARS } from '../game/avatars';
import { CUES } from '../game/cues';
import { getSettings } from '../game/settings';
import CueStick from './CueStick';
import { drawScene } from '../game/render';
import { rack } from '../game/table';
import { THEMES, type TableTheme } from '../game/themes';
import type { MatchConfig, Player } from '../game/types';
import { fitCanvas } from '../game/view';
import Avatar, { avatarName } from './Avatar';

const STORE = 'racked.setup';
const LENGTHS = [1, 3, 5, 7, 9];

interface Saved { names: [string, string]; avatars: [number, number]; cues: [string, string]; bestOf: number; theme: string }

export function loadSetup(): Saved {
  const st = getSettings();
  const fallback: Saved = { names: [st.name, ''], avatars: [st.avatar, (st.avatar + 2) % AVATARS.length], cues: [st.cue, 'ebony'], bestOf: 3, theme: st.theme };
  const cue = (v: unknown, d: string) => (CUES.some((c) => c.id === v) ? String(v) : d);
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return {
      names: Array.isArray(s.names) ? [String(s.names[0] ?? ''), String(s.names[1] ?? '')] : fallback.names,
      avatars: Array.isArray(s.avatars) ? [Number(s.avatars[0]) || 0, Number(s.avatars[1]) || 0] : fallback.avatars,
      cues: Array.isArray(s.cues) ? [cue(s.cues[0], fallback.cues[0]), cue(s.cues[1], fallback.cues[1])] : fallback.cues,
      bestOf: LENGTHS.includes(s.bestOf) ? s.bestOf : 3,
      theme: THEMES.some((t) => t.id === s.theme) ? s.theme : st.theme,
    };
  } catch {
    return fallback;
  }
}

const previewBalls = rack();

export function ThemePreview({ theme }: { theme: TableTheme }) {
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

const Arrow = ({ dir }: { dir: -1 | 1 }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d={dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function PlayerCard({ idx, name, avatar, taken, cue, onName, onAvatar, onCue }: {
  idx: Player; name: string; avatar: number; taken: number; cue: string;
  onName: (v: string) => void; onAvatar: (id: number) => void; onCue: (id: string) => void;
}) {
  const n = AVATARS.length;
  const cycle = (dir: number) => {
    let next = (avatar + dir + n) % n;
    if (next === taken) next = (next + dir + n) % n;
    sfx.select();
    onAvatar(next);
  };
  const cueAt = CUES.findIndex((c) => c.id === cue);
  const cycleCue = (dir: number) => {
    const next = CUES[(cueAt + dir + CUES.length) % CUES.length];
    sfx.unlock();
    sfx.strike(0.45, next.tone);
    onCue(next.id);
  };
  return (
    <div className={`pcard p${idx}`}>
      <span className="pcard-label">Player {idx + 1}</span>
      <Avatar id={avatar} size={96} className="pcard-av" key={avatar} />
      <div className="pcard-pick">
        <button type="button" className="arrow" onClick={() => cycle(-1)} aria-label={`Previous avatar for player ${idx + 1}`}><Arrow dir={-1} /></button>
        <span className="pcard-tag">{avatarName(avatar)}</span>
        <button type="button" className="arrow" onClick={() => cycle(1)} aria-label={`Next avatar for player ${idx + 1}`}><Arrow dir={1} /></button>
      </div>
      <input
        id={`name-${idx + 1}`} className="pcard-name" maxLength={16} placeholder={`Player ${idx + 1}`} value={name}
        onChange={(e) => onName(e.target.value)} aria-label={`Player ${idx + 1} name`} autoFocus={idx === 0}
      />
      <button type="button" className="pcard-cue" onClick={() => cycleCue(1)} aria-label={`Cue for player ${idx + 1}: ${CUES[cueAt]?.name}. Tap to change`}>
        <CueStick id={cue} key={cue} className="pop" />
        <span className="pcard-cue-name">{CUES[cueAt]?.name}</span>
        <span className="pcard-cue-hint">Tap to change</span>
      </button>
    </div>
  );
}

export default function Setup({ onBack, onStart }: { onBack: () => void; onStart: (cfg: MatchConfig) => void }) {
  const [init] = useState(loadSetup);
  const [names, setNames] = useState<[string, string]>(init.names);
  const [avatars, setAvatars] = useState<[number, number]>(init.avatars[0] === init.avatars[1] ? [init.avatars[0], (init.avatars[0] + 1) % AVATARS.length] : init.avatars);
  const [cues, setCues] = useState<[string, string]>(init.cues);
  const [bestOf, setBestOf] = useState(init.bestOf);
  const [theme, setTheme] = useState(init.theme);
  const [breaker, setBreaker] = useState<'0' | '1' | 'toss'>('toss');

  const shown: [string, string] = [names[0].trim() || 'Player 1', names[1].trim() || 'Player 2'];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try { localStorage.setItem(STORE, JSON.stringify({ names: shown, avatars, cues, bestOf, theme })); } catch { /* storage unavailable */ }
    const b: Player = breaker === 'toss' ? (Math.random() < 0.5 ? 0 : 1) : breaker === '0' ? 0 : 1;
    onStart({ names: shown, avatars, cues, bestOf, breaker: b, theme });
  };

  const setName = (i: Player, v: string) => setNames((n) => (i === 0 ? [v, n[1]] : [n[0], v]));
  const setAvatar = (i: Player, v: number) => setAvatars((a) => (i === 0 ? [v, a[1]] : [a[0], v]));
  const setCue = (i: Player, v: string) => setCues((c) => (i === 0 ? [v, c[1]] : [c[0], v]));

  return (
    <section className="setup">
      <form className="sheet wide" onSubmit={submit} autoComplete="off">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back to menu">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Same device match</h2>
        </div>

        <div className="versus">
          <PlayerCard idx={0} name={names[0]} avatar={avatars[0]} taken={avatars[1]} cue={cues[0]} onName={(v) => setName(0, v)} onAvatar={(v) => setAvatar(0, v)} onCue={(v) => setCue(0, v)} />
          <span className="vs" aria-hidden="true">VS</span>
          <PlayerCard idx={1} name={names[1]} avatar={avatars[1]} taken={avatars[0]} cue={cues[1]} onName={(v) => setName(1, v)} onAvatar={(v) => setAvatar(1, v)} onCue={(v) => setCue(1, v)} />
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
