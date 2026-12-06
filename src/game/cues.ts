/** A cue skin: colour stops from tip (0) to butt (1), plus the pitch of its strike sound. */
export interface CueSkin {
  id: string;
  name: string;
  stops: [number, string][];
  /** Glow drawn around the shaft (neon cues). */
  glow?: string;
  /** Base frequency of the strike "tock". Heavier cues sound lower. */
  tone: number;
}

const tip = (c = '#3f86c4'): [number, string][] => [[0, c], [0.007, c], [0.007, '#f3ecdc'], [0.022, '#f3ecdc']];

export const CUES: CueSkin[] = [
  {
    id: 'classic', name: 'Classic Ash', tone: 520,
    stops: [...tip(), [0.022, '#e7cd9b'], [0.6, '#c9995c'], [0.6, '#c8a24a'], [0.612, '#c8a24a'], [0.612, '#3a2216'], [0.95, '#1d120c'], [0.95, '#0d0d0d'], [1, '#0d0d0d']],
  },
  {
    id: 'ebony', name: 'Ebony Pro', tone: 470,
    stops: [...tip(), [0.022, '#d9b77e'], [0.5, '#b07c45'], [0.5, '#e8e0cc'], [0.51, '#e8e0cc'], [0.51, '#141010'], [0.7, '#2b1d16'], [0.72, '#e8e0cc'], [0.73, '#141010'], [1, '#050505']],
  },
  {
    id: 'gold', name: 'Gold Royale', tone: 560,
    stops: [...tip('#2b5fa8'), [0.022, '#f3e2b0'], [0.58, '#d9b25e'], [0.58, '#fff1b8'], [0.6, '#b8862b'], [0.6, '#2c1a3f'], [0.94, '#1a0f27'], [0.94, '#e8c05c'], [1, '#b8862b']],
  },
  {
    id: 'neon', name: 'Neon Strike', tone: 620, glow: 'rgba(0,229,255,.55)',
    stops: [...tip('#ff4fd8'), [0.022, '#bff8ff'], [0.55, '#00e5ff'], [0.55, '#ff4fd8'], [0.57, '#ff4fd8'], [0.57, '#111827'], [1, '#05070d']],
  },
  {
    id: 'carbon', name: 'Carbon Red', tone: 500,
    stops: [...tip('#d0142f'), [0.022, '#9aa3ab'], [0.55, '#4a5158'], [0.55, '#d0142f'], [0.57, '#d0142f'], [0.57, '#1b1b1b'], [0.8, '#2a2a2a'], [0.8, '#d0142f'], [0.81, '#d0142f'], [0.81, '#121212'], [1, '#0a0a0a']],
  },
  {
    id: 'candy', name: 'Candy Pop', tone: 680,
    stops: [...tip('#ffcc33'), [0.022, '#fff3f8'], [0.18, '#ff8cbe'], [0.18, '#fff3f8'], [0.32, '#8fd36b'], [0.32, '#fff3f8'], [0.46, '#4ea3e6'], [0.46, '#fff3f8'], [0.6, '#ffcc33'], [0.6, '#ff6b4a'], [1, '#c2413a']],
  },
];

export const cueById = (id: string | undefined) => CUES.find((c) => c.id === id) ?? CUES[0];

/** CSS gradient of a cue, tip on the right, for previews in menus. */
export const cueCss = (c: CueSkin) => `linear-gradient(270deg, ${c.stops.map(([o, col]) => `${col} ${(o * 100).toFixed(1)}%`).join(', ')})`;
