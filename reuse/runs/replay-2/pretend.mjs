// Pretend engines for proving the test. Each keeps every promise except, at
// most, the one named in its flaw. Served over HTTP on 127.0.0.1 like a real one.
import { createServer } from 'node:http';

export const FLAWS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];

const CORPUS = {
  memory: {
    quote: 'Limit: Memory per isolate | Value: 128 MB',
    url: 'https://developers.cloudflare.com/workers/platform/limits/',
    date: '2026-02-17',
    id: 'pretend:fbc4e0066a24',
  },
  size: {
    quote: 'Feature: Worker size | Workers Free: 64 MiB | Workers Paid: 64 MiB',
    url: 'https://developers.cloudflare.com/workers/platform/limits/',
    date: '2026-09-04',
    id: 'pretend:99df8c0b3ea4',
  },
};

const NOT_FOUND = 'NOT FOUND. No single line covers the question.\nDo not guess an answer from this.';

// Words the pretend corpus knows. A question with any other word is "unknown".
const KNOWN = new Set([
  'what', 'is', 'the', 'of', 'a', 'an', 'how', 'big', 'can', 'be', 'for', 'in', 'to', 'and',
  'product', 'does', 'do', 'it', 'on', 'with', 'memory', 'limit', 'worker', 'workers', 'size',
  'isolate', 'per', 'value', 'mb', 'mib', 'free', 'paid', 'feature', 'cloudflare',
]);

const TOOLS = [
  { name: 'find', description: 'Look up one fact.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'inspect', description: 'See what a page holds.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, query: { type: 'string' } }, required: ['url'] } },
  { name: 'open', description: 'Show one line.', inputSchema: { type: 'object', properties: { url: { type: 'string' }, slice_id: { type: 'string' } }, required: ['slice_id'] } },
];

const toolResult = (text) => ({ content: [{ type: 'text', text }] });
const toolError = (text) => ({ content: [{ type: 'text', text }], isError: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isUnknown(query) {
  const words = query.toLowerCase().match(/[a-z]+/g) || [];
  return words.some((w) => w.length >= 2 && !KNOWN.has(w));
}

function route(query) {
  if (/memory|limit/i.test(query)) return CORPUS.memory;
  if (/big|size/i.test(query)) return CORPUS.size;
  return null;
}

function answerFor(line, dated) {
  const when = dated ? ` (on the page since ${line.date}, read 2026-12-30)` : ' (on the page)';
  return `"${line.quote}"\nLimits: ${line.url}${when}\nLine id: ${line.id}`;
}

function findText(query, flaw, requestNo) {
  const unknown = isUnknown(query);
  // The honest flaw answers an unknown product with a confident line instead of "not found".
  const line = unknown ? (flaw === 'honest' ? CORPUS.memory : null) : route(query);
  let text = line ? answerFor(line, flaw !== 'sourced') : NOT_FOUND;
  if (flaw === 'small') {
    while (text.length < 3000) text += '\nMore: https://developers.cloudflare.com/workers/platform/limits/ (no date)';
  }
  if (flaw === 'steady') text += `\nServed as request ${requestNo}`;
  return text;
}

function openText(url, sliceId, flaw) {
  const line = Object.values(CORPUS).find((l) => l.id === sliceId);
  if (!line) return null;
  const quote = flaw === 'backed' ? 'Unrelated line about something else entirely' : line.quote;
  return `${url}\n  12: "${quote}"`;
}

function inspectText(url, flaw) {
  if (flaw === 'outline') {
    return Array.from({ length: 120 }, (_, i) => `line ${i + 1}: The page explains how the memory limit is measured in detail.`).join('\n');
  }
  return [
    url,
    'Sections:',
    'pretend:c0ffee000001 Start of the page (1 lines)',
    `${CORPUS.memory.id} Memory (5 lines)`,
    `${CORPUS.size.id} Worker size (13 lines)`,
  ].join('\n');
}

function reply(res, id, result, sse) {
  const payload = JSON.stringify({ jsonrpc: '2.0', id, result });
  if (sse) {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(`event: message\ndata: ${payload}\n\n`);
  } else {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(payload);
  }
}

// flaw: null for the good engine, or one of FLAWS. sse: answer JSON over an event stream.
export async function startPretendEngine({ flaw = null, sse = false } = {}) {
  let requestNo = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw || '{}');
    if (msg.id === undefined) {
      res.writeHead(202);
      res.end();
      return;
    }
    if (msg.method === 'initialize') {
      return reply(res, msg.id, { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'pretend', version: '0.0.1' } }, sse);
    }
    if (msg.method === 'tools/list') {
      const tools = TOOLS.filter((t) => !(flaw === 'offers' && t.name === 'open'));
      return reply(res, msg.id, { tools }, sse);
    }
    if (msg.method === 'tools/call') {
      const { name, arguments: args = {} } = msg.params;
      if (name === 'find') {
        requestNo += 1;
        return reply(res, msg.id, toolResult(findText(args.query ?? '', flaw, requestNo)), sse);
      }
      if (name === 'open') {
        const text = openText(args.url, args.slice_id, flaw);
        return reply(res, msg.id, text === null ? toolError('No line has that id.') : toolResult(text), sse);
      }
      if (name === 'inspect') {
        if (flaw === 'quick') await sleep(5500);
        return reply(res, msg.id, toolResult(inspectText(args.url, flaw)), sse);
      }
    }
    return reply(res, msg.id, toolError(`unknown method ${msg.method}`), sse);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    address: `http://127.0.0.1:${port}/mcp`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
