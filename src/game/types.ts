export type Colour = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
export type SpotColour = Exclude<Colour, 'red'>;
export type BallKind = Colour | 'cue';
export type Player = 0 | 1;

/** What the striker must hit first: a red, any colour (after a red), or a specific colour in the end sequence. */
export type BallOn = 'red' | 'colour' | SpotColour;

export interface Ball {
  c: BallKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Cue ball only: off the table (potted, waiting to be placed). */
  off?: boolean;
  /** Marked during a physics step, removed at the end of it. */
  potted?: boolean;
  /** Cue ball only: follow (+) or screw (−), roughly −0.7..0.7. */
  spin?: number;
  /** Cue ball only: side spin, applied off cushions. */
  side?: number;
}

export interface Match {
  names: [string, string];
  avatars: [number, number];
  cues: [string, string];
  theme: string;
  bestOf: number;
  frames: [number, number];
  highBreak: [number, number];
  breaker: Player;
  turn: Player;
  scores: [number, number];
  brk: number;
  on: BallOn;
  balls: Ball[];
  inHand: boolean;
}

export interface Shot {
  on: BallOn;
  pots: BallKind[];
  first: BallKind | null;
}

export interface Sink {
  c: BallKind;
  x: number;
  y: number;
  tx: number;
  ty: number;
  t0: number;
}

/** Coloured ring that bursts out of a pocket when a ball drops. */
export interface Flash {
  x: number;
  y: number;
  c: BallKind;
  t0: number;
}

export interface MatchConfig {
  names: [string, string];
  avatars: [number, number];
  /** Cue skin id per player. */
  cues: [string, string];
  theme: string;
  bestOf: number;
  breaker: Player;
}

export interface FrameResult {
  winner: Player;
  how: 'concede' | 'black';
  matchWon: boolean;
  names: [string, string];
  avatars: [number, number];
  scores: [number, number];
  frames: [number, number];
  highBreak: [number, number];
  bestOf: number;
}
