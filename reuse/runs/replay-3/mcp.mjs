// mcp.mjs - a minimal MCP client over HTTP. Node built-ins only.
// Reads JSON and text/event-stream replies, keeps the session id if the engine sends one,
// and enforces a per-call timeout and a total time budget for the whole run.

export const CALL_TIMEOUT_MS = 15000;

export class EngineError extends Error {}

export function oneLine(value, max = 160) {
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new EngineError(`reply is not JSON: ${oneLine(text)}`);
  }
}

// Picks the JSON-RPC message with our request id out of a JSON or event-stream reply.
export function parseReply(text, contentType, id) {
  let parsed;
  if (contentType.includes('text/event-stream')) {
    parsed = text
      .split(/\r?\n\r?\n/)
      .flatMap((block) => block.split(/\r?\n/).filter((line) => line.startsWith('data:')))
      .map((line) => line.slice(5).trim())
      .filter(Boolean)
      .map(parseJson);
  } else {
    if (!text.trim()) return null;
    parsed = [parseJson(text)];
  }
  const messages = parsed.flat().filter((m) => m && typeof m === 'object');
  const message = messages.find((m) => m.id === id) ?? messages.at(-1);
  if (!message) throw new EngineError(`reply held no JSON-RPC message: ${oneLine(text)}`);
  if (message.error) throw new EngineError(`engine error ${message.error.code}: ${message.error.message}`);
  return message.result ?? null;
}

export function createClient(address, { totalMs = 50000, callTimeoutMs = CALL_TIMEOUT_MS } = {}) {
  const started = Date.now();
  const log = []; // one entry per request: { label, ms, ok, error }
  let session = null;
  let nextId = 1;

  const elapsed = () => Date.now() - started;

  async function post(message, expectReply) {
    const left = totalMs - elapsed();
    if (left < 500) throw new EngineError(`total time limit of ${totalMs} ms reached`);
    const timeout = Math.min(callTimeoutMs, left);
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    if (session) headers['Mcp-Session-Id'] = session;
    const signal = AbortSignal.timeout(timeout);

    let res;
    try {
      res = await fetch(address, { method: 'POST', headers, body: JSON.stringify(message), signal });
    } catch (err) {
      if (signal.aborted) throw new EngineError(`no answer within ${timeout} ms`);
      throw new EngineError(`cannot reach ${address} (${err.cause?.code ?? err.message})`);
    }
    const sid = res.headers.get('mcp-session-id');
    if (sid) session = sid;

    let text;
    try {
      text = await res.text();
    } catch {
      throw new EngineError(`no answer within ${timeout} ms`);
    }
    if (!res.ok) throw new EngineError(`HTTP ${res.status} ${oneLine(text, 120)}`);
    if (!expectReply) return null;
    return parseReply(text, res.headers.get('content-type') ?? '', message.id);
  }

  async function rpc(method, params, label = method) {
    const id = nextId++;
    const t0 = Date.now();
    try {
      const result = await post({ jsonrpc: '2.0', id, method, params }, true);
      log.push({ label, ms: Date.now() - t0, ok: true });
      return result;
    } catch (err) {
      log.push({ label, ms: Date.now() - t0, ok: false, error: err.message });
      throw err;
    }
  }

  async function initialize() {
    const result = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'promise-test', version: '1.0.0' },
    });
    try {
      await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, false);
    } catch {
      // Some engines reject the notification. Judging does not depend on it.
    }
    return result;
  }

  async function listTools() {
    const result = await rpc('tools/list', {}, 'tools/list');
    return (result?.tools ?? []).map((tool) => tool.name);
  }

  // Never throws for a failed call: returns error text so judges can mark the promise broken.
  async function callTool(name, args) {
    try {
      const result = await rpc('tools/call', { name, arguments: args }, `call ${name}`);
      const text = (result?.content ?? [])
        .filter((c) => c?.type === 'text')
        .map((c) => c.text)
        .join('\n');
      return { error: null, isError: Boolean(result?.isError), text };
    } catch (err) {
      return { error: err.message, isError: false, text: '' };
    }
  }

  return { address, initialize, listTools, callTool, log, elapsed };
}
