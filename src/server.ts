import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from './node.ts';

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const port = Number(process.env['PORT'] ?? 4747);
const handle = createHandler();

createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (path.startsWith('/api/') || path.startsWith('/mcp')) return void handle(req, res);
  const file = normalize(join(WEB, path === '/' ? 'index.html' : path));
  const data = file.startsWith(WEB) ? await readFile(file).catch(() => null) : null;
  res.writeHead(data ? 200 : 404, { 'content-type': data ? TYPES[extname(file)] ?? 'application/octet-stream' : 'text/plain' }).end(data ?? 'Not found');
}).listen(port, () => console.log(`Still True is on http://localhost:${port}`));
