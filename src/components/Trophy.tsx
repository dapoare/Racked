import { useId } from 'react';

const CONFETTI = ['#ffd23f', '#ff3655', '#38d6ff', '#3ee08f', '#ff8cb0', '#ffffff'];

/** Gold cup with ribbons and a banner, a light burst behind it and falling confetti. */
export default function Trophy({ label, silver = false }: { label: string; silver?: boolean }) {
  const id = useId().replace(/:/g, '');
  const metal = silver ? ['#ffffff', '#dfe4ee', '#a7afbf', '#6b7385'] : ['#fff6c2', '#ffd23f', '#e09a14', '#9a5f00'];
  return (
    <div className={`trophy${silver ? ' silver' : ''}`} aria-hidden="true">
      <span className="trophy-rays" />
      <div className="trophy-confetti">
        {Array.from({ length: 18 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 6) * 0.18}s`, ['--dx' as string]: `${((i % 5) - 2) * 18}px`, ['--rot' as string]: `${(i * 67) % 360}deg` }} />
        ))}
      </div>
      <svg className="trophy-cup" viewBox="0 0 200 200">
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1">
            <stop offset="0" stopColor={metal[2]} />
            <stop offset=".3" stopColor={metal[0]} />
            <stop offset=".55" stopColor={metal[1]} />
            <stop offset="1" stopColor={metal[3]} />
          </linearGradient>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ff4a64" />
            <stop offset="1" stopColor="#b80d26" />
          </linearGradient>
          <clipPath id={`${id}c`}><path d="M60 40 H140 C140 95 122 118 100 121 C78 118 60 95 60 40Z" /></clipPath>
        </defs>

        {/* ribbon tails hanging behind the base */}
        <g className="trophy-tails">
          <path d="M84 150 L62 192 L72 186 L78 198 L98 156Z" fill={`url(#${id}r)`} />
          <path d="M116 150 L138 192 L128 186 L122 198 L102 156Z" fill={`url(#${id}r)`} />
          <path d="M84 150 L98 156 L94 164Z M116 150 L102 156 L106 164Z" fill="#7a0718" />
        </g>

        {/* handles */}
        <path d="M62 50 C34 50 34 92 70 98" fill="none" stroke={`url(#${id}g)`} strokeWidth="8" strokeLinecap="round" />
        <path d="M138 50 C166 50 166 92 130 98" fill="none" stroke={`url(#${id}g)`} strokeWidth="8" strokeLinecap="round" />

        {/* bowl, rim, star and a moving shine */}
        <path d="M60 40 H140 C140 95 122 118 100 121 C78 118 60 95 60 40Z" fill={`url(#${id}g)`} />
        <ellipse cx="100" cy="40" rx="40" ry="7" fill={metal[3]} />
        <ellipse cx="100" cy="39" rx="36" ry="4.5" fill={metal[2]} opacity=".9" />
        <path d="M100 58 L105 70 L118 70 L108 78 L112 91 L100 83 L88 91 L92 78 L82 70 L95 70Z" fill={metal[0]} stroke={metal[3]} strokeWidth="1.5" strokeLinejoin="round" />
        <g clipPath={`url(#${id}c)`}><rect className="trophy-shine" x="40" y="20" width="18" height="120" fill="#fff" opacity=".45" transform="rotate(20 100 80)" /></g>

        {/* stem and base */}
        <rect x="92" y="120" width="16" height="16" fill={`url(#${id}g)`} />
        <ellipse cx="100" cy="124" rx="13" ry="4" fill={metal[1]} />
        <path d="M78 136 H122 L128 150 H72Z" fill={`url(#${id}g)`} />
        <rect x="66" y="150" width="68" height="16" rx="3" fill="#2a1a10" />
        <rect x="84" y="155" width="32" height="6" rx="1.5" fill={metal[1]} />

        {/* banner across the bowl */}
        <g className="trophy-banner">
          <path d="M40 94 L28 100 L40 106 L36 116 L52 112Z" fill="#8c0a1d" />
          <path d="M160 94 L172 100 L160 106 L164 116 L148 112Z" fill="#8c0a1d" />
          <path d="M44 92 Q100 108 156 92 L156 110 Q100 126 44 110Z" fill={`url(#${id}r)`} stroke="#fff" strokeOpacity=".25" />
          <text x="100" y="113" textAnchor="middle">{label}</text>
        </g>
      </svg>
    </div>
  );
}
