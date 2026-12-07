import { BAULK, H, ORDER, R, SPOT, VAL, W } from './constants';
import { ball, rack, respot, returnCueBall } from './table';
import type { Ball, BallOn, Match, Shot, SpotColour } from './types';

/* Solo practice drills. One player stays at the table: a miss never hands the turn over. */

export type DrillId = 'lineup' | 'colours' | 'long' | 'free';

export interface DrillInfo {
  id: DrillId;
  name: string;
  blurb: string;
  /** Shown as a call-out when the drill starts. */
  goal: string;
}

export const DRILLS: DrillInfo[] = [
  { id: 'long', name: 'Long potting', blurb: 'One red, somewhere up the table. Ten shots from the D: how many go in?', goal: '10 shots: pot the red from the D' },
  { id: 'colours', name: 'Colours clearance', blurb: 'Just the six colours on their spots. Clear them in order, yellow to black.', goal: 'Clear the colours, yellow to black' },
  { id: 'lineup', name: 'The line-up', blurb: 'Fifteen reds in a line up the middle. Build the biggest break you can.', goal: 'Red, colour, red: build a break' },
  { id: 'free', name: 'Free table', blurb: 'A full rack with nobody waiting. Misses just reset your break.', goal: 'Full rack, no opponent' },
];
export const drillById = (id: DrillId) => DRILLS.find((d) => d.id === id) ?? DRILLS[0];

/** Long potting: shots per round. */
export const LONG_SHOTS = 10;

export interface DrillState {
  id: DrillId;
  shots: number;
  pots: number;
  misses: number;
  streak: number;
  bestStreak: number;
  bestBreak: number;
}

export const newDrillState = (id: DrillId): DrillState => ({ id, shots: 0, pots: 0, misses: 0, streak: 0, bestStreak: 0, bestBreak: 0 });

export interface DrillStat { label: string; value: string }

export function drillStats(d: DrillState, m: Match): DrillStat[] {
  if (d.id === 'long') {
    return [
      { label: 'Potted', value: `${d.pots}/${d.shots}` },
      { label: 'Streak', value: `${d.streak}` },
      { label: 'Best run', value: `${d.bestStreak}` },
    ];
  }
  return [
    { label: 'Points', value: `${m.scores[0]}` },
    { label: 'Best break', value: `${d.bestBreak}` },
    { label: 'Misses', value: `${d.misses}` },
  ];
}

/** What the "Left" pill shows: shots left in long potting, points left otherwise. */
export function drillLeft(d: DrillState): number | null {
  return d.id === 'long' ? LONG_SHOTS - d.shots : null;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A red somewhere in the top half of the table, clear of the cushions and the colour spots. */
function longRed(): Ball {
  for (let i = 0; i < 50; i++) {
    const x = rnd(W / 2 + 160, W - 220), y = rnd(170, H - 170);
    if (ORDER.every((c) => Math.hypot(SPOT[c][0] - x, SPOT[c][1] - y) > 4 * R)) return ball('red', x, y);
  }
  return ball('red', W * 0.7, H * 0.3);
}

/** Fifteen reds spread up the centre line, nudged off the brown, blue, pink and black spots. */
function lineupReds(): Ball[] {
  const from = BAULK + 140, to = W - 140, out: Ball[] = [];
  const centre = [SPOT.brown, SPOT.blue, SPOT.pink, SPOT.black].map(([x]) => x);
  for (let i = 0; i < 15; i++) {
    let x = from + (i * (to - from)) / 14;
    const hit = centre.find((cx) => Math.abs(cx - x) < 2 * R + 6);
    if (hit !== undefined) x = hit + (x >= hit ? 1 : -1) * (2 * R + 8);
    out.push(ball('red', x, H / 2));
  }
  return out;
}

/** Fresh table for a drill. The cue ball is always index 0 and starts in hand. */
export function setupDrill(id: DrillId): { balls: Ball[]; on: BallOn } {
  const cue = ball('cue', BAULK - 110, H / 2 + 150);
  const colours = ORDER.map((c) => ball(c, ...SPOT[c]));
  switch (id) {
    case 'long': return { balls: [cue, longRed()], on: 'red' };
    case 'colours': return { balls: [cue, ...colours], on: 'yellow' };
    case 'lineup': return { balls: [cue, ...lineupReds(), ...colours], on: 'red' };
    case 'free': return { balls: rack(), on: 'red' };
  }
}

export interface DrillOutcome {
  message?: string;
  tone?: 'foul' | 'good';
  done: boolean;
}

const redsLeft = (m: Match) => m.balls.some((b) => !b.off && b.c === 'red');

/** Apply a finished shot to a drill. The player never loses the table. */
export function resolveDrill(m: Match, shot: Shot, d: DrillState): DrillOutcome {
  d.shots++;
  return d.id === 'long' ? resolveLong(m, shot, d) : resolveBreak(m, shot, d);
}

function resolveLong(m: Match, shot: Shot, d: DrillState): DrillOutcome {
  const potted = shot.pots.includes('red') && !shot.pots.includes('cue') && shot.first === 'red';
  if (potted) { d.pots++; d.streak++; d.bestStreak = Math.max(d.bestStreak, d.streak); } else { d.streak = 0; d.misses++; }
  m.brk = d.streak;
  m.scores[0] = d.pots;
  const done = d.shots >= LONG_SHOTS;
  if (!done) {
    // New red, cue ball back in the D for the next attempt.
    m.balls = [m.balls[0], longRed()];
    m.on = 'red';
    m.inHand = true;
    returnCueBall(m.balls);
  }
  const why = shot.pots.includes('cue') ? 'In-off' : !shot.first ? 'Missed the red' : 'Missed';
  return potted
    ? { message: d.streak >= 3 ? `${d.streak} in a row!` : 'Potted!', tone: 'good', done }
    : { message: `${why}. ${LONG_SHOTS - d.shots} shots left`, done };
}

/** Break-building drills: the usual red, colour, red… sequence, without an opponent. */
function resolveBreak(m: Match, shot: Shot, d: DrillState): DrillOutcome {
  const { on, pots, first } = shot;
  let nominated: SpotColour | null = null, foul = !first, why = first ? '' : 'Missed everything';
  if (first && on === 'red' && first !== 'red') { foul = true; why = `Hit the ${first} first`; }
  else if (first && on === 'colour') { if (first === 'red' || first === 'cue') { foul = true; why = 'Hit a red, not a colour'; } else nominated = first; }
  else if (first && on !== 'red' && on !== 'colour' && first !== on) { foul = true; why = `Hit the ${first}, not the ${on}`; }
  for (const c of pots) {
    const legal = c !== 'cue' && ((on === 'red' && c === 'red') || (on === 'colour' && c === nominated) || c === on);
    if (!legal) { foul = true; if (!why) why = c === 'cue' ? 'In-off' : `Potted the ${c}`; }
  }
  const inOff = pots.includes('cue');
  const pts = foul ? 0 : pots.reduce((s, c) => s + (c === 'cue' ? 0 : VAL[c]), 0);

  if (!pts) {
    // A miss or foul: the break resets, colours come back, and you play on from where the cue ball lies.
    pots.filter((c): c is SpotColour => c !== 'red' && c !== 'cue').sort((a, b) => VAL[b] - VAL[a]).forEach((c) => respot(m.balls, c));
    if (inOff) { m.inHand = true; returnCueBall(m.balls); }
    const lost = m.brk;
    m.brk = 0;
    d.misses++;
    if (on === 'colour') m.on = redsLeft(m) ? 'red' : 'yellow';
    else if (on === 'red' && !redsLeft(m)) m.on = 'yellow';
    const reset = lost >= 2 ? ` Break of ${lost} ends.` : '';
    return { message: `${foul ? why : 'No pot'}.${reset}${inOff ? ' Ball in hand.' : ''}`, tone: foul ? 'foul' : undefined, done: false };
  }

  m.scores[0] += pts;
  m.brk += pts;
  d.bestBreak = Math.max(d.bestBreak, m.brk);
  m.highBreak[0] = Math.max(m.highBreak[0], m.brk);
  if (on === 'red') m.on = 'colour';
  else if (on === 'colour') {
    if (nominated) respot(m.balls, nominated);
    m.on = redsLeft(m) ? 'red' : 'yellow';
  } else if (on === 'black') return { message: `Table cleared! Break of ${m.brk}`, tone: 'good', done: true };
  else m.on = ORDER[ORDER.indexOf(on) + 1];
  const tens = Math.floor(m.brk / 10) > Math.floor((m.brk - pts) / 10);
  return m.brk >= 20 && tens ? { message: `Break of ${m.brk}`, tone: 'good', done: false } : { done: false };
}

/** The drill's verdict for the summary screen. */
export function drillHeadline(d: DrillState, m: Match): string {
  if (d.id === 'long') {
    const pct = Math.round((d.pots / LONG_SHOTS) * 100);
    return `${d.pots} of ${LONG_SHOTS} potted (${pct}%)${pct >= 70 ? '. Sharp!' : ''}`;
  }
  return `${m.scores[0]} points, best break ${d.bestBreak}, ${d.misses} miss${d.misses === 1 ? '' : 'es'}`;
}
