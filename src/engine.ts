import { createHash } from 'node:crypto';
import type { IndexFile, PageRecord, SourceInfo } from './types.ts';
import type { Line, Past } from './history.ts';
import { roughSize, kindOf, sameValue, values, words, type Value } from './text.ts';

export interface Proof {
  /** The line in the public source file, pinned to the commit we read. Anyone can open it. */
  file: string;
  /** The edit that gave the line its present form. */
  edit: string | null;
}
export interface Was { line: string; from: string | null; until: string; edit: string }
export interface Hit {
  id: string;
  line: string;
  url: string;
  page: string;
  heading: string;
  source: string;
  /** Day this fact landed on the page. `null` means on or before `historyFrom`. */
  since: string | null;
  historyFrom: string;
  readOn: string;
  was: Was[];
  fingerprint: string;
  proof: Proof;
}
export interface Found { status: 'found'; answer: Hit; others: Hit[]; size: number; pageSize: number }
export interface NotFound { status: 'not_found'; reason: string; missing: string[]; closest: { page: string; url: string } | null; size: number }
export type Verdict = 'still_true' | 'was_true' | 'says_otherwise' | 'no_figure' | 'not_found';
export interface Checked {
  verdict: Verdict; summary: string; answer: Hit | null; pageSize: number; was: (Was & { url: string; page: string; next: string | null }) | null; missing: string[]; size: number;
}

interface Doc { page: PageRecord; source: SourceInfo; line: Line | null; past: Past | null; owner: Line | null; length: number }
interface Posting { doc: number; weight: number }
interface Scored { doc: number; score: number; matched: Set<string> }

export const fingerprint = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);

const FIELD = { text: 1, lead: 0.55, title: 0.7, product: 0.5 } as const;

export class Engine {
  readonly sources: SourceInfo[] = [];
  readonly stats = { pages: 0, lines: 0, oldLines: 0 };
  private docs: Doc[] = [];
  private postings = new Map<string, Posting[]>();
  private meanLength = 1;

  constructor(files: IndexFile[]) {
    let total = 0;
    for (const file of files) {
      this.sources.push(file.source);
      for (const page of file.pages) {
        this.stats.pages++;
        const product = words(`${file.source.name} ${page.url.replace(/^https?:\/\/[^/]+/, '')}`, true);
        const title = words(`${page.title}`, true);
        const add = (line: Line | null, past: Past | null, owner: Line | null): void => {
          const text = words((line ?? past)!.text, true);
          const lead = words((line ?? past)!.headings.join(' '), true);
          const id = this.docs.push({ page, source: file.source, line, past, owner, length: text.length }) - 1;
          total += text.length;
          const weight = new Map<string, number>();
          for (const [list, field] of [[product, FIELD.product], [title, FIELD.title], [lead, FIELD.lead]] as const) {
            for (const word of new Set(list)) weight.set(word, Math.max(weight.get(word) ?? 0, field));
          }
          for (const word of text) weight.set(word, (weight.get(word) ?? 0) + FIELD.text);
          for (const [word, w] of weight) {
            const list = this.postings.get(word);
            if (list) list.push({ doc: id, weight: w }); else this.postings.set(word, [{ doc: id, weight: w }]);
          }
        };
        for (const line of page.lines) {
          this.stats.lines++;
          add(line, null, null);
          for (const past of line.past) { this.stats.oldLines++; add(null, past, line); }
        }
        for (const past of page.gone) { this.stats.oldLines++; add(null, past, null); }
      }
    }
    this.meanLength = total / (this.docs.length || 1);
  }

  private idf(word: string): number {
    const n = this.postings.get(word)?.length ?? 0;
    return Math.log(1 + (this.docs.length - n + 0.5) / (n + 0.5));
  }

  private rank(terms: string[], accept: (doc: Doc) => boolean, limit: number): Scored[] {
    const scores = new Map<number, Scored>();
    for (const term of terms) {
      const idf = this.idf(term);
      for (const { doc, weight } of this.postings.get(term) ?? []) {
        const entry = this.docs[doc] as Doc;
        if (!accept(entry)) continue;
        const norm = 1.1 * (0.35 + 0.65 * (entry.length / this.meanLength));
        const part = (idf * weight * 2.1) / (weight + norm);
        const seen = scores.get(doc);
        if (seen) { seen.score += part; seen.matched.add(term); } else scores.set(doc, { doc, score: part, matched: new Set([term]) });
      }
    }
    return [...scores.values()].sort((a, b) => b.score - a.score || a.doc - b.doc).slice(0, limit);
  }

  private coverage(terms: string[], matched: Set<string>): number {
    let have = 0;
    let all = 0;
    for (const term of terms) { const idf = Math.min(this.idf(term), 9); all += idf; if (matched.has(term)) have += idf; }
    return all ? have / all : 0;
  }

  private hit(doc: Doc, line: Line): Hit {
    const { page, source } = doc;
    const edit = (commit: string | null): string | null => (commit ? `https://github.com/${source.repo}/commit/${commit}` : null);
    return {
      id: `${source.id}:${fingerprint(page.url + line.line + line.text)}`,
      line: line.text, url: page.url, page: page.title, heading: line.headings.at(-1) ?? '', source: source.name,
      since: line.since, historyFrom: source.historyFrom, readOn: source.readOn,
      was: line.past.slice(0, 3).map((past) => ({ line: past.text, from: past.from, until: past.until, edit: edit(past.commit) as string })),
      fingerprint: fingerprint(line.text),
      proof: { file: `https://github.com/${source.repo}/blob/${source.head}/${page.path}?plain=1#L${line.line}`, edit: edit(line.commit) },
    };
  }

  /** The exact line that answers a question, or an honest no. */
  find(query: string, options: { changedSince?: string } = {}): Found | NotFound {
    const terms = [...new Set(words(query))];
    if (!terms.length) return this.no('The question has no searchable words.', [], null);
    const unknown = terms.filter((term) => !this.postings.has(term));
    const wants = wanted(query);
    const accept = (doc: Doc): boolean => doc.line !== null && (!options.changedSince || (doc.line.since !== null && doc.line.since >= options.changedSince));
    const ranked = this.rank(terms, accept, 400).map((entry) => {
      const doc = this.docs[entry.doc] as Doc;
      const line = doc.line as Line;
      let score = entry.score * (0.35 + this.coverage(terms, entry.matched)) * this.trust(doc);
      if (wants && !values(line.text).some(wants)) score *= 0.45;
      if (line.kind === 'code') score *= 0.6;
      return { ...entry, score };
    }).sort((a, b) => b.score - a.score || a.doc - b.doc);
    const best = ranked[0];
    const closest = best ? this.docs[best.doc] as Doc : null;
    if (!best || !closest?.line) return this.no('Nothing in the index matches.', unknown.length ? unknown : terms, null);
    const covered = this.coverage(terms, best.matched);
    const missing = terms.filter((term) => !best.matched.has(term));
    if (covered < 0.68) return this.no('No single line covers the question.', missing, closest);
    if (wants && !values(closest.line.text).some(wants)) return this.no('The closest line gives no figure of the kind you asked for.', missing, closest);
    const seen = new Set([closest.line.text]);
    const others: Hit[] = [];
    for (const entry of ranked.slice(1)) {
      if (others.length === 2 || entry.score < best.score * 0.72) break;
      const doc = this.docs[entry.doc] as Doc;
      if (!doc.line || seen.has(doc.line.text)) continue;
      seen.add(doc.line.text);
      others.push(this.hit(doc, doc.line));
    }
    const answer = this.hit(closest, closest.line);
    return { status: 'found', answer, others, size: roughSize(answer.line), pageSize: roughSize('x'.repeat(closest.page.chars)) };
  }

  /**
   * Is the figure in this statement still the one on the page?
   * Rules can compare figures. They cannot judge meaning, so a statement without
   * a figure gets the closest line to read and no verdict.
   */
  check(claim: string): Checked {
    const facts = values(claim);
    const subject = [...new Set(words(claim))].filter((term) => !/^\d/.test(term));
    let pageSize = 0;
    const result = (verdict: Verdict, summary: string, answer: Hit | null, missing: string[] = [], was: Checked['was'] = null): Checked =>
      ({ verdict, summary, answer, was, missing, pageSize: answer ? pageSize : 0, size: roughSize((was?.line ?? '') + (answer?.line ?? '')) });
    if (subject.length < 2) return result('not_found', 'Say what the statement is about, in a few more words.', null, subject);

    const text = (doc: Doc): string => (doc.line ?? doc.past)!.text;
    const holds = (doc: Doc): boolean => facts.every((fact) => values(text(doc)).some((value) => sameValue(fact, value)));
    const candidates = this.rank(subject, (doc) => (doc.line ? doc.line.kind !== 'code' : true), 500).map((entry) => {
      const doc = this.docs[entry.doc] as Doc;
      const covered = this.coverage(subject, entry.matched);
      return { doc, covered, matched: entry.matched, score: entry.score * (0.35 + covered) * this.trust(doc) };
    }).sort((a, b) => b.score - a.score);
    const now = candidates.filter((entry) => entry.doc.line);
    const top = now[0];
    if (!top || top.covered < 0.55) return result('not_found', 'No page in the index says this, now or before.', null, subject.filter((term) => !top?.matched.has(term)));
    const current = (entry: { doc: Doc }): Hit => {
      pageSize = Math.ceil(entry.doc.page.chars / 4);
      return this.hit(entry.doc, entry.doc.line as Line);
    };
    if (!facts.length) return result('no_figure', 'There is no figure here to compare, so read the closest line yourself.', current(top));

    const best = (candidates[0] as { score: number }).score;
    const near = (entry: { covered: number; score: number }): boolean => entry.covered >= 0.6 && entry.score >= best * 0.6;
    const stands = now.find((entry) => near(entry) && holds(entry.doc));
    const old = candidates.find((entry) => near(entry) && entry.doc.past && holds(entry.doc) && !(entry.doc.owner && facts.every((fact) => values(entry.doc.owner!.text).some((value) => sameValue(fact, value)))));
    if (stands && !(old && old.score > stands.score * 1.15)) return result('still_true', 'The page says this today.', current(stands));
    if (old?.doc.past) {
      const { past, owner, page, source } = old.doc;
      pageSize = Math.ceil(page.chars / 4);
      const was = { line: past.text, from: past.from, until: past.until, edit: `https://github.com/${source.repo}/commit/${past.commit}`, url: page.url, page: page.title, next: owner?.text ?? null };
      return owner
        ? result('was_true', `The page said this until ${past.until}. It now says something else.`, this.hit(old.doc, owner), [], was)
        : result('was_true', `The page said this until ${past.until}. The line has since been removed.`, null, [], was);
    }
    const kinds = new Set(facts.map((fact) => kindOf(fact)));
    const other = now.find((entry) => entry.covered >= 0.7 && entry.score >= best * 0.75 && values(text(entry.doc)).some((value) => kinds.has(kindOf(value))));
    if (other) return result('says_otherwise', 'The closest line gives a different figure.', current(other));
    return result('not_found', 'No page in the index gives this figure, now or before.', null, subject.filter((term) => !top.matched.has(term)));
  }

  /** Upgrade guides describe the old way on purpose, so they come after the reference pages. */
  private trust(doc: Doc): number {
    const text = (doc.line ?? doc.past)!.text;
    let trust = 1;
    if (/\/(upgrading|migrating|migrate|migration|changelog|release-notes|codemods|blog|faq|examples?|tutorials?)\b/.test(doc.page.url)) trust *= 0.6;
    if (/\b(previous(ly)?|formerly|used to|back to|earlier versions?|prior to|no longer|was changed|for example|e\.g\.)\b/i.test(text)) trust *= 0.7;
    return trust;
  }

  /** The newest edits that changed a figure: proof that pages move, and things to try. */
  recent(limit = 6): { before: string; after: string; on: string; page: string; url: string; source: string }[] {
    const out: { before: string; after: string; on: string; page: string; url: string; source: string }[] = [];
    const newest = this.docs.filter((doc) => doc.past && doc.owner?.past[0] === doc.past && doc.past.text.length < 170 && doc.owner.text.length < 190)
      .sort((a, b) => b.past!.until.localeCompare(a.past!.until));
    const used = new Set<string>();
    for (const doc of newest) {
      const before = doc.past!.text;
      const after = doc.owner!.text;
      const old = values(before);
      const now = values(after);
      const moved = old.filter((value) => !now.some((other) => sameValue(value, other)));
      if (used.has(doc.page.url) || old.length !== now.length || moved.length !== 1 || !moved[0]?.unit || /version|v\d|20\d\d|^total\b|quantity/i.test(before)) continue;
      used.add(doc.page.url);
      out.push({ before, after, on: doc.past!.until, page: doc.page.title, url: doc.page.url, source: doc.source.name });
      if (out.length === limit) break;
    }
    return out;
  }

  /** A line with its neighbours, for an agent that needs a little more. */
  open(id: string, around = 3): { url: string; lines: { line: number; text: string; asked: boolean }[] } | null {
    const [sourceId] = id.split(':');
    for (const doc of this.docs) {
      if (!doc.line || doc.source.id !== sourceId || this.hit(doc, doc.line).id !== id) continue;
      const at = doc.page.lines.indexOf(doc.line);
      return {
        url: doc.page.url,
        lines: doc.page.lines.slice(Math.max(0, at - around), at + around + 1).map((line) => ({ line: line.line, text: line.text, asked: line === doc.line })),
      };
    }
    return null;
  }

  private no(reason: string, missing: string[], doc: Doc | null): NotFound {
    return { status: 'not_found', reason, missing, closest: doc ? { page: doc.page.title, url: doc.page.url } : null, size: roughSize(reason) };
  }
}

/** "How long" must be answered with a time, "how much memory" with a size. */
export function wanted(query: string): ((value: Value) => boolean) | null {
  const q = query.toLowerCase();
  const time = new Set(['ms', 's', 'min', 'h', 'day', 'week', 'month', 'year']);
  const size = new Set(['b', 'kb', 'mb', 'gb', 'tb']);
  if (/\bhow long\b|\btimeout\b.*\?|\bduration\b/.test(q)) return (value) => time.has(value.unit);
  if (/\bhow (big|large)\b|\bhow much (memory|storage|space|disk)\b|\b(memory|size) limit\b/.test(q)) return (value) => size.has(value.unit);
  if (/\bhow much\b.*\b(cost|charge|price)|\b(price|cost) of\b|\bpricing\b/.test(q)) return (value) => value.unit === '$';
  if (/\bhow many\b|\blimits?\b|\bmaximum\b|\bmax\b/.test(q)) return () => true;
  return null;
}
