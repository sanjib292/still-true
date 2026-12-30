/**
 * Does a line speak in the same sense as the statement? The same figure can belong to another
 * plan, another period, or a minimum instead of a maximum. When in doubt, the answer is no.
 */
import { kindOf, sameValue, values, type Value } from './text.ts';

/** "Does not have a 128 MB limit". "No more than" and "not more than" are limits, not denials. */
export const denies = (text: string): boolean =>
  /\b(not|never|cannot|neither|nor)\b|n[’']t\b|\bno (?!more|less|longer than|later|fewer|greater|larger|limit)/i.test(text.replace(/\bnot? (more|less|longer|later|fewer|greater|larger) than\b/gi, ''));

const FLOOR = /\b(at least|at minimum|minimum|min|no less than|not less than|no fewer than|or (more|newer|later|higher|above|greater)|requires?|required|needs?)\b|\d\+|>=|≥/i;
const CEILING = /\b(at most|up to|maximum|max|no more than|not more than|no larger than|or (less|fewer|below)(?! than| the)|limit(s|ed)?|capp?(ed|s)?|cannot exceed|within|quota)\b|<=|≤/i;
/** A minimum is not proved by a line about a maximum, nor the other way round. */
export function sameDirection(claim: string, line: string): boolean {
  const least = /\b(at least|minimum|no less than|not less than|no fewer than|or (more|newer|later|higher|above|greater))\b/i.test(claim);
  const most = /\b(at most|up to|maximum|no more than|not more than|as (large|big|long|many) as)\b/i.test(claim);
  if (least && !most) return FLOOR.test(line);
  if (most && !least) return CEILING.test(line) || !(FLOOR.test(line) || /\bdefault\b/i.test(line));
  return true;
}

const PERIOD: Record<string, string> = { secondly: 'second', hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year', annual: 'year', annually: 'year' };
/** "Per 6 hours" gives "6 hour", "daily" gives "1 day". "Every 30 seconds" is a figure, not a rate. */
export function rates(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:\bper\s+|\beach\s+|\bevery\s+(?!\d)|\/\s*)(\d+\s+)?(second|minute|hour|day|week|month|year)s?\b|\ban?\s+(minute|hour|day|week|month|year)\b/gi)) out.push(`${(m[1] ?? '1').trim()} ${(m[2] ?? m[3] ?? '').toLowerCase()}`);
  if (/\b[kmgt]i?b-month/i.test(text)) out.push('1 month');
  for (const m of text.matchAll(/\b(hourly|daily|weekly|monthly|yearly|annual|annually)\b/gi)) out.push(`1 ${PERIOD[(m[1] ?? '').toLowerCase()]}`);
  return out;
}
export function sameRate(claim: string, line: string): boolean {
  const asked = rates(claim);
  const given = rates(line);
  return !asked.length || asked.some((rate) => given.includes(rate));
}

const SIGNED_OUT = /\b(unauthenticated|anonymous|signed out|logged out)\b/i;
const SIGNED_IN = /\b(authenticated|signed[- ]in|logged[- ]in)\b/i;
export const sameUser = (claim: string, line: string): boolean =>
  !(SIGNED_IN.test(claim) && !SIGNED_OUT.test(claim) && SIGNED_OUT.test(line) && !SIGNED_IN.test(line))
  && !(SIGNED_OUT.test(claim) && SIGNED_IN.test(line) && !SIGNED_OUT.test(line));

const PLAN = /\b(free|hobby|pro|team|business|enterprise|paid|premium|personal|bundled|unbound)\b/gi;
const plans = (text: string): string[] => [...new Set((text.match(PLAN) ?? []).map((plan) => plan.toLowerCase()))];
const RETIRED = new Set(['bundled', 'unbound']);
const covers = (asked: string, given: string): boolean => {
  if (asked === given) return true;
  if (RETIRED.has(asked) || RETIRED.has(given)) return false;
  const paid = (plan: string): boolean => plan !== 'free' && plan !== 'hobby' && plan !== 'personal';
  return (given === 'paid' && paid(asked)) || (asked === 'paid' && paid(given));
};
/** The parts of a line that speak for the plan the statement names. */
export function partsFor(claim: string, line: string): string[] {
  const asked = plans(claim);
  const given = plans(line);
  if (!asked.length) return given.length && given.every((plan) => RETIRED.has(plan)) ? [] : [line];
  if (!given.length) return [line];
  const fits = (list: string[]): boolean => list.some((plan) => asked.some((want) => covers(want, plan)));
  if (given.length === 1) return fits(given) ? [line] : [];
  const out: string[] = [];
  let last: string[] = [];
  for (const part of line.split(/\s+\|\s+|\s+\/\s+|[;,]\s+|\s+(?:and|or|but|while)\s+/)) {
    const here = plans(part);
    if (fits(here.length ? here : last)) out.push(part);
    if (here.length) last = here;
  }
  return out;
}
/** "10 GB (Paid) / 500 MB (Free)" gives 500 MB for free. */
export const figuresFor = (claim: string, line: string): Value[] => partsFor(claim, line).flatMap(values);
export const unlimited = (claim: string, line: string): boolean => line.includes(' | ') && partsFor(claim, line).some((part) => part !== line && /\b(no limit|unlimited)\b/i.test(part));

/** "Defaults to 1 hour and also offers 1 day" makes 1 hour the default. Null when the line doesn't say it that way. */
export function defaultOf(line: string): Value | null {
  const before = line.match(/(\$?\d[^|()/]{0,20})\(default\)/i);
  if (before) return values(before[1] ?? '')[0] ?? null;
  const after = line.match(/\bdefaults?(?:\s+(?:to|is|of|value(?:\s+is)?))?\s*[:(]?\s*(.{1,40})/i);
  return after && /\bdefaults?(\s+(to|is|of|value)|\s*:)/i.test(after[0]) ? values(after[1] ?? '')[0] ?? null : null;
}

const NUMBER: Record<string, string> = { two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
export const digits = (text: string): string => text.replace(/\b(two|three|four|five|six|seven|eight|nine|ten)\b/gi, (word) => NUMBER[word.toLowerCase()] ?? word);

/** Pages that set figures for a lesson, a bill or a move. They show a choice, not the rule. */
const path = (url: string): string => url.replace(/^https?:\/\/[^/]+/, '');
export const lesson = (url: string): boolean => /getting-?started|get-started|tutorial|example|sample|quickstart/i.test(path(url));
export const aside = (url: string): boolean => lesson(url) || /migrat|manage-your-usage/i.test(path(url));
export const advice = (line: string): boolean => /^\W*(make|use|set|choose|pick|try|consider|we recommend|avoid|add|keep|run)\b|\brecommend/i.test(line);

/** "Billed for every 10ms" is a billing step, not a limit. */
export const billing = (claim: string, line: string): boolean => /\b(billed|charged|metered|rounded up)\b/i.test(line) && !/\b(bill\w*|charg\w*|cost\w*|pric\w*|pay\w*|meter\w*|round\w*)\b|\$/i.test(claim);

export const agrees = (claim: string, line: string): boolean => !billing(claim, line) && sameDirection(claim, line) && sameRate(claim, line) && sameUser(claim, line);
export const gaveAny = (found: Value[], facts: Value[]): boolean => facts.every((fact) => found.some((value) => sameValue(fact, value)));
export const sameKind = (found: Value[], facts: Value[]): boolean => facts.some((fact) => found.some((value) => kindOf(value) === kindOf(fact)));

const PRODUCT = 'next(?:\\.?js)?|react(?: (?:native|router|compiler))?|node(?:\\.?js)?|typescript|postgres(?:ql)?|pg|docker(?: (?:compose|engine|desktop|scout))?|compose|buildx|buildkit|wrangler|miniflare|supabase(?:[ -](?:cli|js))?|turbopack|webpack|tailwind(?: ?css)?|eslint|python|swr|vite|deno|bun|npm|pnpm|yarn|pgbouncer|postgrest|debian|ubuntu|alpine|ai sdk|https?|tls|ssl|oauth|sha|aes|rsa|sqlite|windows|macos(?: \\w+)?|ios|android|(?:status |error |response )?(?:code|error|status)';
const NAMED = new RegExp(`(?<![\\w.])(?:(?:${PRODUCT})(?:\\s+(?:versions?|v))?[\\s@/-]+v?|versions?\\s+v?|v)\\d+(?:\\.(?:\\d+|x))*(?!\\.?\\d)(?![\\s-]*(?:%|[kmgt]i?b\\b|ms\\b|seconds?|minutes?|hours?|days?|times|million|billion))`, 'gi');
/**
 * "React 19 removed hooks": the 19 says which React is meant. It is not a figure to compare,
 * so finding "React 19" on a page proves nothing about the hooks.
 */
export const unversioned = (text: string): string => text.replace(NAMED, ' ');
export const onlyVersions = (claim: string): boolean => values(claim).length > 0 && values(unversioned(claim)).length === 0;
