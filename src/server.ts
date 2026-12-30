import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, limiter } from './app.ts';
import { load } from './load.ts';
import { Router } from './router.ts';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const port = Number(process.env['PORT'] ?? 4747);
// The key is read from the environment and never leaves this process.
const app = createApp(load(), new Router({ key: process.env['PRODUCK_API_KEY'], base: process.env['PRODUCK_BASE'], perDay: Number(process.env['LIVE_PER_DAY'] ?? 300) }), limiter(Number(process.env['LOOKUPS_PER_MINUTE'] ?? 120)));

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/mcp')) {
      const parts: Buffer[] = [];
      let size = 0;
      for await (const part of req) { size += (part as Buffer).length; if (size > 100_000) { res.writeHead(413).end(); return; } parts.push(part as Buffer); }
      const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(parts);
      const reply = await app(new Request(url, { method: req.method ?? 'GET', headers: Object.entries(req.headers).filter((pair): pair is [string, string] => typeof pair[1] === 'string'), ...(body ? { body } : {}) }));
      res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
      return;
    }
    const file = normalize(join(WEB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(WEB)) { res.writeHead(404).end(); return; }
    const data = await readFile(file).catch(() => null);
    res.writeHead(data ? 200 : 404, { 'content-type': data ? TYPES[extname(file)] ?? 'application/octet-stream' : 'text/plain' }).end(data ?? 'Not found');
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Something broke on our side. Try again.' }));
  }
}).listen(port, () => console.log(`Still True is on http://localhost:${port}`));
