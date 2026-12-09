import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sfx } from '../game/audio';
import { getSettings, useSettings } from '../game/settings';
import { ApiError, login, nameAvailable, register } from '../net/account';
import Avatar from './Avatar';
import { NAME_MAX, NAME_MIN, nameProblem } from './Onboard';

export type AccountMode = 'signup' | 'login';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PW_MIN = 8;

function Back() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function Eye({ open }: { open: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 20 20 4" />}
    </svg>
  );
}

interface Props {
  mode: AccountMode;
  onMode: (m: AccountMode) => void;
  onBack: () => void;
  onDone: (msg: string) => void;
}

/** Sign up or log in with email and password. */
export default function Account({ mode, onMode, onBack, onDone }: Props) {
  const s = useSettings();
  const [name, setName] = useState(() => getSettings().name);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [server, setServer] = useState<{ msg: string; fields: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [nameTaken, setNameTaken] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const signup = mode === 'signup';

  useEffect(() => { setServer(null); setTouched({}); }, [mode]);

  // Is the name free? Asked a moment after typing stops.
  useEffect(() => {
    if (!signup || nameProblem(name)) { setNameTaken(null); return; }
    let live = true;
    const t = window.setTimeout(() => {
      nameAvailable(name.trim()).then((r) => { if (live) setNameTaken(r.available ? null : r.reason ?? 'That name is taken.'); }).catch(() => {});
    }, 450);
    return () => { live = false; window.clearTimeout(t); };
  }, [name, signup]);

  const errs: Record<string, string | null> = {
    name: signup ? nameProblem(name) ?? nameTaken ?? server?.fields.name ?? null : null,
    email: !email.trim() ? 'Enter your email' : !EMAIL.test(email.trim()) ? "That doesn't look like an email address" : server?.fields.email ?? null,
    password: !password ? 'Enter your password' : signup && password.length < PW_MIN ? `At least ${PW_MIN} characters` : server?.fields.password ?? null,
  };
  const show_ = (k: string) => (touched[k] || !!server?.fields[k]) && errs[k];
  const invalid = Object.values(errs).some(Boolean);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, password: true });
    setServer(null);
    if (invalid || busy) return;
    setBusy(true);
    try {
      const u = signup
        ? await register({ email: email.trim(), password, name: name.trim() })
        : await login(email.trim(), password);
      sfx.connect();
      onDone(signup ? `Welcome to RACKED, ${u.name}! Your stats are saved from now on.` : `Welcome back, ${u.name}!`);
    } catch (err) {
      const a = err instanceof ApiError ? err : new ApiError('Something went wrong. Try again.', 0);
      setServer({ msg: a.message, fields: a.fields });
      sfx.foul();
    } finally {
      setBusy(false);
    }
  };

  // Typing clears the server's complaint about that field.
  const edit = (k: string, set: (v: string) => void) => (v: string) => {
    set(v);
    if (server?.fields[k]) setServer({ ...server, fields: { ...server.fields, [k]: '' } });
  };
  const blur = (k: string) => () => setTouched((t) => ({ ...t, [k]: true }));
  const fieldErrorShown = Object.keys(errs).some((k) => show_(k));

  return (
    <section className="setup account">
      <form className="sheet" onSubmit={submit} noValidate>
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back"><Back /></button>
          <h2>{signup ? 'Create account' : 'Log in'}</h2>
        </div>

        <div className="seg acct-tabs" role="tablist" aria-label="Account">
          <button type="button" role="tab" aria-selected={signup} aria-pressed={signup} onClick={() => onMode('signup')}>Sign up</button>
          <button type="button" role="tab" aria-selected={!signup} aria-pressed={!signup} onClick={() => onMode('login')}>Log in</button>
        </div>

        {signup ? (
          <ul className="acct-perks">
            <li>Your rating, wins and best break, saved</li>
            <li>A place on the leaderboard</li>
            <li>Same profile on every device</li>
          </ul>
        ) : (
          <p className="set-note">Log in to get your profile, rating and stats on this device.</p>
        )}

        {signup && (
          <div className="acct-me">
            <Avatar id={s.avatar} size={64} className="profile-av" />
            <label className="fld grow">
              <span className="lb">Player name</span>
              <input
                className={`txt${show_('name') ? ' bad' : ''}`} maxLength={NAME_MAX} value={name} autoComplete="nickname" placeholder="e.g. CueMaster"
                onChange={(e) => edit('name', setName)(e.target.value)} onBlur={blur('name')}
                aria-invalid={!!show_('name')} aria-describedby="acct-name-help"
              />
              <span id="acct-name-help" className={`help${show_('name') ? ' bad' : ''}`}>
                {show_('name') || `${NAME_MIN}–${NAME_MAX} characters. Others see this when you play.`}
              </span>
            </label>
          </div>
        )}

        <label className="fld">
          <span className="lb">Email</span>
          <input
            ref={emailRef} type="email" inputMode="email" className={`txt${show_('email') ? ' bad' : ''}`} value={email}
            autoComplete={signup ? 'email' : 'username'} autoCapitalize="none" spellCheck={false} placeholder="you@example.com" autoFocus={!signup}
            onChange={(e) => edit('email', setEmail)(e.target.value)} onBlur={blur('email')}
            aria-invalid={!!show_('email')} aria-describedby="acct-email-help"
          />
          {show_('email') && <span id="acct-email-help" className="help bad">{show_('email')}</span>}
        </label>

        <label className="fld">
          <span className="lb">Password</span>
          <span className="pw-wrap">
            <input
              type={show ? 'text' : 'password'} className={`txt${show_('password') ? ' bad' : ''}`} value={password}
              autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? `At least ${PW_MIN} characters` : 'Your password'}
              onChange={(e) => edit('password', setPassword)(e.target.value)} onBlur={blur('password')}
              aria-invalid={!!show_('password')} aria-describedby="acct-pw-help"
            />
            <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
              <Eye open={show} />
            </button>
          </span>
          {(show_('password') || signup) && (
            <span id="acct-pw-help" className={`help${show_('password') ? ' bad' : ''}`}>
              {show_('password') || 'Use a mix of words, numbers or symbols. Not your email or name.'}
            </span>
          )}
        </label>

        {server?.msg && !fieldErrorShown && <div className="err" role="alert">{server.msg}</div>}

        <button type="submit" className="btn pri big full" disabled={busy}>
          {busy ? (signup ? 'Creating your account…' : 'Logging in…') : signup ? 'Create account' : 'Log in'}
        </button>

        <p className="acct-switch">
          {signup ? 'Already have an account? ' : 'New to RACKED? '}
          <button type="button" className="linkish" onClick={() => onMode(signup ? 'login' : 'signup')}>
            {signup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </form>
    </section>
  );
}
