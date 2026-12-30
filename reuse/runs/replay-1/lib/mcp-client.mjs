// Minimal MCP client over HTTP. Accepts JSON replies and event-stream replies.
// Node built-ins only. Every call is timed and logged; a total time budget caps the whole run.

export class CallError extends Error {}

export function readAnswer(result) {
  if (!result || typeof result !== 'object') return { text: '', isError: true };
  const parts = (Array.isArray(result.content) ? result.content : [])
    .filter((c) => c && typeof c.text === 'string')
    .map((c) => c.text);
  return { text: parts.join('\n'), isError: result.isError === true };
}

function parseReply(text, contentType, id) {
  if (contentType.includes('text/event-stream')) {
    const messages = [];
    let data = [];
    for (const line of text.split(/\r?\n/)) {
      if (line === '') {
        if (data.length) messages.push(data.join('\n'));
        data = [];
      } else if (line.startsWith('data:')) {
        data.push(line.slice(5).trimStart());
      }
    }
    if (data.length) messages.push(data.join('\n'));
    const parsed = messages.map((m) => JSON.parse(m));
    return parsed.find((m) => m.id === id) ?? parsed.at(-1) ?? null;
  }
  return text.trim() === '' ? null : JSON.parse(text);
}

export function createClient(endpoint, { callCapMs = 20000, budgetMs = 50000 } = {}) {
  const deadline = Date.now() + budgetMs;
  const log = [];
  let sessionId = null;
  let nextId = 1;
  let reached = false;

  async function send(body, expectReply) {
    const left = deadline - Date.now();
    const entry = { method: body.method, ms: 0, ok: false, reason: '' };
    log.push(entry);
    if (left <= 0) {
      entry.reason = 'time budget used up';
      throw new CallError(entry.reason);
    }
    const capMs = Math.min(callCapMs, left);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), capMs);
    const t0 = Date.now();
    try {
      const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
      if (sessionId) headers['mcp-session-id'] = sessionId;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      reached = true;
      const sid = res.headers.get('mcp-session-id');
      if (sid) sessionId = sid;
      const text = await res.text();
      entry.ms = Date.now() - t0;
      if (!res.ok) throw new CallError(`HTTP ${res.status}`);
      if (!expectReply) {
        entry.ok = true;
        return null;
      }
      const msg = parseReply(text, res.headers.get('content-type') || '', body.id);
      if (!msg) throw new CallError('no JSON-RPC reply');
      if (msg.error) throw new CallError(`JSON-RPC error: ${msg.error.message ?? 'unknown'}`);
      entry.ok = true;
      return msg.result;
    } catch (err) {
      entry.ms = Date.now() - t0;
      entry.reason = err.name === 'AbortError'
        ? `no answer within ${capMs} ms`
        : (err.cause?.code ?? err.message);
      throw err instanceof CallError ? err : new CallError(entry.reason);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    endpoint,
    log,
    get reached() {
      return reached;
    },
    async initialize() {
      const result = await send({
        jsonrpc: '2.0',
        id: nextId++,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'promise-test', version: '1.0.0' },
        },
      }, true);
      await send({ jsonrpc: '2.0', method: 'notifications/initialized' }, false).catch(() => {});
      return result;
    },
    async listTools() {
      const result = await send({ jsonrpc: '2.0', id: nextId++, method: 'tools/list', params: {} }, true);
      return (result?.tools ?? []).map((t) => t.name);
    },
    async callTool(name, args) {
      const result = await send({
        jsonrpc: '2.0',
        id: nextId++,
        method: 'tools/call',
        params: { name, arguments: args },
      }, true);
      return readAnswer(result);
    },
  };
}
