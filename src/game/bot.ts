import { BAULK, DR, H, PHYS, POCKETS, R } from './constants';
import { castAim, step } from './physics';
import { resolveShot } from './rules';
import { placeInD } from './table';
import type { Ball, BallKind, Match, Player, Shot } from './types';

export type BotLevel = 0 | 1 | 2;

export interface BotSpec {
  name: string;
  blurb: string;
  /** Aim error (radians, standard deviation). */
  aimErr: number;
  /** Power error (fraction). */
  powErr: number;
  /** How many candidate shots it simulates. */
  looks: number;
  /** Plays position with spin. */
  spin: boolean;
}

export const BOTS: BotSpec[] = [
  { name: 'Rookie Bot', blurb: 'Misses plenty. Good for learning.', aimErr: 0.016, powErr: 0.12, looks: 8, spin: false },
  { name: 'Hustler Bot', blurb: 'Pots the easy ones, plays safe.', aimErr: 0.006, powErr: 0.06, looks: 18, spin: false },
  { name: 'Shark Bot', blurb: 'Rarely misses. Bring your A game.', aimErr: 0.0018, powErr: 0.025, looks: 34, spin: true },
];

/** Bot avatars live past the human ones: 100 + level. */
export const BOT_AVATAR = 100;
export const isBotAvatar = (id: number) => id >= BOT_AVATAR;

export interface BotPlan {
  /** Where to put the cue ball first (ball in hand). */
  place?: [number, number];
  a: number;
  power: number;
  spin: { x: number; y: number };
}

interface Candidate { a: number; power: number; spin: { x: number; y: number }; prior: number }

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const speedFor = (power: number) => PHYS.minSpeed + power ** 1.15 * (PHYS.maxSpeed - PHYS.minSpeed);

function legal(m: Match, b: Ball) {
  if (b.c === 'cue' || b.off) return false;
  if (m.on === 'red') return b.c === 'red';
  if (m.on === 'colour') return b.c !== 'red';
  return b.c === m.on;
}

/** Shots worth trying from the current cue ball position: pots into every pocket, plus safeties. */
function candidates(m: Match, spec: BotSpec): Candidate[] {
  const balls = m.balls, c = balls[0], out: Candidate[] = [];
  const targets = balls.filter((b) => legal(m, b));
  for (const b of targets) {
    for (const [px, py] of POCKETS) {
      const tx = px - b.x, ty = py - b.y, tl = Math.hypot(tx, ty);
      const gx = b.x - (tx / tl) * 2 * R, gy = b.y - (ty / tl) * 2 * R;
      const a = Math.atan2(gy - c.y, gx - c.x), d = Math.hypot(gx - c.x, gy - c.y);
      const cut = angDiff(a, Math.atan2(ty, tx));
      if (cut > 1.3 || d < R) continue;
      if (castAim(balls, a).hit !== b) continue;
      // The object ball's path to the pocket must be clear too.
      const blocked = balls.some((o) => o !== b && o !== c && !o.off && segDist(o.x, o.y, b.x, b.y, px, py) < 2 * R - 2);
      if (blocked) continue;
      const travel = d + tl / Math.max(0.25, Math.cos(cut));
      const base = Math.min(0.9, Math.max(0.22, 0.12 + travel / 4200));
      const prior = Math.cos(cut) * 2 - travel / 3000 + (b.c === 'black' ? 0.4 : b.c === 'pink' ? 0.3 : 0);
      out.push({ a, power: base, spin: { x: 0, y: 0 }, prior });
      out.push({ a, power: Math.min(1, base + 0.18), spin: { x: 0, y: 0 }, prior: prior - 0.2 });
      if (spec.spin) {
        out.push({ a, power: base + 0.08, spin: { x: 0, y: 0.5 }, prior: prior - 0.1 });
        out.push({ a, power: base, spin: { x: 0, y: -0.5 }, prior: prior - 0.1 });
      }
    }
  }
  out.sort((p, q) => q.prior - p.prior);
  const pots = out.slice(0, spec.looks);
  // Safeties: roll up to each ball on, and thin it on both sides.
  const safes: Candidate[] = [];
  for (const b of targets) {
    const a = Math.atan2(b.y - c.y, b.x - c.x), d = Math.hypot(b.x - c.x, b.y - c.y);
    const thin = Math.asin(Math.min(1, (1.6 * R) / Math.max(d, 2 * R)));
    for (const off of [0, thin, -thin]) {
      if (castAim(balls, a + off).hit !== b) continue;
      safes.push({ a: a + off, power: Math.min(0.6, 0.18 + d / 7000), spin: { x: 0, y: 0 }, prior: -1 });
      safes.push({ a: a + off, power: Math.min(0.8, 0.3 + d / 6000), spin: { x: 0, y: 0 }, prior: -1.2 });
    }
  }
  safes.sort(() => Math.random() - 0.5);
  return [...pots, ...safes.slice(0, Math.max(6, Math.round(spec.looks / 2)))];
}

function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** Play a candidate on a copy of the table and score the result for player `me`. */
function evaluate(m: Match, cand: Candidate, me: Player): number {
  const sm = clone(m), balls = sm.balls, c = balls[0], v = speedFor(cand.power);
  c.vx = Math.cos(cand.a) * v;
  c.vy = Math.sin(cand.a) * v;
  c.spin = -cand.spin.y;
  c.side = cand.spin.x;
  const shot: Shot = { on: sm.on, pots: [], first: null };
  const ev = {
    clack() {}, cushion() {},
    contact: (b: Ball) => { if (!shot.first) shot.first = b.c as BallKind; },
    pot: (b: Ball) => { shot.pots.push(b.c); },
  };
  for (let i = 0; i < 1400 && step(balls, 1 / 60, ev); i++) { /* run until the balls stop */ }
  const before = [...sm.scores];
  const out = resolveShot(sm, shot);
  const opp: Player = me === 0 ? 1 : 0;
  if (out.kind === 'frameOver') return out.winner === me ? 10000 : -10000;
  const gain = sm.scores[me] - before[me], given = sm.scores[opp] - before[opp];
  if (given > 0) return -40 - given * 6;
  if (sm.turn === me) {
    // Kept the table: reward the points, then how easy the next ball looks.
    return 100 + gain * 12 + nextEase(sm);
  }
  // Turn passed without a foul: a safety. Better when the opponent has nothing easy.
  return -nextEase(sm) * 0.6;
}

/** Rough "how good is the next shot" for whoever is at the table: 0..20. */
function nextEase(m: Match) {
  const c = m.balls[0];
  if (c.off) return 0;
  let best = 0;
  for (const b of m.balls) {
    if (!legal(m, b)) continue;
    for (const [px, py] of POCKETS) {
      const tx = px - b.x, ty = py - b.y, tl = Math.hypot(tx, ty);
      const gx = b.x - (tx / tl) * 2 * R, gy = b.y - (ty / tl) * 2 * R;
      const a = Math.atan2(gy - c.y, gx - c.x), cut = angDiff(a, Math.atan2(ty, tx));
      if (cut > 1.1 || castAim(m.balls, a).hit !== b) continue;
      const d = Math.hypot(gx - c.x, gy - c.y) + tl;
      best = Math.max(best, Math.cos(cut) * 20 - d / 300);
    }
  }
  return Math.max(0, best);
}

/** Choose a shot for player `me`. Runs a few dozen fast simulations, so call it once per turn. */
export function planShot(m: Match, me: Player, level: BotLevel): BotPlan {
  const spec = BOTS[level];
  const spots: ([number, number] | undefined)[] = [undefined];
  if (m.inHand) {
    spots.length = 0;
    for (const [dx, dy] of [[0, 0], [0, -0.55], [0, 0.55], [-0.45, -0.3], [-0.45, 0.3], [0, -0.9], [0, 0.9]]) {
      const p = placeInD(m.balls, BAULK + dx * DR, H / 2 + dy * DR);
      if (p) spots.push(p);
    }
    if (!spots.length) spots.push([BAULK - 40, H / 2]);
  }

  let best: { plan: BotPlan; score: number } | null = null;
  const perSpot = m.inHand ? Math.max(4, Math.round(spec.looks / 3)) : Infinity;
  for (const place of spots) {
    const sm = place ? clone(m) : m;
    if (place) { sm.balls[0].x = place[0]; sm.balls[0].y = place[1]; sm.balls[0].off = false; sm.inHand = false; }
    const list = candidates(sm, spec);
    const pots = list.filter((c) => c.prior > -1).slice(0, perSpot), safes = list.filter((c) => c.prior <= -1);
    for (const cand of [...pots, ...safes.slice(0, m.inHand ? 3 : safes.length)]) {
      // Weaker bots judge their own shots less accurately.
      const score = evaluate(sm, cand, me) + gauss() * (level === 0 ? 40 : level === 1 ? 12 : 2);
      if (!best || score > best.score) best = { plan: { place, a: cand.a, power: cand.power, spin: cand.spin }, score };
    }
  }

  if (!best) {
    // Nothing found: hit the nearest ball on firmly.
    const c = m.balls[0];
    const target = m.balls.filter((b) => legal(m, b)).sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))[0];
    const a = target ? Math.atan2(target.y - c.y, target.x - c.x) : Math.random() * Math.PI * 2;
    best = { plan: { place: m.inHand ? spots[0] : undefined, a, power: 0.55, spin: { x: 0, y: 0 } }, score: 0 };
  }
  const p = best.plan;
  return {
    ...p,
    a: p.a + gauss() * spec.aimErr,
    power: Math.max(0.08, Math.min(1, p.power * (1 + gauss() * spec.powErr))),
  };
}
