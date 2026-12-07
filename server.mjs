// Production server: serves the built site (dist/) and the online-play relay at /ws.
// Used by `npm start` on Railway.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { attachRelay } from './relay.mjs';

const root = resolve('dist');
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain',
};

async function file(path) {
  try { return (await stat(path)).isFile() ? path : null; } catch { return null; }
}

const server = createServer(async (req, res) => {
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
