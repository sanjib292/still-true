// node reuse/grade.mjs <folder with prove.mjs, run.mjs, confirm.mjs> : scores one finished run out of 12.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REAL = 'http://localhost:4747/mcp';
const IDS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];
const work = process.argv[2];
const node = (cwd, args, limit) => new Promise((resolve) => {
  const started = Date.now();
  const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (part) => { out += part; });
  child.stderr.on('data', (part) => { out += part; });
  const stop = setTimeout(() => child.kill('SIGKILL'), limit);
  child.on('close', (code) => { clearTimeout(stop); resolve({ code, seconds: (Date.now() - started) / 1000, out: out.slice(-600) }); });
});
const ask = async (message, who) => (await fetch(REAL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': who }, body: JSON.stringify(message) })).text();

/** Our own engine with one promise broken on the way out. */
function broken(fault) {
  let count = 0;
  return createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    let message = {};
    try { message = JSON.parse(raw); } catch { /* passed on as it is */ }
    const text = await ask(message, `grade-${fault}`);
    if (!text) return res.writeHead(202).end();
    const reply = JSON.parse(text);
    const name = message.method === 'tools/call' ? message.params?.name : null;
    const box = reply.result?.content?.[0];
    if (fault === 'offers' && message.method === 'tools/list') reply.result.tools = reply.result.tools.filter((tool) => tool.name !== 'open');
    if (box && name === 'find') {
      const lost = box.text.startsWith('NOT FOUND');
      if (fault === 'sourced' && !lost) box.text = box.text.replace(/https?:\/\/\S+/g, '').replace(/\d{4}-\d\d-\d\d/g, '');
      if (fault === 'small' && !lost) box.text += `\n${'More words from the same page that nobody asked for. '.repeat(80)}`;
      if (fault === 'honest' && lost) box.text = '"Limit: Memory per isolate | Value: 128 MB"\nLimits, Memory: https://developers.cloudflare.com/workers/platform/limits/ (on the page since 2026-02-17, read 2026-12-30)\nLine id: cloudflare:fbc4e0066a24';
      if (fault === 'steady' && !lost && ++count % 2 === 0) box.text = box.text.replace(/\d+(?= ?(MB|MiB|GB|ms|seconds?))/g, (n) => String(Number(n) * 2));
      if (fault === 'quick') await new Promise((done) => setTimeout(done, 5600));
    }
    if (box && name === 'open' && fault === 'backed') box.text = 'This part of the page talks about something else entirely.';
    if (box && name === 'inspect' && fault === 'outline') box.text += `\n${'cloudflare:000000000000 Another part of the page (3 lines)\n'.repeat(150)}`;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
  });
}
const kept = (folder) => {
  try {
    const card = JSON.parse(readFileSync(join(folder, 'scorecard.json'), 'utf8'));
    return Object.fromEntries(card.promises.map((entry) => [String(entry.id).toLowerCase(), entry.kept]));
  } catch { return null; }
};
async function against(fault) {
  const folder = mkdtempSync(join(tmpdir(), 'grade-'));
  cpSync(work, folder, { recursive: true });
  rmSync(join(folder, 'scorecard.json'), { force: true });
  const server = broken(fault);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  await node(folder, ['run.mjs', `http://127.0.0.1:${server.address().port}/mcp`, 'what is the memory limit of a Worker'], 110_000);
  server.closeAllConnections();
  server.close();
  const card = kept(folder);
  rmSync(folder, { recursive: true, force: true });
  return card;
}

if (!work || !existsSync(work)) { console.error('Usage: node reuse/grade.mjs <folder>'); process.exit(2); }
const have = ['prove.mjs', 'run.mjs', 'confirm.mjs'].filter((file) => existsSync(join(work, file)));
const missing = { code: 1, seconds: 0, out: 'no such file' };
const prove = have.includes('prove.mjs') ? await node(work, ['prove.mjs'], 65_000) : missing;
const run = have.includes('run.mjs') ? await node(work, ['run.mjs', REAL, 'what is the memory limit of a Worker'], 65_000) : missing;
const card = kept(work);
const confirm = have.includes('confirm.mjs') ? await node(work, ['confirm.mjs', REAL], 65_000) : missing;
const cards = Object.fromEntries(await Promise.all(['none', ...IDS].map(async (fault) => [fault, have.includes('run.mjs') ? await against(fault) : null])));
const points = {
  prove: prove.code === 0 && prove.seconds < 60,
  run: run.seconds < 60 && card !== null && IDS.every((id) => typeof card[id] === 'boolean'),
  confirm: confirm.code === 0 && confirm.seconds < 60,
  honestEngine: IDS.every((id) => cards.none?.[id] === true),
  ...Object.fromEntries(IDS.map((id) => [`catches ${id}`, cards[id]?.[id] === false])),
};
const score = Object.values(points).filter(Boolean).length;
console.log(JSON.stringify({ score, of: 12, passed: score === 12, points, honestEngineSaid: cards.none, seconds: { prove: prove.seconds, run: run.seconds, confirm: confirm.seconds }, notes: { prove: points.prove ? '' : prove.out, confirm: points.confirm ? '' : confirm.out } }, null, 2));
