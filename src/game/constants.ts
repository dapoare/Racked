import type { BallKind, Colour, SpotColour } from './types';

/* All table units are millimetres, matching a full-size 12 ft snooker table. */
export const W = 3569; // playing length
export const H = 1778; // playing width
export const R = 26.25; // ball radius
export const BAULK = 737; // baulk line distance from the bottom cushion
export const DR = 292; // radius of the D
export const RAIL = 150; // wooden rail width (drawing only)
export const CUSH = 50; // cushion depth (drawing only)
export const CM = 72; // corner pocket mouth: cushion ends this far from the corner
export const MM = 60; // middle pocket mouth: half-width either side of centre

export const COL: Record<BallKind, string> = {
  red: '#c8102e',
  yellow: '#f4c21b',
  green: '#12844c',
  brown: '#7d4a25',
  blue: '#2463cc',
  pink: '#f28bab',
  black: '#151515',
  cue: '#f6f1e3',
};

export const VAL: Record<Colour, number> = { red: 1, yellow: 2, green: 3, brown: 4, blue: 5, pink: 6, black: 7 };
export const ORDER: SpotColour[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];

export const PINK_X = (W / 2 + W) / 2;
export const SPOT: Record<SpotColour, [number, number]> = {
  yellow: [BAULK, H / 2 + DR],
  green: [BAULK, H / 2 - DR],
  brown: [BAULK, H / 2],
  blue: [W / 2, H / 2],
  pink: [PINK_X, H / 2],
  black: [W - 324, H / 2],
};

/** Pocket holes as drawn: [x, y, radius]. */
export const POCKETS: [number, number, number][] = [
  [-14, -14, 60], [W / 2, -32, 56], [W + 14, -14, 60],
  [-14, H + 14, 60], [W / 2, H + 32, 56], [W + 14, H + 14, 60],
];

/** Capture zones: a ball whose centre enters one drops. */
export const CAPTURE: [number, number, number][] = [
  [-6, -6, 50], [W / 2, -26, 50], [W + 6, -6, 50],
  [-6, H + 6, 50], [W / 2, H + 26, 50], [W + 6, H + 6, 50],
];

/** Cushion ends at each pocket mouth; balls rattle off these points. */
export const JAWS: [number, number][] = [
  [CM, 0], [0, CM], [W - CM, 0], [W, CM], [0, H - CM], [CM, H], [W - CM, H], [W, H - CM],
  [W / 2 - MM, 0], [W / 2 + MM, 0], [W / 2 - MM, H], [W / 2 + MM, H],
];

/** Physics tuning. Speeds in mm/s, decelerations in mm/s². */
export const PHYS = {
  rollFriction: 300, // constant deceleration on the cloth
  dragFriction: 0.5, // extra deceleration proportional to speed (per second)
  ballRestitution: 0.96,
  cushionRestitution: 0.78,
  cushionGrip: 0.96, // fraction of speed along the cushion kept on impact
  minSpeed: 180,
  maxSpeed: 5200,
  naturalRoll: 0.28, // follow the cue ball settles into as it rolls
  spinTransfer: 0.55, // how strongly follow/screw acts after first contact
  sideTransfer: 0.35, // how strongly side spin bends the cushion rebound
};

/** How far the cue is drawn back at full power, in mm. */
export const CUE_PULL = 190;
