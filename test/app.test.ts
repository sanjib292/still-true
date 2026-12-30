import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp, limiter } from '../src/app.ts';
import { load } from '../src/load.ts';
import { holes, judgeRelease, need, releases } from '../src/live.ts';

const app = createApp(load(), undefined, () => true);
const get = async (path: string): Promise<{ status: number; body: any }> => { const reply = await app(new Request(`http://x${path}`)); return { status: reply.status, body: await reply.json() }; };
const rpc = async (message: object): Promise<any> => (await app(new Request('http://x/mcp', { method: 'POST', body: JSON.stringify(message) }))).json();

test('the front page example works on the real index', async () => {
  const { body } = await get(`/api/check?claim=${encodeURIComponent('A Worker on the paid plan can be up to 10 MB.')}`);
  assert.equal(body.verdict, 'was_true');
  assert.match(body.answer.line, /64 MiB/);
  assert.match(body.answer.proof.file, /^https:\/\/github\.com\/cloudflare\/cloudflare-docs\/blob\//);
});
test('find, inspect and open work as three calls', async () => {
  const found = (await get('/api/find?q=what+is+the+memory+limit+of+a+Worker&role=builder')).body;
  assert.ok(found.links.length > 1 && found.links.every((link: any) => link.url && link.slice_id && link.reason && link.trust <= 1));
  const page = (await get(`/api/inspect?query=memory&url=${encodeURIComponent('https://developers.cloudflare.com/workers/platform/limits')}`)).body;
  assert.ok(page.outline.length > 5 && page.warnings.length);
  assert.ok(JSON.stringify(page).length < 12_000);
  const part = (await get(`/api/open?slice_id=${found.links[0].slice_id}&url=${encodeURIComponent(found.links[0].url)}`)).body;
  assert.ok(part.lines.some((line: any) => line.asked) && part.lines.length <= 7);
  assert.equal((await get('/api/inspect?url=http://127.0.0.1/')).status, 404);
});
test('bad requests are explained', async () => {
  assert.equal((await get('/api/check')).status, 400);
  assert.equal((await get(`/api/find?q=${'a'.repeat(401)}`)).status, 400);
  assert.equal((await get('/api/find?q=x&changedSince=soon')).status, 400);
  assert.equal((await get('/api/open?id=nope')).status, 404);
  assert.equal((await get('/api/nothing')).status, 404);
});
test('an agent can list and call the tools', async () => {
  const hello = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(hello.result.protocolVersion, '2025-06-18');
  const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((tool: { name: string }) => tool.name), ['find', 'check', 'inspect', 'open']);
  const said = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'check', arguments: { claim: 'Supabase Edge Functions have a memory limit of 150 MB' } } });
  assert.match(said.result.content[0].text, /^WAS TRUE, NOT NOW[\s\S]*256MB/);
  const reply = await app(new Request('http://x/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }));
  assert.equal(reply.status, 202);
  assert.equal((await rpc({ jsonrpc: '2.0', id: 4, method: 'nope' })).error.code, -32601);
});
test('one visitor cannot use it all up', () => {
  let time = 0;
  const allow = limiter(2, () => time);
  assert.deepEqual([allow('a'), allow('a'), allow('a'), allow('b')], [true, true, false, true]);
  time = 61_000;
  assert.ok(allow('a'));
});

test('release and safety statements are recognised, others are not', () => {
  assert.deepEqual(need('The latest version of Next.js is 15.5'), { kind: 'release', project: 'Next.js', version: '15.5' });
  assert.deepEqual(need('lodash 4.17.20 has no known vulnerabilities.'), { kind: 'holes', project: 'lodash', version: '4.17.20', safe: true });
  assert.equal(need('Workers have a memory limit of 128 MB'), null);
});
test('a patch to an old line does not make it the latest', () => {
  const list = releases([
    { tag_name: 'v16.0.0', published_at: '2025-10-21T00:00:00Z' }, { tag_name: 'v15.5.9', published_at: '2026-01-01T00:00:00Z' },
    { tag_name: 'v15.5.0', published_at: '2025-08-01T00:00:00Z' }, { tag_name: 'v17.0.0-beta.1', prerelease: true, published_at: '2026-05-01T00:00:00Z' },
  ]);
  const got = judgeRelease(list, '15.5');
  assert.equal(got.verdict, 'was_true');
  assert.equal(got.until, '2025-10-21');
  assert.equal(got.latest?.version, '16.0.0');
  assert.equal(judgeRelease(list, '16').verdict, 'still_true');
  assert.equal(judgeRelease(list, '99').verdict, 'says_otherwise');
});
test('known holes are read oldest first, with the version that fixes them', () => {
  const list = holes({ vulns: [
    { id: 'B', summary: 'b', published: '2022-01-06T00:00:00Z' },
    { id: 'A', summary: 'a', published: '2021-05-06T00:00:00Z', database_specific: { severity: 'HIGH' }, affected: [{ ranges: [{ events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }] },
  ] });
  assert.deepEqual(list.map((hole) => hole.id), ['A', 'B']);
  assert.equal(list[0]?.fixed, '4.17.21');
  assert.deepEqual(holes({}), []);
});
test('one hole listed under two names is counted once', () => {
  assert.equal(holes({ vulns: [{ id: 'GHSA-1', aliases: ['CVE-1', 'PYSEC-1'] }, { id: 'PYSEC-1', aliases: ['CVE-1'] }, { id: 'GHSA-2', aliases: ['CVE-2'] }] }).length, 2);
});

test('everyday wording reaches the live services', () => {
  for (const claim of ['Use React 18, it’s the latest version', 'React 18 (latest)', 'Install the latest React, which is 18', 'React is currently on version 18', 'React’s latest stable version is 18']) assert.deepEqual(need(claim), { kind: 'release', project: 'React', version: '18' }, claim);
  for (const claim of ['lodash 4.17.20 has no vulnerabilities', 'Use lodash 4.17.20, it has no security issues', 'lodash 4.17.20 has no security holes', 'There are no known vulnerabilities in lodash 4.17.20', "lodash 4.17.20 doesn't have any CVEs"]) assert.deepEqual(need(claim), { kind: 'holes', project: 'lodash', version: '4.17.20', safe: true }, claim);
  for (const claim of ['lodash 4.17.20 isn’t safe', 'lodash 4.17.20 has vulnerabilities']) assert.deepEqual(need(claim), { kind: 'holes', project: 'lodash', version: '4.17.20', safe: false }, claim);
});

test('ordinary limits are not mistaken for releases', () => {
  for (const claim of ['The latest Worker size is 10 MB', 'The current limit is on 15 plans', 'The current default is 30 seconds', 'D1 is at 10 GB per database', 'React 18 the latest hooks changed', 'No vulnerabilities were fixed in lodash 4.17.20', 'R2 is secure']) assert.equal(need(claim), null, claim);
});
