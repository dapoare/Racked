import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sfx } from '../game/audio';
import { BOT_AVATAR, BOTS, type BotLevel } from '../game/bot';
import { CUES } from '../game/cues';
import { drawScene } from '../game/render';
import { displayName, useSettings } from '../game/settings';
import { rack } from '../game/table';
import { THEMES, type TableTheme } from '../game/themes';
import type { MatchConfig, Player } from '../game/types';
import { fitCanvas } from '../game/view';
import Avatar from './Avatar';
import CuePicker from './CuePicker';

const STORE = 'racked.botSetup';
const LENGTHS = [1, 3, 5, 7];
const BOT_CUES = ['carbon', 'gold', 'neon'];

interface Saved { level: BotLevel; bestOf: number; theme: string | null }

function loadSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return {
      level: [0, 1, 2].includes(s.level) ? s.level : 1,
      bestOf: LENGTHS.includes(s.bestOf) ? s.bestOf : 3,
      theme: THEMES.some((t) => t.id === s.theme) ? s.theme : null,
    };
  } catch {
    return { level: 1, bestOf: 3, theme: null };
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

const LEVEL_TAGS = ['Easy', 'Medium', 'Hard'];

export default function Setup({ onBack, onStart }: { onBack: () => void; onStart: (cfg: MatchConfig, level: BotLevel) => void }) {
  const s = useSettings();
  const [init] = useState(loadSaved);
  const [level, setLevel] = useState<BotLevel>(init.level);
  const [bestOf, setBestOf] = useState(init.bestOf);
  const [theme, setTheme] = useState(init.theme ?? s.theme);
  const [breaker, setBreaker] = useState<'you' | 'bot' | 'toss'>('toss');
  const me = displayName(s), bot = BOTS[level];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try { localStorage.setItem(STORE, JSON.stringify({ level, bestOf, theme })); } catch { /* storage unavailable */ }
    const b: Player = breaker === 'toss' ? (Math.random() < 0.5 ? 0 : 1) : breaker === 'you' ? 0 : 1;
    const cue = CUES.some((c) => c.id === s.cue) ? s.cue : 'classic';
    onStart({ names: [me, bot.name], avatars: [s.avatar, BOT_AVATAR + level], cues: [cue, BOT_CUES[level]], bestOf, breaker: b, theme }, level);
  };

  return (
    <section className="setup">
      <form className="sheet wide" onSubmit={submit} autoComplete="off">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back to menu">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Play vs Bot</h2>
        </div>

        <div className="duel">
          <div className="duel-p">
            <Avatar id={s.avatar} size={88} />
            <b>{me}</b>
            <em>You</em>
          </div>
          <span className="vs" aria-hidden="true">VS</span>
          <div className="duel-p bot" key={level}>
            <Avatar id={BOT_AVATAR + level} size={88} />
            <b>{bot.name}</b>
            <em>{LEVEL_TAGS[level]}</em>
          </div>
        </div>

        <div className="fld">
          <span className="lb">Difficulty</span>
          <div className="levels" role="radiogroup" aria-label="Difficulty">
            {BOTS.map((b, i) => (
              <button
                key={b.name} type="button" role="radio" aria-checked={level === i}
                className={`level l${i}${level === i ? ' on' : ''}`}
                onClick={() => { sfx.select(); setLevel(i as BotLevel); }}
              >
                <span className="level-bars" aria-hidden="true">{[0, 1, 2].map((k) => <i key={k} className={k <= i ? 'lit' : ''} />)}</span>
                <span className="level-name">{LEVEL_TAGS[i]}</span>
                <span className="level-blurb">{b.blurb}</span>
              </button>
            ))}
          </div>
        </div>

        <CuePicker />

        <div className="two">
          <div className="fld">
            <span className="lb">Match length, best of</span>
            <div className="seg" role="group" aria-label="Match length">
              {LENGTHS.map((n) => <button key={n} type="button" aria-pressed={bestOf === n} onClick={() => setBestOf(n)}>{n}</button>)}
            </div>
          </div>
          <div className="fld">
            <span className="lb">First to break</span>
            <div className="seg" role="group" aria-label="First to break">
              {(['you', 'bot', 'toss'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={breaker === v} onClick={() => setBreaker(v)}>
                  {v === 'you' ? 'You' : v === 'bot' ? 'Bot' : 'Toss up'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="fld">
          <span className="lb">Table style</span>
          <div className="themes" role="radiogroup" aria-label="Table style">
            {THEMES.map((t, i) => (
              <button
                key={t.id} type="button" role="radio" aria-checked={theme === t.id} style={{ ['--i' as string]: i }}
                className={`theme${theme === t.id ? ' on' : ''}`} onClick={() => { sfx.select(); setTheme(t.id); }}
              >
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
