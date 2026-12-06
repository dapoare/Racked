import { CAPTURE, CM, H, JAWS, MM, PHYS, POCKETS, R, W } from './constants';
import type { Ball } from './types';

export interface PhysicsEvents {
  /** Two balls touched. Relative closing speed in mm/s. */
  clack(speed: number): void;
  /** A ball hit a cushion or jaw. Normal speed in mm/s. */
  cushion(speed: number): void;
  /** The cue ball touched another ball. */
  contact(other: Ball): void;
  /** A ball dropped; `pocket` is the hole it went into. */
  pot(b: Ball, pocket: [number, number]): void;
}

const onTopOrBottomCushion = (x: number) => (x > CM && x < W / 2 - MM) || (x > W / 2 + MM && x < W - CM);
const onSideCushion = (y: number) => y > CM && y < H - CM;

function bounce(b: Ball, nx: number, ny: number, ev: PhysicsEvents) {
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  const tx = b.vx - vn * nx, ty = b.vy - vn * ny;
  b.vx = tx * PHYS.cushionGrip - vn * PHYS.cushionRestitution * nx;
  b.vy = ty * PHYS.cushionGrip - vn * PHYS.cushionRestitution * ny;
  if (b.c === 'cue' && b.side) {
    const k = b.side * -vn * PHYS.sideTransfer;
    b.vx += -ny * k;
    b.vy += nx * k;
    b.side *= 0.5;
  }
  ev.cushion(-vn);
}

function nearestPocket(b: Ball): [number, number] {
  let best = POCKETS[0], bd = Infinity;
  for (const p of POCKETS) {
    const d = Math.hypot(p[0] - b.x, p[1] - b.y);
    if (d < bd) { bd = d; best = p; }
  }
  return [best[0], best[1]];
}

/**
 * Advance the simulation by dt seconds, using as many sub-steps as needed so no ball
 * moves more than a third of its radius per sub-step. Potted object balls are removed
 * from the array; a potted cue ball stays at index 0 with `off` set.
 * Returns true while anything is still moving.
 */
export function step(balls: Ball[], dt: number, ev: PhysicsEvents): boolean {
  const live = balls.filter((b) => !b.off);
  let maxV = 0;
  for (const b of live) maxV = Math.max(maxV, Math.hypot(b.vx, b.vy));
  const n = Math.min(60, Math.max(1, Math.ceil((maxV * dt) / (R * 0.3))));
  const h = dt / n;

  for (let s = 0; s < n; s++) {
    // move and decelerate
    for (const b of live) {
      if (b.potted) continue;
      const v = Math.hypot(b.vx, b.vy);
      if (!v) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      const nv = v - (PHYS.rollFriction + PHYS.dragFriction * v) * h;
      if (nv < 4) { b.vx = b.vy = 0; } else { b.vx *= nv / v; b.vy *= nv / v; }
      if (b.c === 'cue' && b.spin !== undefined) b.spin += (PHYS.naturalRoll - b.spin) * Math.min(1, h * 1.1);
    }

    // ball to ball
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      if (a.potted) continue;
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j];
        if (b.potted) continue;
        const dx = b.x - a.x, dy = b.y - a.y, dd = dx * dx + dy * dy;
        if (dd >= 4 * R * R || dd === 0) continue;
        const d = Math.sqrt(dd), nx = dx / d, ny = dy / d, overlap = (2 * R - d) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue;

        const cue = a.c === 'cue' ? a : b.c === 'cue' ? b : null;
        const s0 = cue ? Math.hypot(cue.vx, cue.vy) : 0;
        const ux = cue && s0 ? cue.vx / s0 : 0, uy = cue && s0 ? cue.vy / s0 : 0;

        const J = (rel * (1 + PHYS.ballRestitution)) / 2;
        a.vx -= J * nx; a.vy -= J * ny;
        b.vx += J * nx; b.vy += J * ny;

        if (cue) {
          ev.contact(cue === a ? b : a);
          // follow or screw kicks in once the cue ball has struck something
          if (cue.spin) {
            cue.vx += ux * cue.spin * s0 * PHYS.spinTransfer;
            cue.vy += uy * cue.spin * s0 * PHYS.spinTransfer;
            cue.spin = 0;
          }
        }
        ev.clack(rel);
      }
    }

    // cushions, jaws, pockets
    for (const b of live) {
      if (b.potted) continue;
      if (b.y < R && onTopOrBottomCushion(b.x)) { b.y = R; bounce(b, 0, 1, ev); }
      if (b.y > H - R && onTopOrBottomCushion(b.x)) { b.y = H - R; bounce(b, 0, -1, ev); }
      if (b.x < R && onSideCushion(b.y)) { b.x = R; bounce(b, 1, 0, ev); }
      if (b.x > W - R && onSideCushion(b.y)) { b.x = W - R; bounce(b, -1, 0, ev); }
      for (const [jx, jy] of JAWS) {
        const dx = b.x - jx, dy = b.y - jy, d = Math.hypot(dx, dy);
        if (d < R && d > 0) {
          const nx = dx / d, ny = dy / d;
          b.x = jx + nx * R; b.y = jy + ny * R;
          bounce(b, nx, ny, ev);
        }
      }
      let gone = b.x < -70 || b.x > W + 70 || b.y < -70 || b.y > H + 70;
      for (const [cx, cy, cr] of CAPTURE) if (Math.hypot(b.x - cx, b.y - cy) < cr) gone = true;
      if (gone) {
        b.potted = true;
        ev.pot(b, nearestPocket(b));
        b.vx = b.vy = 0;
      }
    }
  }

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (!b.potted) continue;
    if (b.c === 'cue') { b.off = true; b.potted = false; } else balls.splice(i, 1);
  }
  return balls.some((b) => !b.off && (b.vx || b.vy));
}

/** Where the cue ball first meets a ball or cushion along angle a. Used for the aiming guide. */
export function castAim(balls: Ball[], a: number): { x: number; y: number; hit: Ball | null } {
  const c = balls[0], dx = Math.cos(a), dy = Math.sin(a);
  let t = Infinity, hit: Ball | null = null;
  if (dx > 0) t = Math.min(t, (W - R - c.x) / dx);
  if (dx < 0) t = Math.min(t, (R - c.x) / dx);
  if (dy > 0) t = Math.min(t, (H - R - c.y) / dy);
  if (dy < 0) t = Math.min(t, (R - c.y) / dy);
  for (const b of balls) {
    if (b === c || b.off) continue;
    const ox = c.x - b.x, oy = c.y - b.y, B = ox * dx + oy * dy, C = ox * ox + oy * oy - 4 * R * R, D = B * B - C;
    if (D < 0) continue;
    const s = -B - Math.sqrt(D);
    if (s > 0 && s < t) { t = s; hit = b; }
  }
  return { x: c.x + dx * t, y: c.y + dy * t, hit };
}
