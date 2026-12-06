import { BAULK, DR, H, ORDER, PINK_X, R, SPOT, W } from './constants';
import type { Ball, BallKind, SpotColour } from './types';

export const ball = (c: BallKind, x: number, y: number): Ball => ({ c, x, y, vx: 0, vy: 0 });

/** Fresh frame: cue ball in the D, 15 reds behind the pink, colours on their spots. Cue ball is always index 0. */
export function rack(): Ball[] {
  const balls = [ball('cue', BAULK - 110, H / 2 + 150)];
  const apexX = PINK_X + 2 * R + 4;
  for (let row = 0; row < 5; row++) {
    for (let j = 0; j <= row; j++) {
      balls.push(ball('red', apexX + row * R * 1.75, H / 2 + (j - row / 2) * 2.02 * R));
    }
  }
  for (const c of ORDER) balls.push(ball(c, ...SPOT[c]));
  return balls;
}

/** A posed mid-frame layout for the main menu. */
export function posed(): Ball[] {
  const balls = [ball('cue', 2540, 660)];
  const reds: [number, number][] = [[3180, 262], [2860, 1160], [2960, 1440], [2470, 1310], [1880, 470], [3330, 1090], [3010, 1290]];
  for (const [x, y] of reds) balls.push(ball('red', x, y));
  for (const c of ORDER) balls.push(ball(c, ...SPOT[c]));
  return balls;
}

export const isFree = (balls: Ball[], x: number, y: number, ignore?: Ball) =>
  balls.every((b) => b === ignore || b.off || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.5);

/** Put a colour back: its own spot, else the highest free spot, else as close behind its own spot as possible. */
export function respot(balls: Ball[], c: SpotColour) {
  let [x, y] = SPOT[c];
  if (!isFree(balls, x, y)) {
    const alt = [...ORDER].reverse().map((k) => SPOT[k]).find(([sx, sy]) => isFree(balls, sx, sy));
    if (alt) [x, y] = alt;
    else {
      x = SPOT[c][0];
      while (x < W - R && !isFree(balls, x, y)) x += 3;
    }
  }
  balls.push(ball(c, x, y));
}

/** Clamp a point into the D. Returns null if the cue ball would overlap another ball there. */
export function placeInD(balls: Ball[], px: number, py: number): [number, number] | null {
  let x = Math.min(px, BAULK);
  let y = py;
  const dx = x - BAULK, dy = y - H / 2, d = Math.hypot(dx, dy);
  if (d > DR) { x = BAULK + (dx / d) * DR; y = H / 2 + (dy / d) * DR; }
  x = Math.max(R, x);
  y = Math.min(H - R, Math.max(R, y));
  return isFree(balls, x, y, balls[0]) ? [x, y] : null;
}

/** Bring the cue ball back for ball in hand, at a free default spot in the D. */
export function returnCueBall(balls: Ball[]) {
  const c = balls[0];
  c.off = false; c.vx = c.vy = 0; c.spin = 0; c.side = 0;
  for (let i = 0; i < 24; i++) {
    const x = BAULK - 110 - (i % 4) * 30, y = H / 2 + 150 - Math.floor(i / 4) * 60;
    if (isFree(balls, x, y, c)) { c.x = x; c.y = y; return; }
  }
}
