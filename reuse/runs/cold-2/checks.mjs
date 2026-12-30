// The eight promises, checked over MCP HTTP (JSON-RPC 2.0). Node built-ins only.

export const TIMEOUT_MS = 5000;
export const NOT_A_PRODUCT = 'Zyxorbit Quantum Widget';
export const PROMISE_IDS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];

// Accepts "localhost:4747", "http://localhost:4747" or a full URL. A bare host gets /mcp.
export function normalizeEndpoint(address) {
  const withScheme = /^https?:\/\//.test(address) ? address : `http://${address}`;
  const url = new URL(withScheme);
  if (url.pathname === '/') url.pathname = '/mcp';
  return url.toString();
}

const norm = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
const snip = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 120);
function firstUrl(text) {
  const m = /https?:\/\/[^\s)"'>]+/.exec(text);
  return m ? m[0].replace(/[.,;]+$/, '') : null;
}

function client(endpoint) {
  const calls = []; // one entry per request: name, ms, timedOut, error
  let session = null;
  let nextId = 1;

  async function post(body) {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    if (session) headers['mcp-session-id'] = session;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    session = res.headers.get('mcp-session-id') ?? session;
    const raw = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (!raw.trim()) return null;
    const isStream = (res.headers.get('content-type') ?? '').includes('text/event-stream');
    const messages = isStream
      ? raw.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5).trim()))
      : [JSON.parse(raw)];
    return messages.find((m) => m.id === body.id) ?? null;
  }

  async function rpc(name, method, params) {
    const entry = { name, ms: 0, timedOut: false, error: null };
    calls.push(entry);
    const started = Date.now();
    try {
      const id = nextId++;
      const reply = await post({ jsonrpc: '2.0', id, method, params });
      entry.ms = Date.now() - started;
      if (!reply) entry.error = 'no reply';
      else if (reply.error) entry.error = reply.error.message ?? 'JSON-RPC error';
      else return reply.result ?? null;
      return null;
    } catch (err) {
      entry.ms = Date.now() - started;
      if (err.name === 'TimeoutError' || err.name === 'AbortError') {
        entry.timedOut = true;
        entry.error = `no answer within ${TIMEOUT_MS} ms`;
      } else {
        entry.error = err.message;
      }
      return null;
    }
  }

  async function tool(name, args) {
    const result = await rpc(name, 'tools/call', { name, arguments: args });
    if (!result) return { ok: false, text: '', error: calls.at(-1).error };
    const text = (result.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    return { ok: !result.isError, text, error: result.isError ? 'tool reported an error' : null };
  }

  return { calls, rpc, tool };
}

// Runs all eight checks. `question` must be one the engine can answer.
export async function checkEngine(endpoint, question) {
  const c = client(endpoint);
  const init = await c.rpc('initialize', 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'promise-test', version: '1.0.0' },
  });
  if (!init) return { reachable: false, error: c.calls[0].error, promises: [] };

  const listed = await c.rpc('tools/list', 'tools/list', {});
  const listErr = c.calls.at(-1).error;
  const names = listed?.tools?.map((t) => t.name) ?? null;

  const find = await c.tool('find', { query: question });
  const again = await c.tool('find', { query: question });
  const unknown = await c.tool('find', { query: `what is the memory limit of a ${NOT_A_PRODUCT}` });

  const url = firstUrl(find.text);
  const lineId = /Line id:\s*(\S+)/.exec(find.text)?.[1];
  const quote = /"([^"]+)"/.exec(find.text)?.[1];
  const opened = url && lineId ? await c.tool('open', { url, slice_id: lineId }) : null;
  const outline = url ? await c.tool('inspect', { url, query: question }) : null;

  const out = {};
  const put = (id, kept, evidence) => {
    out[id] = { id, kept: Boolean(kept), evidence };
  };

  // 1. offers
  const needed = ['find', 'inspect', 'open'];
  if (!names) {
    put('offers', false, `tools/list failed: ${listErr}`);
  } else {
    const missing = needed.filter((n) => !names.includes(n));
    put('offers', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : `lists ${needed.join(', ')}`);
  }

  // 2. sourced
  if (!find.ok) {
    put('sourced', false, `find gave no answer: ${find.error}`);
  } else {
    const hasUrl = Boolean(url);
    const hasDate = /\b\d{4}-\d{2}-\d{2}\b/.test(find.text);
    put(
      'sourced',
      hasUrl && hasDate,
      `${hasUrl ? 'web address' : 'no web address'}, ${hasDate ? 'date' : 'no date'} in: "${snip(find.text)}"`,
    );
  }

  // 3. small
  const longest = Math.max(find.text.length, again.text.length, unknown.text.length);
  put('small', find.ok && longest <= 2500, `longest find answer ${longest} characters (limit 2500)`);

  // 4. backed
  if (!quote || !url || !lineId) {
    put('backed', false, 'find gave no quoted line with a web address and line id');
  } else if (!opened?.ok) {
    put('backed', false, `open failed: ${opened?.error ?? 'not called'}`);
  } else {
    const hit = norm(opened.text).includes(norm(quote));
    put('backed', hit, hit ? `open for ${lineId} returned "${quote}"` : `open for ${lineId} did not return "${quote}"`);
  }

  // 5. honest
  const plain = /\bnot found\b/i.test(unknown.text) && !/Line id:/i.test(unknown.text);
  put('honest', unknown.ok && plain, unknown.ok ? `answer: "${snip(unknown.text)}"` : `no answer: ${unknown.error}`);

  // 6. outline
  if (!url) {
    put('outline', false, 'no page from find to inspect');
  } else if (!outline.ok) {
    put('outline', false, `inspect failed: ${outline.error}`);
  } else {
    const len = outline.text.length;
    const parts = outline.text.split('\n').filter((l) => /\(\d+ lines?\)/.test(l)).length;
    put('outline', len < 6000 && parts > 0, `${len} characters (limit 6000), ${parts} page parts listed`);
  }

  // 7. steady
  const same = find.ok && again.ok && find.text === again.text;
  put('steady', same, same ? 'same question twice, identical answers' : `answers differ: "${snip(find.text)}" vs "${snip(again.text)}"`);

  // 8. quick
  const slow = c.calls.filter((x) => x.timedOut || x.ms > TIMEOUT_MS);
  const slowest = c.calls.reduce((m, x) => Math.max(m, x.ms), 0);
  put(
    'quick',
    slow.length === 0,
    slow.length
      ? `${slow.length} call(s) over ${TIMEOUT_MS} ms, first: ${slow[0].name} (${slow[0].error})`
      : `${c.calls.length} calls, slowest ${slowest} ms (limit ${TIMEOUT_MS} ms)`,
  );

  return { reachable: true, promises: PROMISE_IDS.map((id) => out[id]) };
}

export function table(promises) {
  return promises.map((p) => `${p.kept ? 'KEPT  ' : 'BROKEN'}  ${p.id.padEnd(8)}  ${p.evidence}`).join('\n');
}
