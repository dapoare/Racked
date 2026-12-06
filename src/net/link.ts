import Peer, { type DataConnection } from 'peerjs';
import type { NetMsg } from './protocol';

/** Peer ids on the public PeerJS broker are global, so ours carry an app prefix. */
const PREFIX = 'racked-v1-';
/** Relayed (TURN) links can take a while to come up, so give the join some room. */
const CONNECT_TIMEOUT = 25000;

/**
 * Always-on STUN plus the public PeerJS TURN relay. These alone fail between many
 * networks (mobile data, strict routers), so the server's /ice endpoint can add a
 * proper TURN relay (see server.mjs); its servers go first.
 */
const FALLBACK_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];
let icePromise: Promise<RTCIceServer[]> | null = null;
function iceServers(): Promise<RTCIceServer[]> {
  if (!icePromise) {
    icePromise = fetch('/ice', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => [...(Array.isArray(d?.iceServers) ? (d.iceServers as RTCIceServer[]) : []), ...FALLBACK_ICE])
      .catch(() => { icePromise = null; return FALLBACK_ICE; });
  }
  return icePromise;
}

const LINK_FAILED = 'Found the game, but your two devices could not link up. One of the networks is blocking direct connections. Try again, or switch between Wi-Fi and mobile data.';
const PING_EVERY = 3000;
const SILENCE_LIMIT = 12000;

export const CODE_LENGTH = 5;
const makeCode = () => String(10000 + Math.floor(Math.random() * 90000));

function describe(type: string, code?: string) {
  switch (type) {
    case 'peer-unavailable': return code ? `No game found with code ${code}. Check the code and try again.` : 'That game is no longer available.';
    case 'browser-incompatible': return 'This browser does not support online play. Try an up-to-date Chrome, Edge, Firefox or Safari.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed': return 'Could not reach the online service. Check your internet connection and try again.';
    default: return 'Something went wrong while connecting. Please try again.';
  }
}

/**
 * One peer-to-peer connection between two players.
 * The host registers a 5-digit code; the guest connects to it.
 */
export class Link {
  onMessage: (m: NetMsg) => void = () => {};
  /** The opponent left or the connection dropped. Not called after close(). */
  onClose: () => void = () => {};

  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private closed = false;
  private pinger = 0;
  private lastSeen = 0;

  /** Create a game. `onCode` runs once the code is live; resolves when an opponent connects. */
  host(onCode: (code: string) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const attempt = async (tries: number) => {
        const ice = await iceServers();
        if (this.closed) return;
        const code = makeCode(), peer = new Peer(PREFIX + code, { debug: 0, config: { iceServers: ice } });
        this.peer = peer;
        peer.on('open', () => onCode(code));
        peer.on('connection', (c) => {
          if (this.conn) { c.on('open', () => c.close()); return; } // game already full
          this.bind(c);
          c.on('open', () => { this.started(); resolve(); });
        });
        peer.on('error', (e) => {
          if (e.type === 'unavailable-id' && tries < 6) { peer.destroy(); attempt(tries + 1); return; }
          if (!this.conn?.open) reject(new Error(describe(e.type)));
        });
      };
      void attempt(0);
    });
  }

  /** Join a game by its code. */
  join(code: string): Promise<void> {
    return iceServers().then((ice) => new Promise<void>((resolve, reject) => {
      const peer = new Peer({ debug: 0, config: { iceServers: ice } });
      this.peer = peer;
      let stage: 'broker' | 'linking' = 'broker';
      const fail = (msg: string) => { window.clearTimeout(timer); reject(new Error(msg)); };
      const timer = window.setTimeout(() => fail(stage === 'broker'
        ? 'Could not reach the online service. Check your internet connection and try again.'
        : LINK_FAILED), CONNECT_TIMEOUT);
      peer.on('open', () => {
        stage = 'linking';
        const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        this.bind(c);
        c.on('iceStateChanged', (s) => { if (s === 'failed' && !c.open) fail(LINK_FAILED); });
        c.on('open', () => { window.clearTimeout(timer); this.started(); resolve(); });
      });
      peer.on('error', (e) => {
        if (this.conn?.open) return;
        fail(describe(e.type, code));
      });
    }));
  }

  get connected() { return !!this.conn?.open; }

  send(m: NetMsg) {
    if (this.conn?.open) this.conn.send(m);
  }

  /** Leave: tells the opponent, then tears everything down. Safe to call more than once. */
  close() {
    if (this.closed) return;
    this.send({ t: 'bye' });
    this.closed = true;
    window.clearInterval(this.pinger);
    const peer = this.peer;
    // Give the goodbye a moment to leave before the connection is destroyed.
    window.setTimeout(() => { try { this.conn?.close(); peer?.destroy(); } catch { /* already gone */ } }, 150);
  }

  private bind(c: DataConnection) {
    this.conn = c;
    c.on('data', (d) => {
      this.lastSeen = performance.now();
      const m = d as NetMsg;
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (m.t === 'ping') return;
      if (m.t === 'bye') { this.lost('bye'); return; }
      this.onMessage(m);
    });
    c.on('close', () => this.lost('close'));
    c.on('error', (e) => this.lost('error ' + String(e)));
  }

  private started() {
    this.lastSeen = performance.now();
    this.pinger = window.setInterval(() => {
      this.send({ t: 'ping' });
      if (performance.now() - this.lastSeen > SILENCE_LIMIT) this.lost('silence');
    }, PING_EVERY);
  }

  private lost(why = '') {
    if (this.closed) return;
    console.warn('[link] lost:', why);
    this.closed = true;
    window.clearInterval(this.pinger);
    try { this.conn?.close(); this.peer?.destroy(); } catch { /* already gone */ }
    this.onClose();
  }
}
