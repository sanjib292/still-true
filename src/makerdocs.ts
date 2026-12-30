/**
 * Checks a statement against its maker's own docs as they are right now. Produck finds a service
 * that can search one site only. The lines it brings back go through the same rules as our own docs.
 */
import { program, type ChainOutput, type ChainPage } from './chain.ts';
import type { Line } from './history.ts';
import type { Maker } from './makers.ts';
import { parse } from './markdown.ts';
import type { Router } from './router.ts';
import { advice, agrees, defaultOf, denies, onlyVersions, partsFor, unversioned, digits } from './sense.ts';
import { bare, counted, kindOf, namesYear, sameValue, squash, values, words, type Value } from './text.ts';

/** Asks for the subject and leaves the figure out, so the search is not pushed towards pages that repeat it. */
export const subjectOf = (statement: string): string => squash(bare(statement).replace(/\$?(?<![\w.-])\d[\d,.]*(?![\w-])%?/g, ' ').replace(/\s+([.,])/g, '$1'));

export async function askMaker(router: Router, maker: Maker, statement: string): Promise<{ run: ChainOutput; at: string; old: boolean }> {
  const { result, at, old } = await router.execute(program({ subject: subjectOf(statement), docs: maker.sites, news: maker.news }), (run) => !!(run as ChainOutput).calls?.find((call) => call.job === 'docs')?.ok);
  return { run: result as ChainOutput, at, old };
}
/** The search is asked to stay on the maker's site. This makes sure of it. */
export const from = (pages: ChainPage[], sites: string[]): ChainPage[] => pages.filter(({ url }) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) && !new URL(url).username && sites.some((site) => { const host = new URL(url).hostname; return host === site || (host.endsWith(`.${site.replace(/^www\./, '')}`) && !/^(community|forums?|discuss|answers|blog|ideas|feedback)\./.test(host)); }));

/** Old news, translations and pages for older versions are all true of another day or another reader. */
const DATED = /\/(blogs?|news|changelog|whats-new|announcements?|press|community|forum|discussions?|customers|templates|archive|release-?notes?|releases|message-id|cookbook|mailing-?lists?)(\/|$)|whatsnew|release-?notes/i;
const OTHER = /\/([a-z]{2}[-_][a-z]{2}|ja|ko|zh|de|fr|es|pt|it|ru|id|tr|pl)(\/|$)(?<!\/en[-_](us|gb)\/?)/i;
const OLDER = /sdk|\/v?\d+(\.\d+)*\/(?!.*\/(current|latest)\/)|javadoc|\/legacy|deprecated/i;
export const speaksToday = (url: string): boolean => { const path = new URL(url).pathname; return !DATED.test(path) && !OTHER.test(path) && !OLDER.test(path); };

/** "From 5 TB to 50 TB" and "30 minutes, doubling the previous 15-minute limit" give both ends of a change. */
const MOVED = /\bfrom\s+(\$?\d[^.;|]{0,24}?)\s+to\s+(\$?\d[^.;,|]{0,24})/i;
const BEFORE = /\b(?:doubl\w+|tripl\w+|up from|increase\w* from|raised from|previous(?:ly)?|until (?:today|now))\b[^.;\d]{0,40}?(\$?\d[\d,.]*[\s-]?[a-z%]*)/i;
function moved(line: string): { old: Value[]; now: Value[] } | null {
  const both = MOVED.exec(line);
  if (both) return { old: values(both[1]!), now: values(both[2]!) };
  const before = BEFORE.exec(line);
  if (!before) return null;
  const old = values(before[1]!.replace(/-/g, ' '));
  const now = values(line.slice(0, before.index).replace(/(?<=\d)-(?=[a-z])/gi, ' ')).filter((value) => old.some((then) => kindOf(then) === kindOf(value) && !sameValue(then, value)));
  return old.length && now.length ? { old, now } : null;
}
/** "Times out" and "timeout" are one thing. */
const joined = (text: string): string => text.replace(/\btim(?:e|es|ed|ing)[ -]outs?\b/gi, 'timeout');
/** A limit for one edition or one kind of customer says nothing about the usual one. */
const SPECIAL = /\b(enterprise|premium|business|managed instances?|provisioned|preview|beta|sandbox|test mode|legacy|dedicated|on-premises|data center|gov(cloud)?|china|console)\b/gi;
const special = (statement: string, part: string): boolean => (part.match(SPECIAL) ?? []).some((word) => !statement.toLowerCase().includes(word.toLowerCase()));
const FILLER = new Set(words('after most least within about every using via support allow let long run last take get accept attach give expect wait send block truncate ship return include contain permit support provide come serve enforce store hold keep handle need put make single call containing before keep configured configure set cap capped any inside one'));
const SOFT = new Set(words('maximum max minimum limit limited size large big length total number single individual each api service setting variable parameter property option'));
/** The figure as the page writes it, in the statement's own unit where the page gives both. */
export function wording(line: string, value: Value, unit = value.unit): string {
  let first = '';
  for (const [found] of line.matchAll(/\$?\d[\d,.]*(?:[\s-]?(?:[KMGT]i?B|bytes?|milliseconds?|ms|seconds?|minutes?|hours?|days?|weeks?|months?|years?|million|billion|%))?/gi)) {
    const plain = found.replace(/[.,]$/, '');
    const given = values(plain.replace('-', ' ')).find((entry) => sameValue(entry, value));
    if (!given) continue;
    const said = plain.replace(/-(second|minute|hour|day|week|month|year)$/i, ' $1s');
    if (given.unit === unit) return said;
    first ||= said;
  }
  return first;
}

const linesOf = (extract: ChainPage): Line[] => {
  const seen = new Set<string>();
  return extract.parts.flatMap((part) => part.split(/\s\.\.\.\s|\n\.\.\.\n/)).flatMap((part) => parse(part.replace(/^(?=\|)/m, '\n')).pieces).filter((piece) => {
    if (piece.kind === 'code' || seen.has(piece.text)) return false;
    seen.add(piece.text);
    return true;
  }).map((piece, line) => ({ ...piece, kind: /^\|/.test(piece.text) ? 'row' : piece.kind, line, since: null, commit: null, past: [] }));
};

export interface Quote { line: string; url: string; page: string; /** The day the page was published, when it says so. */ on: string }
export interface MakerVerdict { verdict: 'still_true' | 'was_true' | 'says_otherwise' | null; quote: Quote | null; change: Quote | null; pages: number; swap: { from: string; to: string } | null }

/** "Between 256 KB and 2 GB", "1 MB = 1024 KB" and "such as 10 seconds" hold figures, but no limit. */
const NOT_A_RULE = /^\W*if\b|\b(larger|longer|bigger|greater) than [^.]*,( you can)? use\b|\breturns?\b|\bdisplayed\b|\bbetween\s+\$?\d|=\s*\$?\d|\b(such as|for example|e\.g\.|example|suppose|let[’']?s say|imagine)\b|\b(we|I) (am|are|propose|recommend|suggest)|\?$/i;
const RULE = /\b(up to|at most|max(imum)?|limit(s|ed)?|cannot exceed|can[’']?t exceed|no (more|larger|longer) than|exceeds?|quota|default(s)?|must (be|not)|allow(s|ed)?|per (second|minute|hour|day|month)|(larger|longer|bigger|more|greater) than|supports?|blocks?|accepts?|can|within|has|have|is|are)\b|\|/i;

/** A limit on a document's name is not a limit on the document. */
const PART = /(?<![a-z])(ids?|names?|keys?|paths?|headers?|parts?|batch(es)?|index(es)?|attributes?|tags?|labels?|metadata|urls?|connections?|segments?|chunks?|policy|policies|descriptions?|passwords?|tokens?|titles?|embeds?|timers?|delays?|fields?)(?![a-z])/gi;
const otherPart = (statement: string, line: string): boolean => {
  const label = line.includes(' | ') ? line.replace(/^\|\s*/, '').split(' | ')[0]!.replace(/^[A-Z][\w ]{0,24}:\s/, '') : line;
  const asked = new Set(words(statement));
  return (label.match(PART) ?? []).some((word) => !words(word).some((term) => asked.has(term)));
};
const PLAIN = new Set(words('rate global api overall standard usual feature item resource limit quota name type value'));
/** "Parts returned for a list parts request" is narrower than "parts", so that row speaks for something else. */
const narrower = (line: string, about: string[]): boolean => {
  if (!/\s\|\s/.test(line)) return false;
  const label = line.replace(/^\|\s*/, '').split(' | ')[0]!.replace(/^[A-Z][\w ]{0,24}:\s/, '');
  return new Set(words(label).filter((word) => !/\d/.test(word) && !about.includes(word) && !PLAIN.has(word) && !SOFT.has(word) && !FILLER.has(word))).size >= 2;
};
/** A default is not the most you can have, and neither is a minimum. A "default quota" is. */
const CEILING = /\b(up to|at most|max(imum)?|limit(ed)?|no more than)\b/i;
const usualOnly = (part: string): boolean => /\b(defaults?|min(imum)?)\b/i.test(part) && !/\b(up to|at most|max(imum)?|limit(s|ed)?|quotas?|extended|increased?)\b/i.test(part);
/** "Live mode: 100 requests per second. Sandbox: 25": each figure belongs to the words around it, so only the best match counts. */
function nearest(statement: string, line: string, about: string[], kind: string, things: string[]): Value[] {
  // In a sentence, "for Managed Instances" may stand far from its figure. In a table row, each cell speaks for itself.
  const usual = line.includes(' | ') ? line : line.split(/(?<=[a-z)%])\.\s+/).filter((sentence) => !special(statement, sentence)).join('. ');
  const cuts = usual.split(/(?<=[a-z)%])\s*[;,|/]\s+|(?<=[a-z)%])\.\s+|\s+(?:and|or|while|but|whereas)\s+|(?<=\bper (?:second|minute|hour|day|month))\s+/i).filter((part) => !special(statement, part) && !otherPart(statement, part) && !(CEILING.test(statement) && usualOnly(part))).map((part) => {
    const own = new Set(words(part));
    const counts = line.includes(' | ') || things.every((thing) => own.has(thing));
    return { given: counts ? values(part).filter((value) => kindOf(value) === kind) : [], held: about.filter((word) => own.has(word)).length };
  }).filter(({ given }) => given.length);
  const most = Math.max(0, ...cuts.map(({ held }) => held));
  return cuts.filter(({ held }) => held === most).flatMap(({ given }) => given);
}

/**
 * Looks at every line about the same thing and counts the pages behind each figure. The claimed
 * figure has to be the one most pages give. A figure on one stray line settles nothing.
 */
export function judgeMaker(maker: Maker, extracts: ChainPage[], claim: string): MakerVerdict {
  // "Lambda's" is about Lambda. The stray "s" would be a word no line can match.
  const statement = digits(claim).replace(/(?<=\w)[’']s\b/g, '');
  const none: MakerVerdict = { verdict: null, quote: null, change: null, pages: 0, swap: null };
  const facts = values(statement);
  if (facts.length !== 1 || denies(statement) || onlyVersions(statement) || namesYear(statement)) return none;
  const fact = facts[0]!;
  const kind = kindOf(fact);
  const own = new Set(words(`${maker.name} amazon aws google cloud microsoft azure`));
  const all = [...new Set(words(joined(bare(statement))).filter((word) => !/^\d/.test(word) && !own.has(word) && !FILLER.has(word)))];
  // "Maximum message size" is about messages. Pages word the rest in many ways.
  const about = all.filter((word) => !SOFT.has(word)).length ? all.filter((word) => !SOFT.has(word)) : all;
  if (!about.length) return none;
  // "S3" and "Firestore" often stand only in the page's title, not on every line under it.
  const product = new Set(words((statement.match(/\b[A-Z][A-Za-z0-9]*\b/g) ?? []).join(' ')));
  // "Keeps" and "retains" are too loose to insist on, but they tell two close lines apart.
  const loose = words(statement).filter((word) => FILLER.has(word));
  const things = counted(statement);
  const byDefault = about.includes('default');
  const changes: { quote: Quote; now: Value[] }[] = [];
  const votes: { value: Value; pages: Set<string>; best: { quote: Quote; score: number; whole: boolean } }[] = [];
  // A heading alone is too thin to call somebody wrong, so the line has to name the thing too.
  const named = (line: string): boolean => { const has = new Set(words(joined(line))); return about.some((word) => word !== 'default' && has.has(word)); };
  const lines = extracts.flatMap((extract) => linesOf(extract).map((line) => {
    const near = new Set(words(joined(`${line.text} ${line.headings.join(' ')}`)));
    const path = new URL(extract.url).pathname.replace(/[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])/g, ' ');
    return { text: digits(line.text), under: line.headings.length > 1 ? line.headings.at(-1)! : '', said: `${line.text} ${line.headings.join(' ')}`, near, wide: new Set([...near, ...words(joined(`${extract.title} ${path}`))]), quote: { line: line.text.replace(/^\|\s*|\s*\|$/g, ''), url: extract.url, page: extract.title, on: extract.on } };
  })).map((line) => ({ ...line, missed: about.filter((word) => !line.wide.has(word)).length })).filter(({ missed }) => missed <= Math.floor(about.length / 4));
  for (const { text, under, said, near, wide, quote, missed } of lines) {
    const move = moved(text);
    if (move) {
      if (!special(statement, text) && move.old.some((value) => sameValue(value, fact)) && !move.now.some((value) => sameValue(value, fact))) changes.push({ quote, now: move.now });
      continue;
    }
    if (!speaksToday(quote.url) || special(statement, new URL(quote.url).pathname) || special(statement, quote.page) || text.length > 700 || NOT_A_RULE.test(text) || !RULE.test(text) || advice(text) || (text.includes(' | ') && otherPart(statement, text)) || (otherPart(statement, under) && !(under.includes(',') && named(under))) || narrower(text, [...about, ...own])) continue;
    // The thing itself has to be on the line or its heading. The product may stand in the page's title.
    const held = about.filter((word) => near.has(word) || (product.has(word) && wide.has(word))).length;
    if (!about.some((word) => near.has(word)) || held < Math.ceil(about.length * 0.6) || !agrees(statement, said) || (byDefault && !near.has('default')) || !things.every((thing) => near.has(thing))) continue;
    const set = byDefault ? defaultOf(text) ?? values(/\bdefaults?\b[^.;|]{0,70}?(\d[\d,.]*(?:\s?[a-z%]+)?)/i.exec(text)?.[1] ?? '').find((value) => kindOf(value) === kind) ?? null : null;
    const given = byDefault ? (set ? [set] : []) : partsFor(statement, unversioned(text.replace(/\bdefault and max(imum)?\b/gi, 'maximum'))).flatMap((part) => nearest(statement, part, about, kind, things));
    const score = held / about.length - missed * 0.35 + loose.filter((word) => near.has(word)).length * 0.1 + (/\b(max(imum)?|up to|limit|cannot exceed|at most|default)\b/i.test(text) ? 0.5 : 0) - Math.max(0, near.size - 14) / 60;
    for (const value of given.filter((entry) => kindOf(entry) === kind)) {
      const vote = votes.find((entry) => sameValue(entry.value, value));
      if (!vote) votes.push({ value, pages: new Set([quote.url]), best: { quote, score, whole: missed === 0 && held === about.length } });
      else {
        vote.pages.add(quote.url);
        const higher = score > vote.best.score;
        // Of two lines with the same figure, the one that names the thing is the one to show.
        const shown = named(text) === named(vote.best.quote.line) ? (higher ? quote : vote.best.quote) : named(text) ? quote : vote.best.quote;
        vote.best = higher ? { quote: shown, score, whole: missed === 0 && held === about.length } : { ...vote.best, quote: shown };
      }
    }
  }
  const rank = (vote: (typeof votes)[number]): number => vote.pages.size + vote.best.score + (vote.best.whole ? 0.5 : 0);
  const mine = votes.find((vote) => sameValue(vote.value, fact));
  const rival = votes.filter((vote) => vote !== mine).sort((a, b) => rank(b) - rank(a))[0];
  const swap = (line: string, value: Value): MakerVerdict['swap'] => { const from = wording(statement, fact); const to = wording(line, value, fact.unit); return from && to ? { from, to } : null; };
  // The change that counts is the one that ends at the figure the docs give now.
  const change = (rival ? changes.find(({ now }) => now.some((value) => sameValue(value, rival.value))) : null) ?? (rival && mine ? null : changes.sort((a, b) => b.quote.on.localeCompare(a.quote.on))[0]) ?? null;
  if (change) {
    const now = change.now.find((value) => rival && sameValue(value, rival.value)) ?? change.now[0]!;
    // Changes pages often carry no day. The announcement of the same figure does.
    const same = changes.filter((entry) => entry.now.some((value) => sameValue(value, now)) && entry.quote.on);
    const news = [...same.map(({ quote }) => ({ text: quote.line, quote })), ...lines].filter(({ text, quote }) => quote.on && values(text.replace(/(?<=\d)-(?=[a-z])/gi, ' ')).some((value) => sameValue(value, now))).sort((a, b) => a.quote.on.localeCompare(b.quote.on))[0];
    const first = same.map(({ quote }) => quote).sort((a, b) => a.on.localeCompare(b.on))[0];
    const dated = first ?? news?.quote ?? change.quote;
    const agreed = rival && sameValue(rival.value, now) ? rival : null;
    return { verdict: 'was_true', quote: agreed ? agreed.best.quote : dated, change: dated, pages: agreed?.pages.size ?? 1, swap: swap(`${agreed ? agreed.best.quote.line : ''} ${change.quote.line}`, now) };
  }
  if (mine && (!rival || rank(mine) > rank(rival))) return { verdict: 'still_true', quote: mine.best.quote, change: null, pages: mine.pages.size, swap: null };
  if (rival && rival.best.score >= 1 && named(rival.best.quote.line) && (rival.pages.size > 1 || rival.best.whole) && !otherPart(statement, rival.best.quote.line) && (!mine || (mine.best.score < rival.best.score && rival.pages.size >= mine.pages.size * 2 + 1))) return { verdict: 'says_otherwise', quote: rival.best.quote, change: null, pages: rival.pages.size, swap: swap(rival.best.quote.line, rival.value) };
  return none;
}
