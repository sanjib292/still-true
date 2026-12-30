/** Words, numbers and sizes. Everything here is plain rules: no model is called. */

const MULTIPLIER: Record<string, number> = { thousand: 1e3, k: 1e3, million: 1e6, billion: 1e9 };

const UNIT: Record<string, string> = {
  b: 'b', byte: 'b', bytes: 'b', kb: 'kb', kib: 'kb', mb: 'mb', mib: 'mb', gb: 'gb', gib: 'gb', tb: 'tb', tib: 'tb',
  ms: 'ms', millisecond: 'ms', milliseconds: 'ms', s: 's', sec: 's', second: 's', seconds: 's',
  min: 'min', mins: 'min', minute: 'min', minutes: 'min', h: 'h', hour: 'h', hours: 'h',
  day: 'day', days: 'day', week: 'week', weeks: 'week', month: 'month', months: 'month', year: 'year', years: 'year',
  '%': '%', percent: '%',
};

/** Words that shape a question but say nothing about its subject. */
const STOP = new Set(
  `a an the of to in on at for from by with and or but if is are was were be been being am do does did can could will would
  should shall may might must i you we they it its this that these those there here my your our their me us them
  what which who whom whose when where why how much many long fast big large often far old quickly
  have has had get gets got tell say says said know find show give please any some no not nor so than then as into about
  allow allows allowed let lets permit permits still now currently today just only also up per each every
  use used uses using happen happens mean means work works`.split(/\s+/),
);

const SYNONYM: Record<string, string> = {
  maximum: 'limit', max: 'limit', quota: 'limit', cap: 'limit', ceiling: 'limit', limitation: 'limit',
  price: 'cost', pricing: 'cost', priced: 'cost', charge: 'cost', fee: 'cost',
  repo: 'repository', config: 'configuration', configure: 'configuration', db: 'database',
  env: 'environment', js: 'javascript', ts: 'typescript', params: 'parameter', param: 'parameter',
  function: 'function', func: 'function', removed: 'remove', deprecated: 'deprecate',
  requirement: 'require', minimum: 'require', min: 'require', need: 'require', needed: 'require',
  replaced: 'rename', replace: 'rename', renamed: 'rename', successor: 'rename',
  retention: 'retain', keep: 'retain', kept: 'retain', stored: 'store',
  expiry: 'expire', expiration: 'expire', cached: 'cache', caching: 'cache', caches: 'cache',
};

export function stem(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  let w = word;
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (/(ss|us|is)$/.test(w)) return w;
  else if (/(sses|xes|ches|shes)$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith('s')) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 4 && /([bdfgmnprt])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

const root = (word: string): string => stem(SYNONYM[word] ?? SYNONYM[word.replace(/s$/, '')] ?? word);

interface Split { whole: string | null; parts: { root: string; stop: boolean }[] }
const splits = new Map<string, Split>();

function split(chunk: string): Split {
  const known = splits.get(chunk);
  if (known) return known;
  const parts = chunk
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s._\-/]+/)
    .map((part) => part.toLowerCase())
    .filter(Boolean);
  const made: Split = { whole: parts.length > 1 ? chunk.toLowerCase() : null, parts: parts.map((part) => ({ root: root(part), stop: STOP.has(part) })) };
  if (splits.size < 200_000) splits.set(chunk, made);
  return made;
}

/** `useEffect` is searchable as itself and as "use effect". */
export function words(text: string, keepStop = false): string[] {
  const out: string[] = [];
  for (const chunk of text.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/[A-Za-z0-9_$]+(?:[._\-/][A-Za-z0-9_$]+)*/g) ?? []) {
    const { whole, parts } = split(chunk);
    if (whole) out.push(whole);
    for (const part of parts) if (keepStop || !part.stop) out.push(part.root);
  }
  return out;
}

export interface Value { amount: number; unit: string }

/** "10 million", "128 MB", "30-second" and "$0.50" all become comparable values. */
export function values(text: string): Value[] {
  const out: Value[] = [];
  const clean = text.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const pattern = /(?<![\w.])(\$)?(\d+(?:\.\d+)?)(?:[\s-]*(thousand|million|billion|k)\b)?(?:[\s-]*(%|[A-Za-z]+))?/gi;
  for (const m of clean.matchAll(pattern)) {
    const amount = Number(m[2]) * (m[3] ? MULTIPLIER[m[3].toLowerCase()] ?? 1 : 1);
    const unit = m[1] ? '$' : UNIT[(m[4] ?? '').toLowerCase()] ?? '';
    out.push({ amount, unit });
  }
  return out;
}

const FIGURE = /(?<![\w.])(\$)?(\d[\d,]*(?:\.\d+)?)(?:[\s-]*(thousand|million|billion|k)\b)?(?:[\s-]*(%|[A-Za-z]+))?/gi;
/** The statement without its figures: "up to 10 MB" is about neither 10 nor MB. */
export const bare = (text: string): string => text.replace(FIGURE, (all, dollar: string | undefined, _n, _m, word: string | undefined) => (word && !dollar && UNIT[word.toLowerCase()] ? ' ' : all));
/** What the plain numbers count: "4 slices" gives "slice". Numbers with a unit are left out. */
export function counted(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(FIGURE)) {
    const word = match[4]?.toLowerCase();
    if (match[1] || !word || word === '%' || UNIT[word] || STOP.has(word) || word.length < 4) continue;
    // In "10 active projects" the thing counted is the project.
    const next = text.slice(match.index + match[0].length).match(/^\s+([a-z]{3,}s)\b/)?.[1];
    out.push(root(next && !STOP.has(next) && !UNIT[next] && !word.endsWith('s') ? next : word));
  }
  return out;
}

const PLANS = /\b(free|hobby|pro|team|business|enterprise|paid|premium|personal|bundled|unbound)\b/gi;
const plans = (text: string): Set<string> => new Set((text.match(PLANS) ?? []).map((plan) => plan.toLowerCase()));
/** False when both name a plan and the line is about another one. "Paid" covers every plan that isn't free. */
export function samePlan(claim: string, line: string): boolean {
  const asked = plans(claim);
  const given = plans(line);
  if (!asked.size || !given.size) return true;
  const paid = (plan: string): boolean => plan !== 'free' && plan !== 'hobby';
  return [...asked].some((plan) => given.has(plan) || (paid(plan) && given.has('paid')) || (plan === 'paid' && [...given].some(paid)));
}
/** "Founded in 2009" gives a date, and a date is not a figure to compare with a size or a code. */
export const namesYear = (text: string): boolean => /\b(in|since|from|until|by|of)\s+(19|20)\d\d\b(?!\s*(ms|[kmgt]i?b)\b)/i.test(text);

const SCALE: Record<string, [string, number]> = {
  b: ['size', 1], kb: ['size', 1e3], mb: ['size', 1e6], gb: ['size', 1e9], tb: ['size', 1e12],
  ms: ['time', 1], s: ['time', 1e3], min: ['time', 6e4], h: ['time', 3.6e6], day: ['time', 8.64e7], week: ['time', 6.048e8],
};

/** The family a figure belongs to, so a size is never compared with a time. */
export const kindOf = (value: Value): string => SCALE[value.unit]?.[0] ?? value.unit;

/** 1 GB equals 1000 MB; 5 minutes equals 300 seconds; a bare 5 never equals 5 GB. */
export function sameValue(a: Value, b: Value): boolean {
  const left = SCALE[a.unit];
  const right = SCALE[b.unit];
  if (left && right) return left[0] === right[0] && Math.abs(a.amount * left[1] - b.amount * right[1]) < 1e-6;
  return a.unit === b.unit && a.amount === b.amount;
}

/** A rough reading size for a model: four characters count as one. Always shown as "about". */
export const roughSize = (text: string): number => Math.ceil(text.length / 4);

export const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
