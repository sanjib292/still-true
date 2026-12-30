import { createHash } from 'node:crypto';
import type { IndexFile, PageRecord, SourceInfo } from './types.ts';
import type { Line, Past } from './history.ts';
import { stem, bare, counted, namesYear, roughSize, kindOf, sameValue, values, words, type Value } from './text.ts';
import { scope } from './scope.ts';
import { advice, agrees, aside, defaultOf, denies, digits, figuresFor, gaveAny, lesson, sameKind, unlimited, onlyVersions, unversioned } from './sense.ts';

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
/** A ranked page, the way an agent should see a search result: why it is here and how far to trust it. */
export interface Link { url: string; title: string; slice_id: string; date: string | null; trust: number; reason: string }
export interface Outline { url: string; title: string; updated: string | null; outline: { heading: string; slice_id: string; lines: number }[]; best: { slice_id: string; line: string } | null; warnings: string[] }
export type Role = 'builder' | 'buyer' | 'security';
const ROLE_PAGES: Record<Role, RegExp> = { builder: /api|reference|get-started|configuration|functions/, buyer: /pricing|billing|usage|plans|limits/, security: /security|auth|access|policy|permissions|limits/ };

export interface Found { status: 'found'; answer: Hit; others: Hit[]; size: number; pageSize: number }
export interface NotFound { status: 'not_found'; reason: string; missing: string[]; closest: { page: string; url: string } | null; size: number }
export type Verdict = 'still_true' | 'was_true' | 'mixed' | 'says_otherwise' | 'no_figure' | 'not_found';
export interface Checked {
  verdict: Verdict; summary: string; answer: Hit | null; pageSize: number; was: (Was & { url: string; page: string; next: string | null }) | null;
  /** A line somewhere that still gives the old figure, when the docs disagree. */
  stillSays: Hit | null; missing: string[]; closest: { page: string; url: string; line: string } | null; size: number;
}

interface Doc { page: PageRecord; source: SourceInfo; line: Line | null; past: Past | null; owner: Line | null; length: number }
interface Posting { doc: number; weight: number }
interface Scored { doc: number; score: number; matched: Set<string>; own: Set<string> }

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
        const entryScore = seen ?? { doc, score: 0, matched: new Set<string>(), own: new Set<string>() };
        entryScore.score += part;
        entryScore.matched.add(term);
        if (weight >= FIELD.text) entryScore.own.add(term);
        if (!seen) scores.set(doc, entryScore);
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
      let score = this.weigh(terms, entry, doc);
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
    // Units help to rank lines, but "a year has 365 days" is not about days.
    const about = new Set(words(bare(claim)).filter((term) => !/^\d/.test(term)));
    const { ours, outside } = scope(claim, this.sources);
    const named = new Set(this.sources.flatMap((source) => words(source.name)));
    // "3 toasters" and "3 regions" are both 3. They can only be compared when the line counts the same thing.
    const things = counted(claim);
    let pageSize = 0;
    let closest: Checked['closest'] = null;
    const result = (verdict: Verdict, summary: string, answer: Hit | null, missing: string[] = [], was: Checked['was'] = null, stillSays: Hit | null = null): Checked =>
      ({ verdict, summary, answer, was, stillSays, closest: verdict === 'not_found' ? closest : null, missing, pageSize: answer ? pageSize : 0, size: roughSize((was?.line ?? '') + (answer?.line ?? '')) });
    // "<script>alert(1)</script>" is pasted code. "<Image> has a default quality of 75" is a statement.
    const plain = words(bare(claim.replace(/<[^<>]*>/g, ' '))).filter((term) => !/^\d/.test(term));
    if (about.size < 2 || new Set(plain).size < 2) return result('not_found', 'Say what the statement is about, in a few more words.', null, subject);

    if (outside.length && !ours) return result('not_found', `The docs we read don’t speak for ${outside[0]}, so this isn’t checked.`, null, outside);
    // "Set timeout to 10 seconds" would match some page by luck.
    if (!ours && facts.length && about.size < 3) return result('not_found', 'Say which product this is about, so we check the right docs.', null, subject);

    const text = (doc: Doc): string => (doc.line ?? doc.past)!.text;
    const denied = claim.split(/(?<=[.!?:;])\s+/).some((part) => values(part).length > 0 && denies(part));
    // A period or a direction may stand in the heading above the line.
    const said = (doc: Doc): string => `${text(doc)} ${(doc.line ?? doc.past)!.headings.join(' ')}`;
    const byDefault = about.has('default');
    const holds = (line: string): boolean => {
      if (!gives(line, facts, subject) || !gaveAny(figuresFor(claim, line), facts)) return false;
      const set = byDefault ? defaultOf(line) : null;
      return !set || facts.some((fact) => sameValue(fact, set));
    };
    const candidates = this.rank(subject, (doc) => (!ours || ours.has(doc.source.id)) && (doc.line ? doc.line.kind !== 'code' : true), 500).map((entry) => {
      const doc = this.docs[entry.doc] as Doc;
      const covered = this.coverage(subject, entry.matched);
      return { doc, covered, matched: entry.matched, score: this.weigh(subject, entry, doc) };
    }).sort((a, b) => b.score - a.score);
    const now = candidates.filter((entry) => entry.doc.line);
    const top = now[0];
    if (top && top.covered >= 0.35) closest = { page: top.doc.page.title, url: top.doc.page.url, line: text(top.doc) };
    // A line that is no longer there still counts as something the docs once said.
    const lead = facts.length ? candidates[0] : top;
    if (!top || !lead || lead.covered < 0.55) return result('not_found', 'No page in the index says this, now or before.', null, subject.filter((term) => !top?.matched.has(term)));
    const current = (entry: { doc: Doc }): Hit => {
      pageSize = Math.ceil(entry.doc.page.chars / 4);
      return this.hit(entry.doc, entry.doc.line as Line);
    };
    if (!facts.length) return result('no_figure', 'There is no figure here to compare, so read the closest line yourself.', current(top));
    if (onlyVersions(claim)) {
      if (top.covered < 0.55) return result('not_found', 'No page in the index says this, now or before.', null, subject);
      // The line that names the same version is the one worth reading.
      const same = now.find((entry) => entry.covered >= 0.55 && entry.score >= top.score * 0.5 && entry.doc.line?.kind !== 'code' && gives(text(entry.doc), facts, subject));
      return result('no_figure', 'The number here only says which version you mean, so there is no figure to compare. Read the closest line yourself.', current(same ?? top));
    }

    // A line may say "not" about something else, so a denial never gets a verdict.
    if (denied) return result('not_found', 'This says something is not so. We compare figures, not meaning, so read the closest line yourself.', null);

    const best = (candidates[0] as { score: number }).score;
    const same = (entry: { doc: Doc; matched: Set<string> }): boolean => things.every((thing) => entry.matched.has(thing)) && agrees(claim, said(entry.doc));
    // A verdict also needs nearly every word of the statement on that line or its headings, not only the rare ones.
    const topic = [...about].filter((term) => !named.has(term));
    const most = (entry: { matched: Set<string> }, terms: string[]): boolean => terms.filter((term) => entry.matched.has(term)).length >= (terms.length <= 3 ? terms.length : terms.length - Math.floor(terms.length / 4));
    const whole = (entry: { matched: Set<string> }): boolean => most(entry, topic);
    // Which plan is meant is matched by its column, and a row says "Paid", not "paid plan".
    const unplanned = topic.filter((term) => term !== stem('plan'));
    // "AI SDK 7 requires Node.js 22" is on a Next.js page, but it is about the AI SDK.
    const stranger = (line: string): boolean => { const name = line.match(/^((?:[A-Z][\w.]*\s+){1,3})\d+(\.\d+)*\s+[a-z]/)?.[1]; return !!name && !words(name).some((word) => about.has(word)); };
    const near = (entry: { doc: Doc; covered: number; score: number; matched: Set<string> }): boolean => entry.covered >= 0.6 && entry.score >= best * 0.6 && same(entry);
    const kinds = new Set(facts.map((fact) => kindOf(fact)));
    // An example may set any figure. Only a line about the default can confirm a default.
    const defaults = (entry: { doc: Doc; matched: Set<string> }): boolean => !byDefault || (entry.matched.has('default') && !lesson(entry.doc.page.url));
    // "Up to 3 custom providers" says nothing about how many projects you get.
    const countsIt = (doc: Doc): boolean => !things.length || doc.line?.kind === 'row' || counted(digits(text(doc))).some((thing) => things.includes(thing));
    const other = now.find((entry) => entry.covered >= 0.7 && entry.score >= best * 0.7 && same(entry) && whole(entry) && !stranger(text(entry.doc)) && !namesYear(claim) && defaults(entry) && !aside(entry.doc.page.url) && !advice(text(entry.doc)) && countsIt(entry.doc) && (unlimited(claim, text(entry.doc)) || sameKind(figuresFor(claim, unversioned(text(entry.doc))), facts)));
    // A yes needs as much of the statement on the line as a no does. "KV metadata: 25 MiB" is not proved by the row for KV values.
    const stands = now.find((entry) => near(entry) && most(entry, unplanned) && defaults(entry) && holds(text(entry.doc)));
    // A line that was edited proves a change. A line that was only deleted proves much less.
    const olds = candidates.filter((entry) => near(entry) && entry.doc.past && holds(entry.doc.past.text));
    // "4 days, configurable to 14" became "configurable up to 14 days". That is the range without the default, so the 4 may still stand.
    const range = (line: string): boolean => /\bconfigurable (up )?to\b/i.test(line) && !/\bdefault/i.test(line) && !/\d[^|]*\bconfigurable/i.test(line);
    // "Costs: $25" that became nothing was only taken out. The new line must say something the old one didn't.
    const gave = (after: string, before: string): boolean => { const had = new Set(words(before, true)); return words(after, true).some((word) => !had.has(word)) || values(after).some((value) => kinds.has(kindOf(value))); };
    const edited = olds.find((entry) => entry.doc.owner && !holds(entry.doc.owner.text) && gave(entry.doc.owner.text, entry.doc.past!.text));
    if (stands && (!edited || stands.score > edited.score * 1.3 || (stands.doc.line?.since ?? '') >= (edited.doc.past?.until ?? ''))) {
      return result('still_true', 'The page says this today.', current(stands));
    }
    const old = edited ?? olds.find((entry) => !entry.doc.owner);
    if (old?.doc.past) {
      const { past, owner, page, source } = old.doc;
      const was = { line: past.text, from: past.from, until: past.until, edit: `https://github.com/${source.repo}/commit/${past.commit}`, url: page.url, page: page.title, next: owner?.text ?? null };
      // Taking a line away is not saying the opposite.
      if (!owner) return result('not_found', `The docs gave this figure until ${past.until}. That line was removed and nothing replaced it, so it may still be true.`, null, [], was);
      if (range(owner.text) && !range(past.text)) return result('not_found', `The docs gave this figure until ${past.until}. Now they only say how far it can be set, so it may still be the default.`, null, [], was);
      pageSize = Math.ceil(page.chars / 4);
      const answer = this.hit(old.doc, owner);
      const sibling = stands?.doc.page === page && stands.doc.line?.kind === 'row' && owner.kind === 'row';
      const elsewhere = stands && !sibling && stands.score >= old.score * 0.7 ? stands.doc : this.alsoOnPage(old.doc, facts, subject);
      return elsewhere?.line
        ? result('mixed', `The docs changed this on ${past.until}. Another line still gives your figure, so read both.`, answer, [], was, this.hit(elsewhere, elsewhere.line))
        : result('was_true', `The docs said this until ${past.until}. They now say something else.`, answer, [], was);
    }
    // A line that agrees, however far down, is enough to hold back a "no".
    const agreeing = now.find((entry) => entry.covered >= 0.6 && same(entry) && defaults(entry) && holds(digits(text(entry.doc))));
    if (agreeing && ours && whole(agreeing)) return result('still_true', 'The page says this today.', current(agreeing));
    if (agreeing) return result('not_found', 'The docs give more than one figure near this, so read the closest line yourself.', null);
    // A "no" is the costliest mistake, so it needs a statement that names the product whose page this is.
    if (other && ours) return result('says_otherwise', 'The closest line gives a different figure.', current(other));
    if (other) return result('not_found', 'The closest line gives a different figure, but the statement doesn’t name the product that page is about. Name the product to compare them.', null);
    return result('not_found', 'No page in the index gives this figure, now or before.', null, subject.filter((term) => !top.matched.has(term)));
  }

  /** The same page may still give the old figure, for instance to people on an older plan. */
  private alsoOnPage(doc: Doc, facts: Value[], subject: string[]): Doc | null {
    let best: Doc | null = null;
    let most = 0.45;
    for (const line of doc.page.lines) {
      // Another row of the table is about another thing, so it settles nothing.
      if (line.kind === 'code' || line === doc.owner || (line.kind === 'row' && doc.owner?.kind === 'row') || !gives(line.text, facts, subject)) continue;
      const own = new Set(words(line.text));
      const covered = this.coverage(subject, own);
      if (covered > most) { most = covered; best = { ...doc, line, past: null, owner: null }; }
    }
    return best;
  }

  private weigh(terms: string[], entry: Scored, doc: Doc): number {
    return entry.score * (0.35 + this.coverage(terms, entry.matched)) * (0.6 + 0.4 * this.coverage(terms, entry.own)) * this.trust(doc);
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

  /** Ranked pages with a date, a trust score and a reason. The page itself is never sent. */
  links(query: string, options: { role?: Role; freshness?: string } = {}, limit = 5): Link[] {
    const terms = [...new Set(words(query))];
    const ranked = this.rank(terms, (doc) => doc.line !== null && (!options.freshness || (doc.page.updated ?? '') >= options.freshness), 400)
      .map((entry) => {
        const doc = this.docs[entry.doc] as Doc;
        return { doc, covered: this.coverage(terms, entry.matched), score: this.weigh(terms, entry, doc) * (options.role && ROLE_PAGES[options.role].test(doc.page.url) ? 1.25 : 1) };
      }).sort((a, b) => b.score - a.score);
    const out: Link[] = [];
    for (const { doc, covered } of ranked) {
      if (out.length === limit || covered < 0.5) break;
      if (out.some((link) => link.url === doc.page.url)) continue;
      const trust = Math.round(covered * (this.trust(doc) < 1 ? 0.7 : 1) * 100) / 100;
      const hit = this.hit(doc, doc.line as Line);
      out.push({
        url: doc.page.url, title: doc.page.title, slice_id: hit.id, date: doc.page.updated, trust,
        reason: `${Math.round(covered * 100)}% of the question is on one line of ${doc.source.name}'s own docs.${hit.was[0] ? ` That line changed on ${hit.was[0].until}.` : ''}`,
      });
    }
    return out;
  }

  /** What a page holds and what to watch for, without sending the page. */
  inspect(url: string, query = ''): Outline | null {
    const tidy = (address: string): string => address.replace(/[#?].*$/, '').replace(/\/$/, '');
    const docs = this.docs.filter((doc) => doc.line && tidy(doc.page.url) === tidy(url));
    const first = docs[0];
    if (!first) return null;
    const outline: Outline['outline'] = [];
    for (const doc of docs) {
      const heading = doc.line!.headings.at(-1) ?? 'Start of the page';
      const last = outline.at(-1);
      if (last?.heading === heading) last.lines++;
      else outline.push({ heading, slice_id: this.hit(doc, doc.line!).id, lines: 1 });
    }
    const terms = [...new Set(words(query))];
    const best = terms.length ? this.rank(terms, (doc) => doc.line !== null && doc.page === first.page, 50)[0] : undefined;
    const line = best ? (this.docs[best.doc] as Doc) : null;
    const warnings: string[] = [];
    const moved = docs.flatMap((doc) => doc.line!.past.slice(0, 1)).filter((past) => values(past.text).length).map((past) => past.until).sort();
    if (moved.length) warnings.push(`${moved.length} ${moved.length === 1 ? 'line' : 'lines'} on this page changed a figure or a yes or no since ${first.source.historyFrom}, most recently on ${moved.at(-1)}. Older answers about it may be wrong.`);
    if (!first.page.updated) warnings.push(`Nobody has edited this page since ${first.source.historyFrom} or earlier.`);
    if (query && (!best || this.coverage(terms, best.matched) < 0.5)) warnings.push('No single line on this page covers the question.');
    return { url: first.page.url, title: first.page.title, updated: first.page.updated, outline, best: line?.line ? { slice_id: this.hit(line, line.line).id, line: line.line.text } : null, warnings };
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
  if (/\bhow long\b|\btime ?out\b|\bduration\b/.test(q)) return (value) => time.has(value.unit);
  if (/\bhow (big|large)\b|\bhow much (memory|storage|space|disk)\b|\b(memory|size) limit\b/.test(q)) return (value) => size.has(value.unit);
  if (/\bhow much\b.*\b(cost|charge|price)|\b(price|cost) of\b|\bpricing\b/.test(q)) return (value) => value.unit === '$';
  if (/\bhow many\b|\blimits?\b|\bmaximum\b|\bmax\b/.test(q)) return () => true;
  return null;
}

/**
 * Does a line give these figures for this subject? In a table, "Free: 3 MB | Paid: 10 MB"
 * gives 10 MB for the paid plan only. "Changing from 1 to 2" does not give 1.
 */
export function gives(line: string, facts: Value[], subject: string[]): boolean {
  const cells = line.includes(' | ') ? line.split(' | ') : [line];
  const named = (cell: string): string[] => words(cell.split(': ')[0] ?? '').filter((word) => subject.includes(word));
  const shared = new Set(cells.flatMap(named));
  const special = cells.length > 2 ? [...shared].filter((word) => cells.slice(1).filter((cell) => named(cell).includes(word)).length === 1) : [];
  return facts.every((fact) => cells.some((cell, n) => {
    const text = cell.replace(/\b(chang|increas|rais|reduc|lower|bump|mov)\w*\s+from\s+\S+(\s+[A-Za-z]+|\s*\/\s*\S+)?/gi, '');
    if (!values(text).some((value) => sameValue(fact, value))) return false;
    return n === 0 || !special.length || special.some((word) => named(cell).includes(word));
  }));
}
