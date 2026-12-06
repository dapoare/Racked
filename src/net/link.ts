import Peer, { type DataConnection } from 'peerjs';
import type { NetMsg } from './protocol';

/** Peer ids on the public PeerJS broker are global, so ours carry an app prefix. */
const PREFIX = 'racked-v1-';
const CONNECT_TIMEOUT = 15000;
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
      const attempt = (tries: number) => {
        if (this.closed) return;
        const code = makeCode(), peer = new Peer(PREFIX + code, { debug: 0 });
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
      attempt(0);
    });
  }

  /** Join a game by its code. */
  join(code: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      const timer = window.setTimeout(() => reject(new Error(`Could not connect to game ${code}. Check the code and try again.`)), CONNECT_TIMEOUT);
      peer.on('open', () => {
        const c = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
        this.bind(c);
        c.on('open', () => { window.clearTimeout(timer); this.started(); resolve(); });
      });
      peer.on('error', (e) => {
        if (this.conn?.open) return;
        window.clearTimeout(timer);
        reject(new Error(describe(e.type, code)));
      });
    });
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
