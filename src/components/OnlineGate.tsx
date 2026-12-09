import type { AccountMode } from './Account';

/** Online play needs an account: shown in place of the lobby to players who aren't signed in. */
export default function OnlineGate({ invite, onAccount, onBack }: { invite?: string; onAccount: (m: AccountMode) => void; onBack: () => void }) {
  return (
    <section className="setup lobby gate">
      <div className="sheet">
        <div className="setup-head">
          <button type="button" className="ib" onClick={onBack} aria-label="Back">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <h2>Play online</h2>
        </div>
        <div className="gate-ic" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <p className="lobby-lead">Sign in to play online</p>
        <p className="set-note gate-note">
          {invite ? <>You've been invited to game <b>{invite}</b>. </> : null}
          Online games are for players with a free account, so every match counts towards your rating and the leaderboard.
        </p>
        <div className="acct-btns">
          <button type="button" className="btn pri" onClick={() => onAccount('signup')}>Create account</button>
          <button type="button" className="btn" onClick={() => onAccount('login')}>Log in</button>
        </div>
        <p className="set-note gate-foot">Just want to play? <b>Play vs Bot</b> and <b>Practice</b> don't need an account.</p>
      </div>
    </section>
  );
}
