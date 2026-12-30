// Pretend engines for prove.mjs: one that keeps every promise, and one per promise that breaks it.
// Node built-ins only.

import http from 'node:http';

export const BREAKS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];

const PAGE = 'https://docs.example.test/limits/';
const LINE = 'fake:ab12cd34ef56';
const QUOTE = 'Limit: Memory per isolate | Value: 128 MB';

const TOOLS = [
  { name: 'find', description: 'Look up one fact.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'inspect', description: 'See what a page holds.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, query: { type: 'string' } }, required: ['url'] } },
  { name: 'open', description: 'Show one line.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, slice_id: { type: 'string' } }, required: ['slice_id'] } },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function startFakeEngine(breakId = null) {
  let findCount = 0;

  function findText(query) {
    if (/unicorn|gizmo/i.test(query)) {
      if (breakId === 'honest') {
        return `"Limit: Memory per isolate | Value: 64 MB"\nLimits, Memory: ${PAGE} (on the page since 2026-02-17, read 2026-12-30)\nLine id: ${LINE}`;
      }
      return 'NOT FOUND. No single line covers the question.\nDo not guess an answer from this.';
    }
    const date = breakId === 'sourced' ? 'read on an unknown day' : 'on the page since 2026-02-17, read 2026-12-30';
    const lines = [`"${QUOTE}"`, `Limits, Memory: ${PAGE} (${date})`, `Line id: ${LINE}`];
    if (breakId === 'steady') lines.push(`Seen ${findCount} times.`);
    if (breakId === 'small') lines.push(`Note: ${'x'.repeat(2600)}`);
    return lines.join('\n');
  }

  function inspectText(url) {
    let rows = [
      ['fake:c0bc8a1cdc4e', 'Start of the page', 1],
      ['fake:fbc4e0066a24', 'Memory', 5],
      ['fake:80ffc5218c81', 'Error: exceeded memory limit', 13],
    ];
    if (breakId === 'outline') {
      rows = Array.from({ length: 220 }, (_, i) => [`fake:${i.toString(16).padStart(12, '0')}`, `Section number ${i} of a very long page`, 4]);
    }
    return [url || PAGE, 'Sections:', ...rows.map(([id, title, n]) => `${id} ${title} (${n} lines)`)].join('\n');
  }

  function openText(url, slice) {
    if (breakId === 'backed') return `${url}\n  138: "Limit: Duration | Value: 30 s"`;
    if (slice === LINE) return `${url}\n> 138: "${QUOTE}"`;
    return `NOT FOUND: no line ${slice} on ${url}`;
  }

  async function callTool(name, args) {
    if (name === 'find') {
      findCount += 1;
      if (breakId === 'quick') await sleep(5500);
      return { content: [{ type: 'text', text: findText(String(args.query ?? '')) }] };
    }
    if (name === 'inspect') {
      return { content: [{ type: 'text', text: inspectText(String(args.url ?? '')) }] };
    }
    if (name === 'open' && breakId !== 'offers') {
      return { content: [{ type: 'text', text: openText(String(args.url ?? ''), String(args.slice_id ?? '')) }] };
    }
    return { isError: true, content: [{ type: 'text', text: `unknown tool: ${name}` }] };
  }

  async function dispatch(msg) {
    if (msg.method === 'initialize') {
      return { result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fake-engine', version: '0.0.0' } } };
    }
    if (msg.method === 'tools/list') {
      return { result: { tools: breakId === 'offers' ? TOOLS.filter((t) => t.name !== 'open') : TOOLS } };
    }
    if (msg.method === 'tools/call') {
      return { result: await callTool(msg.params.name, msg.params.arguments ?? {}) };
    }
    return { error: { code: -32601, message: 'method not found' } };
  }

  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw || '{}');
    if (msg.id === undefined) {
      res.writeHead(202).end();
      return;
    }
    const out = await dispatch(msg);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, ...out }));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        address: `http://127.0.0.1:${server.address().port}/mcp`,
        close: () => new Promise((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
      });
    });
  });
}
