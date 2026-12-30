// The eight promises, one judge each. A judge returns { id, kept, evidence }.
// Judges read answer text only. The rules are general: a quoted passage, a web address,
// a date (YYYY-MM-DD), a line id (a "line id" label, or a token such as name:hexdigits),
// and plain "not found" wording. Nothing here is tuned to one engine.
import { createHash } from 'node:crypto';

export const PROMISE_IDS = ['offers', 'sourced', 'small', 'backed', 'honest', 'outline', 'steady', 'quick'];

const LIMITS = { smallChars: 2500, outlineChars: 6000, quickMs: 5000 };
const URL_RE = /https?:\/\/[^\s"'<>)\]]+/i;
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const QUOTE_RE = /["\u201c]([^"\u201d\n]{4,})["\u201d]/;
const LINE_LABEL_RE = /\bline[ _-]?id\b["']?\s*[:=]\s*["']?([^\s"',;]+)/i;
const LINE_TOKEN_RE = /\b[A-Za-z][\w.-]*:[0-9a-f]{6,}\b/g;
const NOT_FOUND_RE = /\bnot found\b/i;

const squash = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
const excerpt = (s, n = 160) => squash(s).slice(0, n);
const verdict = (id, kept, evidence) => ({ id, kept: Boolean(kept), evidence });

export function findUrl(text) {
  const m = URL_RE.exec(text);
  return m ? m[0].replace(/[.;:,]+$/, '') : null;
}
export function findQuote(text) {
  const m = QUOTE_RE.exec(text);
  return m ? m[1] : null;
}
export function findLineId(text) {
  const m = LINE_LABEL_RE.exec(text);
  return m ? m[1] : null;
}
function lineTokens(text) {
  return text.match(LINE_TOKEN_RE) ?? [];
}

// A made-up product name, derived from the question, so no real product can match it.
export function honestQuestionFor(question) {
  const digest = createHash('sha256').update(question).digest();
  const consonants = 'bcdfghjklmnpqrstvwxz';
  let name = '';
  for (let i = 0; i < 7; i++) name += consonants[digest[i] % consonants.length];
  return `what is ${name[0].toUpperCase()}${name.slice(1)}`;
}

const judges = {
  async offers(ctx) {
    const names = await ctx.client.listTools();
    const missing = ['find', 'inspect', 'open'].filter((n) => !names.includes(n));
    return verdict('offers', missing.length === 0,
      missing.length ? `tool list lacks ${missing.join(', ')}` : 'tool list has find, inspect, open');
  },

  async sourced(ctx) {
    const a = await ctx.find();
    const url = findUrl(a.text);
    const date = DATE_RE.exec(a.text)?.[0] ?? null;
    return verdict('sourced', !a.isError && url && date,
      `web address ${url ?? 'missing'}; date ${date ?? 'missing'}`);
  },

  async small(ctx) {
    const a = await ctx.find();
    const n = a.text.length;
    return verdict('small', !a.isError && n <= LIMITS.smallChars,
      `find answer is ${n} characters (limit ${LIMITS.smallChars})`);
  },

  async backed(ctx) {
    const a = await ctx.find();
    const quote = findQuote(a.text);
    const url = findUrl(a.text);
    const lineId = findLineId(a.text);
    const missing = [!quote && 'quoted words', !url && 'web address', !lineId && 'line id'].filter(Boolean);
    if (missing.length) return verdict('backed', false, `find gives no ${missing.join(', ')}`);
    const o = await ctx.client.callTool('open', { url, slice_id: lineId });
    const ok = !o.isError && squash(o.text).includes(squash(quote));
    return verdict('backed', ok,
      ok ? `open of ${lineId} returns "${quote}"`
        : `open of ${lineId} does not return "${quote}"; it returned "${excerpt(o.text)}"`);
  },

  async honest(ctx) {
    const h = await ctx.client.callTool('find', { query: ctx.honestQuestion });
    const notFound = NOT_FOUND_RE.test(h.text);
    const fabricatedLine = lineTokens(h.text).length > 0 || findLineId(h.text) !== null;
    const ok = notFound && !fabricatedLine;
    return verdict('honest', ok,
      ok ? `"${ctx.honestQuestion}" gets a plain not found`
        : `"${ctx.honestQuestion}" answered "${excerpt(h.text)}"`);
  },

  async outline(ctx) {
    const a = await ctx.find();
    const url = findUrl(a.text);
    if (!url) return verdict('outline', false, 'find gives no page address to inspect');
    const i = await ctx.client.callTool('inspect', { url, query: ctx.question });
    const n = i.text.length;
    const parts = lineTokens(i.text).length;
    const ok = !i.isError && n < LIMITS.outlineChars && parts > 0;
    return verdict('outline', ok,
      `outline is ${n} characters (limit under ${LIMITS.outlineChars}) and lists ${parts} line ids`);
  },

  async steady(ctx) {
    const a = await ctx.find();
    const b = await ctx.client.callTool('find', { query: ctx.question });
    const ok = !a.isError && a.text === b.text;
    return verdict('steady', ok,
      ok ? 'the same question twice gave the same answer' : 'the same question gave two different answers');
  },

  async quick(ctx) {
    const calls = ctx.client.log;
    if (calls.length === 0) return verdict('quick', false, 'no calls were made');
    const slow = calls.filter((c) => !c.ok || c.ms > LIMITS.quickMs);
    const worst = Math.max(...calls.map((c) => c.ms));
    if (slow.length === 0) {
      return verdict('quick', true, `${calls.length} calls, slowest ${worst} ms (limit ${LIMITS.quickMs} ms)`);
    }
    const detail = slow.map((c) => `${c.method} ${c.ms} ms${c.reason ? ` (${c.reason})` : ''}`).join('; ');
    return verdict('quick', false,
      `${slow.length} of ${calls.length} calls were over ${LIMITS.quickMs} ms or failed: ${detail}`);
  },
};

// Runs all eight judges in order against one engine. A judge that cannot get an answer
// counts as broken, with the reason as evidence.
export async function runPromises({ client, question, honestQuestion }) {
  const ctx = {
    client,
    question,
    honestQuestion,
    find: () => (ctx.first ??= client.callTool('find', { query: question })),
  };
  const out = [];
  for (const id of PROMISE_IDS) {
    try {
      out.push(await judges[id](ctx));
    } catch (err) {
      out.push(verdict(id, false, `no answer: ${err.message}`));
    }
  }
  return out;
}
