import { useEffect, useRef, useState } from 'react';
import { sfx } from '../game/audio';
import { BOT_AVATAR, BOTS, type BotLevel } from '../game/bot';
import { CUES } from '../game/cues';
import { DRILLS, setupDrill, type DrillId } from '../game/drills';
import { drawScene } from '../game/render';
import { displayName, useSettings } from '../game/settings';
import { themeById } from '../game/themes';
import type { MatchConfig } from '../game/types';
import { fitCanvas } from '../game/view';
import Avatar from './Avatar';
import CuePicker from './CuePicker';

const STORE = 'racked.practice';
const LEVEL_TAGS = ['Easy', 'Medium', 'Hard'];
const BOT_CUES = ['carbon', 'gold', 'neon'];

type Tab = 'drills' | 'ai';
interface Saved { tab: Tab; drill: DrillId; level: BotLevel }

function loadSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return {
      tab: s.tab === 'ai' ? 'ai' : 'drills',
      drill: DRILLS.some((d) => d.id === s.drill) ? s.drill : 'long',
      level: [0, 1, 2].includes(s.level) ? s.level : 0,
    };
  } catch {
    return { tab: 'drills', drill: 'long', level: 0 };
  }
}

/** A still of the drill's starting layout. */
function DrillPreview({ id, theme }: { id: DrillId; theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const balls = setupDrill(id).balls, t = themeById(theme);
    const paint = () => drawScene(cv, fitCanvas(cv, false), balls, { theme: t });
    const ro = new ResizeObserver(paint);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [id, theme]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export const PracticeBadge = ({ label = 'Practice · Unranked' }: { label?: string }) => (
  <span className="practice-badge">{label}</span>
);

interface Props {
  onBack: () => void;
  onDrill: (id: DrillId) => void;
  onAi: (cfg: MatchConfig, level: BotLevel) => void;
}

export default function Practice({ onBack, onDrill, onAi }: Props) {
  const s = useSettings();
  const [init] = useState(loadSaved);
  const [tab, setTab] = useState<Tab>(init.tab);
  const [drill, setDrill] = useState<DrillId>(init.drill);
  const [level, setLevel] = useState<BotLevel>(init.level);
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ tab, drill, level })); } catch { /* storage unavailable */ } };

  const start = () => {
    save();
    if (tab === 'drills') { onDrill(drill); return; }
    const cue = CUES.some((c) => c.id === s.cue) ? s.cue : 'classic';
    onAi({ names: [displayName(s), BOTS[level].name], avatars: [s.avatar, BOT_AVATAR + level], cues: [cue, BOT_CUES[level]], bestOf: 1, breaker: 0, theme: s.theme }, level);
  };

  return (
    <section className="setup practice">
      <div className="sheet wide">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back to menu">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Practice</h2>
          <PracticeBadge label="Unranked" />
        </div>
        <p className="lead practice-note">
          Solo training, just for you. Nothing here is ranked or counts as a match: restart whenever you like and take back any shot.
        </p>

        <div className="fld">
          <div className="seg" role="group" aria-label="Practice type">
            <button type="button" aria-pressed={tab === 'drills'} onClick={() => setTab('drills')}>Drills</button>
            <button type="button" aria-pressed={tab === 'ai'} onClick={() => setTab('ai')}>Vs AI</button>
          </div>
        </div>

        {tab === 'drills' ? (
          <div className="fld">
            <span className="lb">Pick a drill</span>
            <div className="drills" role="radiogroup" aria-label="Drill">
              {DRILLS.map((d, i) => (
                <button
                  key={d.id} type="button" role="radio" aria-checked={drill === d.id} style={{ ['--i' as string]: i }}
                  className={`drill${drill === d.id ? ' on' : ''}`} onClick={() => { sfx.select(); setDrill(d.id); }}
                >
                  <span className="theme-pv"><DrillPreview id={d.id} theme={s.theme} /></span>
                  <span className="drill-name">{d.name}</span>
                  <span className="drill-blurb">{d.blurb}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="duel practice-duel">
              <div className="duel-p">
                <Avatar id={s.avatar} size={72} />
                <b>{displayName(s)}</b>
                <em>You</em>
              </div>
              <span className="vs" aria-hidden="true">VS</span>
              <div className="duel-p bot" key={level}>
                <Avatar id={BOT_AVATAR + level} size={72} />
                <b>{BOTS[level].name}</b>
                <em>Sparring partner</em>
              </div>
            </div>
            <div className="fld">
              <span className="lb">AI strength</span>
              <div className="levels" role="radiogroup" aria-label="AI strength">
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
            <p className="fine practice-fine">One practice frame. You break, and you can take back your shots.</p>
          </>
        )}

        <button type="button" className="btn pri big full" onClick={start}>
          {tab === 'drills' ? 'Start drill' : 'Start practice frame'}
        </button>
      </div>
    </section>
  );
}
