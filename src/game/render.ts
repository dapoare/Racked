import { BAULK, CM, COL, CUSH, DR, H, MM, POCKETS, R, RAIL, SPOT, W } from './constants';
import { CUES, type CueSkin } from './cues';
import { castAim } from './physics';
import { THEMES, type TableTheme } from './themes';
import type { Ball, BallKind, Flash, Sink } from './types';
import { toScreen, type View } from './view';

export interface DrawOptions {
  theme?: TableTheme;
  /** Rings bursting from pockets. */
  flashes?: Flash[];
  /** Cue angle and how far it is drawn back (mm). Omit to hide the cue. */
  aim?: { a: number; gap: number } | null;
  /** Aiming guide: 'full' adds the object-ball and cue-ball paths; 'short' is the line and ghost ball only. */
  guide?: 'full' | 'short' | false;
  /** Skin of the cue being drawn. */
  cue?: CueSkin;
  /** Balls dropping into pockets. */
  sink?: Sink[];
  /** Ball in hand: highlight the D and ring the cue ball. */
  hand?: boolean;
  /** Balls the player may hit first: drawn with a soft glow and ring so the rules are visible. */
  targets?: BallKind[];
}

export const SINK_MS = 220;
export const FLASH_MS = 520;

function mix(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const to = t > 0 ? 255 : 0, a = Math.abs(t);
  const c = (v: number) => Math.round(v + (to - v) * a);
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

function setWorld(x: CanvasRenderingContext2D, m: DOMMatrix) {
  x.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
}

function drawTable(x: CanvasRenderingContext2D, v: View, hand: boolean, t: TableTheme) {
  const { k, d } = v;
  // rails
  x.save();
  x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 40 * d; x.shadowOffsetY = 18 * d;
  let g = x.createLinearGradient(0, -RAIL, 0, H + RAIL);
  g.addColorStop(0, t.rail[0]); g.addColorStop(0.5, t.rail[1]); g.addColorStop(1, t.rail[2]);
  x.fillStyle = g;
  x.beginPath(); x.roundRect(-RAIL, -RAIL, W + 2 * RAIL, H + 2 * RAIL, 80); x.fill();
  x.restore();
  x.strokeStyle = t.trim; x.lineWidth = 6;
  x.beginPath(); x.roundRect(-RAIL + 8, -RAIL + 8, W + 2 * RAIL - 16, H + 2 * RAIL - 16, 72); x.stroke();

  // pocket leathers and sights
  x.fillStyle = t.leather;
  for (const [px, py, r] of POCKETS) { x.beginPath(); x.arc(px, py, r + 24, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = t.sights;
  for (let i = 1; i < 8; i++) {
    if (i === 4) continue;
    const sx = (W * i) / 8;
    x.beginPath(); x.arc(sx, -RAIL * 0.55, 7, 0, Math.PI * 2); x.arc(sx, H + RAIL * 0.55, 7, 0, Math.PI * 2); x.fill();
  }

  // cushions and baize under the lamp
  x.fillStyle = t.cushion; x.fillRect(-CUSH, -CUSH, W + 2 * CUSH, H + 2 * CUSH);
  x.fillStyle = t.cloth; x.fillRect(0, 0, W, H);
  g = x.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.62);
  g.addColorStop(0, 'rgba(255,255,230,.10)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = g; x.fillRect(-CUSH, -CUSH, W + 2 * CUSH, H + 2 * CUSH);
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 8; x.strokeRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 4; x.strokeRect(-CUSH + 6, -CUSH + 6, W + 2 * CUSH - 12, H + 2 * CUSH - 12);

  if (hand) {
    x.fillStyle = 'rgba(255,255,240,.07)';
    x.beginPath(); x.moveTo(BAULK, H / 2 - DR); x.arc(BAULK, H / 2, DR, Math.PI * 1.5, Math.PI / 2, true); x.closePath(); x.fill();
  }

  // markings
  x.strokeStyle = t.lines; x.lineWidth = Math.max(3, d / k);
  x.beginPath();
  x.moveTo(BAULK, 0); x.lineTo(BAULK, H);
  x.moveTo(BAULK, H / 2 + DR); x.arc(BAULK, H / 2, DR, Math.PI / 2, Math.PI * 1.5);
  x.stroke();
  x.fillStyle = t.lines;
  for (const [sx, sy] of Object.values(SPOT)) { x.beginPath(); x.arc(sx, sy, 5, 0, Math.PI * 2); x.fill(); }

  // pocket mouths cut through the cushions, then the holes
  x.fillStyle = '#0b0a09';
  for (const [tx, ty, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) {
    x.save(); x.translate(tx, ty); x.scale(sx, sy);
    x.beginPath();
    x.moveTo(CM, 0); x.lineTo(CM - 26, -CUSH); x.lineTo(-CUSH, -CUSH); x.lineTo(-CUSH, CM - 26); x.lineTo(0, CM); x.lineTo(0, 0);
    x.closePath(); x.fill(); x.restore();
  }
  for (const [ty, sy] of [[0, 1], [H, -1]]) {
    x.save(); x.translate(W / 2, ty); x.scale(1, sy);
    x.beginPath(); x.moveTo(-MM, 0); x.lineTo(-MM + 8, -CUSH); x.lineTo(MM - 8, -CUSH); x.lineTo(MM, 0); x.closePath(); x.fill();
    x.restore();
  }
  for (const [px, py, r] of POCKETS) {
    g = x.createRadialGradient(px, py, r * 0.2, px, py, r);
    g.addColorStop(0, '#000'); g.addColorStop(1, '#141010');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
}

function drawGuide(x: CanvasRenderingContext2D, v: View, balls: Ball[], a: number, full: boolean) {
  const c = balls[0], dx = Math.cos(a), dy = Math.sin(a), hit = castAim(balls, a), lw = (1.6 * v.d) / v.k;
  x.lineWidth = lw;
  x.setLineDash([(9 * v.d) / v.k, (7 * v.d) / v.k]);
  x.strokeStyle = 'rgba(255,255,255,.55)';
  x.beginPath(); x.moveTo(c.x + dx * R, c.y + dy * R); x.lineTo(hit.x, hit.y); x.stroke();
  x.setLineDash([]);
  x.beginPath(); x.arc(hit.x, hit.y, R, 0, Math.PI * 2); x.stroke();
  if (hit.hit && full) {
    const b = hit.hit, nx = (b.x - hit.x) / (2 * R), ny = (b.y - hit.y) / (2 * R);
    // object ball path
    x.strokeStyle = '#ffd23f'; x.lineWidth = lw * 1.8; x.lineCap = 'round';
    x.beginPath(); x.moveTo(b.x + nx * R, b.y + ny * R); x.lineTo(b.x + nx * 420, b.y + ny * 420); x.stroke();
    // cue ball deflection (tangent line), fainter
    const dot = dx * nx + dy * ny, tx = dx - dot * nx, ty = dy - dot * ny, tl = Math.hypot(tx, ty);
    if (tl > 0.05) {
      x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = lw;
      x.beginPath(); x.moveTo(hit.x, hit.y); x.lineTo(hit.x + (tx / tl) * 220 * tl, hit.y + (ty / tl) * 220 * tl); x.stroke();
    }
    x.lineCap = 'butt';
  }
}

function drawBalls(x: CanvasRenderingContext2D, v: View, balls: Ball[], sink: Sink[], targets: BallKind[]) {
  const r = R * v.k, now = performance.now();
  // Balls are drawn in screen space so the light always falls from the top of the screen.
  const list = balls.filter((b) => !b.off).map((b) => ({ c: b.c, p: toScreen(v.m, b.x, b.y), s: 1, a: 1 }));
  // Legal targets: a soft halo underneath and a crisp ring around each.
  for (const q of list) {
    if (!targets.includes(q.c)) continue;
    const g = x.createRadialGradient(q.p.x, q.p.y, r * 0.9, q.p.x, q.p.y, r * 2.1);
    g.addColorStop(0, 'rgba(255,255,220,.45)'); g.addColorStop(1, 'rgba(255,255,220,0)');
    x.fillStyle = g; x.beginPath(); x.arc(q.p.x, q.p.y, r * 2.1, 0, Math.PI * 2); x.fill();
  }
  for (const s of sink) {
    const t = Math.min(1, (now - s.t0) / SINK_MS), e = 1 - (1 - t) ** 2;
    list.push({ c: s.c, p: toScreen(v.m, s.x + (s.tx - s.x) * e, s.y + (s.ty - s.y) * e), s: 1 - 0.4 * t, a: 1 - t });
  }
  for (const q of list) {
    x.globalAlpha = q.a; x.fillStyle = 'rgba(0,0,0,.38)';
    x.beginPath(); x.ellipse(q.p.x + r * 0.2, q.p.y + r * 0.32, r * q.s, r * 0.86 * q.s, 0, 0, Math.PI * 2); x.fill();
  }
  for (const q of list) {
    const { p } = q, rr = r * q.s, base = COL[q.c];
    x.globalAlpha = q.a;
    let g = x.createRadialGradient(p.x - rr * 0.35, p.y - rr * 0.42, rr * 0.05, p.x, p.y, rr * 1.05);
    g.addColorStop(0, mix(base, 0.5)); g.addColorStop(0.42, base); g.addColorStop(1, mix(base, -0.55));
    x.fillStyle = g; x.beginPath(); x.arc(p.x, p.y, rr, 0, Math.PI * 2); x.fill();
    g = x.createRadialGradient(p.x - rr * 0.38, p.y - rr * 0.45, 0, p.x - rr * 0.38, p.y - rr * 0.45, rr * 0.38);
    g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(p.x, p.y, rr, 0, Math.PI * 2); x.fill();
    if (q.s === 1 && targets.includes(q.c)) {
      x.strokeStyle = 'rgba(255,255,235,.85)'; x.lineWidth = Math.max(1.2, 1.4 * v.d);
      x.beginPath(); x.arc(p.x, p.y, rr * 1.45, 0, Math.PI * 2); x.stroke();
    }
  }
  x.globalAlpha = 1;
}

function drawCue(x: CanvasRenderingContext2D, v: View, c: Ball, a: number, pull: number, skin: CueSkin) {
  const dir = { x: Math.cos(a), y: Math.sin(a) }, n = { x: -dir.y, y: dir.x };
  const gap = R + 10 + pull, L = 1460, w0 = 5.6, w1 = 15;
  const t0 = { x: c.x - dir.x * gap, y: c.y - dir.y * gap };
  const t1 = { x: c.x - dir.x * (gap + L), y: c.y - dir.y * (gap + L) };
  x.save();
  if (skin.glow) { x.shadowColor = skin.glow; x.shadowBlur = 22 * v.d; }
  else { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 10 * v.d; x.shadowOffsetX = 8 * v.d; x.shadowOffsetY = 14 * v.d; }
  const g = x.createLinearGradient(t0.x, t0.y, t1.x, t1.y);
  for (const [o, col] of skin.stops) g.addColorStop(o, col);
  x.fillStyle = g;
  x.beginPath();
  x.moveTo(t0.x + n.x * w0, t0.y + n.y * w0); x.lineTo(t1.x + n.x * w1, t1.y + n.y * w1);
  x.lineTo(t1.x - n.x * w1, t1.y - n.y * w1); x.lineTo(t0.x - n.x * w0, t0.y - n.y * w0);
  x.closePath(); x.fill();
  x.restore();
  x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 2.5;
  x.beginPath(); x.moveTo(t0.x - n.x * w0 * 0.35, t0.y - n.y * w0 * 0.35); x.lineTo(t1.x - n.x * w1 * 0.35, t1.y - n.y * w1 * 0.35); x.stroke();
}

export function drawScene(cv: HTMLCanvasElement, v: View, balls: Ball[], o: DrawOptions = {}) {
  const x = cv.getContext('2d');
  if (!x) return;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, cv.width, cv.height);
  setWorld(x, v.m);
  drawTable(x, v, !!o.hand, o.theme ?? THEMES[0]);
  const cue = balls[0], aim = !cue || cue.off ? null : o.aim;
  if (aim && o.guide) drawGuide(x, v, balls, aim.a, o.guide === 'full');
  x.setTransform(1, 0, 0, 1, 0, 0);
  const now = performance.now();
  for (const f of o.flashes ?? []) {
    const t = (now - f.t0) / FLASH_MS;
    if (t < 0 || t >= 1) continue;
    const p = toScreen(v.m, f.x, f.y), e = 1 - (1 - t) ** 3;
    x.globalAlpha = 1 - t;
    x.strokeStyle = COL[f.c]; x.lineWidth = (1 - t) * 6 * v.d;
    x.beginPath(); x.arc(p.x, p.y, R * v.k * (1 + e * 3.2), 0, Math.PI * 2); x.stroke();
  }
  x.globalAlpha = 1;
  drawBalls(x, v, balls, o.sink ?? [], o.targets ?? []);
  if (!cue) return;
  if (o.hand && !cue.off) {
    const p = toScreen(v.m, cue.x, cue.y);
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 1.5 * v.d; x.setLineDash([4 * v.d, 4 * v.d]);
    x.beginPath(); x.arc(p.x, p.y, R * v.k * 1.7, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
  }
  if (aim) { setWorld(x, v.m); drawCue(x, v, cue, aim.a, aim.gap, o.cue ?? CUES[0]); }
}
