// Production static server for the built site (dist/). Used by `npm start` on Railway.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve('dist');
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain',
};

/**
 * TURN relay credentials for online play, served at /ice. Without a relay, players on
 * mobile data or strict routers often cannot link up. Configure one of:
 *  - Cloudflare TURN (free tier): CF_TURN_KEY_ID + CF_TURN_API_TOKEN
 *  - Metered TURN: METERED_DOMAIN (e.g. racked.metered.live) + METERED_API_KEY
 * Credentials are short-lived and cached here for an hour.
 */
let iceCache = { at: 0, servers: [] };
async function fetchIce() {
  const { CF_TURN_KEY_ID: id, CF_TURN_API_TOKEN: tok, METERED_DOMAIN: md, METERED_API_KEY: mk } = process.env;
  if (id && tok) {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 7200 }),
    });
    if (!r.ok) throw new Error(`Cloudflare TURN ${r.status}`);
    const d = await r.json();
    const list = [].concat(d.iceServers || []);
    // browsers stall on port 53, so drop those entries
    return list.map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) })).filter((s) => s.urls.length);
  }
  if (md && mk) {
    const r = await fetch(`https://${md}/api/v1/turn/credentials?apiKey=${encodeURIComponent(mk)}`);
    if (!r.ok) throw new Error(`Metered TURN ${r.status}`);
    return await r.json();
  }
  return [];
}
async function ice() {
  if (Date.now() - iceCache.at < 3600_000) return iceCache.servers;
  try { iceCache = { at: Date.now(), servers: await fetchIce() }; } catch (e) { console.warn('[ice]', e.message); return iceCache.servers; }
  return iceCache.servers;
}

async function file(path) {
  try { return (await stat(path)).isFile() ? path : null; } catch { return null; }
}

createServer(async (req, res) => {
  let url = '/';
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { /* malformed: serve the app */ }
  if (url === '/ice') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ iceServers: await ice() }));
    return;
  }
  const safe = normalize(url).replace(/^([/\\]*\.\.)+/, '');
  let path = await file(join(root, safe)) || await file(join(root, safe, 'index.html'));
  if (!path || !path.startsWith(root)) path = join(root, 'index.html');
  try {
    const body = await readFile(path);
    const hashed = path.includes(`${join(root, 'assets')}`);
    res.writeHead(200, {
      'Content-Type': types[extname(path)] || 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(500).end('Server error');
  }
}).listen(port, '0.0.0.0', () => console.log(`RACKED on :${port}`));
