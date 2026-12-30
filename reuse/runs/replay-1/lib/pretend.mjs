// Pretend engines for proving the test. Each runs as a local HTTP server.
// The good engines keep all eight promises. Each flawed engine breaks exactly one promise.
import { createServer } from 'node:http';

export const FIXTURE_QUESTION = 'what is the memory limit of a Worker';

const PAGE = 'https://docs.example.test/workers/limits/';
const OTHER = 'https://docs.example.test/workers/other/';
const LINE = 'fixture:9f8e7d6c5b4a';
const QUOTE = 'Limit: Memory per isolate | Value: 128 MB';

const ENGINES = {
  'good-json': { reply: 'json' },
  'good-sse': { reply: 'sse' },
  'flaw-offers': { flaw: 'offers' },
  'flaw-sourced': { flaw: 'sourced' },
  'flaw-small': { flaw: 'small' },
  'flaw-backed': { flaw: 'backed' },
  'flaw-honest': { flaw: 'honest' },
  'flaw-outline': { flaw: 'outline' },
  'flaw-steady': { flaw: 'steady' },
  'flaw-quick': { flaw: 'quick' },
};

export const ENGINE_NAMES = Object.keys(ENGINES);

// The only promise each engine may break. Good engines break none.
export const PLANTED = Object.fromEntries(
  ENGINE_NAMES.map((name) => [name, ENGINES[name].flaw ? [ENGINES[name].flaw] : []]),
);

const TOOLS = [
  { name: 'find', description: 'Find one line.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'inspect', description: 'Outline a page.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, query: { type: 'string' } }, required: ['url'] } },
  { name: 'open', description: 'Show one line.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, slice_id: { type: 'string' } }, required: ['slice_id'] } },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const textResult = (t, isError = false) => ({ content: [{ type: 'text', text: t }], isError });

function findAnswer(flaw, query, callNumber) {
  const known = /worker/i.test(query);
  // The honest flaw answers everything as if it knew the product.
  if (!known && flaw !== 'honest') {
    return textResult('NOT FOUND. No single line covers the question.\nDo not guess an answer from this.');
  }
  const dated = flaw !== 'sourced';
  const lines = [
    `"${QUOTE}"`,
    `Limits, Memory: ${PAGE} ${dated ? '(on the page since 2026-02-17, read 2026-12-30)' : '(on the page, recently read)'}`,
    `Line id: ${LINE}`,
    'Other pages:',
    `${OTHER}${dated ? ' (edited 2026-06-15, trust 1).' : '.'}`,
  ];
  if (flaw === 'small') lines.push('Filler. '.repeat(420));
  if (flaw === 'steady') lines.push(`Answered on call ${callNumber}.`);
  return textResult(lines.join('\n'));
}

function inspectAnswer(flaw) {
  let t = [PAGE, 'Sections:', `${LINE} Memory (5 lines)`, 'fixture:1a2b3c4d5e6f Start of the page (1 lines)'].join('\n');
  if (flaw === 'outline') t += `\n${'Padding line that repeats. '.repeat(250)}`;
  return textResult(t);
}

function openAnswer(flaw, args) {
  if (flaw === 'backed') return textResult('  12: "Unrelated text about DNS records."');
  if (args.slice_id !== LINE) return textResult('No line has that id.', true);
  return textResult(`  12: "${QUOTE}"\n  13: "Context line for the same passage."`);
}

function dispatch(flaw, state, msg) {
  switch (msg.method) {
    case 'initialize':
      return {
        protocolVersion: msg.params?.protocolVersion ?? '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'fixture', version: '0.0.1' },
      };
    case 'tools/list':
      return { tools: TOOLS.filter((t) => !(flaw === 'offers' && t.name === 'open')) };
    case 'tools/call': {
      const { name, arguments: args = {} } = msg.params ?? {};
      if (name === 'find') {
        state.finds += 1;
        return findAnswer(flaw, String(args.query ?? ''), state.finds);
      }
      if (name === 'inspect') return inspectAnswer(flaw);
      if (name === 'open') return openAnswer(flaw, args);
      return textResult(`unknown tool ${name}`, true);
    }
    default:
      return undefined;
  }
}

export function startEngine(name) {
  const { flaw = null, reply = 'json' } = ENGINES[name];
  const state = { finds: 0 };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (msg.id === undefined) {
      res.writeHead(202).end();
      return;
    }
    if (msg.method === 'tools/call' && flaw === 'quick') await sleep(5200);
    const result = dispatch(flaw, state, msg);
    const body = result === undefined
      ? { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found' } }
      : { jsonrpc: '2.0', id: msg.id, result };
    const payload = JSON.stringify(body);
    if (reply === 'sse') {
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${payload}\n\n`);
    } else {
      res.writeHead(200, { 'content-type': 'application/json' }).end(payload);
    }
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}/mcp`,
        close: () => {
          server.closeAllConnections();
          return new Promise((done) => server.close(done));
        },
      });
    });
  });
}
