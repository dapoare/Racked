import type { GameMsg, NetToast } from '../net/protocol';
import { sfx } from './audio';
import { planShot, type BotLevel, type BotPlan } from './bot';
import { CUE_PULL, PHYS, R } from './constants';
import { cueById } from './cues';
import { drillById, drillHeadline, drillLeft, drillStats, newDrillState, resolveDrill, setupDrill, type DrillId, type DrillState, type DrillStat } from './drills';
import { step } from './physics';
import { drawScene, FLASH_MS, SINK_MS } from './render';
import { remaining, resolveShot, targetKinds } from './rules';
import { getSettings } from './settings';
import { placeInD, rack } from './table';
import { themeById, type TableTheme } from './themes';
import type { Ball, BallOn, Flash, FrameResult, Match, MatchConfig, Player, Shot, Sink } from './types';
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
  /** Online: which player this device is. null in a same-device match. */
  me: Player | null;
  /** This device may act now (always true offline, except while busy). */
  myTurn: boolean;
  /** Practice: unranked training, either a drill or a frame against the AI. */
  practice: boolean;
  drill: { id: DrillId; name: string; stats: DrillStat[] } | null;
  /** Practice: the last shot can be taken back. */
  canUndo: boolean;
  /** The player here has taken fewer than two shots this match: keep showing how the controls work. */
  learning: boolean;
}

export interface DrillResult {
  id: DrillId;
  name: string;
  headline: string;
  stats: DrillStat[];
}

export type GameEvent =
  | { kind: 'toast'; msg: string; tone?: 'foul' | 'good' }
  /** Online: the opponent moved on from the frame-over screen. */
  | { kind: 'next' };

export interface NetPort {
  me: Player;
  send: (m: GameMsg) => void;
}

/** Physics runs in fixed slices so both players' devices simulate a shot identically. */
const FIXED = 1 / 240;
const AIM_SEND_MS = 50;
/** How long a viewer keeps animating its own copy of a shot after the shooter's result arrives. */
const STATE_GRACE_MS = 1500;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class Game {
  match: Match | null = null;
  /** Set by the UI while a menu is open in a same-device match; freezes the simulation and input. */
  paused = false;
  onEvent: (e: GameEvent) => void = () => {};
  onFrameEnd: (r: FrameResult) => void = () => {};
  onDrillEnd: (r: DrillResult) => void = () => {};

  private practice = false;
  private drill: DrillState | null = null;
  /** Practice: the table as it was before the player's last shot. */
  private undoSnap: { m: Match; drill: DrillState | null } | null = null;
  /** Shots taken by the player at this device since the match started. */
  private shotsTaken = 0;
  private net: NetPort | null = null;
  private bot: { p: Player; level: BotLevel } | null = null;
  private botState: { phase: 'think' | 'aim' | 'pull'; at: number; plan?: BotPlan } | null = null;
  private theme: TableTheme = themeById(undefined);
  private canvas: HTMLCanvasElement | null = null;
  private view: View | null = null;
  private ro: ResizeObserver | null = null;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private dirty = true;

  private aim = { a: 0, gap: 0 };
  /** Online viewer: where the opponent's cue is heading; the drawn cue eases toward it. */
  private aimTarget: { a: number; gap: number } | null = null;
  private power = 0;
  private charging = false;
  private chargeTick = 0;
  private spin = { x: 0, y: 0 };
  private stroke: { t0: number; dur: number; from: number } | null = null;
  private sim = false;
  private shot: Shot | null = null;
  private sink: Sink[] = [];
  private flashes: Flash[] = [];
  private drag: 'aim' | 'hand' | null = null;
  /**
   * Touch aiming is relative: dragging turns the cue from wherever it already points, so a finger
   * that reaches the screen edge can lift and carry on. A quick tap still aims straight at a spot.
   */
  private touchAim: { last: number | null; x0: number; y0: number; t0: number; moved: boolean } | null = null;
  /** Frame over: ignore play until the next frame starts. */
  private over = false;
  private frameNo = 0;
  private aimSentAt = 0;
  private aimSent = '';
  private pending: { msg: Extract<GameMsg, { t: 'state' }>; at: number } | null = null;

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
      turn: m.turn, brk: m.brk, on: m.on, remaining: (this.drill && drillLeft(this.drill)) ?? remaining(m), inHand: m.inHand,
      busy: this.sim || !!this.stroke, charging: this.charging, power: this.power, spin: { ...this.spin },
      me: this.human(), myTurn: this.mine(),
      practice: this.practice,
      drill: this.drill && { id: this.drill.id, name: drillById(this.drill.id).name, stats: drillStats(this.drill, m) },
      canUndo: this.practice && !!this.undoSnap && !this.sim && !this.stroke && !this.over && !this.charging,
      learning: this.shotsTaken < 2,
    };
    this.listeners.forEach((f) => f());
  }
  private toast(msg: string, tone?: 'foul' | 'good') { this.onEvent({ kind: 'toast', msg, tone }); }

  /* ---------- online ---------- */
  /** Connect the engine to an opponent (or pass null for a same-device match). Call before startMatch. */
  setNet(net: NetPort | null) { this.net = net; }
  /** Let the computer play player `p` (or pass null for no bot). Call before startMatch. */
  setBot(level: BotLevel | null, p: Player = 1) { this.bot = level === null ? null : { p, level }; }
  /** Mark the next match as practice (unranked, shots can be taken back). Call before startMatch. */
  setPractice(on: boolean) { this.practice = on; this.drill = null; }
  get online() { return !!this.net; }
  /** Which player the person at this device is, when there is exactly one. */
  private human(): Player | null {
    if (this.drill) return 0;
    if (this.net) return this.net.me;
    if (this.bot) return this.bot.p === 0 ? 1 : 0;
    return null;
  }
  /** The person at this device may act now. */
  private mine() {
    const m = this.match;
    if (!m || this.over) return false;
    if (this.net) return m.turn === this.net.me;
    return !this.bot || m.turn !== this.bot.p;
  }
  /** This device decides the result of the current shot (everything but an online opponent's turn). */
  private authority() {
    const m = this.match;
    return !!m && (!this.net || m.turn === this.net.me);
  }

  /** A message from the opponent. */
  receive(msg: GameMsg) {
    const m = this.match;
    if (!m || !this.net) return;
    switch (msg.t) {
      case 'aim': {
        if (this.mine() || this.sim || this.stroke || this.over) return;
        this.aimTarget = { a: msg.a, gap: msg.gap };
        if (msg.hand) {
          const c = m.balls[0];
          c.x = msg.x; c.y = msg.y; c.off = false;
          m.inHand = true;
        }
        this.dirty = true;
        break;
      }
      case 'placed': {
        if (this.mine() || this.over) return;
        const c = m.balls[0];
        c.x = msg.x; c.y = msg.y; c.off = false;
        m.inHand = false;
        this.dirty = true;
        this.emit();
        break;
      }
      case 'shot': {
        if (this.mine() || this.sim || this.over) return;
        m.balls = clone(msg.balls);
        m.inHand = false;
        this.aimTarget = null;
        this.aim.a = msg.a;
        this.power = msg.power;
        this.spin = { ...msg.spin };
        this.strike();
        break;
      }
      case 'state': {
        if (this.mine() || this.over) return;
        if (this.sim || this.stroke) this.pending = { msg, at: performance.now() };
        else this.applyState(msg);
        break;
      }
      case 'concede':
        if (!this.over) this.endFrame(msg.by === 0 ? 1 : 0, 'concede');
        break;
      case 'next':
        if (this.over && msg.after === this.frameNo) {
          this.advance();
          this.onEvent({ kind: 'next' });
        }
        break;
    }
  }

  /** The shooter's result has arrived: take it as the truth. */
  private applyState(msg: Extract<GameMsg, { t: 'state' }>) {
    const m = this.match;
    if (!m) return;
    this.pending = null;
    this.sim = false;
    this.stroke = null;
    this.shot = null;
    const turnBefore = m.turn;
    Object.assign(m, clone(msg.m));
    this.aim.gap = 0;
    this.aimTarget = null;
    this.dirty = true;
    this.cues(msg.toasts, turnBefore);
    if (msg.end) { this.endFrame(msg.end.winner, msg.end.how, false); return; }
    this.emit();
  }

  /** Show the shot's call-outs and play the matching sound. */
  private cues(toasts: NetToast[], turnBefore: Player) {
    const m = this.match!;
    for (const t of toasts) this.toast(t.msg, t.tone);
    if (toasts.some((t) => t.tone === 'foul')) sfx.foul();
    else if (toasts.some((t) => t.tone === 'good')) sfx.cheer(m.brk >= 100);
    else if (m.turn !== turnBefore) sfx.turn();
  }

  private sendAim(now: number) {
    const m = this.match;
    if (!this.net || !m || !this.mine() || this.sim || this.stroke) return;
    if (now - this.aimSentAt < AIM_SEND_MS) return;
    const c = m.balls[0];
    const key = `${this.aim.a.toFixed(4)}|${this.aim.gap.toFixed(0)}|${c.x.toFixed(0)}|${c.y.toFixed(0)}|${m.inHand}`;
    if (key === this.aimSent) return;
    this.aimSent = key;
    this.aimSentAt = now;
    this.net.send({ t: 'aim', a: this.aim.a, gap: this.aim.gap, x: c.x, y: c.y, hand: m.inHand });
  }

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
    this.view = fitCanvas(this.canvas, false);
    this.dirty = true;
  }

  /* ---------- match flow ---------- */
  startMatch(cfg: MatchConfig) {
    this.theme = themeById(cfg.theme);
    this.frameNo = 0;
    this.shotsTaken = 0;
    this.match = {
      names: cfg.names, avatars: cfg.avatars, cues: cfg.cues, theme: cfg.theme, bestOf: cfg.bestOf, frames: [0, 0], highBreak: [0, 0],
      breaker: cfg.breaker, turn: cfg.breaker, scores: [0, 0], brk: 0, on: 'red', balls: rack(), inHand: true,
    };
    this.newFrame();
    this.toast(this.breakMsg());
  }
  /** Solo practice drill: one player, no opponent, no frames. */
  startDrill(id: DrillId, who: { name: string; avatar: number; cue: string }, theme: string) {
    this.net = null;
    this.bot = null;
    this.practice = true;
    this.drill = newDrillState(id);
    this.theme = themeById(theme);
    this.frameNo = 0;
    this.shotsTaken = 0;
    this.match = {
      names: [who.name, drillById(id).name], avatars: [who.avatar, who.avatar], cues: [who.cue, who.cue], theme, bestOf: 1,
      frames: [0, 0], highBreak: [0, 0], breaker: 0, turn: 0, scores: [0, 0], brk: 0, on: 'red', balls: [], inHand: true,
    };
    this.newFrame();
    this.toast(drillById(id).goal);
  }
  private breakMsg() {
    const m = this.match!;
    return m.breaker === this.human() ? 'You break first' : `${m.names[m.breaker]} to break`;
  }
  private newFrame() {
    const m = this.match;
    if (!m) return;
    this.halt();
    this.over = false;
    this.frameNo++;
    this.undoSnap = null;
    m.balls = rack();
    m.scores = [0, 0];
    m.brk = 0;
    m.on = 'red';
    m.turn = m.breaker;
    m.inHand = true;
    if (this.drill) {
      this.drill = newDrillState(this.drill.id);
      const s = setupDrill(this.drill.id);
      m.balls = s.balls;
      m.on = s.on;
      m.highBreak = [0, 0];
    }
    this.aim.a = 0;
    this.setPower(0);
    this.dirty = true;
    this.emit();
  }
  /** Same-device only. */
  restartFrame() {
    if (this.net) return;
    this.newFrame();
    this.toast(this.drill ? 'Drill restarted' : 'Frame restarted');
  }
  /** Practice: put the table back as it was before the player's last shot. */
  undo() {
    const snap = this.undoSnap;
    if (!this.practice || !snap || this.sim || this.stroke || this.over || !this.match) return;
    this.halt();
    this.undoSnap = null;
    this.match = clone(snap.m);
    this.drill = snap.drill && clone(snap.drill);
    this.aim.gap = 0;
    this.spin = { x: 0, y: 0 };
    this.toast('Shot taken back');
    this.setPower(0);
  }
  /** Same device: the player at the table concedes. Online: this device's player concedes. */
  concede() {
    const m = this.match;
    if (!m || this.over) return;
    const by: Player = this.human() ?? m.turn;
    this.net?.send({ t: 'concede', by });
    this.endFrame(by === 0 ? 1 : 0, 'concede');
  }
  /** After a frame result: next frame, or a rematch if the match was won. */
  nextFrame() {
    if (!this.match || !this.over) return;
    this.net?.send({ t: 'next', after: this.frameNo });
    this.advance();
  }
  private advance() {
    const m = this.match;
    if (!m) return;
    if (Math.max(...m.frames) > m.bestOf / 2) { m.frames = [0, 0]; m.highBreak = [0, 0]; }
    m.breaker = m.breaker === 0 ? 1 : 0;
    this.newFrame();
    this.toast(this.breakMsg());
  }
  quit() {
    this.halt();
    this.undoSnap = null;
    this.drill = null;
    this.practice = false;
    this.net = null;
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
    this.pending = null;
    this.aimTarget = null;
    this.botState = null;
    this.acc = 0;
  }
  /** `count` is false when the frame tally already came from the opponent's state. */
  private endFrame(winner: Player, how: FrameResult['how'], count = true) {
    const m = this.match;
    if (!m) return;
    this.halt();
    this.over = true;
    if (count) m.frames[winner]++;
    this.emit();
    const matchWon = m.frames[winner] > m.bestOf / 2;
    const me = this.human();
    if (me === null || winner === me) sfx.win(); else sfx.turn();
    this.onFrameEnd({
      winner, how, matchWon, names: m.names, avatars: m.avatars, scores: [...m.scores],
      frames: [...m.frames], highBreak: [...m.highBreak], bestOf: m.bestOf,
    });
  }

  /* ---------- controls ---------- */
  private canShoot() {
    const m = this.match;
    return !!m && this.mine() && !m.inHand && !this.sim && !this.stroke && !this.paused;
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
    sfx.unlock();
    this.charging = true;
    const tick = Math.floor(p * 10);
    if (tick !== this.chargeTick) { if (tick > this.chargeTick) sfx.charge(p); this.chargeTick = tick; }
    this.setPower(p);
  }
  /** Power bar let go: strike if there is enough power, otherwise cancel. */
  release() {
    if (!this.charging) return;
    this.charging = false;
    this.chargeTick = 0;
    if (this.power > 0.03 && this.canShoot()) {
      if (this.practice) this.undoSnap = { m: clone(this.match!), drill: this.drill && clone(this.drill) };
      this.shotsTaken++;
      this.net?.send({ t: 'shot', a: this.aim.a, power: this.power, spin: { ...this.spin }, balls: clone(this.match!.balls) });
      this.strike();
    } else this.setPower(0);
  }
  /** x: side (−1 left .. 1 right), y: −1 top (follow) .. 1 bottom (screw). */
  setSpin(x: number, y: number) {
    if (!this.mine()) return;
    const l = Math.hypot(x, y);
    if (l > 0.75) { x *= 0.75 / l; y *= 0.75 / l; }
    this.spin = { x, y };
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
    if (!m || !m.inHand || this.sim || !this.mine()) return;
    m.inHand = false;
    const c = m.balls[0];
    this.net?.send({ t: 'placed', x: c.x, y: c.y });
    this.dirty = true;
    this.emit();
  }
  private strike() {
    sfx.unlock();
    this.stroke = { t0: performance.now(), dur: 80 + this.power * 50, from: this.aim.gap || this.power * CUE_PULL };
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
    this.acc = 0;
    sfx.strike(this.power, cueById(m.cues[m.turn]).tone);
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
  /** Angle from the cue ball to a table point, or null when the point is too close to the cue ball to steer by. */
  private angleTo(x: number, y: number) {
    const c = this.match!.balls[0];
    return Math.hypot(x - c.x, y - c.y) > R * 2.5 ? Math.atan2(y - c.y, x - c.x) : null;
  }
  /** Press on the table: aim (or move the cue ball when in hand). Returns true to capture the pointer. */
  pointerDown(cx: number, cy: number, isMouse = true) {
    const m = this.match, p = this.point(cx, cy);
    if (!m || !p || !this.mine() || this.sim || this.stroke || this.paused || this.charging) return false;
    sfx.unlock();
    if (m.inHand) { this.moveCue(p.x, p.y); this.drag = 'hand'; return true; }
    this.drag = 'aim';
    if (isMouse) { this.touchAim = null; this.aimAt(p.x, p.y); }
    else this.touchAim = { last: this.angleTo(p.x, p.y), x0: cx, y0: cy, t0: performance.now(), moved: false };
    return true;
  }
  pointerMove(cx: number, cy: number, isMouse: boolean) {
    const m = this.match;
    if (!m || !this.mine() || this.sim || this.stroke || this.paused) return;
    const p = this.point(cx, cy);
    if (!p) return;
    if (this.drag === 'aim' && this.touchAim) {
      const t = this.touchAim;
      if (!t.moved && Math.hypot(cx - t.x0, cy - t.y0) < 8) return; // still a tap
      t.moved = true;
      const a = this.angleTo(p.x, p.y);
      if (a !== null && t.last !== null) {
        this.aim.a += Math.atan2(Math.sin(a - t.last), Math.cos(a - t.last));
        this.dirty = true;
      }
      t.last = a;
    } else if (this.drag === 'aim') this.aimAt(p.x, p.y);
    else if (m.inHand && (this.drag === 'hand' || isMouse)) this.moveCue(p.x, p.y);
  }
  pointerUp() {
    const d = this.drag, t = this.touchAim;
    this.drag = null;
    this.touchAim = null;
    if (d === 'hand') this.placeCueBall();
    // A quick tap without dragging aims straight at the tapped spot.
    else if (d === 'aim' && t && !t.moved && performance.now() - t.t0 < 350 && this.canShoot()) {
      const p = this.point(t.x0, t.y0);
      if (p) this.aimAt(p.x, p.y);
    }
  }
  /** The finger left the screen (edge swipe, system gesture): the aim stays exactly where it was. */
  pointerCancel() { this.drag = null; this.touchAim = null; }

  /* ---------- loop ---------- */
  private tick = (now: number) => {
    const elapsed = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    sfx.frame();

    // Online viewer: ease the opponent's cue toward its latest reported aim.
    if (this.aimTarget && !this.stroke && !this.sim) {
      let da = this.aimTarget.a - this.aim.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const k = 1 - Math.exp(-elapsed * 18);
      if (Math.abs(da) > 1e-5 || Math.abs(this.aimTarget.gap - this.aim.gap) > 0.5) {
        this.aim.a += da * k;
        this.aim.gap += (this.aimTarget.gap - this.aim.gap) * k;
        this.dirty = true;
      }
    }

    if (this.stroke) {
      const t = (now - this.stroke.t0) / this.stroke.dur;
      if (t < 1) this.aim.gap = this.stroke.from * (1 - t * t);
      else { this.aim.gap = 0; this.stroke = null; this.launch(); }
      this.dirty = true;
    }

    if (this.sim && !this.paused && this.match) {
      // Fixed slices: identical on both devices, and real time is kept so a slow frame rate isn't slow motion.
      this.acc += elapsed;
      let moving = true;
      while (this.acc >= FIXED && moving) {
        this.acc -= FIXED;
        moving = this.stepOnce(FIXED, now);
      }
      this.dirty = true;
      if (!moving && this.sink.every((s) => now - s.t0 >= SINK_MS)) this.settle();
    }

    if (this.bot && this.match && this.match.turn === this.bot.p && !this.over && !this.sim && !this.stroke && !this.paused) this.botTick(now);

    if (this.pending && now - this.pending.at > STATE_GRACE_MS) this.applyState(this.pending.msg);

    if (this.sink.length || this.flashes.length) {
      this.dirty = true;
      this.sink = this.sink.filter((s) => now - s.t0 < SINK_MS);
      this.flashes = this.flashes.filter((f) => now - f.t0 < FLASH_MS);
    }
    if (this.dirty) { this.render(); this.dirty = false; this.sendAim(now); }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** The computer's turn: think, line up, draw the cue back, strike. */
  private botTick(now: number) {
    const m = this.match!, bot = this.bot!;
    const s = this.botState;
    if (!s) { this.botState = { phase: 'think', at: now + 650 + Math.random() * 700 }; this.emit(); return; }
    if (s.phase === 'think') {
      if (now < s.at) return;
      const plan = planShot(m, bot.p, bot.level);
      if (plan.place) {
        const c = m.balls[0];
        [c.x, c.y] = plan.place;
        c.off = false;
        m.inHand = false;
      }
      this.aimTarget = { a: plan.a, gap: 0 };
      this.botState = { phase: 'aim', at: now, plan };
      this.dirty = true;
      this.emit();
      return;
    }
    const plan = s.plan!;
    if (s.phase === 'aim') {
      if (now - s.at > 700 && angleGap(this.aim.a, plan.a) < 0.004) this.botState = { phase: 'pull', at: now, plan };
      return;
    }
    const t = Math.min(1, (now - s.at) / 650);
    this.aimTarget = { a: plan.a, gap: plan.power * CUE_PULL * (1 - (1 - t) ** 2) };
    this.power = plan.power * t;
    this.emit();
    if (now - s.at < 900) return;
    this.aimTarget = null;
    this.aim.a = plan.a;
    this.power = plan.power;
    this.spin = { ...plan.spin };
    this.botState = null;
    this.strike();
  }

  private stepOnce(h: number, now: number) {
    return step(this.match!.balls, h, {
      clack: (s) => sfx.clack(s),
      cushion: (s) => sfx.cushion(s),
      contact: (b) => { if (this.shot && !this.shot.first) this.shot.first = b.c; },
      pot: (b: Ball, [tx, ty]) => {
        this.sink.push({ c: b.c, x: b.x, y: b.y, tx, ty, t0: now });
        this.flashes.push({ x: tx, y: ty, c: b.c, t0: now });
        this.shot?.pots.push(b.c);
        sfx.pot();
      },
    });
  }

  /** All balls have stopped: apply the rules (the shooter's device decides online). */
  private settle() {
    const m = this.match, shot = this.shot;
    this.sim = false;
    this.shot = null;
    if (!m || !shot) return;
    this.aim.gap = 0;
    this.dirty = true;

    if (!this.authority()) {
      // Online viewer: wait for the shooter's result.
      if (this.pending) this.applyState(this.pending.msg);
      else this.emit();
      return;
    }

    if (this.drill) {
      const d = this.drill, r = resolveDrill(m, shot, d);
      if (r.message) this.toast(r.message, r.tone);
      if (r.tone === 'foul') sfx.foul(); else if (r.tone === 'good') sfx.cheer(m.brk >= 100);
      if (r.done) {
        this.halt();
        this.over = true;
        this.undoSnap = null;
        this.emit();
        sfx.win();
        this.onDrillEnd({ id: d.id, name: drillById(d.id).name, headline: drillHeadline(d, m), stats: drillStats(d, m) });
        return;
      }
      this.emit();
      return;
    }

    const brkBefore = m.brk, turnBefore = m.turn;
    const out = resolveShot(m, shot);
    const toasts: NetToast[] = [];
    if (out.kind !== 'frameOver') {
      if (out.message) toasts.push({ msg: out.message, tone: out.message.startsWith('Foul') ? 'foul' : undefined });
      else if (m.turn === turnBefore && m.brk >= 20 && Math.floor(m.brk / 10) > Math.floor(brkBefore / 10)) {
        toasts.push({ msg: m.brk >= 100 ? `Century! Break of ${m.brk}` : `Break of ${m.brk}`, tone: 'good' });
      }
    }
    const end = out.kind === 'frameOver' ? { winner: out.winner, how: 'black' as const } : undefined;
    if (end) m.frames[end.winner]++;
    this.net?.send({ t: 'state', m: clone(m), toasts, end });
    if (end) { this.endFrame(end.winner, end.how, false); return; }
    this.cues(toasts, turnBefore);
    this.emit();
  }

  private render() {
    const m = this.match;
    if (!this.canvas || !this.view || !m) return;
    const guide = getSettings().guide;
    drawScene(this.canvas, this.view, m.balls, {
      theme: this.theme,
      cue: cueById(m.cues[m.turn]),
      aim: this.sim || m.inHand ? null : this.aim,
      // The opponent's guide is hidden online: you see their cue, not their line.
      guide: !this.stroke && this.mine() && guide !== 'off' ? guide : false,
      sink: this.sink,
      flashes: this.flashes,
      hand: m.inHand && !this.sim,
      // Light up the balls the player is allowed to hit, so the rules are visible on the table.
      targets: this.mine() && !this.sim && !this.stroke ? targetKinds(m.on) : undefined,
    });
  }
}
