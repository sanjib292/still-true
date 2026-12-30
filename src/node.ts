import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp, limiter } from './app.ts';
import { load } from './load.ts';
import { loadRecorded } from './recorded.ts';
import { Router } from './router.ts';

const env = (name: string, otherwise: number): number => Number(process.env[name] ?? otherwise);

/** The app as a plain Node request handler. The key is read from the environment and never leaves this process. */
export function createHandler(): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  // On Vercel each running copy counts for itself and starts at zero, so each gets a small share.
  const router = new Router({ key: process.env['PRODUCK_API_KEY'], base: process.env['PRODUCK_BASE'], perDay: env('LIVE_PER_DAY', process.env['VERCEL'] ? 60 : 300) });
  const app = createApp(load(), router, limiter(env('LOOKUPS_PER_MINUTE', 120)), limiter(20), loadRecorded());
  return async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const parts: Buffer[] = [];
      let size = 0;
      for await (const part of req) { size += (part as Buffer).length; if (size > 100_000) { res.writeHead(413).end(); return; } parts.push(part as Buffer); }
      const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(parts);
      const reply = await app(new Request(url, { method: req.method ?? 'GET', headers: Object.entries(req.headers).filter((pair): pair is [string, string] => typeof pair[1] === 'string'), ...(body ? { body } : {}) }));
      res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer()));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Something broke on our side. Try again.' }));
    }
  };
}
