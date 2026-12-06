import { useState, type FormEvent } from 'react';
import Logo from '../brand/Logo';
import { sfx } from '../game/audio';
import { AVATARS } from '../game/avatars';
import { getSettings, updateSettings } from '../game/settings';
import Avatar, { avatarName } from './Avatar';
import Credit from './Credit';

export const NAME_MIN = 2;
export const NAME_MAX = 16;

/** Allowed: letters, numbers, space, dot, dash, underscore. */
export function nameProblem(v: string) {
  const n = v.trim();
  if (n.length < NAME_MIN) return `At least ${NAME_MIN} characters`;
  if (!/^[\p{L}\p{N} ._-]+$/u.test(n)) return 'Letters, numbers, spaces, . - _ only';
  return null;
}

/** First visit: pick a username and avatar. Saved on this device (there are no accounts yet). */
export default function Onboard({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState(getSettings().name);
  const [avatar, setAvatar] = useState(getSettings().avatar);
  const [touched, setTouched] = useState(false);
  const problem = nameProblem(name);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    updateSettings({ name: name.trim(), avatar });
    sfx.connect();
    onDone();
  };

  return (
    <section className="setup onboard">
      <form className="sheet" onSubmit={submit} autoComplete="off" noValidate>
        <Logo className="onboard-logo" animate />
        <h2>Create your player</h2>
        <p className="set-note">Pick a username and a face. Other players see these when you play online.</p>

        <div className="onboard-me">
          <Avatar id={avatar} size={92} className="profile-av" key={avatar} />
          <label className="fld grow">
            <span className="lb">Username</span>
            <input
              className={`txt${touched && problem ? ' bad' : ''}`} maxLength={NAME_MAX} placeholder="e.g. CueMaster" value={name} autoFocus
              onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)}
              aria-invalid={touched && !!problem} aria-describedby="name-help"
            />
            <span id="name-help" className={`help${touched && problem ? ' bad' : ''}`}>
              {touched && problem ? problem : `${NAME_MIN}–${NAME_MAX} characters`}
            </span>
          </label>
        </div>

        <div className="av-grid" role="radiogroup" aria-label="Avatar">
          {AVATARS.map((_, i) => (
            <button
              key={i} type="button" role="radio" aria-checked={avatar === i} aria-label={avatarName(i)} style={{ ['--i' as string]: i }}
              className={`av-pick${avatar === i ? ' on' : ''}`} onClick={() => { sfx.select(); setAvatar(i); }}
            >
              <Avatar id={i} size={52} />
            </button>
          ))}
        </div>

        <button type="submit" className="btn pri big full" disabled={!!problem && touched}>Let's play</button>
        <p className="onboard-credit"><Credit /></p>
      </form>
    </section>
  );
}
