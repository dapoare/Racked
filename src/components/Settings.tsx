import { useState } from 'react';
import { sfx } from '../game/audio';
import { NAME_MAX, NAME_MIN, nameProblem } from './Onboard';
import { AVATARS } from '../game/avatars';
import { CUES } from '../game/cues';
import { updateSettings, useSettings, type GuideMode } from '../game/settings';
import { THEMES } from '../game/themes';
import Avatar, { avatarName } from './Avatar';
import CueStick from './CueStick';
import { ThemePreview } from './Setup';
import { logout, useAccount, type Me } from '../net/account';
import type { AccountMode } from './Account';

function AccountCard({ onAccount }: { onAccount: (m: AccountMode) => void }) {
  const me = useAccount();
  const [leaving, setLeaving] = useState(false);
  if (!me) {
    return (
      <div className="set-group acct-card">
        <h3>Account</h3>
        <p className="set-note">You're playing as a guest. Create a free account to save your rating, wins and best break, and to use your profile on any device.</p>
        <div className="acct-btns">
          <button type="button" className="btn pri" onClick={() => onAccount('signup')}>Create account</button>
          <button type="button" className="btn" onClick={() => onAccount('login')}>Log in</button>
        </div>
      </div>
    );
  }
  const stats: [string, string | number][] = [
    ['Rating', me.rating],
    ['Online', me.online_played ? `${me.online_won}W ${me.online_played - me.online_won}L` : '–'],
    ['Vs bot', me.bot_played ? `${me.bot_won}W ${me.bot_played - me.bot_won}L` : '–'],
    ['Best break', me.best_break || '–'],
  ];
  return (
    <div className="set-group acct-card in">
      <div className="acct-head">
        <div>
          <h3>Account</h3>
          <p className="set-note acct-email">Signed in as <b>{(me as Me).email}</b></p>
        </div>
        <button type="button" className="btn slim" disabled={leaving} onClick={async () => { setLeaving(true); await logout(); setLeaving(false); }}>
          {leaving ? 'Logging out…' : 'Log out'}
        </button>
      </div>
      <dl className="acct-stats">
        {stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
    </div>
  );
}

const GUIDES: { id: GuideMode; label: string; note: string }[] = [
  { id: 'full', label: 'Full', note: 'Line, ghost ball and where both balls go' },
  { id: 'short', label: 'Short', note: 'Line and ghost ball only' },
  { id: 'off', label: 'Off', note: 'No help. Pure skill' },
];

export default function Settings({ onBack, onIntro, onAccount }: { onBack: () => void; onIntro: () => void; onAccount: (m: AccountMode) => void }) {
  const s = useSettings();
  const [draft, setDraft] = useState(s.name);
  const nameErr = nameProblem(draft);
  const guideNote = GUIDES.find((g) => g.id === s.guide)?.note;

  return (
    <section className="setup settings">
      <div className="sheet wide">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back to menu">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Settings</h2>
        </div>

        <AccountCard onAccount={onAccount} />

        <div className="set-group">
          <h3>Profile</h3>
          <p className="set-note">How other players see you online.</p>
          <div className="profile">
            <Avatar id={s.avatar} size={84} className="profile-av" key={s.avatar} />
            <label className="fld grow">
              <span className="lb">Your name</span>
              <input
                className={`txt${nameErr ? ' bad' : ''}`} maxLength={NAME_MAX} placeholder="Username" value={draft} autoComplete="nickname"
                aria-invalid={!!nameErr} aria-describedby="name-help"
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (!nameProblem(e.target.value)) updateSettings({ name: e.target.value.trim() });
                }}
                onBlur={() => { if (nameErr) setDraft(s.name); }}
              />
              <span id="name-help" className={`help${nameErr ? ' bad' : ''}`}>{nameErr ?? `${NAME_MIN}–${NAME_MAX} characters`}</span>
            </label>
          </div>
          <div className="av-grid" role="radiogroup" aria-label="Avatar">
            {AVATARS.map((_, i) => (
              <button
                key={i} type="button" role="radio" aria-checked={s.avatar === i} aria-label={avatarName(i)}
                className={`av-pick${s.avatar === i ? ' on' : ''}`}
                onClick={() => { sfx.select(); updateSettings({ avatar: i }); }}
              >
                <Avatar id={i} size={52} />
              </button>
            ))}
          </div>
        </div>

        <div className="set-group">
          <h3>Your cue</h3>
          <p className="set-note">Each cue has its own strike sound. Tap one to hear it.</p>
          <div className="cue-grid" role="radiogroup" aria-label="Cue">
            {CUES.map((c) => (
              <button
                key={c.id} type="button" role="radio" aria-checked={s.cue === c.id}
                className={`cue-pick${s.cue === c.id ? ' on' : ''}`}
                onClick={() => { sfx.unlock(); sfx.strike(0.55, c.tone); updateSettings({ cue: c.id }); }}
              >
                <CueStick id={c.id} />
                <span className="cue-name">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="set-group">
          <h3>Table style</h3>
          <p className="set-note">Used when you host a game or set up a match.</p>
          <div className="themes" role="radiogroup" aria-label="Table style">
            {THEMES.map((t) => (
              <button
                key={t.id} type="button" role="radio" aria-checked={s.theme === t.id}
                className={`theme${s.theme === t.id ? ' on' : ''}`} onClick={() => { sfx.select(); updateSettings({ theme: t.id }); }}
              >
                <span className="theme-pv"><ThemePreview theme={t} /></span>
                <span className="theme-name">{t.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="two">
          <div className="set-group">
            <h3>Sound</h3>
            <div className="sound-row">
              <button
                type="button" className={`toggle${s.sound ? ' on' : ''}`} role="switch" aria-checked={s.sound}
                onClick={() => { updateSettings({ sound: !s.sound }); sfx.unlock(); sfx.click(); }}
              >
                <span className="knob" />
                <span className="toggle-lb">{s.sound ? 'On' : 'Off'}</span>
              </button>
              <label className="vol">
                <span className="lb">Volume</span>
                <input
                  type="range" min={0} max={100} step={5} value={Math.round(s.volume * 100)} disabled={!s.sound}
                  onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
                  onPointerUp={() => { sfx.unlock(); sfx.pot(); }}
                  style={{ ['--v' as string]: `${Math.round(s.volume * 100)}%` }}
                />
                <b>{Math.round(s.volume * 100)}</b>
              </label>
            </div>
          </div>

          <div className="set-group">
            <h3>Aiming guide</h3>
            <div className="seg" role="group" aria-label="Aiming guide">
              {GUIDES.map((g) => (
                <button key={g.id} type="button" aria-pressed={s.guide === g.id} onClick={() => updateSettings({ guide: g.id })}>{g.label}</button>
              ))}
            </div>
            <p className="set-note">{guideNote}</p>
          </div>
        </div>

        <div className="set-foot">
          <button type="button" className="btn slim" onClick={onIntro}>Replay intro</button>
          <a className="btn slim" href="/logos.html">Logo Lab</a>
          <button type="button" className="btn pri" onClick={onBack}>Done</button>
        </div>
      </div>
    </section>
  );
}
