import { parse, type Piece } from './markdown.ts';
import { sameValue, values, words } from './text.ts';

export interface Past {
  text: string;
  headings: string[];
  /** First day the page carried this line. `null` when it is older than the history we hold. */
  from: string | null;
  until: string;
  commit: string;
}
export interface Line extends Piece {
  since: string | null;
  commit: string | null;
  /** What this line used to say, newest first. Only changes of fact are kept. */
  past: Past[];
}
export interface Version { commit: string; date: string; source: string; first: boolean }

const key = (piece: Piece): string => `${piece.kind}|${piece.text.toLowerCase().replace(/[^\p{L}\p{N}$%.]+/gu, ' ').trim()}`;

/** A change of fact alters a number, a name in the code or a yes or no. A reworded sentence does not. */
export function changesFact(before: string, after: string): boolean {
  const left = values(before);
  const right = values(after);
  if (left.length || right.length) {
    const missing = left.some((value) => !right.some((other) => sameValue(value, other)));
    if (missing) return true;
  }
  const no = /\b(not|no longer|never|cannot|can't|doesn't|don't|isn't|without|deprecated|removed|unsupported)\b/gi;
  const count = (text: string): number => (text.match(no) ?? []).length;
  if (count(before) !== count(after)) return true;
  const yes = /\b(true|false|yes|no|enabled|disabled|beta|preview|generally available)\b/gi;
  const flags = (text: string): string => (text.toLowerCase().match(yes) ?? []).sort().join();
  return flags(before) !== flags(after);
}

function likeness(a: Piece, b: Piece): number {
  if (a.kind !== b.kind) return 0;
  if (a.kind === 'row') {
    const first = (text: string): string => (text.split(' | ')[0] ?? '').toLowerCase().replace(/[^a-z0-9: ]/g, '').trim();
    if (first(a.text) === first(b.text)) return 0.9;
  }
  const left = new Set(words(a.text, true));
  const right = new Set(words(b.text, true));
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  const score = shared / (left.size + right.size - shared || 1);
  return score + (a.headings.at(-1) === b.headings.at(-1) ? 0.1 : 0);
}

/** Replays a page's edits, oldest first, and dates every line that is on it today. */
export function dateLines(versions: Version[]): { title: string; description: string; lines: Line[]; gone: Past[] } {
  let lines: Line[] = [];
  const gone: Past[] = [];
  let title = '';
  let description = '';
  for (const version of versions) {
    const page = parse(version.source);
    title = page.title;
    description = page.description;
    const unused = new Map<string, Line[]>();
    for (const line of lines) {
      const list = unused.get(key(line));
      if (list) list.push(line); else unused.set(key(line), [line]);
    }
    const next: Line[] = [];
    const fresh: Line[] = [];
    for (const piece of page.pieces) {
      const same = unused.get(key(piece))?.shift();
      const line: Line = same
        ? { ...piece, since: same.since, commit: same.commit, past: same.past }
        : { ...piece, since: version.first ? null : version.date, commit: version.first ? null : version.commit, past: [] };
      if (!same) fresh.push(line);
      next.push(line);
    }
    const left = [...unused.values()].flat().filter((line) => line.kind !== 'code');
    if (left.length && fresh.length) {
      const pairs: [number, Line, Line][] = [];
      if (left.length * fresh.length < 40_000) {
        for (const before of left) for (const after of fresh) {
          const score = likeness(before, after);
          if (score >= 0.55) pairs.push([score, before, after]);
        }
      }
      pairs.sort((a, b) => b[0] - a[0]);
      const done = new Set<Line>();
      for (const [, before, after] of pairs) {
        if (done.has(before) || done.has(after)) continue;
        done.add(before);
        done.add(after);
        if (changesFact(before.text, after.text)) {
          after.past = [{ text: before.text, headings: before.headings, from: before.since, until: version.date, commit: version.commit }, ...before.past];
        } else {
          after.past = before.past;
          after.since = before.since;
          after.commit = before.commit;
        }
      }
      for (const line of left) if (!done.has(line)) gone.push({ text: line.text, headings: line.headings, from: line.since, until: version.date, commit: version.commit });
    }
    lines = next;
  }
  const today = new Set(lines.map(key));
  return { title, description, lines, gone: gone.filter((past) => !today.has(`text|${past.text.toLowerCase()}`)) };
}
