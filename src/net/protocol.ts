import type { Ball, FrameResult, Match, MatchConfig, Player } from '../game/types';

export const PROTOCOL = 1;

export interface Profile {
  name: string;
  avatar: number;
  cue: string;
}

export interface NetToast {
  msg: string;
  tone?: 'foul' | 'good';
}

/** Messages the game engine sends and receives during a match. */
export type GameMsg =
  /** The shooter's live aim, so the other player sees the cue move. */
  | { t: 'aim'; a: number; gap: number; x: number; y: number; hand: boolean }
  /** Ball in hand confirmed at (x, y). */
  | { t: 'placed'; x: number; y: number }
  /** The shot itself. Both sides simulate it from the same start position. */
  | { t: 'shot'; a: number; power: number; spin: { x: number; y: number }; balls: Ball[] }
  /** Authoritative result after the balls stop, sent by the shooter. */
  | { t: 'state'; m: Match; toasts: NetToast[]; end?: { winner: Player; how: FrameResult['how'] } }
  | { t: 'concede'; by: Player }
  /** Move on from the frame-over screen. `after` is the frame number being left, so a double press is ignored. */
  | { t: 'next'; after: number };

export type NetMsg =
  | GameMsg
  | { t: 'hello'; v: number; p: Profile }
  | { t: 'start'; cfg: MatchConfig }
  | { t: 'ping' }
  | { t: 'bye' };
