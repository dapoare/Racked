import type { NetMsg } from './protocol';

/**
 * Online games go through the RACKED server's WebSocket relay (relay.mjs) rather than a
 * direct peer-to-peer link, so they connect on any network. A dropped socket (phone
 * locked, app switched, network change) is resumed automatically; the server holds the
 * seat and any messages for 90 seconds, so a blip never ends the game.
 */
const CONNECT_TIMEOUT = 15000;
const PING_EVERY = 4000;
/** No traffic at all (the server heartbeats every 10 s) means the socket is dead: reconnect. */
const DEAD_AFTER = 25000;
/** Keep trying to resume for this long; the server holds the seat for 90 s. */
const RESUME_FOR = 85000;
/** A joiner told "no game found" asks again after these delays before giving up (ms). */
const NOT_FOUND_RETRIES = [1500, 3000];
const OFFLINE = 'Could not reach the game server. Check your internet connection and try again.';

export const CODE_LENGTH = 5;

/** Why connecting failed; 'expired' lets the lobby offer a fresh code. */
export type LinkErrorKind = 'expired' | 'not-found' | 'full' | 'offline';
export class LinkError extends Error {
  constructor(message: string, readonly kind: LinkErrorKind) { super(message); }
}

/** 'ok', 'reconnecting' (this device lost the link) or 'away' (the opponent did). */
export type LinkStatus = 'ok' | 'reconnecting' | 'away';

const relayUrl = (query: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${query}`;

/** Server control messages; game messages never start with an underscore. */
type Control =
  | { t: '_code'; code: string; token: string; ttl?: number }
  | { t: '_expired' }
  | { t: '_open'; token?: string }
  | { t: '_resumed'; paired: boolean }
  | { t: '_err'; e: string }
  | { t: '_away' } | { t: '_back' } | { t: '_closed' } | { t: '_hb' };

const codeExpired = (code: string, mine: boolean) => new LinkError(
  mine
    ? `Your code ${code} expired because nobody joined within 10 minutes. Get a new code and send that one instead.`
    : `Code ${code} has expired. Ask your friend to create a new game and send you the new code.`,
  'expired',
);

/**
 * One connection between two players.
 * The host gets a 5-digit code from the server; the guest joins with it.
 */
export class Link {
  onMessage: (m: NetMsg) => void = () => {};
  /** The opponent left (or stayed gone past the grace period). Not called after close(). */
  onClose: () => void = () => {};
  /** Connection health, for a "reconnecting" banner. */
  onStatus: (s: LinkStatus) => void = () => {};

  private ws: WebSocket | null = null;
  private code = '';
  private token = '';
  /** A host still waiting for an opponent: when their code expires (0 once paired, or for a joiner). */
  private hostExpires = 0;
  private open = false;
  private closed = false;
  private pinger = 0;
  private lastSeen = 0;
  private outbox: string[] = [];
  private resumeSince = 0;
  private retry = 0;
  private status: LinkStatus = 'ok';
  /** Resolves the pending host() once an opponent joins, even if that happens after a resume. */
  private paired: (() => void) | null = null;
  /** While still waiting to be paired: give up on the pending host()/join(). */
  private failFirst: ((e: LinkError) => void) | null = null;
  private onVisible = () => { if (document.visibilityState === 'visible') this.checkAlive(true); };

  /**
   * Create a game. `onCode` runs once the code is live, with when it expires (ms since epoch);
   * resolves when an opponent connects, rejects with kind 'expired' if nobody joins in time.
   */
  host(onCode: (code: string, expiresAt: number) => void): Promise<void> {
    return this.first('host=1', onCode);
  }

  /** Join a game by its code. */
  join(code: string): Promise<void> {
    return this.first('join=' + encodeURIComponent(code), undefined, code);
  }

  get connected() { return this.open; }

  send(m: NetMsg) {
    if (!this.open || this.closed) return;
    const text = JSON.stringify(m);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text);
    else if (m.t !== 'ping') this.outbox.push(text); // delivered after the resume
  }

  /** Leave: tells the opponent, then tears everything down. Safe to call more than once. */
  close() {
    if (this.closed) return;
    if (this.open) this.send({ t: 'bye' });
    // Not paired yet (a host still showing a code): tell the server too, so the code is cancelled at once.
    else if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'bye' }));
    this.shutdown();
    const ws = this.ws;
    // Give the goodbye a moment to leave before the socket closes.
    window.setTimeout(() => { try { ws?.close(); } catch { /* already gone */ } }, 150);
  }

  /** The first connection: resolves once both players are paired. */
  private first(query: string, onCode?: (code: string, expiresAt: number) => void, code?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => fail(new LinkError(OFFLINE, 'offline')), CONNECT_TIMEOUT);
      const fail = this.failFirst = (e: LinkError) => {
        if (settled) return;
        settled = true;
        this.failFirst = null;
        window.clearTimeout(timer);
        try { this.ws?.close(); } catch { /* already gone */ }
        if (!this.closed) { this.shutdown(); reject(e); }
      };
      const paired = this.paired = () => {
        if (settled) return;
        settled = true;
        this.failFirst = null;
        window.clearTimeout(timer);
        this.open = true;
        this.started();
        resolve();
      };
      // A joiner told "not found" asks again a couple of times: the host may be reconnecting
      // (phone woke up, or the server just restarted for an update) and about to bring the code back.
      let lookups = 0, retrying = false;
      const go = () => {
        retrying = false;
        this.socket(query, (m) => {
          switch (m.t) {
            case '_code':
              window.clearTimeout(timer);
              this.code = m.code; this.token = m.token;
              this.hostExpires = Date.now() + (m.ttl ?? 600_000);
              this.started(); // watch the connection while waiting, too: a dead socket is noticed and resumed
              onCode?.(m.code, this.hostExpires);
              return true;
            case '_open': if (m.token) { this.code = code ?? ''; this.token = m.token; } paired(); return true;
            case '_expired': fail(codeExpired(this.code, true)); return true;
            case '_err':
              if (m.e === 'not-found' && code && lookups < NOT_FOUND_RETRIES.length) {
                retrying = true;
                window.setTimeout(() => { if (!settled && !this.closed) go(); }, NOT_FOUND_RETRIES[lookups++]);
                return true;
              }
              fail(m.e === 'full' ? new LinkError('That game already has two players.', 'full')
                : m.e === 'expired' ? codeExpired(code ?? '', false)
                : new LinkError(`No game found with code ${code}. Check the code and try again.`, 'not-found'));
              return true;
          }
          return false;
        }, () => {
          if (retrying) return; // the server closes after "not found"; we're about to ask again
          // Paired, or a host already holding a code: resume the seat. Otherwise give up.
          if (settled || (this.token && !code)) this.reconnect(); else fail(new LinkError(OFFLINE, 'offline'));
        });
      };
      go();
    });
  }

  /** Opens a socket. `control` handles connection-specific messages (returns true when it did). */
  private socket(query: string, control: (m: Control) => boolean, onDrop: () => void) {
    const ws = new WebSocket(relayUrl(query));
    this.ws = ws;
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let m: NetMsg | Control;
      try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      this.lastSeen = performance.now();
      if (m.t.startsWith('_')) {
        const c = m as Control;
        if (control(c)) return;
        switch (c.t) {
          case '_away': this.setStatus('away'); return;
          case '_back': this.setStatus('ok'); return;
          case '_closed': this.lost('opponent gone'); return;
          case '_open': return;
        }
        return;
      }
      const g = m as NetMsg;
      if (g.t === 'ping') return;
      if (g.t === 'bye') { this.lost('bye'); return; }
      if (this.open) this.onMessage(g);
    };
    ws.onclose = () => { if (this.ws === ws && !this.closed) onDrop(); };
  }

  /** Resume the same seat after the socket dropped. */
  private reconnect() {
    if (this.closed) return;
    if (!this.resumeSince) { this.resumeSince = performance.now(); this.retry = 0; }
    if (performance.now() - this.resumeSince > RESUME_FOR) { this.lost('could not resume'); return; }
    if (this.open) this.setStatus('reconnecting');
    const delay = [0, 500, 1000, 2000, 3000][Math.min(this.retry++, 4)];
    window.setTimeout(() => {
      if (this.closed) return;
      // a resume attempt that hangs (flaky network) is abandoned and retried
      const hang = window.setTimeout(() => { const ws = this.ws; if (ws) { ws.onclose = null; ws.close(); } this.reconnect(); }, 8000);
      // A host still waiting says so, with the time left: if the server restarted it recreates the code.
      const waiting = !this.open && this.hostExpires ? `&host=1&left=${Math.max(0, this.hostExpires - Date.now())}` : '';
      this.socket(`resume=${encodeURIComponent(this.code)}&token=${encodeURIComponent(this.token)}${waiting}`, (m) => {
        window.clearTimeout(hang);
        if (m.t === '_resumed') {
          this.resumeSince = 0;
          this.lastSeen = performance.now();
          for (const text of this.outbox.splice(0)) this.ws?.send(text);
          this.setStatus('ok');
          return true;
        }
        if (m.t === '_open') { this.paired?.(); return true; }
        if (m.t === '_err') {
          // A host whose code expired while their phone was asleep: show the expiry, not "left".
          if (this.failFirst) this.failFirst(codeExpired(this.code, true)); else this.lost('seat expired');
          return true;
        }
        if (m.t === '_expired') { this.failFirst?.(codeExpired(this.code, true)); return true; }
        return false;
      }, () => { window.clearTimeout(hang); this.reconnect(); });
    }, delay);
  }

  /** Called on a timer and when the page becomes visible again: a silent socket is a dead one. */
  private checkAlive(woke = false) {
    if (this.closed || this.resumeSince) return;
    const ws = this.ws;
    const dead = !ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING
      || performance.now() - this.lastSeen > (woke ? 12000 : DEAD_AFTER);
    if (!dead) return;
    if (ws) { ws.onclose = null; try { ws.close(); } catch { /* already gone */ } }
    this.reconnect();
  }

  private started() {
    this.lastSeen = performance.now();
    window.clearInterval(this.pinger);
    this.pinger = window.setInterval(() => { this.send({ t: 'ping' }); this.checkAlive(); }, PING_EVERY);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  private setStatus(s: LinkStatus) {
    if (s === this.status) return;
    this.status = s;
    this.onStatus(s);
  }

  private shutdown() {
    this.closed = true;
    this.open = false;
    window.clearInterval(this.pinger);
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  private lost(why = '') {
    if (this.closed) return;
    // Still waiting to be paired: fail the pending host()/join() so the lobby shows the problem.
    if (this.failFirst) { this.failFirst(new LinkError(OFFLINE, 'offline')); return; }
    console.warn('[link] lost:', why);
    this.shutdown();
    try { this.ws?.close(); } catch { /* already gone */ }
    this.onClose();
  }
}
