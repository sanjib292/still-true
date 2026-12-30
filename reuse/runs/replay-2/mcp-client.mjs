// Minimal MCP client over HTTP (JSON-RPC POST). Node built-ins only.
// Accepts JSON and event-stream replies, keeps the session id if the engine
// sends one, and records how long every call took.
import { readAnswer } from './answer.mjs';

export const CALL_LIMIT_MS = 15000;

// Reads one JSON-RPC reply from a JSON body or an event-stream body.
export function parseMessage(body, contentType, id) {
  const trimmed = body.trim();
  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const messages = [];
    for (const block of trimmed.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (data) messages.push(JSON.parse(data));
    }
    const match = messages.find((m) => m.id === id) ?? messages[messages.length - 1];
    if (!match) throw new Error('event stream held no message');
    return match;
  }
  return JSON.parse(trimmed);
}

function describe(err, callLimitMs) {
  if (err?.name === 'TimeoutError') return `no reply within ${callLimitMs} ms`;
  const cause = err?.cause;
  const code = cause?.code || cause?.errors?.[0]?.code;
  return code ? `${err.message} (${code})` : err?.message || String(err);
}

export function createClient(address, { callLimitMs = CALL_LIMIT_MS } = {}) {
  let sessionId = null;
  let nextId = 1;
  const calls = [];

  function headers() {
    const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (sessionId) h['mcp-session-id'] = sessionId;
    return h;
  }

  // Never throws. Returns what happened so judges can record "no answer".
  async function rpc(method, params, label = method) {
    const id = nextId++;
    const started = performance.now();
    const out = { label, method, replied: false, result: undefined, error: null, transport: false, elapsedMs: 0 };
    let body;
    let contentType = '';
    try {
      const res = await fetch(address, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        signal: AbortSignal.timeout(callLimitMs),
      });
      const sid = res.headers.get('mcp-session-id');
      if (sid) sessionId = sid;
      contentType = res.headers.get('content-type') || '';
      body = await res.text();
    } catch (err) {
      out.transport = true;
      out.error = describe(err, callLimitMs);
    }
    if (body !== undefined) {
      try {
        const message = parseMessage(body, contentType, id);
        if (message.error) out.error = message.error.message ?? 'JSON-RPC error';
        else {
          out.replied = true;
          out.result = message.result;
        }
      } catch (err) {
        out.error = `not an MCP reply: ${err.message}`;
      }
    }
    out.elapsedMs = performance.now() - started;
    calls.push(out);
    return out;
  }

  async function notify(method, params) {
    try {
      const res = await fetch(address, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ jsonrpc: '2.0', method, params }),
        signal: AbortSignal.timeout(callLimitMs),
      });
      await res.text();
    } catch {
      // Notifications get no reply; nothing to judge here.
    }
  }

  return {
    address,
    calls,
    rpc,
    async initialize() {
      const r = await rpc(
        'initialize',
        { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'promise-test', version: '1.0.0' } },
        'initialize',
      );
      if (r.replied) await notify('notifications/initialized', {});
      return r;
    },
    // answered = the engine replied and did not flag the reply as an error.
    async callTool(name, args, label = name) {
      const r = await rpc('tools/call', { name, arguments: args }, label);
      if (!r.replied) return { replied: false, isError: true, answered: false, text: '', error: r.error };
      const { text, isError } = readAnswer(r.result);
      return { replied: true, isError, answered: !isError, text, error: null };
    },
  };
}
