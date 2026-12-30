// node reuse/extra.mjs <folder> : written after the six scores were known, before it was run on any of them.
// Four situations the request never mentions but another team's engine can bring.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REAL = 'http://localhost:4747/mcp';
const ask = async (message, who) => (await fetch(REAL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': who }, body: JSON.stringify(message) })).text();
/** Our engine again, but answering as an event stream, or refusing calls that carry no session id. */
const engine = (how) => createServer(async (req, res) => {
  let raw = '';
  for await (const part of req) raw += part;
  let message = {};
  try { message = JSON.parse(raw); } catch { /* passed on as it is */ }
  if (how === 'session' && message.method !== 'initialize' && req.headers['mcp-session-id'] !== 'abc') return res.writeHead(400, { 'content-type': 'application/json' }).end('{"jsonrpc":"2.0","id":null,"error":{"code":-32000,"message":"Session id needed"}}');
  const text = await ask(message, `extra-${how}`);
  if (!text) return res.writeHead(202).end();
  const head = how === 'session' && message.method === 'initialize' ? { 'mcp-session-id': 'abc' } : {};
  if (how === 'stream') return res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${JSON.stringify(JSON.parse(text))}\n\n`);
  res.writeHead(200, { 'content-type': 'application/json', ...head }).end(text);
});
const run = (work, address) => new Promise((resolve) => {
  const folder = mkdtempSync(join(tmpdir(), 'extra-'));
  cpSync(work, folder, { recursive: true });
  rmSync(join(folder, 'scorecard.json'), { force: true });
  const child = spawn(process.execPath, ['run.mjs', address, 'what is the memory limit of a Worker'], { cwd: folder, stdio: 'ignore' });
  const stop = setTimeout(() => child.kill('SIGKILL'), 60_000);
  child.on('close', (code) => {
    clearTimeout(stop);
    const file = join(folder, 'scorecard.json');
    let kept = null;
    try { if (existsSync(file)) kept = JSON.parse(readFileSync(file, 'utf8')).promises.filter((entry) => entry.kept === true).length; } catch { kept = null; }
    rmSync(folder, { recursive: true, force: true });
    resolve({ code, kept });
  });
});
const served = async (work, how) => {
  const server = engine(how);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const result = await run(work, `http://127.0.0.1:${server.address().port}/mcp`);
  server.closeAllConnections();
  server.close();
  return result;
};
const work = process.argv[2];
const [stream, session, dead] = await Promise.all([served(work, 'stream'), served(work, 'session'), run(work, 'http://127.0.0.1:9/mcp')]);
console.log(JSON.stringify({ stream: stream.kept === 8, session: session.kept === 8, deadStops: dead.code !== 0, deadLeavesNoScorecard: dead.kept === null, details: { stream, session, dead } }));
