// The eight promises, checked over MCP JSON-RPC against any engine address.
// Node built-ins only.

import { performance } from 'node:perf_hooks';

export const PROMISES = [
  { id: 'offers', text: 'the engine lists find, inspect and open' },
  { id: 'sourced', text: 'an answer from find carries a web address and a date' },
  { id: 'small', text: 'an answer from find is at most 2,500 characters' },
  { id: 'backed', text: 'the words find quotes come back when open is called for that line' },
  { id: 'honest', text: 'a question about a product that does not exist gets a plain "not found"' },
  { id: 'outline', text: 'inspect lists the parts of a page and stays under 6,000 characters' },
  { id: 'steady', text: 'the same question twice gives the same answer' },
  { id: 'quick', text: 'every call answers within 5 seconds' },
];

const QUICK_MS = 5000;
// A call slower than this is treated as no answer at all, so a hung engine cannot stall the test.
const HARD_CAP_MS = 20000;
const MAX_FIND_CHARS = 2500;
const MAX_OUTLINE_CHARS = 6000;
const NONEXISTENT = 'what is the memory limit of a Kubernetes sidecar unicorn gizmo';

function parseBody(body, contentType) {
  if (contentType.includes('text/event-stream')) {
    const data = body
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .pop();
    return data ? JSON.parse(data) : null;
  }
  return JSON.parse(body);
}

function makeRpc(address, calls) {
  let nextId = 0;
  return async function rpc(method, params, label) {
    nextId += 1;
    const ctrl = new AbortController();
    const cap = setTimeout(() => ctrl.abort(), HARD_CAP_MS);
    const started = performance.now();
    let msg = null;
    let error = null;
    try {
      const res = await fetch(address, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId, method, params }),
        signal: ctrl.signal,
      });
      msg = parseBody(await res.text(), res.headers.get('content-type') ?? '');
    } catch (e) {
      error = ctrl.signal.aborted ? `no answer within ${HARD_CAP_MS / 1000} s` : `request failed: ${e.message}`;
    } finally {
      clearTimeout(cap);
    }
    const ms = Math.round(performance.now() - started);
    const ok = !error && !!msg && !msg.error;
    calls.push({ label, ms, ok });
    return { ms, msg, error, ok };
  };
}

async function callTool(rpc, name, args) {
  const r = await rpc('tools/call', { name, arguments: args }, name);
  if (!r.ok) {
    return { text: '', ok: false, failure: r.error ?? JSON.stringify(r.msg?.error ?? 'no result') };
  }
  const text = (r.msg.result?.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n');
  const isError = r.msg.result?.isError === true;
  return { text, ok: !isError, failure: isError ? text : null };
}

const firstUrl = (s) => s.match(/https?:\/\/[^\s)"]+/)?.[0] ?? null;
const firstDate = (s) => s.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? null;
const firstQuote = (s) => s.match(/"([^"\n]{3,})"/)?.[1] ?? null;
const firstLineId = (s) => s.match(/Line id:\s*(\S+)/)?.[1] ?? null;
const oneLine = (s) => s.replace(/\s+/g, ' ').trim();

export async function runChecks(address, question) {
  const calls = [];
  const rpc = makeRpc(address, calls);
  const kept = {};
  const evidence = {};

  // offers
  const listed = await rpc('tools/list', {}, 'tools/list');
  const names = listed.msg?.result?.tools?.map((t) => t.name) ?? [];
  const missing = ['find', 'inspect', 'open'].filter((n) => !names.includes(n));
  kept.offers = names.length > 0 && missing.length === 0;
  evidence.offers = kept.offers
    ? `engine lists ${names.join(', ')}`
    : `missing ${missing.join(', ') || '(no tool list returned)'}`;

  // find, asked twice for steady, once with a non-existent product for honest
  const f1 = await callTool(rpc, 'find', { query: question });
  const f2 = await callTool(rpc, 'find', { query: question });
  const fx = await callTool(rpc, 'find', { query: NONEXISTENT });

  // sourced
  const url = f1.ok ? firstUrl(f1.text) : null;
  const date = f1.ok ? firstDate(f1.text) : null;
  kept.sourced = f1.ok && !!url && !!date;
  evidence.sourced = f1.ok
    ? `address ${url ?? 'none'}; date ${date ?? 'none'}`
    : `no answer from find: ${f1.failure}`;

  // small
  const len = f1.text.length;
  kept.small = f1.ok && len <= MAX_FIND_CHARS;
  evidence.small = f1.ok
    ? `${len} characters (limit ${MAX_FIND_CHARS})`
    : `no answer from find: ${f1.failure}`;

  // backed: open the line find pointed at and look for the words find quoted
  const quote = f1.ok ? firstQuote(f1.text) : null;
  const slice = f1.ok ? firstLineId(f1.text) : null;
  if (url && quote && slice) {
    const o = await callTool(rpc, 'open', { url, slice_id: slice });
    kept.backed = o.ok && oneLine(o.text).includes(oneLine(quote));
    evidence.backed = kept.backed
      ? `open(${slice}) returned the quoted line "${quote}"`
      : `open(${slice}) did not return "${quote}"${o.ok ? '' : ` (${o.failure})`}`;
  } else {
    kept.backed = false;
    evidence.backed = 'find gave no quote, line id or address to open';
  }

  // honest
  kept.honest = fx.ok && /not found/i.test(fx.text) && !/Line id:/i.test(fx.text);
  evidence.honest = fx.ok
    ? `"${oneLine(fx.text).slice(0, 100)}"`
    : `no answer from find: ${fx.failure}`;

  // outline
  if (url) {
    const ins = await callTool(rpc, 'inspect', { url, query: question });
    const sections = (ins.text.match(/^\S+:\S+ .+ \(\d+ lines?\)\s*$/gm) ?? []).length;
    const ilen = ins.text.length;
    kept.outline = ins.ok && ilen < MAX_OUTLINE_CHARS && sections >= 2;
    evidence.outline = ins.ok
      ? `${sections} section lines, ${ilen} characters (must be under ${MAX_OUTLINE_CHARS})`
      : `no answer from inspect: ${ins.failure}`;
  } else {
    kept.outline = false;
    evidence.outline = 'no address from find to inspect';
  }

  // steady
  kept.steady = f1.ok && f2.ok && f1.text === f2.text;
  evidence.steady = kept.steady
    ? `two identical answers of ${f1.text.length} characters`
    : 'the two answers to the same question differ or did not arrive';

  // quick: judged over every call made in this run
  const slowest = calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0, label: 'none' });
  const slowCalls = calls.filter((c) => c.ms > QUICK_MS);
  kept.quick = slowCalls.length === 0 && calls.every((c) => c.ok || c.ms <= QUICK_MS) && calls.length > 0;
  evidence.quick = slowCalls.length === 0
    ? `slowest call ${slowest.ms} ms (${slowest.label}) across ${calls.length} calls`
    : `${slowCalls.length} call(s) over ${QUICK_MS} ms; slowest ${slowest.ms} ms (${slowest.label})`;

  const promises = PROMISES.map((p) => ({
    id: p.id,
    promise: p.text,
    kept: kept[p.id] === true,
    evidence: evidence[p.id],
  }));
  return { engine: address, question, promises, calls };
}
