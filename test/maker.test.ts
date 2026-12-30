import assert from 'node:assert/strict';
import { test } from 'node:test';
import { program, type ChainOutput, type ChainPage } from '../src/chain.ts';
import { checkLive as check, readRun } from '../src/checker.ts';
import { Engine } from '../src/engine.ts';
import { from, judgeMaker, speaksToday } from '../src/makerdocs.ts';
import { makerOf } from '../src/makers.ts';
import { createApp } from '../src/app.ts';
import { nameOf } from '../src/recorded.ts';
import { loadRecorded } from '../src/recorded.ts';
import { pagesFor, readPages } from '../src/pages.ts';
import { Router } from '../src/router.ts';
import { sayLive } from '../src/speak.ts';

/** No test may read a real page. */
const checkLive = (engine: Engine, router: Router, say: string, pages: typeof readPages = async () => []) => check(engine, router, say, undefined, {}, pages);

const INPUT = { subject: 'An S3 object can be up to', docs: ['docs.aws.amazon.com'], news: ['aws.amazon.com'] };
type Reply = (id: string, nth: number, body: any) => object;
/** Runs the program we send to Produck against a pretend router. */
async function run(reply: Reply, input = INPUT): Promise<{ out: ChainOutput; calls: { id: string; body: any }[] }> {
  const calls: { id: string; body: any }[] = [];
  const routes: Record<string, object[]> = {
    songs: [{ routeId: 'songs', method: 'GET', path: '/v1/search', auth_status: 'public' }],
    locked: [{ routeId: 'locked', method: 'POST', path: '/search', auth_status: 'connect_required' }],
    wide: [{ routeId: 'wide', method: 'POST', path: '/search', auth_status: 'instant' }],
    exact: [{ routeId: 'exact', method: 'POST', path: '/search', auth_status: 'instant' }],
  };
  const fields: Record<string, string[]> = { wide: ['query', 'max_results'], exact: ['query', 'includeDomains'] };
  const produck = {
    search: async (_: string, { provider }: { provider?: string }) => (provider ? { candidates: routes[provider] } : { providers: Object.keys(routes).map((id) => ({ id, name: id })) }),
    getRoute: async (id: string) => ({ card: { requestBody: { properties: Object.fromEntries(fields[id]!.map((name) => [name, {}])) } } }),
    call: async ({ route_id, body }: { route_id: string; body: any }) => { calls.push({ id: route_id, body }); return reply(route_id, calls.filter(({ id }) => id === route_id).length, body); },
  };
  const out = await (new Function('produck', `return (${program(input)})()`)(produck) as Promise<ChainOutput>);
  return { out, calls };
}
const found = { status: 200, body: { results: [{ url: 'https://docs.aws.amazon.com/s3', title: 'S3', highlights: ['An S3 object can be up to 50 TB.'] }] } };

test('the program picks the service that can stay on one site, and says why it skipped others', async () => {
  const { out, calls } = await run(() => found);
  assert.deepEqual(calls.map(({ id }) => id), ['exact', 'exact']);
  assert.deepEqual(calls[0]!.body.includeDomains, ['docs.aws.amazon.com']);
  assert.deepEqual(out.skipped.sort(), ['locked needs an account', 'songs does not search the web']);
  assert.deepEqual(out.calls.map(({ job, ok, tries }) => [job, ok, tries]), [['docs', true, 1], ['news', true, 1]]);
});
test('a fault is tried once more, then the next service is used', async () => {
  const { out } = await run((id) => (id === 'exact' ? { status: 503, body: {} } : found));
  assert.ok(out.calls.every((call) => call.ok && call.service === 'wide' && call.tries === 1));
  const again = await run((_, nth) => (nth <= 2 ? { status: 429, body: {} } : found));
  assert.deepEqual(again.out.calls.map(({ service, tries }) => [service, tries]), [['exact', 2], ['exact', 2]]);
});
test('used up credits are reported as that, without a second try on the same service', async () => {
  const { out, calls } = await run(() => ({ error: 'out_of_credits' }));
  assert.ok(out.calls.every((call) => !call.ok && call.status === 402));
  assert.equal(calls.length, 4);
  const live = readRun(makerOf('An S3 object can be up to 5 TB')!, out, 'An S3 object can be up to 5 TB', '2026-12-31T00:00:00.000Z');
  assert.equal(live.verdict, 'unchecked');
  assert.match(live.summary, /credits/);
});
test('a 200 without results is a fault, not an empty answer', async () => {
  const { out } = await run(() => ({ status: 200, body: {} }));
  assert.ok(out.calls.every((call) => !call.ok && call.status === 502));
});
test('a statement cannot become part of the program', async () => {
  const subject = '"}; throw new Error("in"); const x = {"a": "$& `${1}` </script>';
  const { calls } = await run(() => found, { ...INPUT, subject });
  assert.equal(calls[0]!.body.query, subject);
});

const aws = makerOf('An S3 object can be up to 5 TB')!;
const page = (url: string, line: string, on = '', title = 'Page'): ChainPage => ({ url, title, on, parts: [line] });
const DOCS = [page('https://docs.aws.amazon.com/s3/a', 'Each S3 object can be up to 50 TB in size.'), page('https://docs.aws.amazon.com/s3/b', 'An S3 object can be up to 50 TB.')];
const NEWS = page('https://aws.amazon.com/about-aws/whats-new/2025/12/s3/', 'Amazon S3 increased the maximum object size to 50 TB, a 10x increase from the previous 5 TB limit.', '2025-12-02', 'Amazon S3 increases the maximum object size to 50 TB');

test('the maker is found by name, and two makers in one sentence give none', () => {
  assert.equal(aws.name, 'AWS');
  assert.equal(makerOf('Bananas have 5 sides'), null);
  assert.equal(makerOf('Stripe and Twilio both allow 100 requests per second'), null);
});
test('the maker’s own lines decide, and its announcement gives the day', () => {
  const old = judgeMaker(aws, [...DOCS, NEWS], 'An S3 object can be up to 5 TB');
  assert.equal(old.verdict, 'was_true');
  assert.deepEqual(old.swap, { from: '5 TB', to: '50 TB' });
  assert.equal(old.change?.on, '2025-12-02');
  assert.equal(judgeMaker(aws, [...DOCS, NEWS], 'An S3 object can be up to 50 TB').verdict, 'still_true');
  assert.equal(judgeMaker(aws, DOCS, 'An S3 bucket name can be up to 63 characters').verdict, null);
});
test('only the maker’s own site may speak for it', () => {
  const pages = ['https://docs.aws.amazon.com/x', 'https://docs.aws.amazon.com.evil.example/x', 'https://blog.example/x', 'javascript:alert(1)', 'https://a:b@docs.aws.amazon.com/x'].map((url) => page(url, 'x'));
  assert.deepEqual(from(pages, ['docs.aws.amazon.com']).map(({ url }) => url), ['https://docs.aws.amazon.com/x']);
  assert.equal(speaksToday('https://aws.amazon.com/blogs/aws/something/'), false);
  assert.equal(speaksToday('https://docs.aws.amazon.com/s3/a'), true);
});

/** The hosted router as it answers over HTTP. */
function hosted(result: unknown, status = 200): { router: Router; sent: string[] } {
  const sent: string[] = [];
  const router = new Router({ key: 'pretend', pauseMs: 1, fetch: (async (url: string, init: RequestInit) => {
    sent.push(`${String(url).split('.com')[1]} ${JSON.parse(String(init.body)).params?.name ?? ''}`);
    return new Response(JSON.stringify({ result: { content: [{ type: 'text', text: JSON.stringify({ result, logs: [] }) }] } }), { status });
  }) as unknown as typeof fetch });
  return { router, sent };
}
const RUN: ChainOutput = { offered: ['Exact'], skipped: ['Locked needs an account'], ms: 4200, calls: [
  { job: 'docs', service: 'Exact', route: 'POST /search', ok: true, status: 200, tries: 1, ms: 900, pages: DOCS },
  { job: 'news', service: 'Exact', route: 'POST /search', ok: true, status: 200, tries: 1, ms: 900, pages: [NEWS] },
] };
test('a product outside our docs is settled by one run on Produck’s hosted router', async () => {
  const { router, sent } = hosted(RUN);
  const live = await checkLive(new Engine([]), router, 'An S3 object can be up to 5 TB');
  assert.equal(live.verdict, 'was_true');
  assert.match(live.summary, /AWS announced the change on 2 December 2025/);
  assert.deepEqual([live.run?.services, live.run?.calls], [2, 2]);
  assert.deepEqual(sent, ['/mcp execute']);
  assert.match(sayLive(live), /50 TB/);
});
test('when the router fails, the statement is not checked, never still true', async () => {
  for (const { router } of [hosted(null), hosted(RUN, 503)]) {
    const live = await checkLive(new Engine([]), router, 'An S3 object can be up to 5 TB');
    assert.equal(live.verdict, 'unchecked');
  }
  const silent = await checkLive(new Engine([]), hosted({ ...RUN, calls: RUN.calls.map((call) => ({ ...call, pages: [] })) }).router, 'An S3 object can be up to 5 TB');
  assert.equal(silent.verdict, null);
});
test('a run that failed is asked again, and a good one is kept', async () => {
  const failed = hosted({ ...RUN, calls: RUN.calls.map((call) => ({ ...call, ok: false, status: 402, pages: [] })) });
  const kept = hosted(RUN);
  for (let nth = 0; nth < 2; nth++) for (const { router } of [failed, kept]) await checkLive(new Engine([]), router, 'An S3 object can be up to 5 TB');
  assert.deepEqual([failed.sent.length, kept.sent.length], [2, 1]);
});
test('opening the page spends nothing, and the saved answer says why it is shown', async () => {
  const recorded = { [nameOf('An S3 object can be up to 5 TB')]: { ...(await checkLive(new Engine([]), hosted(RUN).router, 'An S3 object can be up to 5 TB')), about: true } };
  const { router, sent } = hosted({ ...RUN, calls: RUN.calls.map((call) => ({ ...call, ok: false, status: 402, pages: [] })) });
  const app = createApp(new Engine([]), router, () => true, () => true, recorded, async () => []);
  const get = async (more: string) => (await app(new Request(`http://localhost/api/live?claim=${encodeURIComponent('An S3 object can be up to 5 TB')}${more}`))).json() as Promise<any>;
  const opening = await get('&opening=1');
  assert.deepEqual([sent.length, opening.savedFor, opening.about, opening.verdict], [0, 'opening', true, 'was_true']);
  const asked = await get('');
  assert.deepEqual([sent.length, asked.savedFor], [1, 'credits']);
});

/** A maker's page, as plain text. */
const LIMITS = '---\ntitle: x\n---\n# Amazon S3 objects overview\n\nYou store these objects in buckets, and each object can be up to 50 TB in size.\n';
const served = (body: string, type = 'text/markdown', status = 200) => (async () => new Response(body, { status, headers: { 'content-type': type } })) as unknown as typeof fetch;
test('when search is out, the maker’s own page is read, and the answer says it did not come through Produck', async () => {
  const say = 'An S3 object can be up to 5 TB';
  const out = { ...RUN, calls: RUN.calls.map((call) => ({ ...call, ok: false, status: 402, pages: [] })) };
  for (const router of [hosted(out).router, hosted(null).router]) {
    const live = await checkLive(new Engine([]), router, say, (maker, statement) => readPages(maker, statement, served(LIMITS)));
    assert.equal(live.verdict, 'says_otherwise');
    assert.deepEqual(live.swap, { from: '5 TB', to: '50 TB' });
    assert.ok(live.steps.at(-1)?.direct && live.steps.slice(0, -1).every((step) => !step.ok && step.covered));
    assert.doesNotMatch(sayLive(live), /Asked AWS live/);
  }
});
test('only listed pages are read, and only as plain text from the same site', async () => {
  const asked: string[] = [];
  const get = (async (url: string) => { asked.push(url); return new Response(LIMITS, { headers: { 'content-type': 'text/markdown' } }); }) as unknown as typeof fetch;
  const say = 'An S3 object at https://evil.example/x can be up to 5 TB';
  assert.equal((await readPages(aws, say, get)).length, asked.length);
  assert.ok(asked.length > 0 && asked.every((url) => pagesFor(aws, say).includes(url) && url.startsWith('https://docs.aws.amazon.com/')));
  assert.deepEqual(await readPages(aws, say, served(LIMITS, 'text/html')), []);
  assert.deepEqual(await readPages(aws, say, served(LIMITS, 'text/markdown', 500)), []);
});

const pageOf = (text: string): Parameters<typeof judgeMaker>[1] => [{ title: 'Webhooks', url: 'https://docs.stripe.com/webhooks', on: '', parts: [text] }];
test('a line that only its heading ties to the statement calls nobody wrong', () => {
  const stripe = makerOf('Stripe')!;
  const resend = '# Webhooks\n\n## Manual retries\n\nIn the Dashboard, click Resend when looking at an event. This works for up to 15 days after it was created.\n';
  assert.equal(judgeMaker(stripe, pageOf(resend), 'Stripe retries webhooks for 3 days').verdict, null);
});
test('a default is not a maximum, and figures in words count', () => {
  const page = pageOf('# Amazon SQS message quotas\n\n## Visibility timeout\n\n- The default visibility timeout for a message is 30 seconds. The minimum is 0 seconds. The maximum is 12 hours.\n');
  assert.equal(judgeMaker(aws, page, 'Amazon SQS visibility timeout can be at most 12 hours').verdict, 'still_true');
  assert.equal(judgeMaker(aws, page, 'Amazon SQS visibility timeout can be at most six hours').verdict, 'says_otherwise');
});

test('the saved Produck answer, with its day, is shown only when the maker’s page still agrees', async () => {
  const out = { ...RUN, calls: RUN.calls.map((call) => ({ ...call, ok: false, status: 402, pages: [] })) };
  const recorded = loadRecorded();
  const ask = (size: string) => check(new Engine([]), hosted(out).router, 'An S3 object can be up to 5 TB', undefined, recorded, (maker, statement) => readPages(maker, statement, served(LIMITS.replace('50 TB', size)), Date.now() + Math.random() * 1e12));
  const agreed = await ask('50 TB');
  assert.ok(agreed.saved && agreed.savedFor === 'credits' && agreed.evidence.length > 1);
  const moved = await ask('80 TB');
  assert.equal(moved.saved, undefined);
  assert.equal(moved.swap?.to, '80 TB');
});
