import type { Engine, Role } from './engine.ts';
import { checkLive, needsLive } from './checker.ts';
import { answer } from './mcp.ts';
import { complete, savedAnswer, type Recorded } from './recorded.ts';
import { makers } from './makers.ts';
import { readPages } from './pages.ts';
import { Router } from './router.ts';

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' };
const LONGEST = 400;

/** A gentle limit for each visitor, so one script cannot take the engine from everybody. */
export function limiter(perMinute: number, now = Date.now): (who: string) => boolean {
  const seen = new Map<string, { count: number; until: number }>();
  return (who) => {
    const time = now();
    if (seen.size > 5000) for (const [key, entry] of seen) if (entry.until < time) seen.delete(key);
    const entry = seen.get(who);
    if (!entry || entry.until < time) { seen.set(who, { count: 1, until: time + 60_000 }); return true; }
    return ++entry.count <= perMinute;
  };
}

/** Takes a web Request and gives a web Response, so it runs on Node and on any host. */
export function createApp(engine: Engine, router = new Router({ key: undefined }), allow = limiter(120), allowLive = limiter(20), recorded: Recorded = {}, pages = readPages): (request: Request) => Promise<Response> {
  const json = (body: unknown, status = 200, more: Record<string, string> = {}): Response => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...more } });
  const problem = (status: number, message: string, more: Record<string, string> = {}): Response => json({ error: message }, status, more);
  return async (request) => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id' } });
    const who = (request.headers.get('x-forwarded-for') ?? 'local').split(',')[0]?.trim() || 'local';
    if (!allow(who)) return problem(429, 'That is more than 120 lookups in a minute. Wait a minute and try again.', { 'retry-after': '60' });

    if (path === '/mcp') {
      if (request.method !== 'POST') return problem(405, 'Send MCP messages with POST.', { allow: 'POST' });
      const body = await request.text();
      if (body.length > 20_000) return problem(413, 'That message is too long.');
      let message: unknown;
      try { message = JSON.parse(body); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That is not valid JSON.' } }, 400); }
      const reply = await answer(engine, router, message as Parameters<typeof answer>[2], () => allowLive(who), recorded);
      return reply ? json(reply) : new Response(null, { status: 202 });
    }
    if (request.method !== 'GET') return problem(405, 'Use GET.', { allow: 'GET' });
    const text = (name: string): string => (url.searchParams.get(name) ?? '').trim();
    const cache = { 'cache-control': 'public, max-age=300' };
    if (path === '/api/find' || path === '/api/check') {
      const name = path === '/api/find' ? 'q' : 'claim';
      const input = text(name);
      if (!input) return problem(400, `Add ?${name}= with ${name === 'q' ? 'a question' : 'a statement'}.`);
      if (input.length > LONGEST) return problem(400, `Keep it under ${LONGEST} characters.`);
      if (name === 'claim') return json(needsLive(input) ? { verdict: 'pending' } : engine.check(input), 200, cache);
      const since = text('changedSince');
      if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return problem(400, 'Write changedSince as YYYY-MM-DD.');
      const role = text('role');
      const freshness = text('freshness');
      if (role && !['builder', 'buyer', 'security'].includes(role)) return problem(400, 'Use builder, buyer or security as the role.');
      if (freshness && !/^\d{4}-\d{2}-\d{2}$/.test(freshness)) return problem(400, 'Write freshness as YYYY-MM-DD: only pages edited since that day.');
      return json({ ...engine.find(input, since ? { changedSince: since } : {}), links: engine.links(input, { ...(role ? { role: role as Role } : {}), ...(freshness ? { freshness } : {}) }) }, 200, cache);
    }
    if (path === '/api/live') {
      const input = text('claim');
      if (!input || input.length > LONGEST) return problem(400, `Add ?claim= with a statement under ${LONGEST} characters.`);
      if (!allowLive(who)) return problem(429, 'That is more than 20 live checks in a minute. Wait a minute and try again.', { 'retry-after': '60' });
      // Opening the page shows saved answers for its web searches, so visits don't use up the credits. Releases and security holes cost none and stay live.
      const opening = text('opening') === '1' && !needsLive(input) ? savedAnswer(input, recorded, 'opening') : null;
      const live = opening ?? (await checkLive(engine, router, input, undefined, recorded, pages));
      // A full answer may be shared for an hour, or a day when a maker's site was read, which also saves credits. One where a backup had to answer is kept for five minutes, and one with a failed service is always asked again.
      // A saved answer for the opening page only changes with a new version of the site.
      return json(live, 200, { 'cache-control': opening ? 'public, max-age=60, s-maxage=86400' : !live.saved && (complete(live) || !live.steps.length) ? `public, max-age=60, s-maxage=${live.steps.some((step) => !step.ok) ? 300 : live.run ? 86_400 : 3600}` : 'no-store' });
    }
    if (path === '/api/inspect') {
      const page = engine.inspect(text('url'), text('query').slice(0, LONGEST));
      return page ? json(page, 200, cache) : problem(404, 'That page is not one of the docs we read.');
    }
    if (path === '/api/open') {
      const found = engine.open(text('slice_id') || text('id'));
      return found ? json(found, 200, cache) : problem(404, 'No line has that id. Ids change when a page changes, so search again.');
    }
    if (path === '/api/about') return json({ ...engine.stats, live: router.on, makers, sources: engine.sources, recent: engine.recent() }, 200, cache);
    return problem(404, 'Nothing lives at this address.');
  };
}
