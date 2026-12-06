export interface TableTheme {
  id: string;
  name: string;
  cloth: string;
  cushion: string;
  /** Rail gradient, top to bottom. */
  rail: [string, string, string];
  /** Thin inlay line around the rail. */
  trim: string;
  /** Pocket leathers. */
  leather: string;
  /** Diamond sights on the rail. */
  sights: string;
  /** Baulk line, D and spots. */
  lines: string;
}

export const THEMES: TableTheme[] = [
  { id: 'classic', name: 'Classic', cloth: '#16784a', cushion: '#0e5a37', rail: ['#5e3621', '#47271a', '#301a10'], trim: 'rgba(255,220,180,.14)', leather: '#1a120d', sights: 'rgba(244,236,214,.55)', lines: 'rgba(255,255,255,.32)' },
  { id: 'tournament', name: 'Tournament', cloth: '#1f5fae', cushion: '#174a88', rail: ['#2c2c31', '#1b1b1e', '#0e0e10'], trim: 'rgba(255,255,255,.14)', leather: '#090909', sights: 'rgba(255,255,255,.6)', lines: 'rgba(255,255,255,.34)' },
  { id: 'crimson', name: 'Crimson', cloth: '#a01d2f', cushion: '#7c1322', rail: ['#6e4c2c', '#543921', '#3a2614'], trim: 'rgba(240,200,120,.4)', leather: '#1f130b', sights: '#e8c46a', lines: 'rgba(255,255,255,.3)' },
  { id: 'neon', name: 'Neon Night', cloth: '#1b2232', cushion: '#121827', rail: ['#141925', '#0c0f17', '#06080c'], trim: 'rgba(0,229,255,.75)', leather: '#05070a', sights: '#00e5ff', lines: 'rgba(0,229,255,.45)' },
  { id: 'royal', name: 'Royal', cloth: '#4d2b80', cushion: '#3a1f63', rail: ['#2c1943', '#1f1231', '#140b21'], trim: 'rgba(232,192,92,.7)', leather: '#100818', sights: '#e8c05c', lines: 'rgba(255,255,255,.3)' },
  { id: 'arctic', name: 'Arctic', cloth: '#2b8db4', cushion: '#1f6f90', rail: ['#eef3f6', '#d2dbe1', '#a9b6c0'], trim: 'rgba(43,141,180,.55)', leather: '#4c5c68', sights: '#2b8db4', lines: 'rgba(255,255,255,.4)' },
  { id: 'carbon', name: 'Carbon', cloth: '#3a4046', cushion: '#2a2f34', rail: ['#2c2c2c', '#1b1b1b', '#0f0f0f'], trim: 'rgba(255,122,26,.75)', leather: '#0b0b0b', sights: '#ff7a1a', lines: 'rgba(255,255,255,.28)' },
  { id: 'sunset', name: 'Sunset', cloth: '#d4612a', cushion: '#ac4b1e', rail: ['#3c2a4f', '#2b1e3b', '#1b1228'], trim: 'rgba(255,140,190,.6)', leather: '#140d1d', sights: '#ff8cbe', lines: 'rgba(255,255,255,.38)' },
];

export const themeById = (id: string | undefined) => THEMES.find((t) => t.id === id) ?? THEMES[0];
