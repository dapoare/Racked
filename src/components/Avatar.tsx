import { useId } from 'react';
import { AVATARS, type AvatarSpec } from '../game/avatars';

function shade(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v * (1 + t))));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

/** Hair drawn behind the head (afro, long hair) and in front of it (fringe, caps). */
function hairParts(a: AvatarSpec): { back?: JSX.Element; front?: JSX.Element } {
  const f = a.hairColor;
  switch (a.hair) {
    case 'short':
      return { front: <path d="M30 44 C28 25 39 18 50 18 C62 18 72 25 70 44 C67 34 60 29 50 29 C40 29 33 34 30 44Z" fill={f} /> };
    case 'side':
      return { front: <path d="M30 46 C27 24 40 17 52 17 C64 17 73 26 70 42 C64 30 52 26 40 34 C36 37 32 41 30 46Z" fill={f} /> };
    case 'spiky':
      return { front: <path d="M30 44 L28 26 L37 30 L38 15 L46 25 L52 12 L57 25 L65 16 L65 29 L73 26 L70 44 C66 34 60 30 50 30 C40 30 34 34 30 44Z" fill={f} /> };
    case 'mohawk':
      return { front: <path d="M44 32 L42 10 L50 14 L58 10 L56 32 C53 30 47 30 44 32Z" fill={f} /> };
    case 'long':
      return {
        back: <path d="M28 46 C26 22 38 15 50 15 C63 15 75 22 72 46 L75 74 L25 74 Z" fill={f} />,
        front: <path d="M31 44 C30 26 40 20 50 20 C61 20 71 26 69 44 C64 34 56 28 47 30 C40 32 34 37 31 44Z" fill={f} />,
      };
    case 'afro':
      return {
        back: <circle cx="50" cy="35" r="27" fill={f} />,
        front: <path d="M30 42 C31 28 40 24 50 24 C60 24 69 28 70 42 C64 34 58 32 50 32 C42 32 36 34 30 42Z" fill={f} />,
      };
    case 'bun':
      return {
        back: <circle cx="50" cy="16" r="9" fill={f} />,
        front: <path d="M30 44 C29 26 40 20 50 20 C60 20 71 26 70 44 C66 33 58 29 50 29 C42 29 34 33 30 44Z" fill={f} />,
      };
    case 'curly':
      return {
        front: (
          <g fill={f}>
            {[[34, 30], [41, 23], [50, 20], [59, 23], [66, 30], [30, 38], [70, 38]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="7.5" />)}
          </g>
        ),
      };
    case 'cap':
      return {
        front: (
          <g>
            <path d="M29 40 C29 23 39 17 50 17 C61 17 71 23 71 40 Z" fill={f} />
            <path d="M50 36 L84 39 C84 44 64 45 50 42 Z" fill={shade(f, -0.25)} />
            <circle cx="50" cy="18" r="2.5" fill={shade(f, -0.3)} />
          </g>
        ),
      };
    case 'beanie':
      return {
        front: (
          <g>
            <path d="M29 40 C29 22 39 15 50 15 C61 15 71 22 71 40 Z" fill={f} />
            <rect x="27" y="35" width="46" height="9" rx="4" fill={shade(f, -0.2)} />
            <circle cx="50" cy="13" r="5" fill={shade(f, 0.25)} />
          </g>
        ),
      };
    case 'bald':
      return { front: <ellipse cx="42" cy="30" rx="6" ry="3" fill="#fff" opacity=".25" /> };
  }
}

function accessory(a: AvatarSpec) {
  const c = a.accColor ?? '#111';
  switch (a.acc) {
    case 'shades':
      return (
        <g>
          <path d="M34 42 H66 V45 C66 51 61 53 57.5 53 C54 53 52 50 51 46 H49 C48 50 46 53 42.5 53 C39 53 34 51 34 45Z" fill="#0d0d0d" />
          <path d="M37 44 L42 44" stroke="#fff" strokeOpacity=".5" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    case 'glasses':
      return (
        <g fill="none" stroke={c} strokeWidth="2.2">
          <circle cx="42.5" cy="46" r="6" />
          <circle cx="57.5" cy="46" r="6" />
          <path d="M48.5 46 H51.5" />
        </g>
      );
    case 'headband':
      return <rect x="29" y="33" width="42" height="6" rx="3" fill={c} />;
    case 'visor':
      return <path d="M31 41 H69 V47 C69 50 66 51 63 51 H37 C34 51 31 50 31 47Z" fill={c} opacity=".85" />;
    case 'beard':
      return <path d="M32 48 C33 62 41 67 50 67 C59 67 67 62 68 48 C64 56 58 57 50 57 C42 57 36 56 32 48Z" fill={c} />;
    default:
      return null;
  }
}

/** The one background behind every player avatar: a soft slate, lighter at the top. */
const AVATAR_BG = ['#4a5370', '#262b3b'];

const BOT_COLOURS =[['#3de07a', '#14532d'], ['#39d5ff', '#0c4a6e'], ['#ff3655', '#5f0f1c']];

/** The computer opponent: a robot head whose colour shows its level. Eyes blink, antenna glows. */
function BotAvatar({ level, size, className }: { level: number; size: number; className: string }) {
  const [glow, deep] = BOT_COLOURS[Math.max(0, Math.min(2, level))];
  const clip = useId();
  return (
    <svg className={`avatar bot-av ${className}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Bot">
      <defs><clipPath id={clip}><circle cx="50" cy="50" r="50" /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" fill={deep} />
        <path d="M0 100 L100 0 L100 100Z" fill="#000" opacity=".18" />
        <path d="M14 104 C16 84 30 76 50 76 C70 76 84 84 86 104Z" fill="#2a2f3d" />
        <rect x="46" y="66" width="8" height="12" fill="#3a4052" />
        <line x1="50" y1="24" x2="50" y2="12" stroke="#8b93a7" strokeWidth="3" />
        <circle className="bot-antenna" cx="50" cy="11" r="5" fill={glow} />
        <rect x="24" y="24" width="52" height="44" rx="12" fill="#d9dde6" />
        <rect x="24" y="24" width="52" height="10" rx="5" fill="#fff" opacity=".5" />
        <rect x="18" y="38" width="7" height="16" rx="3" fill="#8b93a7" />
        <rect x="75" y="38" width="7" height="16" rx="3" fill="#8b93a7" />
        <rect x="31" y="35" width="38" height="20" rx="8" fill="#141824" />
        <g className="bot-eyes" fill={glow}>
          <rect x="37" y="41" width="8" height="8" rx="3" />
          <rect x="55" y="41" width="8" height="8" rx="3" />
        </g>
        <rect x="40" y="59" width="20" height="3.5" rx="1.75" fill="#8b93a7" />
      </g>
    </svg>
  );
}

export default function Avatar({ id, size = 48, className = '' }: { id: number; size?: number; className?: string }) {
  if (id >= 100) return <BotAvatar level={id - 100} size={size} className={className} />;
  return <HumanAvatar id={id} size={size} className={className} />;
}

function HumanAvatar({ id, size, className }: { id: number; size: number; className: string }) {
  const a = AVATARS[((id % AVATARS.length) + AVATARS.length) % AVATARS.length];
  const clip = useId(), bg = `${clip}-bg`;
  const hair = hairParts(a);
  const hasEyewear = a.acc === 'shades' || a.acc === 'visor';
  return (
    <svg className={`avatar ${className}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={a.name}>
      <defs>
        <clipPath id={clip}><circle cx="50" cy="50" r="50" /></clipPath>
        {/* Every player avatar shares one background, so they read as a set. */}
        <radialGradient id={bg} cx="50%" cy="30%" r="75%"><stop offset="0" stopColor={AVATAR_BG[0]} /><stop offset="1" stopColor={AVATAR_BG[1]} /></radialGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" fill={`url(#${bg})`} />
        {hair.back}
        <path d="M12 104 C14 80 31 71 50 71 C69 71 86 80 88 104 Z" fill={a.shirt} />
        <path d="M42 71 L50 80 L58 71" fill="none" stroke={shade(a.shirt, -0.3)} strokeWidth="2" />
        <rect x="44" y="58" width="12" height="15" rx="4" fill={shade(a.skin, -0.15)} />
        <circle cx="31" cy="47" r="4.5" fill={shade(a.skin, -0.08)} />
        <circle cx="69" cy="47" r="4.5" fill={shade(a.skin, -0.08)} />
        <ellipse cx="50" cy="45" rx="19" ry="21" fill={a.skin} />
        {!hasEyewear && (
          <g fill="#1b1b1b">
            <ellipse cx="42.5" cy="46" rx="2.4" ry="2.8" />
            <ellipse cx="57.5" cy="46" rx="2.4" ry="2.8" />
          </g>
        )}
        <circle cx="38" cy="52" r="2.6" fill="#ff7a7a" opacity=".35" />
        <circle cx="62" cy="52" r="2.6" fill="#ff7a7a" opacity=".35" />
        {hair.front}
        {accessory(a)}
        <path d="M44 55 Q50 60.5 56 55" fill="none" stroke={a.acc === 'beard' ? '#f4e9e1' : '#1b1b1b'} strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export const avatarName = (id: number) => id >= 100 ? 'Bot' : AVATARS[((id % AVATARS.length) + AVATARS.length) % AVATARS.length].name;
