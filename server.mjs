// Production server: serves the built site (dist/) and the online-play relay at /ws.
// Used by `npm start` on Railway.
import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { attachRelay } from './relay.mjs';

const root = resolve('dist');
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain',
};

// The Django backend (backend/). On Railway: http://<backend service>.railway.internal:<port>
const backend = process.env.BACKEND_URL ? new URL(process.env.BACKEND_URL) : null;
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'te', 'trailer']);

/** Passes /api/* and /admin/* through to Django, keeping the game, API and admin on one origin. */
function proxyApi(req, res) {
  if (!backend) {
    res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"detail":"Accounts are not available right now."}');
    return;
  }
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
  headers.host = backend.host;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';
  headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
  const send = backend.protocol === 'https:' ? httpsRequest : httpRequest;
  const up = send({ hostname: backend.hostname, port: backend.port || undefined, path: req.url, method: req.method, headers, timeout: 20000 }, (r) => {
    const out = {};
    for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k)) out[k] = v;
    out['cache-control'] = r.headers['cache-control'] || 'no-store';
    res.writeHead(r.statusCode || 502, out);
    r.pipe(res);
  });
  up.on('timeout', () => up.destroy(new Error('timeout')));
  up.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end('{"detail":"Could not reach the accounts server. Try again."}');
  });
  req.pipe(up);
}

async function file(path) {
  try { return (await stat(path)).isFile() ? path : null; } catch { return null; }
}

const server = createServer(async (req, res) => {
  if (req.url && /^\/(api|admin)(\/|\?|$)/.test(req.url)) { proxyApi(req, res); return; }
  let url = '/';
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch { /* malformed: serve the app */ }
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
});
attachRelay(server);
server.listen(port, '0.0.0.0', () => console.log(`RACKED on :${port}`));
