import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkLive, packageOf, stillRepeating } from '../src/checker.ts';
import { Engine } from '../src/engine.ts';
import { loadRecorded, nameOf, EXAMPLES, orSaved } from '../src/recorded.ts';
import { Router, RouterError } from '../src/router.ts';
import { sayLive } from '../src/speak.ts';

type Handler = (endpoint: string, body: any, nth: number) => { status?: number; body?: unknown; headers?: Record<string, string>; hang?: boolean };
/** A pretend Produck that can be slow, busy, broken or honest. */
function pretend(handler: Handler, now: () => number = Date.now): { router: Router; calls: string[] } {
  const calls: string[] = [];
  const router = new Router({
    key: 'pretend', now, timeoutMs: 40, pauseMs: 1,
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
const route = (routeId: string, method: string, path: string, fields: string[] = [], auth_status = 'public') => ({ routeId, method, path, auth_status, card: { requestBody: { properties: Object.fromEntries(fields.map((name) => [name, {}])) } } });
const ROUTES: Record<string, object[]> = {
  locked: [route('locked', 'GET', '/projects/{owner}/{repo}/releases', [], 'connect_required')],
  forge: [route('find', 'GET', '/search/repositories'), route('list', 'GET', '/repos/{owner}/{repo}/releases', [], 'connect_required'), route('latest', 'GET', '/repos/{owner}/{repo}/releases/latest')],
  holes: [route('query', 'POST', '/v1/query', ['package', 'version'])],
  web: [route('web', 'POST', '/search', ['query', 'max_results'], 'instant')], web2: [route('web2', 'POST', '/search', ['query', 'numResults', 'contents'], 'instant')],
};
/** Same shapes as the real replies seen on 30 December: the service's own status and body sit inside. */
const inner = (body: unknown, status = 200) => ({ body: { status, headers: {}, body, body_truncated: false } });
const good: Handler = (endpoint, body) => {
  if (endpoint === 'search' && body.provider) return { body: { mode: 'routes', candidates: ROUTES[body.provider] } };
  if (endpoint === 'search') return { body: { mode: 'providers', providers: (/vulnerab/.test(body.query) ? ['holes'] : /web/.test(body.query) ? ['web', 'web2'] : ['locked', 'forge']).map((id) => ({ id, name: id })) } };
  if (body.route_id === 'find') return inner({ items: [{ name: 'other', full_name: 'x/other' }, { name: 'lamplight', full_name: 'acme/lamplight', language: 'JavaScript', html_url: 'https://github.com/acme/lamplight' }] });
  if (body.route_id === 'latest') return inner({ tag_name: 'v16.0.0', published_at: '2025-10-21T00:00:00Z', html_url: 'r16', body: 'Release notes', data: 'never opened' });
  if (body.route_id === 'query') return inner({ vulns: [{ id: 'HOLE-1', summary: 'Bad thing', published: '2025-12-01T00:00:00Z', affected: [{ ranges: [{ events: [{ fixed: '15.5.7' }] }] }] }] });
  return inner({ results: [
    { url: 'https://old.example/a', title: 'Old', content: 'Workers on the paid plan can be up to 10 MB in size.' },
    { url: 'https://new.example/b', title: 'New', content: 'It was 10 MB for a Worker on the paid plan. Now a Worker can be 64 MB.' },
    { url: 'javascript:alert(1)', title: 'Bad', content: 'Worker paid plan 10 MB' },
  ] });
};
const engine = new Engine([]);

test('one statement is settled by several services, each picked by searching for the job', async () => {
  const { router, calls } = pretend(good);
  const live = await checkLive(engine, router, 'The latest version of Lamplight is 15.5.0');
  assert.equal(live.verdict, 'says_otherwise');
  assert.match(live.summary, /latest release is 16\.0\.0.*15\.5\.0 also has 1 known security hole/);
  assert.deepEqual(live.swap, { from: '15.5.0', to: '16.0.0' });
  assert.deepEqual(live.steps.map((step) => [step.service, step.ok]), [['forge', true], ['forge', true], ['holes', true]]);
  assert.deepEqual(live.steps[1]?.passed, ['locked needs an account']);
  assert.ok(!calls.includes('call list') && !calls.includes('call locked'));
});
test('a version with holes is not called safe', async () => {
  const live = await checkLive(engine, pretend(good).router, 'lamplight 15.5.0 has no known vulnerabilities');
  assert.equal(live.verdict, 'says_otherwise');
  assert.match(live.summary, /1 known security hole\. 15\.5\.7 fixes it/);
  assert.deepEqual(live.swap, { from: 'no known vulnerabilities', to: '1 known security hole' });
});
test('a dead service is reported as not checked, never as a no or as safe', async () => {
  for (const broken of [{ status: 500 }, { status: 401 }, inner({}, 502), inner({ message: 'no' }, 400)]) {
    const { router } = pretend((endpoint, body, nth) => (body.route_id === 'query' ? broken : good(endpoint, body, nth)));
    const live = await checkLive(engine, router, 'lamplight 15.5.0 has no known vulnerabilities');
    assert.equal(live.verdict, 'unchecked');
    assert.match(live.summary, /Don’t read that as safe/);
    assert.ok(live.steps.some((step) => !step.ok) && live.steps.some((step) => step.ok));
  }
});
test('a busy service is tried once more, and the second try is recorded', async () => {
  let first = true;
  const { router } = pretend((endpoint, body, nth) => { if (body.route_id === 'latest' && first) { first = false; return { status: 429, headers: { 'retry-after': '0' } }; } return good(endpoint, body, nth); });
  const live = await checkLive(engine, router, 'The latest version of Lamplight is 16.0.0');
  assert.equal(live.verdict, 'still_true');
  assert.equal(live.steps.find((step) => step.job === 'Latest release')?.tries, 2);
});
test('a service that hangs is given up on after two tries', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => (body.route_id === 'latest' ? { hang: true } : good(endpoint, body, nth)));
  const live = await checkLive(engine, router, 'The latest version of Lamplight is 16');
  assert.equal(live.verdict, 'unchecked');
  assert.match(live.steps.find((step) => !step.ok)?.note ?? '', /too long/);
  assert.equal(calls.filter((call) => call === 'call latest').length, 2);
});
test('a refusal is not repeated, and the next route is used instead', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => {
    if (endpoint === 'search' && body.provider === 'forge') return { body: { candidates: [route('old', 'GET', '/old/{owner}/{repo}/releases'), ...ROUTES['forge']!] } };
    if (body.route_id === 'old') return inner({ message: 'Not Found' }, 404);
    return good(endpoint, body, nth);
  });
  const live = await checkLive(engine, router, 'The latest version of Lamplight is 16');
  assert.equal(live.verdict, 'still_true');
  assert.equal(calls.filter((call) => call === 'call old').length, 1);
  assert.match(live.steps.find((step) => step.job === 'Latest release')?.passed.join() ?? '', /forge has no record of this/);
});
test('the same question again costs nothing', async () => {
  const { router, calls } = pretend(good);
  await checkLive(engine, router, 'The latest version of Lamplight is 16');
  const before = calls.length;
  await checkLive(engine, router, 'The latest version of Lamplight is 16');
  assert.equal(calls.length, before);
});
test('without a key, or once the day is spent, nothing is sent', async () => {
  const off = await checkLive(engine, new Router({ key: undefined, fetch: (() => { throw new Error('sent'); }) as unknown as typeof fetch }), 'The latest version of Lamplight is 16');
  assert.equal(off.verdict, 'unchecked');
  const spent = new Router({ key: 'x', perDay: 0, fetch: (() => { throw new Error('sent'); }) as unknown as typeof fetch });
  await assert.rejects(spent.run('job', {}, () => ({}), (body) => body), (error: unknown) => error instanceof RouterError && error.trouble === 'spent');
});
test('pages that still give the old figure are named, and pages that also give the new one are not', async () => {
  const seen = stillRepeating([
    { url: 'https://old.example/a', site: 'old.example', title: '', text: 'Hello there. Workers on the paid plan can be up to 10 MB in size.' },
    { url: 'https://new.example/b', site: 'new.example', title: '', text: 'It was 10 MB for a Worker on the paid plan. Now a Worker can be 64 MB.' },
    { url: 'https://off.example/c', site: 'off.example', title: '', text: 'Upload images of up to 10 MB each.' },
  ], 'A Worker on the paid plan can be up to 10 MB', 'Worker size: 64 MB');
  assert.deepEqual(seen.map((entry) => entry.site), ['old.example']);
});
test('a statement the docs do not cover gets pages to read, from the next service if the first fails', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => (body.route_id === 'web' ? inner({}, 400) : good(endpoint, body, nth)));
  const live = await checkLive(engine, router, 'A Worker on the paid plan can be 10 MB');
  assert.equal(live.verdict, null);
  assert.deepEqual(live.reading.map((page) => page.site), ['old.example', 'new.example']);
  assert.ok(calls.includes('call web2'));
});
test('a project nobody has heard of is not found, which is not the same as a dead service', async () => {
  const live = await checkLive(engine, pretend(good).router, 'The latest version of Zzyzxlib is 4');
  assert.equal(live.verdict, 'not_found');
  assert.ok(live.steps.every((step) => step.ok));
});
test('a package is looked up under the name it is published by', () => {
  const repo = (owner: string, name: string, language: string) => ({ owner, repo: name, language, url: '' });
  assert.equal(packageOf('Docker Compose', '5.8.1', repo('docker', 'compose', 'Go')).name, 'github.com/docker/compose/v5');
  assert.equal(packageOf('Tailwind CSS', '4.1.0', repo('tailwindlabs', 'tailwindcss', 'TypeScript')).name, 'tailwindcss');
  assert.equal(packageOf('Next.js', '15.0.0', null).name, 'next');
  assert.equal(packageOf('Django', '5.0.1', repo('django', 'django', 'Python')).ecosystem, 'PyPI');
});
test('an empty answer for a package nobody can confirm is not called safe', async () => {
  const { router } = pretend((endpoint, body, nth) => (body.route_id === 'query' ? inner({}) : good(endpoint, body, nth)));
  const live = await checkLive(engine, router, 'nxet 15.5.0 has no known vulnerabilities');
  assert.equal(live.verdict, 'unchecked');
  assert.match(live.summary, /exact package name/);
});
test('when a service gets busy its last good answer is used, and marked as old', async () => {
  let clock = 0;
  let busy = false;
  const { router } = pretend((endpoint, body, nth) => (busy && endpoint === 'call' ? inner({ message: 'rate limit' }, 403) : good(endpoint, body, nth)), () => clock);
  await checkLive(engine, router, 'The latest version of Lamplight is 16');
  busy = true;
  clock = 30 * 60_000;
  const live = await checkLive(engine, router, 'The latest version of Lamplight is 16');
  assert.equal(live.verdict, 'still_true');
  const last = live.steps.find((step) => step.job === 'Latest release');
  assert.deepEqual([last?.old, last?.at, last?.tries], [true, new Date(0).toISOString(), 2]);
});
test('a known project skips the search, and npm stands in when the release service is busy', async () => {
  const { router, calls } = pretend((endpoint, body, nth) => (body.route_id === 'latest' ? inner({ message: 'rate limit' }, 403) : good(endpoint, body, nth)));
  const live = await checkLive(engine, router, 'The latest version of Next.js is 15.5.0', async () => '16.5.3');
  assert.ok(!calls.includes('call find'));
  assert.deepEqual(live.swap, { from: '15.5.0', to: '16.5.3' });
  assert.deepEqual(live.steps.filter((step) => /release/.test(step.job)).map((step) => [step.service, step.ok, step.covered]), [['forge', false, 'npm'], ['npm', true, '']]);
  const none = await checkLive(engine, router, 'The latest version of Next.js is 15.5.0', async () => null);
  assert.equal(none.verdict, 'unchecked');
});

test('a saved answer is used only when a service fails, and never called live', async () => {
  const say = 'lamplight 15.5.0 has no known vulnerabilities';
  const good1 = await checkLive(engine, pretend(good).router, say);
  const recorded = { [nameOf(`${say}.`)]: good1 };
  assert.equal((await checkLive(engine, pretend(good).router, say, undefined, recorded)).saved, undefined);
  const down = await checkLive(engine, pretend(() => ({ status: 503 })).router, say, async () => null, recorded);
  assert.ok(down.saved && down.steps.every((step) => step.old));
  assert.match(down.summary, /^Saved answer from /);
  assert.match(sayLive(down), /Not live\. Saved answer/);
  assert.doesNotMatch(sayLive(down), /Asked .* live at/);
  assert.equal((await checkLive(engine, pretend(() => ({ status: 503 })).router, 'lamplight 15.4.0 has no known vulnerabilities', async () => null, recorded)).saved, undefined);
  assert.equal(orSaved(down, 'constructor', recorded), down);
});
test('every example has a real saved answer', () => {
  const recorded = loadRecorded();
  for (const statement of EXAMPLES) assert.ok(recorded[nameOf(statement)]?.steps.every((step) => step.ok && !step.old && step.at.startsWith('20')), statement);
});
