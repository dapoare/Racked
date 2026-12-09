import { useEffect, useState } from 'react';
import { ANDROID, IOS, TOUCH_DEVICE, promptInstall, useInstall } from '../pwa';

const KEY = 'racked.installNudge';
const SNOOZE = 3 * 24 * 60 * 60_000; // "Not now" hides it for three days

function snoozed() {
  try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < SNOOZE; } catch { return false; }
}

const ShareIcon = () => (
  <svg className="ip-glyph" width="16" height="16" viewBox="0 0 24 24" aria-label="Share">
    <path d="M12 3v12M7 8l5-5 5 5M5 12v8h14v-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const MenuIcon = () => (
  <svg className="ip-glyph" width="16" height="16" viewBox="0 0 24 24" aria-label="menu">
    <circle cx="12" cy="5" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="19" r="2" fill="currentColor" />
  </svg>
);

/** A card on the home screen that asks phone players to add RACKED to their home screen. */
export default function InstallPrompt() {
  const { installed, canPrompt } = useInstall();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);

  // Wait a moment so it doesn't land on top of the home screen's entrance.
  useEffect(() => {
    if (installed || snoozed() || !(TOUCH_DEVICE || canPrompt)) return;
    const t = window.setTimeout(() => setOpen(true), 2200);
    return () => window.clearTimeout(t);
  }, [installed, canPrompt]);

  if (!open || installed) return null;

  const close = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* private mode */ } setOpen(false); };
  const add = async () => {
    if (canPrompt) { if (await promptInstall()) setOpen(false); }
    else setHelp(true);
  };

  return (
    <aside className="install-nudge" role="dialog" aria-label="Add RACKED to your home screen">
      <img className="ip-icon" src="/icon-192.png" alt="" width="48" height="48" />
      <div className="ip-txt">
        <b>Add RACKED to your home screen</b>
        {!help ? (
          <span>Full screen, opens in one tap, and the bot and practice work offline.</span>
        ) : IOS ? (
          <span>Tap <ShareIcon /> <b>Share</b> in the browser bar, then <b>Add to Home Screen</b>.</span>
        ) : ANDROID ? (
          <span>Open the browser menu <MenuIcon />, then tap <b>Install app</b> or <b>Add to Home screen</b>.</span>
        ) : (
          <span>Use your browser's menu and choose <b>Install</b> or <b>Add to Home Screen</b>.</span>
        )}
      </div>
      <div className="ip-acts">
        {!help && <button className="btn pri slim" onClick={add}>{canPrompt ? 'Install' : 'Show me how'}</button>}
        <button className="btn ghost slim" onClick={close}>{help ? 'Got it' : 'Not now'}</button>
      </div>
    </aside>
  );
}
