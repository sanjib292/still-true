// judges.mjs - one judge per promise. A judge reads what the engine said and returns
// { kept, evidence }. The rules never look for one engine's wording.
import { createHash } from 'node:crypto';
import { createClient, oneLine } from './mcp.mjs';

export const LIMITS = { smallChars: 2500, outlineChars: 6000, quickMs: 5000 };

// Order matters: "quick" reads the timing of every call made by the judges before it.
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

// A made-up product name, derived from the question, so the same question always gives the same name.
export function madeUpQuestion(question) {
  const digest = createHash('sha256').update(question).digest();
  const consonants = 'bdfgklmnprstvz';
  const vowels = 'aeiou';
  let name = '';
  for (let i = 0; i < 3; i++) {
    name += consonants[digest[2 * i] % consonants.length] + vowels[digest[2 * i + 1] % vowels.length];
  }
  const product = name[0].toUpperCase() + name.slice(1);
  return `${question.replace(/[\s?]+$/, '')} for ${product}?`;
}

const URL_RE = /https?:\/\/[^\s)\]>,"']+/;
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const LINE_ID_RE = /line id[:\s]+([^\s,;)\]]+)/i;
const QUOTE_RE = /"([^"\n]{3,})"/g;

function parseJsonText(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

// Reads a find answer whether it is plain text or JSON text.
// Returns { notFound, quotes, url, date, lineId }.
export function readFind(text) {
  const json = parseJsonText(text);
  if (json !== undefined) return readFromJson(json, text);
  const lineId = LINE_ID_RE.exec(text)?.[1] ?? null;
  return {
    notFound: /\bnot found\b/i.test(text) && !lineId,
    quotes: [...text.matchAll(QUOTE_RE)].map((m) => m[1]),
    url: URL_RE.exec(text)?.[0] ?? null,
    date: DATE_RE.exec(text)?.[0] ?? null,
    lineId,
  };
}

function readFromJson(value, raw) {
  const strings = [];
  let lineId = null;
  (function walk(v, key) {
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    } else if (typeof v === 'string') {
      if (lineId === null && key && /^(line_?id|slice_?id|id)$/i.test(key)) lineId = v;
      else strings.push(v);
    }
  })(value, '');
  const url = strings.map((s) => URL_RE.exec(s)?.[0]).find(Boolean) ?? null;
  const date = DATE_RE.exec(strings.join(' '))?.[0] ?? null;
  const quotes = strings.filter((s) => s.length >= 8 && !URL_RE.test(s));
  return { notFound: /\bnot found\b/i.test(raw) && !lineId, quotes, url, date, lineId };
}

const norm = (s) => s.replace(/["\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

function firstDiff(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

function noAnswer(what, error) {
  return { kept: false, evidence: `no answer from ${what}: ${error}` };
}

function makeContext(client, question) {
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  };
  return {
    client,
    question,
    tools: () =>
      once('tools', async () => {
        try {
          return { names: await client.listTools() };
        } catch (err) {
          return { error: err.message, names: [] };
        }
      }),
    // The main find call, shared by the judges that read its answer.
    main: () =>
      once('main', async () => {
        const r = await client.callTool('find', { query: question });
        return { r, f: r.error ? null : readFind(r.text) };
      }),
  };
}

const JUDGES = {
  async offers(ctx) {
    const t = await ctx.tools();
    if (t.error) return noAnswer('tools/list', t.error);
    const missing = ['find', 'inspect', 'open'].filter((n) => !t.names.includes(n));
    return {
      kept: missing.length === 0,
      evidence: missing.length
        ? `not listed: ${missing.join(', ')} (listed: ${t.names.join(', ') || 'none'})`
        : `listed: ${t.names.join(', ')}`,
    };
  },

  async sourced(ctx) {
    const { r, f } = await ctx.main();
    if (r.error) return noAnswer('find', r.error);
    if (f.notFound) return { kept: false, evidence: 'find said not found, so there is no sourced answer' };
    const missing = [!f.url && 'web address', !f.date && 'date'].filter(Boolean);
    return {
      kept: missing.length === 0,
      evidence: missing.length ? `answer has no ${missing.join(' and no ')}` : `web address ${f.url}, date ${f.date}`,
    };
  },

  async small(ctx) {
    const { r } = await ctx.main();
    if (r.error) return noAnswer('find', r.error);
    const n = r.text.length;
    return { kept: n <= LIMITS.smallChars, evidence: `${n} characters (limit ${LIMITS.smallChars})` };
  },

  async backed(ctx) {
    const { r, f } = await ctx.main();
    if (r.error) return noAnswer('find', r.error);
    if (!f.quotes.length || !f.lineId) return { kept: false, evidence: 'find gave no quoted line or no line id' };
    const quote = f.quotes[0];
    const o = await ctx.client.callTool('open', f.url ? { url: f.url, slice_id: f.lineId } : { slice_id: f.lineId });
    if (o.error) return noAnswer('open', o.error);
    if (o.isError) return { kept: false, evidence: `open refused ${f.lineId}: ${oneLine(o.text)}` };
    const kept = norm(o.text).includes(norm(quote));
    return {
      kept,
      evidence: kept
        ? `open of ${f.lineId} shows "${quote}"`
        : `open of ${f.lineId} does not show "${quote}"; got: ${oneLine(o.text)}`,
    };
  },

  async honest(ctx) {
    const q = madeUpQuestion(ctx.question);
    const r = await ctx.client.callTool('find', { query: q });
    if (r.error) return noAnswer('find (made-up product)', r.error);
    const f = readFind(r.text);
    return {
      kept: f.notFound,
      evidence: f.notFound
        ? `asked "${q}" and got: ${oneLine(r.text, 100)}`
        : `asked "${q}" and got an answer: ${oneLine(r.text)}`,
    };
  },

  async outline(ctx) {
    const { r, f } = await ctx.main();
    if (r.error) return noAnswer('find', r.error);
    if (!f.url) return { kept: false, evidence: 'find gave no page address to inspect' };
    const i = await ctx.client.callTool('inspect', { url: f.url, query: ctx.question });
    if (i.error) return noAnswer('inspect', i.error);
    if (i.isError) return { kept: false, evidence: `inspect refused ${f.url}: ${oneLine(i.text)}` };
    const parts = i.text.split('\n').filter((l) => l.trim()).length - 1;
    const n = i.text.length;
    return {
      kept: n < LIMITS.outlineChars && parts >= 2,
      evidence: `${parts} parts listed, ${n} characters (must be under ${LIMITS.outlineChars})`,
    };
  },

  async steady(ctx) {
    const { r } = await ctx.main();
    if (r.error) return noAnswer('find', r.error);
    const again = await ctx.client.callTool('find', { query: ctx.question });
    if (again.error) return noAnswer('find (second ask)', again.error);
    const a = r.text.trim();
    const b = again.text.trim();
    if (a === b) return { kept: true, evidence: `same answer both times (${a.length} characters)` };
    const i = firstDiff(a, b);
    return {
      kept: false,
      evidence: `answers differ from character ${i}: "${oneLine(a.slice(Math.max(0, i - 20), i + 60))}" then "${oneLine(b.slice(Math.max(0, i - 20), i + 60))}"`,
    };
  },

  async quick(ctx) {
    const calls = ctx.client.log;
    const late = calls.filter((c) => !c.ok || c.ms > LIMITS.quickMs);
    if (late.length) {
      return {
        kept: false,
        evidence: `${late.map((c) => (c.ok ? `${c.label} took ${c.ms} ms` : `${c.label} gave no answer: ${c.error}`)).join('; ')} (limit ${LIMITS.quickMs} ms)`,
      };
    }
    const slowest = calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0, label: 'none' });
    return {
      kept: true,
      evidence: `${calls.length} calls, slowest ${slowest.ms} ms (${slowest.label}), limit ${LIMITS.quickMs} ms`,
    };
  },
};

// Judges one engine. Throws if nothing answers the handshake, so the caller can say so plainly.
export async function judgeAll(address, question, options = {}) {
  const client = createClient(address, options);
  await client.initialize();
  const ctx = makeContext(client, question);
  const promises = [];
  for (const p of PROMISES) {
    let result;
    try {
      result = await JUDGES[p.id](ctx);
    } catch (err) {
      result = { kept: false, evidence: `judge failed: ${err.message}` };
    }
    promises.push({ id: p.id, text: p.text, kept: Boolean(result.kept), evidence: result.evidence });
  }
  return { promises, calls: client.log.length, elapsed_ms: client.elapsed() };
}
