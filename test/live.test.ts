import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLive } from '../src/checker.ts';
import { Engine } from '../src/engine.ts';
import { Router, RouterError } from '../src/router.ts';

type Handler = (endpoint: string, body: any, nth: number) => { status?: number; body?: unknown; headers?: Record<string, string>; hang?: boolean };
/** A pretend Produck that can be slow, busy, broken or honest. */
function pretend(handler: Handler): { router: Router; calls: string[] } {
  const calls: string[] = [];
  const router = new Router({
    key: 'pretend', timeoutMs: 40, pauseMs: 1,
    fetch: (async (url: string, init: RequestInit) => {
      const endpoint = String(url).split('/v1/')[1] as string;
      const body = JSON.parse(String(init.body));
      calls.push(`${endpoint} ${body.route_id ?? body.provider ?? '*'}`);
      const plan = handler(endpoint, body, calls.length);
      if (plan.hang) await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
      return new Response(JSON.stringify(plan.body ?? {}), { status: plan.status ?? 200, headers: plan.headers ?? {} });
    }) as unknown as typeof fetch,
  });
  return { router, calls };
}
const ROUTES: Record<string, object[]> = {
  forge: [
    { routeId: 'find', method: 'GET', path: '/search/repositories' }, { routeId: 'tagged', method: 'GET', path: '/repos/{owner}/{repo}/releases/tags/{tag}' },
    { routeId: 'releases', method: 'GET', path: '/repos/{owner}/{repo}/releases' },
  ],
  holes: [{ routeId: 'query', method: 'POST', path: '/v1/query' }],
};
const good: Handler = (endpoint, body) => {
  if (endpoint === 'search') return { body: { candidates: body.provider ? ROUTES[body.provider] : [{ provider: /vulnerab/.test(body.query) ? 'holes' : 'forge' }] } };
  if (body.route_id === 'find') return { body: { data: { items: [{ name: 'other', full_name: 'x/other' }, { name: 'next.js', full_name: 'vercel/next.js', language: 'JavaScript', html_url: 'https://github.com/vercel/next.js' }] } } };
  if (body.route_id === 'releases') return { body: { data: [{ tag_name: 'v16.0.0', published_at: '2025-10-21T00:00:00Z', html_url: 'r16' }, { tag_name: 'v15.5.0', published_at: '2025-08-01T00:00:00Z', html_url: 'r15' }] } };
  return { body: { data: { vulns: [{ id: 'HOLE-1', summary: 'Bad thing', published: '2025-12-01T00:00:00Z', affected: [{ ranges: [{ events: [{ fixed: '15.5.7' }] }] }] }] } } };
};
const engine = new Engine([]);

test('one statement is settled by several services, each picked by searching for the job', async () => {
  const { router, calls } = pretend(good);
  const live = await checkLive(engine, router, 'The latest version of Next.js is 15.5.0');
  assert.equal(live.verdict, 'was_true');
  assert.match(live.summary, /2025-10-21.*16\.0\.0/);
  assert.equal(live.instead, '16.0.0');
  assert.deepEqual(live.steps.map((step) => [step.service, step.ok]), [['forge', true], ['forge', true], ['holes', true]]);
  assert.ok(calls.includes('search *') && !calls.some((call) => call.includes('tagged')));
});
test('a version with holes is not called safe', async () => {
  const live = await checkLive(engine, pretend(good).router, 'next 15.5.0 has no known vulnerabilities');
  assert.equal(live.verdict, 'was_true');
  assert.match(live.summary, /Not since 2025-12-01/);
});
test('a dead service is reported as not checked, never as a no or as safe', async () => {
  for (const status of [500, 401]) {
    const { router } = pretend((endpoint, body, nth) => (body.route_id === 'query' ? { status } : good(endpoint, body, nth)));
    const live = await checkLive(engine, router, 'next 15.5.0 has no known vulnerabilities');
    assert.equal(live.verdict, 'unchecked');
    assert.match(live.summary, /Don’t read that as safe/);
    assert.ok(live.steps.some((step) => !step.ok) && live.steps.some((step) => step.ok));
  }
});
test('a busy service is tried once more, and the second try is recorded', async () => {
  let first = true;
  const { router } = pretend((endpoint, body, nth) => { if (body.route_id === 'releases' && first) { first = false; return { status: 429, headers: { 'retry-after': '0' } }; } return good(endpoint, body, nth); });
  const live = await checkLive(engine, router, 'The latest version of Next.js is 16.0.0');
  assert.equal(live.verdict, 'still_true');
  assert.equal(live.steps.find((step) => step.job === 'List its releases')?.tries, 2);
});
test('a service that hangs is given up on after two tries', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => (body.route_id === 'releases' ? { hang: true } : good(endpoint, body, nth)));
  const live = await checkLive(engine, router, 'The latest version of Next.js is 16');
  assert.equal(live.verdict, 'unchecked');
  assert.match(live.steps.find((step) => !step.ok)?.note ?? '', /too long/);
  assert.equal(calls.filter((call) => call === 'call releases').length, 2);
});
test('a refusal is not repeated, and the next route is used instead', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => {
    if (endpoint === 'search' && body.provider === 'forge') return { body: { candidates: [{ routeId: 'old', method: 'GET', path: '/old/{owner}/{repo}/releases' }, ...ROUTES['forge']!] } };
    if (body.route_id === 'old') return { status: 404 };
    return good(endpoint, body, nth);
  });
  const live = await checkLive(engine, router, 'The latest version of Next.js is 16');
  assert.equal(live.verdict, 'still_true');
  assert.equal(calls.filter((call) => call === 'call old').length, 1);
  assert.match(live.steps.find((step) => step.job === 'List its releases')?.picked ?? '', /choice 2/);
});
test('the same question again costs nothing', async () => {
  const { router, calls } = pretend(good);
  await checkLive(engine, router, 'The latest version of Next.js is 16');
  const before = calls.length;
  await checkLive(engine, router, 'The latest version of Next.js is 16');
  assert.equal(calls.length, before);
});
test('without a key, or once the day is spent, nothing is sent', async () => {
  const off = await checkLive(engine, new Router({ key: undefined, fetch: (() => { throw new Error('sent'); }) as unknown as typeof fetch }), 'The latest version of Next.js is 16');
  assert.equal(off.verdict, 'unchecked');
  const spent = new Router({ key: 'x', perDay: 0, fetch: (() => { throw new Error('sent'); }) as unknown as typeof fetch });
  await assert.rejects(spent.run('job', {}, () => ({}), (body) => body), (error: unknown) => error instanceof RouterError && error.trouble === 'spent');
});
