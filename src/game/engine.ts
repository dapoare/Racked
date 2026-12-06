import { Sfx } from './audio';
import { CUE_PULL, PHYS, R } from './constants';
import { step } from './physics';
import { drawScene, FLASH_MS, SINK_MS } from './render';
import { remaining, resolveShot } from './rules';
import { placeInD, rack } from './table';
import { themeById, type TableTheme } from './themes';
import type { BallOn, Flash, FrameResult, Match, MatchConfig, Player, Shot, Sink } from './types';
import { fitCanvas, toTable, type View } from './view';

export interface Hud {
  names: [string, string];
  avatars: [number, number];
  scores: [number, number];
  frames: [number, number];
  bestOf: number;
  turn: Player;
  brk: number;
  on: BallOn;
  remaining: number;
  inHand: boolean;
  busy: boolean;
  charging: boolean;
  power: number;
  spin: { x: number; y: number };
  muted: boolean;
}

export type GameEvent = { kind: 'toast'; msg: string; tone?: 'foul' | 'good' };

export class Game {
  match: Match | null = null;
  /** Set by the UI while a menu is open; freezes the simulation and input. */
  paused = false;
  onEvent: (e: GameEvent) => void = () => {};
  onFrameEnd: (r: FrameResult) => void = () => {};

  private sfx = new Sfx();
  private theme: TableTheme = themeById(undefined);
  private canvas: HTMLCanvasElement | null = null;
  private view: View | null = null;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private last = 0;
  private dirty = true;

  private aim = { a: 0, gap: 0 };
  private power = 0;
  private charging = false;
  private spin = { x: 0, y: 0 };
  private stroke: { t0: number; dur: number; from: number } | null = null;
  private sim = false;
  private shot: Shot | null = null;
  private sink: Sink[] = [];
  private flashes: Flash[] = [];
  private drag: 'aim' | 'hand' | null = null;

  private listeners = new Set<() => void>();
  private hud: Hud | null = null;

  /* ---------- React binding ---------- */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getHud = () => this.hud;

  private emit() {
    const m = this.match;
    this.hud = m && {
      names: m.names, avatars: m.avatars, scores: [...m.scores], frames: [...m.frames], bestOf: m.bestOf,
      turn: m.turn, brk: m.brk, on: m.on, remaining: remaining(m), inHand: m.inHand,
      busy: this.sim || !!this.stroke, charging: this.charging, power: this.power, spin: { ...this.spin }, muted: this.sfx.muted,
    };
    this.listeners.forEach((f) => f());
  }
  private toast(msg: string, tone?: 'foul' | 'good') { this.onEvent({ kind: 'toast', msg, tone }); }

  /* ---------- canvas lifecycle ---------- */
  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }
  detach() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.ro = null;
    this.canvas = null;
    this.view = null;
  }
  private resize() {
    if (!this.canvas) return;
    this.view = fitCanvas(this.canvas, true);
    this.dirty = true;
  }

  /* ---------- match flow ---------- */
  startMatch(cfg: MatchConfig) {
    this.theme = themeById(cfg.theme);
    this.match = {
      names: cfg.names, avatars: cfg.avatars, theme: cfg.theme, bestOf: cfg.bestOf, frames: [0, 0], highBreak: [0, 0],
      breaker: cfg.breaker, turn: cfg.breaker, scores: [0, 0], brk: 0, on: 'red', balls: rack(), inHand: true,
    };
    this.newFrame();
    this.toast(`${cfg.names[cfg.breaker]} to break`);
  }
  private newFrame() {
    const m = this.match;
    if (!m) return;
    this.halt();
    m.balls = rack();
    m.scores = [0, 0];
    m.brk = 0;
    m.on = 'red';
    m.turn = m.breaker;
    m.inHand = true;
    this.aim.a = 0;
    this.setPower(0);
    this.dirty = true;
    this.emit();
  }
  restartFrame() {
    this.newFrame();
    this.toast('Frame restarted');
  }
  concede() {
    const m = this.match;
    if (m) this.endFrame(m.turn === 0 ? 1 : 0, 'concede');
  }
  /** After a frame result: next frame, or a rematch if the match was won. */
  nextFrame() {
    const m = this.match;
    if (!m) return;
    if (Math.max(...m.frames) > m.bestOf / 2) { m.frames = [0, 0]; m.highBreak = [0, 0]; }
    m.breaker = m.breaker === 0 ? 1 : 0;
    this.newFrame();
    this.toast(`${m.names[m.breaker]} to break`);
  }
  quit() {
    this.halt();
    this.match = null;
    this.emit();
  }
  private halt() {
    this.sim = false;
    this.stroke = null;
    this.sink = [];
    this.flashes = [];
    this.drag = null;
    this.shot = null;
    this.charging = false;
  }
  private endFrame(winner: Player, how: FrameResult['how']) {
    const m = this.match;
    if (!m) return;
    this.halt();
    m.frames[winner]++;
    this.emit();
    this.onFrameEnd({
      winner, how, matchWon: m.frames[winner] > m.bestOf / 2, names: m.names, avatars: m.avatars, scores: [...m.scores],
      frames: [...m.frames], highBreak: [...m.highBreak], bestOf: m.bestOf,
    });
  }

  /* ---------- controls ---------- */
  private canShoot() {
    const m = this.match;
    return !!m && !m.inHand && !this.sim && !this.stroke && !this.paused;
  }
  private setPower(p: number) {
    this.power = Math.max(0, Math.min(1, p));
    if (!this.stroke && !this.sim) this.aim.gap = this.power * CUE_PULL;
    this.dirty = true;
    this.emit();
  }
  /** Power bar or held key is being pulled back. p: 0..1 */
  charge(p: number) {
    if (!this.canShoot()) return;
    this.charging = true;
    this.setPower(p);
  }
  /** Power bar let go: strike if there is enough power, otherwise cancel. */
  release() {
    if (!this.charging) return;
    this.charging = false;
    if (this.power > 0.03 && this.canShoot()) this.strike();
    else this.setPower(0);
  }
  /** x: side (−1 left .. 1 right), y: −1 top (follow) .. 1 bottom (screw). */
  setSpin(x: number, y: number) {
    const l = Math.hypot(x, y);
    if (l > 0.75) { x *= 0.75 / l; y *= 0.75 / l; }
    this.spin = { x, y };
    this.emit();
  }
  toggleMute() {
    this.sfx.muted = !this.sfx.muted;
    this.emit();
  }
  /** Fine aim (wheel, keys, mouse wheel). */
  nudgeAim(rad: number) {
    if (!this.canShoot()) return;
    this.aim.a += rad;
    this.dirty = true;
  }
  /** Confirm the cue ball's position when it is in hand. */
  placeCueBall() {
    const m = this.match;
    if (!m || !m.inHand || this.sim) return;
    m.inHand = false;
    this.dirty = true;
    this.emit();
  }
  private strike() {
    this.sfx.unlock();
    this.stroke = { t0: performance.now(), dur: 80 + this.power * 50, from: this.aim.gap };
    this.emit();
  }
  private launch() {
    const m = this.match;
    if (!m) return;
    const c = m.balls[0], v = PHYS.minSpeed + this.power ** 1.15 * (PHYS.maxSpeed - PHYS.minSpeed);
    c.vx = Math.cos(this.aim.a) * v;
    c.vy = Math.sin(this.aim.a) * v;
    c.spin = -this.spin.y;
    c.side = this.spin.x;
    this.shot = { on: m.on, pots: [], first: null };
    this.sim = true;
    this.sfx.strike(this.power);
    this.spin = { x: 0, y: 0 };
    this.power = 0;
    this.emit();
  }

  /* ---------- pointer input on the table (client coordinates) ---------- */
  private point(cx: number, cy: number) {
    return this.canvas && this.view ? toTable(this.canvas, this.view, cx, cy) : null;
  }
  private aimAt(x: number, y: number) {
    const c = this.match!.balls[0];
    if (Math.hypot(x - c.x, y - c.y) > R * 1.2) { this.aim.a = Math.atan2(y - c.y, x - c.x); this.dirty = true; }
  }
  private moveCue(x: number, y: number) {
    const m = this.match!, p = placeInD(m.balls, x, y);
    if (!p) return;
    const c = m.balls[0];
    [c.x, c.y] = p;
    c.off = false;
    this.dirty = true;
  }
  /** Press on the table: aim at the point (or move the cue ball when in hand). Returns true to capture the pointer. */
  pointerDown(cx: number, cy: number) {
    const m = this.match, p = this.point(cx, cy);
    if (!m || !p || this.sim || this.stroke || this.paused || this.charging) return false;
    if (m.inHand) { this.moveCue(p.x, p.y); this.drag = 'hand'; return true; }
    this.aimAt(p.x, p.y);
    this.drag = 'aim';
    return true;
  }
  pointerMove(cx: number, cy: number, isMouse: boolean) {
    const m = this.match;
    if (!m || this.sim || this.stroke || this.paused) return;
    const p = this.point(cx, cy);
    if (!p) return;
    if (this.drag === 'aim') this.aimAt(p.x, p.y);
    else if (m.inHand && (this.drag === 'hand' || isMouse)) this.moveCue(p.x, p.y);
  }
  pointerUp() {
    const d = this.drag;
    this.drag = null;
    if (d === 'hand') this.placeCueBall();
  }
  pointerCancel() { this.drag = null; }

  /* ---------- loop ---------- */
  private tick = (now: number) => {
    const elapsed = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    this.sfx.frame();

    if (this.stroke) {
      const t = (now - this.stroke.t0) / this.stroke.dur;
      if (t < 1) this.aim.gap = this.stroke.from * (1 - t * t);
      else { this.aim.gap = 0; this.stroke = null; this.launch(); }
      this.dirty = true;
    }

    if (this.sim && !this.paused && this.match) {
      // Step on real elapsed time (in 1/60 s slices) so a slow frame rate doesn't turn into slow motion.
      let left = elapsed, moving = true;
      do {
        const h = Math.min(1 / 60, left);
        left -= h;
        moving = this.stepOnce(h, now);
      } while (left > 1e-4 && moving);
      this.dirty = true;
      if (!moving && this.sink.every((s) => now - s.t0 >= SINK_MS)) this.settle();
    }

    if (this.sink.length || this.flashes.length) {
      this.dirty = true;
      this.sink = this.sink.filter((s) => now - s.t0 < SINK_MS);
      this.flashes = this.flashes.filter((f) => now - f.t0 < FLASH_MS);
    }
    if (this.dirty) { this.render(); this.dirty = false; }
    this.raf = requestAnimationFrame(this.tick);
  };

  private stepOnce(h: number, now: number) {
    return step(this.match!.balls, h, {
      clack: (s) => this.sfx.clack(s),
      cushion: (s) => this.sfx.cushion(s),
      contact: (b) => { if (this.shot && !this.shot.first) this.shot.first = b.c; },
      pot: (b, [tx, ty]) => {
        this.sink.push({ c: b.c, x: b.x, y: b.y, tx, ty, t0: now });
        this.flashes.push({ x: tx, y: ty, c: b.c, t0: now });
        this.shot?.pots.push(b.c);
        this.sfx.pot();
      },
    });
  }

  /** All balls have stopped: apply the rules. */
  private settle() {
    const m = this.match, shot = this.shot;
    this.sim = false;
    this.shot = null;
    if (!m || !shot) return;
    this.aim.gap = 0;
    const brkBefore = m.brk, turnBefore = m.turn;
    const out = resolveShot(m, shot);
    if (out.kind === 'frameOver') { this.endFrame(out.winner, 'black'); return; }
    if (out.message) this.toast(out.message, out.message.startsWith('Foul') ? 'foul' : undefined);
    else if (m.turn === turnBefore && m.brk >= 20 && Math.floor(m.brk / 10) > Math.floor(brkBefore / 10)) {
      this.toast(m.brk >= 100 ? `Century! Break of ${m.brk}` : `Break of ${m.brk}`, 'good');
    }
    this.dirty = true;
    this.emit();
  }

  private render() {
    const m = this.match;
    if (!this.canvas || !this.view || !m) return;
    drawScene(this.canvas, this.view, m.balls, {
      theme: this.theme,
      aim: this.sim || m.inHand ? null : this.aim,
      guide: !this.stroke,
      sink: this.sink,
      flashes: this.flashes,
      hand: m.inHand && !this.sim,
    });
  }
}
