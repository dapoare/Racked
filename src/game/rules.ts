import { ORDER, VAL } from './constants';
import { respot, returnCueBall } from './table';
import type { BallKind, BallOn, Match, Player, Shot, SpotColour } from './types';

export type Outcome =
  | { kind: 'continue'; message?: string }
  | { kind: 'frameOver'; winner: Player };

const objectBalls = (m: Match) => m.balls.filter((b) => !b.off && b.c !== 'cue');
export const redsLeft = (m: Match) => objectBalls(m).filter((b) => b.c === 'red').length;

/** Points still available to the player at the table. */
export function remaining(m: Match): number {
  const reds = redsLeft(m);
  if (reds) return reds * 8 + 27 + (m.on === 'colour' ? 7 : 0);
  if (m.on === 'colour') return 34;
  return objectBalls(m).reduce((s, b) => s + VAL[b.c as SpotColour], 0);
}

export const ballOnLabel = (on: BallOn) => (on === 'colour' ? 'Any colour' : on[0].toUpperCase() + on.slice(1));

/** The balls the striker may hit first, so the table can light them up. */
export const targetKinds = (on: BallOn): BallKind[] => (on === 'red' ? ['red'] : on === 'colour' ? ORDER : [on]);

/** What to do right now, in plain words. */
export function goalText(on: BallOn): string {
  if (on === 'red') return 'Pot a red: 1 point';
  if (on === 'colour') return 'Now pot any colour: 2 to 7 points';
  return `Colours in order: pot the ${on}, ${VAL[on]} point${VAL[on] === 1 ? '' : 's'}`;
}

const penaltyValue = (c: BallKind) => (c === 'cue' ? 4 : VAL[c]);
const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** Ball on for the next player after a turn ends. */
function nextOn(m: Match, on: BallOn): BallOn {
  if (redsLeft(m)) return 'red';
  return on === 'red' || on === 'colour' ? 'yellow' : on;
}

function endTurn(m: Match): string {
  const b = m.brk;
  m.brk = 0;
  m.turn = other(m.turn);
  return b >= 10 ? `Break of ${b}. ` : '';
}

function addToBreak(m: Match, pts: number) {
  m.scores[m.turn] += pts;
  m.brk += pts;
  m.highBreak[m.turn] = Math.max(m.highBreak[m.turn], m.brk);
}

/** Final black has gone (legally or by foul). A tie re-spots the black; otherwise the frame is over. */
function finishFrame(m: Match): Outcome {
  const [a, b] = m.scores;
  if (a !== b) return { kind: 'frameOver', winner: a > b ? 0 : 1 };
  if (!objectBalls(m).some((x) => x.c === 'black')) respot(m.balls, 'black');
  m.on = 'black';
  m.brk = 0;
  m.turn = Math.random() < 0.5 ? 0 : 1;
  m.inHand = true;
  returnCueBall(m.balls);
  return { kind: 'continue', message: `Scores level. Black re-spotted, ${m.names[m.turn]} plays from the D` };
}

/**
 * Apply the result of a finished shot to the match.
 * Simplified from the official rules: no free ball, no "foul and a miss", and the
 * nominated colour is whichever colour the cue ball hits first.
 */
export function resolveShot(m: Match, shot: Shot): Outcome {
  const { on, pots, first } = shot;
  const striker = m.names[m.turn];
  let foul = false, penalty = 4, why = '';
  let nominated: SpotColour | null = null;

  if (!first) {
    foul = true; why = 'missed every ball';
    if (on !== 'red' && on !== 'colour') penalty = Math.max(penalty, VAL[on]);
  } else if (on === 'red') {
    if (first !== 'red') { foul = true; why = `hit the ${first}, but a red was needed`; penalty = Math.max(penalty, penaltyValue(first)); }
  } else if (on === 'colour') {
    if (first === 'red' || first === 'cue') { foul = true; why = 'hit a red, but a colour was needed'; } else nominated = first;
  } else if (first !== on) {
    foul = true; why = `hit the ${first}, but the ${on} was needed`; penalty = Math.max(penalty, VAL[on], penaltyValue(first));
  }

  for (const c of pots) {
    const legal = c !== 'cue' && ((on === 'red' && c === 'red') || (on === 'colour' && c === nominated) || c === on);
    if (!legal) {
      foul = true;
      penalty = Math.max(penalty, penaltyValue(c));
      if (!why) why = c === 'cue' ? 'potted the white' : `potted the ${c} by mistake`;
    }
  }
  const inOff = pots.includes('cue');
  if (inOff && !why.includes('white')) why += ', and the white went in';

  const colourPots = pots.filter((c): c is SpotColour => c !== 'red' && c !== 'cue');

  if (foul) {
    colourPots.sort((a, b) => VAL[b] - VAL[a]).forEach((c) => respot(m.balls, c));
    const opp = other(m.turn);
    m.scores[opp] += penalty;
    if (on === 'black') { m.brk = 0; return finishFrame(m); }
    endTurn(m);
    m.on = nextOn(m, on);
    if (inOff) { m.inHand = true; returnCueBall(m.balls); }
    return { kind: 'continue', message: `Foul! ${striker} ${why}. +${penalty} to ${m.names[opp]}${inOff ? ', who places the white' : ''}` };
  }

  const pts = pots.reduce((s, c) => s + (c === 'cue' ? 0 : VAL[c]), 0);
  if (!pts) {
    const msg = endTurn(m);
    m.on = nextOn(m, on);
    return { kind: 'continue', message: `${msg}Nothing potted. ${m.names[m.turn]} to play` };
  }

  addToBreak(m, pts);
  if (on === 'red') m.on = 'colour';
  else if (on === 'colour') {
    if (nominated) respot(m.balls, nominated);
    m.on = redsLeft(m) ? 'red' : 'yellow';
  } else if (on === 'black') return finishFrame(m);
  else m.on = ORDER[ORDER.indexOf(on) + 1];
  return { kind: 'continue' };
}
