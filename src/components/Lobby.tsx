import { useEffect, useRef, useState } from 'react';
import { sfx } from '../game/audio';
import { displayName, getSettings, useSettings } from '../game/settings';
import { themeById } from '../game/themes';
import type { MatchConfig, Player } from '../game/types';
import { CODE_LENGTH, Link, LinkError } from '../net/link';
import { PROTOCOL, type NetMsg, type Profile } from '../net/protocol';
import Avatar from './Avatar';

type Phase =
  | { k: 'choose' }
  | { k: 'host'; code: string | null; expiresAt: number }
  /** The host's code ran out before anyone joined. */
  | { k: 'expired'; code: string; msg: string }
  | { k: 'join'; busy: boolean }
  | { k: 'ready'; me: Profile; them: Profile }
  | { k: 'error'; msg: string; retry: 'host' | 'join'; expired?: boolean };

interface Props {
  initialCode?: string;
  onBack: () => void;
  onStart: (link: Link, me: Player, cfg: MatchConfig) => void;
}

const LENGTHS = [1, 3, 5];
const HANDOFF_MS = 1400;

const profile = (): Profile => {
  const s = getSettings();
  return { name: displayName(s), avatar: s.avatar, cue: s.cue };
};

const Back = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** "9:41" until the code expires. */
function Countdown({ until, onDone }: { until: number; onDone: () => void }) {
  const [now, setNow] = useState(Date.now);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  // The server announces the expiry; this is the fallback if that message never arrives.
  useEffect(() => { if (until - now < -4000) done.current(); }, [now, until]);
  return <span className={`expiry${left <= 60 ? ' soon' : ''}`}>Code expires in <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b></span>;
}

function Dots() {
  return <span className="dots" aria-hidden="true"><i /><i /><i /></span>;
}

export default function Lobby({ initialCode, onBack, onStart }: Props) {
  const s = useSettings();
  const [phase, setPhase] = useState<Phase>(() => (initialCode ? { k: 'join', busy: false } : { k: 'choose' }));
  const [code, setCode] = useState(initialCode ?? '');
  const [bestOf, setBestOf] = useState(3);
  const [copied, setCopied] = useState<'' | 'code' | 'link'>('');
  const link = useRef<Link | null>(null);
  const handed = useRef(false);
  const bestOfRef = useRef(bestOf);
  bestOfRef.current = bestOf;
  const timer = useRef(0);

  // Close any half-made connection when leaving the lobby without starting a game.
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (!handed.current) link.current?.close();
  }, []);

  const reset = () => {
    window.clearTimeout(timer.current);
    link.current?.close();
    link.current = null;
  };

  /** Shared by host and guest once the data channel is open. */
  const greet = (l: Link, me: Player) => {
    const mine = profile();
    l.onClose = () => { if (!handed.current) setPhase({ k: 'error', msg: 'Your friend left before the game started.', retry: me === 0 ? 'host' : 'join' }); };
    l.onMessage = (m: NetMsg) => {
      if (m.t === 'hello') {
        if (m.v !== PROTOCOL) {
          setPhase({ k: 'error', msg: 'Your friend is on a different version of RACKED. Both of you should refresh the page.', retry: me === 0 ? 'host' : 'join' });
          reset();
          return;
        }
        sfx.connect();
        setPhase({ k: 'ready', me: mine, them: m.p });
        if (me === 0) {
          const st = getSettings();
          const cfg: MatchConfig = {
            names: [mine.name, m.p.name], avatars: [mine.avatar, m.p.avatar], cues: [mine.cue, m.p.cue],
            theme: st.theme, bestOf: bestOfRef.current, breaker: Math.random() < 0.5 ? 0 : 1,
          };
          l.send({ t: 'start', cfg });
          timer.current = window.setTimeout(() => { handed.current = true; onStart(l, 0, cfg); }, HANDOFF_MS);
        }
      } else if (m.t === 'start' && me === 1) {
        timer.current = window.setTimeout(() => { handed.current = true; onStart(l, 1, m.cfg); }, HANDOFF_MS);
      }
    };
    l.send({ t: 'hello', v: PROTOCOL, p: mine });
  };

  const host = () => {
    reset();
    sfx.unlock();
    const l = new Link();
    link.current = l;
    setPhase({ k: 'host', code: null, expiresAt: 0 });
    let shown = '';
    l.host((c, expiresAt) => { shown = c; setPhase({ k: 'host', code: c, expiresAt }); })
      .then(() => greet(l, 0))
      .catch((e: Error) => {
        if (link.current !== l) return;
        if (e instanceof LinkError && e.kind === 'expired') { link.current = null; setPhase({ k: 'expired', code: shown, msg: e.message }); }
        else setPhase({ k: 'error', msg: e.message, retry: 'host' });
      });
  };

  const join = (c = code) => {
    if (c.length !== CODE_LENGTH) return;
    reset();
    sfx.unlock();
    const l = new Link();
    link.current = l;
    setPhase({ k: 'join', busy: true });
    l.join(c)
      .then(() => greet(l, 1))
      .catch((e: Error) => { if (link.current === l) setPhase({ k: 'error', msg: e.message, retry: 'join', expired: e instanceof LinkError && e.kind === 'expired' }); });
  };

  // Leaving the page while showing a code cancels it straight away, so nobody can join an empty game.
  useEffect(() => {
    const bye = (e: PageTransitionEvent) => { if (!e.persisted && !handed.current) link.current?.close(); };
    window.addEventListener('pagehide', bye);
    return () => window.removeEventListener('pagehide', bye);
  }, []);

  /** Local fallback when the expiry message never arrived (a dead connection). */
  const expireLocally = () => {
    if (phase.k !== 'host' || !phase.code) return;
    const c = phase.code;
    reset();
    link.current = null;
    setPhase({ k: 'expired', code: c, msg: `Your code ${c} expired because nobody joined within 10 minutes. Get a new code and send that one instead.` });
  };

  // Opened from an invite link: connect straight away.
  useEffect(() => {
    if (initialCode?.length === CODE_LENGTH) join(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async (what: 'code' | 'link', text: string) => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setCopied(what);
    window.setTimeout(() => setCopied(''), 1600);
  };

  const back = () => {
    if (phase.k === 'choose') { onBack(); return; }
    reset();
    setPhase({ k: 'choose' });
  };

  const inviteUrl = (c: string) => `${window.location.origin}${window.location.pathname}?join=${c}`;
  const table = themeById(s.theme).name;

  return (
    <section className="setup lobby">
      <div className="sheet">
        <div className="setup-head">
          <button type="button" className="ib" onClick={back} aria-label="Back"><Back /></button>
          <h2>Play online</h2>
        </div>

        {phase.k === 'choose' && (
          <>
            <div className="me-card">
              <Avatar id={s.avatar} size={64} />
              <span className="me-card-txt">
                <span className="lb">Playing as</span>
                <b>{displayName(s)}</b>
              </span>
            </div>
            <ol className="steps" aria-label="How it works">
              <li><b>1</b>One player creates a game and gets a 5-digit code.</li>
              <li><b>2</b>The other player enters that code.</li>
              <li><b>3</b>You are connected and the frame starts.</li>
            </ol>
            <div className="modes">
              <button className="mode online" onClick={host}>
                <span className="mode-ic big-num" aria-hidden="true">+</span>
                <span className="mode-txt"><b>Create game</b><span>Get a code to send to your friend</span></span>
              </button>
              <button className="mode" onClick={() => setPhase({ k: 'join', busy: false })}>
                <span className="mode-ic big-num" aria-hidden="true">#</span>
                <span className="mode-txt"><b>Join game</b><span>Enter the code your friend sent you</span></span>
              </button>
            </div>
          </>
        )}

        {phase.k === 'host' && (
          <div className="lobby-body">
            <p className="lobby-lead">Send this code to your friend</p>
            <div className={`code-show${phase.code ? '' : ' loading'}`} aria-live="polite" aria-label={phase.code ? `Your code is ${phase.code.split('').join(' ')}` : 'Creating your code'}>
              {(phase.code ?? '·····').split('').map((d, i) => <span key={i} style={{ ['--i' as string]: i }}>{d}</span>)}
            </div>
            <div className="lobby-acts">
              <button className="btn slim" disabled={!phase.code} onClick={() => phase.code && copy('code', phase.code)}>{copied === 'code' ? 'Copied!' : 'Copy code'}</button>
              <button className="btn slim" disabled={!phase.code} onClick={() => phase.code && copy('link', inviteUrl(phase.code))}>{copied === 'link' ? 'Copied!' : 'Copy invite link'}</button>
            </div>
            <div className="waiting"><span className="pulse" />{phase.code ? <>Waiting for your friend to join<Dots /></> : <>Creating your game<Dots /></>}</div>
            {phase.code && <Countdown until={phase.expiresAt} onDone={expireLocally} />}
            <div className="fld">
              <span className="lb">Match length, best of</span>
              <div className="seg" role="group" aria-label="Match length">
                {LENGTHS.map((n) => <button key={n} type="button" aria-pressed={bestOf === n} onClick={() => setBestOf(n)}>{n}</button>)}
              </div>
            </div>
            <p className="set-note">Table: {table}. Change it in Settings.</p>
          </div>
        )}

        {phase.k === 'expired' && (
          <div className="lobby-body">
            <p className="lobby-lead">This code has expired</p>
            <div className="code-show expired" aria-label={`Code ${phase.code.split('').join(' ')}, expired`}>
              {phase.code.split('').map((d, i) => <span key={i}>{d}</span>)}
            </div>
            <div className="err" role="alert">
              <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
              <p>{phase.msg}</p>
            </div>
            <div className="lobby-acts">
              <button className="btn" onClick={back}>Back</button>
              <button className="btn pri" onClick={host}>Get a new code</button>
            </div>
          </div>
        )}

        {phase.k === 'join' && (
          <form className="lobby-body" onSubmit={(e) => { e.preventDefault(); join(); }}>
            <label className="lobby-lead" htmlFor="join-code">Enter your friend's code</label>
            <div className="code-in">
              <input
                id="join-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={CODE_LENGTH} autoFocus
                value={code} disabled={phase.busy} aria-describedby="join-help"
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
              />
              <div className="code-boxes" aria-hidden="true">
                {Array.from({ length: CODE_LENGTH }, (_, i) => (
                  <span key={i} className={i === code.length && !phase.busy ? 'cur' : code[i] ? 'fill' : ''}>{code[i] ?? ''}</span>
                ))}
              </div>
            </div>
            <p id="join-help" className="set-note">{CODE_LENGTH} digits, for example 48213.</p>
            <button type="submit" className="btn pri big full" disabled={code.length !== CODE_LENGTH || phase.busy}>
              {phase.busy ? <>Connecting<Dots /></> : 'Join game'}
            </button>
          </form>
        )}

        {phase.k === 'ready' && (
          <div className="lobby-body ready">
            <p className="lobby-lead">Connected!</p>
            <div className="ready-vs">
              <span className="ready-p"><Avatar id={phase.me.avatar} size={84} /><b>{phase.me.name}</b><em>You</em></span>
              <span className="vs" aria-hidden="true">VS</span>
              <span className="ready-p"><Avatar id={phase.them.avatar} size={84} /><b>{phase.them.name}</b><em>Opponent</em></span>
            </div>
            <div className="waiting"><span className="pulse on" />Starting the frame<Dots /></div>
          </div>
        )}

        {phase.k === 'error' && (
          <div className="lobby-body">
            <div className="err" role="alert">
              <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="M12 7v6M12 16.5v.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
              <p>{phase.msg}</p>
            </div>
            <div className="lobby-acts">
              <button className="btn" onClick={back}>Back</button>
              <button className="btn pri" onClick={() => { if (phase.retry === 'host') host(); else { if (phase.expired) setCode(''); setPhase({ k: 'join', busy: false }); } }}>
                {phase.expired ? 'Enter a new code' : 'Try again'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
