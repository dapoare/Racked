import { useSettings } from '../game/settings';
import Avatar from './Avatar';

export type NavTab = 'home' | 'online' | 'profile';

const TABS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'online', label: 'Create / Join' },
  { id: 'profile', label: 'Profile' },
];

function Icon({ id }: { id: NavTab }) {
  if (id === 'home') {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M3.5 11 12 4l8.5 7" />
        <path d="M6 9.5V20h4.5v-5h3v5H18V9.5" />
      </svg>
    );
  }
  // two balls joined by a link: create or join a game with a code
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="5.5" cy="15.5" r="3" />
      <circle cx="18.5" cy="15.5" r="3" fill="currentColor" />
      <path d="M7.5 12.5C9.5 6 14.5 6 16.5 12.5" strokeDasharray="2.5 3" />
    </svg>
  );
}

/** Bottom tab bar for phones and small tablets (hidden on wider screens by CSS). */
export default function MobileNav({ active, onGo }: { active: NavTab; onGo: (t: NavTab) => void }) {
  const s = useSettings();
  const idx = TABS.findIndex((t) => t.id === active);
  return (
    <nav className="mnav" aria-label="Main" style={{ ['--idx' as string]: idx }}>
      <span className="mnav-glow" aria-hidden="true" />
      {TABS.map((t) => (
        <button
          key={t.id} className={`mnav-tab${t.id === active ? ' on' : ''}`} onClick={() => onGo(t.id)}
          aria-current={t.id === active ? 'page' : undefined}
        >
          <span className="mnav-ic">{t.id === 'profile' ? <Avatar id={s.avatar} size={26} /> : <Icon id={t.id} />}</span>
          <span className="mnav-lb">{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
