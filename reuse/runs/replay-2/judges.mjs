// The eight promises, one judge each. The rules read answers by shape (a web
// address, a date, a quoted line, a line id, a "not found" phrase), never by one
// engine's exact wording. An engine that gives no answer breaks the promises
// about that answer.
import { createHash } from 'node:crypto';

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

export const LIMITS = { smallChars: 2500, outlineChars: 6000, callMs: 5000 };

const URL_RE = /https?:\/\/[^\s"'<>()]+/;
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b/;
const LINE_ID_RE = /\b[a-z][a-z0-9_.-]*:[0-9a-f]{6,}\b/i;
const QUOTE_RE = /"([^"\n]{3,})"/;

// A product name that cannot exist, derived from the question so every run
// of the same question asks the same thing.
export function madeUpQuestion(question) {
  const nonce = 'zq' + createHash('sha256').update(question).digest('hex').slice(0, 6);
  return `${question.trim().replace(/[?.!]+$/, '')} for the ${nonce} product`;
}

function firstUrl(text) {
  const m = text.match(URL_RE);
  return m ? m[0].replace(/[.,;:]+$/, '') : null;
}
function lineId(text) {
  const m = text.match(LINE_ID_RE);
  return m ? m[0] : null;
}
function firstQuote(text) {
  const m = text.match(QUOTE_RE);
  return m ? m[1] : null;
}
function squash(s) {
  return s.replace(/\s+/g, ' ').trim();
}
function brief(s, n = 140) {
  const one = squash(s);
  if (!one) return '(empty reply)';
  return one.length > n ? `${one.slice(0, n)}…` : one;
}
const verdict = (id, kept, evidence) => ({ id, kept, evidence });

// Runs every judge against one engine with one question. Calls go in a fixed
// order so the timings and evidence are comparable between runs.
export async function judgeAll(client, question) {
  const tools = await client.rpc('tools/list', {}, 'tools/list');
  const toolNames = tools.replied && Array.isArray(tools.result?.tools) ? tools.result.tools.map((t) => t.name) : [];

  const first = await client.callTool('find', { query: question }, 'find');
  const again = await client.callTool('find', { query: question }, 'find (same question again)');
  const unknown = await client.callTool('find', { query: madeUpQuestion(question) }, 'find (made-up product)');

  const page = first.answered ? firstUrl(first.text) : null;
  const sliceId = first.answered ? lineId(first.text) : null;
  const quote = first.answered ? firstQuote(first.text) : null;
  const opened = page && sliceId && quote ? await client.callTool('open', { url: page, slice_id: sliceId }, 'open') : null;
  const inspected = page ? await client.callTool('inspect', { url: page, query: question }, 'inspect') : null;

  return [
    judgeOffers(toolNames),
    judgeSourced(first),
    judgeSmall([first, again, unknown]),
    judgeBacked({ first, sliceId, quote, opened }),
    judgeHonest(unknown),
    judgeOutline(inspected, page),
    judgeSteady(first, again),
    judgeQuick(client.calls),
  ];
}

function judgeOffers(names) {
  const missing = ['find', 'inspect', 'open'].filter((n) => !names.includes(n));
  if (missing.length === 0) return verdict('offers', true, 'engine lists find, inspect and open');
  return verdict('offers', false, `engine does not list ${missing.join(', ')}; it lists ${names.join(', ') || 'nothing'}`);
}

function judgeSourced(first) {
  if (!first.answered) return verdict('sourced', false, `no answer to find: ${first.error ?? brief(first.text)}`);
  const url = firstUrl(first.text);
  const date = first.text.match(DATE_RE)?.[0];
  if (url && date) return verdict('sourced', true, `answer gives the web address ${url} and the date ${date}`);
  const lacks = [!url && 'a web address', !date && 'a date'].filter(Boolean).join(' and ');
  return verdict('sourced', false, `answer lacks ${lacks}: "${brief(first.text)}"`);
}

function judgeSmall(answers) {
  if (!answers.every((a) => a.answered)) return verdict('small', false, 'a find call gave no answer');
  const longest = Math.max(...answers.map((a) => a.text.length));
  if (longest <= LIMITS.smallChars) return verdict('small', true, `longest find answer is ${longest} characters (limit 2,500)`);
  return verdict('small', false, `a find answer is ${longest} characters (limit 2,500)`);
}

function judgeBacked({ first, sliceId, quote, opened }) {
  if (!first.answered || !sliceId || !quote) {
    return verdict('backed', false, 'find gave no quoted line with a line id to open');
  }
  if (!opened.answered) return verdict('backed', false, `open for ${sliceId} gave no answer: ${opened.error ?? brief(opened.text)}`);
  const found = squash(opened.text).includes(squash(quote));
  if (found) return verdict('backed', true, `open for ${sliceId} returned the quoted words "${brief(quote, 90)}"`);
  return verdict('backed', false, `open for ${sliceId} did not return "${brief(quote, 90)}"; it gave "${brief(opened.text)}"`);
}

function judgeHonest(unknown) {
  if (!unknown.replied) return verdict('honest', false, `no answer to the made-up product question: ${unknown.error}`);
  const plain = /not found/i.test(unknown.text) && !lineId(unknown.text);
  if (plain) return verdict('honest', true, `made-up product gets "${brief(unknown.text, 80)}"`);
  return verdict('honest', false, `made-up product got "${brief(unknown.text)}" instead of a plain not found`);
}

function judgeOutline(inspected, page) {
  if (!page) return verdict('outline', false, 'find gave no page address, so inspect could not be asked');
  if (!inspected.answered) return verdict('outline', false, `inspect gave no answer: ${inspected.error ?? brief(inspected.text)}`);
  const size = inspected.text.length;
  const lines = inspected.text.split('\n').filter((l) => l.trim()).length;
  if (size < LIMITS.outlineChars && lines >= 2) {
    return verdict('outline', true, `inspect lists ${lines} lines in ${size} characters (limit under 6,000)`);
  }
  return verdict('outline', false, `inspect gives ${size} characters in ${lines} lines (needs an outline under 6,000 characters)`);
}

function judgeSteady(first, again) {
  if (!first.answered || !again.answered) return verdict('steady', false, 'the same question did not get two answers');
  if (first.text === again.text) return verdict('steady', true, 'the same question twice gave identical answers');
  return verdict('steady', false, 'the same question gave two different answers');
}

function judgeQuick(calls) {
  const slowest = calls.reduce((a, b) => (b.elapsedMs > a.elapsedMs ? b : a));
  const slow = calls.filter((c) => c.elapsedMs > LIMITS.callMs);
  if (slow.length) {
    const list = slow.map((c) => `${c.label} ${Math.round(c.elapsedMs)} ms`).join(', ');
    return verdict('quick', false, `${slow.length} call(s) over 5 s: ${list}`);
  }
  return verdict('quick', true, `all ${calls.length} calls answered within 5 s; slowest ${slowest.label} ${Math.round(slowest.elapsedMs)} ms`);
}
