// Local dev server: static files + /api/* with Vercel-style req.query / req.body / res.status().json().
// shortcut: no HTTPS. Desktop localhost counts as secure (camera works); for a phone, deploy to Vercel instead.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const ROOT = import.meta.dirname;
const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (obj) => (res.setHeader('Content-Type', 'application/json'), res.end(JSON.stringify(obj)));

  if (url.pathname.startsWith('/api/')) {
    let body = '';
    for await (const chunk of req) body += chunk;
    req.query = Object.fromEntries(url.searchParams);
    try {
      req.body = body ? JSON.parse(body) : undefined;
    } catch {
      return res.status(400).json({ error: 'invalid JSON' });
    }
    const name = url.pathname.slice(5).replace(/[^a-z]/g, '');
    const mod = await import(`./api/${name}.js`).catch(() => null);
    if (!mod) return res.status(404).json({ error: 'no such api' });
    return mod.default(req, res);
  }

  const path = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT + sep) || path.split('/').some((part) => part.startsWith('.'))) {
    return res.status(403).end(); // no path traversal, no dotfiles (.env)
  }
  try {
    const data = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.end(data);
  } catch {
    res.status(404).end('Not found');
  }
}).listen(PORT, () => console.log(`AiLine dev server: http://localhost:${PORT}  (demo: /?demo=1)`));
