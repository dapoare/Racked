// Online-play relay: pairs two players by a 5-digit code over WebSocket and forwards
// their messages. Going through our own server (instead of a direct peer-to-peer link)
// means it works on any network, mobile data and strict routers included.
// Used by server.mjs in production and by the Vite dev server (see vite.config.ts).
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';

/** How long a dropped player's seat is held (phone locked, app switched, network change). */
const GRACE_MS = 90_000;
/** Messages held for a player who is reconnecting. */
const QUEUE_MAX = 500;
/** An invite code nobody has used expires after this long. */
export const CODE_TTL = 10 * 60_000;
/** Expired and finished codes are remembered this long, so a late joiner is told the code expired. */
const RETIRED_MS = 60 * 60_000;

/**
 * Wire protocol, all JSON text frames. Server → client control messages start with "_":
 *  connect /ws?host=1                 -> {t:'_code', code, token, ttl}
 *  connect /ws?join=<code>            -> joiner {t:'_open', token}, host {t:'_open'}; or {t:'_err', e:'not-found'|'expired'|'full'}
 *  nobody joins within CODE_TTL       -> host {t:'_expired'}, and the code is retired
 *  connect /ws?resume=<code>&token=…  -> {t:'_resumed', paired}, other side {t:'_back'}; or {t:'_err', e:'expired'}
 *    A host still waiting for an opponent adds &host=1&left=<ms until expiry>: if the server restarted
 *    (a deploy) and lost the code, it is recreated with the same code and token, so a code already
 *    sent to a friend keeps working.
 *  a player's socket drops            -> other side {t:'_away'}; after GRACE_MS without a resume, {t:'_closed'}
 *  {t:'_hb'} every 10 s so clients can tell a dead socket from a quiet one
 *  anything else is forwarded verbatim to the other player (queued while they are away)
 */
export function attachRelay(server, path = '/ws') {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  /** RACKED_CODE_TTL_MS shortens the expiry for testing. */
  const codeTtl = Number(process.env.RACKED_CODE_TTL_MS) || CODE_TTL;
  const rooms = new Map();
  /** code -> when it stopped being usable (expired, cancelled or finished). */
  const retired = new Map();
  const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const newSlot = () => ({ ws: null, token: randomBytes(12).toString('hex'), queue: [], timer: null, left: false });

  server.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url || '/', 'http://local'); } catch { return; }
    if (url.pathname !== path) return; // not ours (e.g. Vite's HMR socket)
    wss.handleUpgrade(req, socket, head, (ws) => connect(ws, url.searchParams));
  });

  function drop(room) {
    if (rooms.get(room.code) !== room) return;
    rooms.delete(room.code);
    retired.set(room.code, Date.now());
    clearTimeout(room.expiry);
    for (const s of room.slots) if (s) { clearTimeout(s.timer); s.ws?.close(); }
  }

  function attach(room, i, ws) {
    const slot = room.slots[i];
    if (slot.ws && slot.ws !== ws) { slot.ws.removeAllListeners('close'); slot.ws.terminate(); }
    slot.ws = ws;
    clearTimeout(slot.timer);
    slot.timer = null;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data, isBinary) => {
      const text = isBinary ? null : data.toString();
      if (text && text.startsWith('{"t":"bye"')) slot.left = true;
      const other = room.slots[1 - i];
      if (!other) return;
      if (other.ws && other.ws.readyState === 1) other.ws.send(data, { binary: isBinary });
      else if (other.queue.length < QUEUE_MAX && text) other.queue.push(text);
    });
    ws.on('close', () => {
      if (slot.ws !== ws) return;
      slot.ws = null;
      const other = room.slots[1 - i];
      if (slot.left || !other) {
        // left on purpose, or a host who never got an opponent: hold the code briefly, then free it
        if (!other) { slot.timer = setTimeout(() => drop(room), slot.left ? 0 : GRACE_MS); return; }
        if (!other.ws) { drop(room); return; }
        send(other.ws, { t: '_closed' });
        drop(room);
        return;
      }
      if (!other.ws) { slot.timer = setTimeout(() => drop(room), GRACE_MS); return; }
      send(other.ws, { t: '_away' });
      slot.timer = setTimeout(() => { send(other.ws, { t: '_closed' }); drop(room); }, GRACE_MS);
    });
  }

  function connect(ws, q) {
    ws.on('error', () => {});
    const resume = q.get('resume'), joinCode = q.get('join');
    if (resume) {
      if (!rooms.has(resume) && q.get('host') === '1') restoreHostRoom(resume, q.get('token'), Number(q.get('left')));
      const room = rooms.get(resume);
      const i = room ? room.slots.findIndex((s) => s && s.token === q.get('token')) : -1;
      if (i < 0) { send(ws, { t: '_err', e: 'expired' }); ws.close(); return; }
      attach(room, i, ws);
      const slot = room.slots[i], other = room.slots[1 - i];
      send(ws, { t: '_resumed', paired: !!other });
      for (const text of slot.queue.splice(0)) ws.send(text);
      if (other?.ws) send(other.ws, { t: '_back' });
      return;
    }
    if (joinCode) {
      const room = rooms.get(joinCode);
      if (!room) { send(ws, { t: '_err', e: retired.has(joinCode) ? 'expired' : 'not-found' }); ws.close(); return; }
      if (room.slots[1]) { send(ws, { t: '_err', e: 'full' }); ws.close(); return; }
      clearTimeout(room.expiry);
      room.slots[1] = newSlot();
      attach(room, 1, ws);
      send(ws, { t: '_open', token: room.slots[1].token });
      if (room.slots[0].ws) send(room.slots[0].ws, { t: '_open' });
      else room.slots[0].queue.push(JSON.stringify({ t: '_open' }));
      return;
    }
    let code;
    do code = String(10000 + Math.floor(Math.random() * 90000)); while (rooms.has(code) || retired.has(code));
    const room = openRoom(code, newSlot(), codeTtl);
    attach(room, 0, ws);
    send(ws, { t: '_code', code, token: room.slots[0].token, ttl: codeTtl });
  }

  function openRoom(code, hostSlot, ttl) {
    const room = { code, slots: [hostSlot, null], expiry: null };
    rooms.set(code, room);
    // Unused codes expire: the host is told, so their screen stops showing a live code.
    room.expiry = setTimeout(() => {
      if (room.slots[1]) return;
      send(room.slots[0].ws, { t: '_expired' });
      drop(room);
    }, ttl);
    return room;
  }

  /** After a restart: give a waiting host back their code (see the protocol note above). */
  function restoreHostRoom(code, token, left) {
    if (!/^\d{5}$/.test(code) || !/^[0-9a-f]{24}$/.test(token || '') || retired.has(code)) return;
    if (!(left > 0)) { retired.set(code, Date.now()); return; } // it would have expired by now
    openRoom(code, { ...newSlot(), token }, Math.min(left, codeTtl));
  }

  // Heartbeat both ways: ping/pong drops dead sockets, _hb lets clients notice a dead link.
  const sweep = setInterval(() => {
    const old = Date.now() - RETIRED_MS;
    for (const [code, at] of retired) if (at < old) retired.delete(code);
    for (const ws of wss.clients) {
      if (ws.alive === false) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
      send(ws, { t: '_hb' });
    }
  }, 10_000);
  server.on('close', () => clearInterval(sweep));
}
