// node prove.mjs
// Proves the test itself: it must pass a pretend engine that keeps all eight
// promises, and catch each of eight pretend engines that breaks exactly one.
import http from 'node:http';
import { checkEngine, table, PROMISE_IDS } from './checks.mjs';

const DOC = 'https://docs.example.dev/limits/';
const LINES = {
  'fake:mem1': { n: 138, text: 'Limit: Memory per isolate | Value: 128 MB' },
  'fake:size1': { n: 201, text: 'Feature: Worker size | Workers Free: 64 MiB | Workers Paid: 64 MiB' },
};
const TOOLS = ['find', 'inspect', 'open'].map((name) => ({
  name,
  description: `fake ${name}`,
  inputSchema: { type: 'object', properties: {}, required: [] },
}));
const QUESTION = 'what is the memory limit of a Worker';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findAnswer(query, brk, state) {
  if (/zyxorbit/i.test(query)) {
    return brk === 'honest'
      ? 'Limit: Memory per isolate | Value: 512 MB\nLine id: fake:mem1'
      : 'NOT FOUND. No single line covers the question.\nNot covered: zyxorbit, quantum, widget.';
  }
  const id = /memory/i.test(query) ? 'mem1' : /big|size/i.test(query) ? 'size1' : null;
  if (!id) return 'NOT FOUND. No single line covers the question.';
  const line = LINES[`fake:${id}`].text;
  const dated = brk === 'sourced' ? `Limits, Memory: ${DOC}` : `Limits, Memory: ${DOC} (on the page since 2026-02-17, read 2026-12-30)`;
  const parts = [`"${line}"`, dated, `Line id: fake:${id}`];
  if (brk === 'small') {
    parts.push('Other pages:');
    for (let i = 0; i < 40; i++) {
      parts.push(`https://docs.example.dev/filler-${i}/ (edited 2026-10-08, trust 1). Filler text that pads the answer past the limit.`);
    }
  }
  if (brk === 'steady') parts.push(`Read on call ${++state.count}`);
  return parts.join('\n');
}

function openLine(url, sliceId, brk) {
  const line = LINES[sliceId];
  if (!line) return 'Unknown line id';
  const shown = brk === 'backed' ? LINES['fake:size1'] : line; // wrong line on purpose
  return [url, `  ${shown.n - 2}: "Some nearby line."`, `> ${shown.n}: "${shown.text}"`].join('\n');
}

function inspectPage(url, brk) {
  const lines = [`Limits: ${url}`, 'Sections:', 'fake:c0 Start of the page (1 lines)', 'fake:mem1 Memory (5 lines)', 'fake:size1 Worker size (13 lines)'];
  if (brk === 'outline') {
    for (let i = 0; i < 60; i++) lines.push(`${i} ${'filler '.repeat(15)}`);
  }
  return lines.join('\n');
}

async function callTool({ name, arguments: args }, brk, state) {
  let text;
  if (name === 'find') {
    if (brk === 'quick') await sleep(6000);
    text = findAnswer(args.query, brk, state);
  } else if (name === 'open') {
    text = openLine(args.url, args.slice_id, brk);
  } else if (name === 'inspect') {
    text = inspectPage(args.url, brk);
  } else {
    return { content: [{ type: 'text', text: `unknown tool ${name}` }], isError: true };
  }
  return { content: [{ type: 'text', text }] };
}

// brk = null is the engine that keeps every promise; otherwise it breaks that promise.
function fakeEngine(brk) {
  const state = { count: 0 };
  return http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw);
    if (msg.id === undefined) {
      res.writeHead(202);
      res.end();
      return;
    }
    let result;
    if (msg.method === 'initialize') {
      result = { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '0.0.1' } };
    } else if (msg.method === 'tools/list') {
      result = { tools: TOOLS.filter((t) => !(brk === 'offers' && t.name === 'inspect')) };
    } else if (msg.method === 'tools/call') {
      result = await callTool(msg.params, brk, state);
    }
    // Replies as SSE so the test's SSE reading is exercised too.
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })}\n\n`);
  });
}

const servers = [];
async function start(brk) {
  const server = fakeEngine(brk);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/mcp`;
}

let pass = true;
try {
  const good = await checkEngine(await start(null), QUESTION);
  console.log('Engine that keeps every promise:');
  console.log(table(good.promises));
  if (!good.reachable || good.promises.some((p) => !p.kept)) pass = false;

  console.log('\nEngines that each break one promise:');
  for (const id of PROMISE_IDS) {
    const r = await checkEngine(await start(id), QUESTION);
    const target = r.promises.find((p) => p.id === id);
    const caught = Boolean(target) && !target.kept;
    if (!caught) pass = false;
    console.log(`${caught ? 'CAUGHT' : 'MISSED'}  ${id.padEnd(8)}  ${target?.evidence ?? 'no result'}`);
  }
} finally {
  for (const s of servers) {
    s.close();
    s.closeAllConnections();
  }
}

console.log(pass ? '\nPASS: the test passes the good engine and catches all eight broken ones.' : '\nFAIL: the test does not behave as it should.');
process.exit(pass ? 0 : 1);
