// pretend.mjs - stand-in engines for proving the judges. The good engine keeps all eight
// promises. Each flawed engine breaks exactly one, named by its promise id.
import { createServer } from 'node:http';

export const FLAW_IDS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];

const MEMORY = {
  id: 'example:mem01',
  line: 'Limit: Memory per isolate | Value: 128 MB',
  label: 'Limits, Memory',
  url: 'https://docs.example.test/limits/',
  date: '2026-02-17',
  keywords: ['memory', 'limit'],
};
const SIZE = {
  id: 'example:size01',
  line: 'Feature: Worker size | Workers Paid: 64 MiB',
  label: 'Limits, Worker size',
  url: 'https://docs.example.test/limits/',
  date: '2026-09-04',
  keywords: ['big', 'size'],
};
const FACTS = [MEMORY, SIZE];
// Words the pretend engine knows. A question with any other word gets "not found".
const WORDS = new Set([
  'what', 'is', 'the', 'of', 'a', 'an', 'how', 'can', 'be', 'worker',
  ...MEMORY.keywords,
  ...SIZE.keywords,
]);

const TOOLS = [
  { name: 'find', description: 'Look up one fact.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'inspect', description: 'See what a page holds.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, query: { type: 'string' } }, required: ['url'] } },
  { name: 'open', description: 'Show one line.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, slice_id: { type: 'string' } }, required: ['slice_id'] } },
];

function answer(text, isError = false) {
  return { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) };
}

async function find(query, flaw, state) {
  state.findCalls += 1;
  if (flaw === 'quick' && state.findCalls === 1) await new Promise((r) => setTimeout(r, 5500));
  const tokens = query.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const uncovered = tokens.filter((t) => !WORDS.has(t));
  let fact = null;
  if (flaw === 'honest') fact = MEMORY; // planted flaw: answers anything
  else if (uncovered.length === 0) fact = FACTS.find((f) => f.keywords.some((k) => tokens.includes(k))) ?? null;
  if (!fact) {
    return `NOT FOUND. No single line covers the question.\nNot covered: ${uncovered.join(', ') || 'no line matches'}.\nDo not guess an answer from this.`;
  }
  state.answers += 1;
  const dated = flaw !== 'sourced'; // planted flaw: no date anywhere in the answer
  const lines = [
    `"${fact.line}"`,
    dated ? `${fact.label}: ${fact.url} (on the page since ${fact.date}, read 2026-12-30)` : `${fact.label}: ${fact.url}`,
    `Line id: ${fact.id}`,
  ];
  if (flaw === 'small') {
    for (let i = 0; i < 60; i++) lines.push(`Other pages: https://docs.example.test/page-${i}/ (edited 2026-01-01, trust 1)`);
  }
  if (flaw === 'steady') lines.push(`Answer no. ${state.answers}`); // planted flaw: changes every time
  return lines.join('\n');
}

function inspect(url, flaw) {
  if (url !== MEMORY.url) return answer('That page is not one of the docs this engine reads.', true);
  const lines = [`Limits: ${url}`, 'Sections:', `${MEMORY.id} Memory (1 lines)`, `${SIZE.id} Worker size (1 lines)`];
  if (flaw === 'outline') {
    for (let i = 0; i < 150; i++) {
      lines.push(`example:sec${String(i).padStart(3, '0')} Section ${i}: a long heading that names one part of the page (3 lines)`);
    }
  }
  return answer(lines.join('\n'));
}

function open(id, flaw) {
  const fact = FACTS.find((f) => f.id === id);
  if (!fact) return answer('No line has that id. Ids change when a page changes, so run find again.', true);
  const text = flaw === 'backed' ? '"Queue depth | Value: 40 messages"' : `"${fact.line}"`; // backed flaw: wrong line
  return answer(`${fact.url}\n  138: ${text}`);
}

async function callTool(name, args, flaw, state) {
  if (name === 'find') return answer(await find(String(args.query ?? ''), flaw, state));
  if (name === 'inspect') return inspect(String(args.url ?? ''), flaw);
  if (name === 'open') return open(String(args.slice_id ?? ''), flaw);
  return answer(`no tool named ${name}`, true);
}

async function handle(message, flaw, state) {
  if (message.id === undefined) return undefined; // notifications get no reply
  const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result });
  switch (message.method) {
    case 'initialize':
      return reply({
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: `pretend-${flaw}`, version: '0.0.1' },
      });
    case 'tools/list':
      return reply({ tools: TOOLS.filter((t) => !(flaw === 'offers' && t.name === 'open')) }); // planted flaw
    case 'tools/call': {
      const { name, arguments: args = {} } = message.params ?? {};
      return reply(await callTool(name, args, flaw, state));
    }
    default:
      return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `no method ${message.method}` } };
  }
}

// Starts one pretend engine on a free local port. flaw is 'none' or one of FLAW_IDS.
// sse = true answers with JSON inside a text/event-stream frame.
export function startPretendEngine({ flaw = 'none', sse = false } = {}) {
  const state = { findCalls: 0, answers: 0 };
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    let message;
    try {
      message = JSON.parse(body);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const reply = await handle(message, flaw, state);
    if (reply === undefined) {
      res.writeHead(202).end();
      return;
    }
    const payload = JSON.stringify(reply);
    if (sse) res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${payload}\n\n`);
    else res.writeHead(200, { 'content-type': 'application/json' }).end(payload);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        address: `http://127.0.0.1:${port}/mcp`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(done);
          }),
      });
    });
  });
}
