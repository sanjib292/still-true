/**
 * Statements that no docs page can settle: which release is the latest, and whether a
 * package version has known security holes. The words are read by rules, then a live service
 * is asked. Which service to ask is worked out at run time by the router.
 */
export type Need =
  | { kind: 'release'; project: string; version: string }
  | { kind: 'holes'; project: string; version: string; safe: boolean };

const VERSION = String.raw`v?(\d+(?:\.\d+){0,3})`;
const NAME = String.raw`(@?[A-Za-z][\w.\-/@]*(?:\s(?:js|native|compose|cli|css|query|router))?)`;
/** The version must end the thought: "is on 15 plans" and "is 10 MB" are not releases. */
const END = String.raw`(?=\s*(?:$|[,;:!?)]|\.(?!\d)|(?:now|today|currently|right|and|but|so|as|which|since)\b))`;
const NEWEST = String.raw`(?:latest|newest|most\s+recent|current)`;
const KIND = String.raw`(?:(?:stable|major|minor|official|public)\s+)*`;
const HOLES = String.raw`(?:(?:known|reported|open|published|major|serious|critical)\s+)*(?:security\s+(?:vulnerabilit\w*|holes?|issues?|problems?|flaws?|bugs?|risks?|advisor\w*|warnings?)|vulnerabilit\w*|vulns?|CVEs?)`;
/** "lodash 4.17.20, which" and "lodash 4.17.20 (it" lead to the same verb. */
const JOIN = String.raw`\s*[,;:(–-]*\s*(?:(?:and|as|since|because|which|that|it|this\s+version)\s+)*`;
const CLEAR = [String.raw`(?:has|have|had|contains?|comes\s+with|with)\s+(?:no|zero|0)\s+${HOLES}`, String.raw`(?:does\s+not|doesn?t|has\s+not|hasn?t)\s+(?:have|contain|got)?\s*(?:any\s+)?${HOLES}`, String.raw`(?:is|are)\s+(?:not|isnt)\s+(?:vulnerable|affected)`, String.raw`isnt\s+(?:vulnerable|affected)`, String.raw`(?:is|are)\s+(?:(?:still|now|completely|totally|fully|a|an|perfectly)\s+)*(?:safe|secure|free\s+(?:of|from)\s+(?:any\s+)?${HOLES})`].join('|');
const HOLED = [String.raw`(?:has|have|contains?|comes\s+with|with)\s+(?:(?:some|many|several|a|an|\d+)\s+)?${HOLES}`, String.raw`(?:is|are)\s+(?:(?:still|now)\s+)*(?:vulnerable|unsafe|insecure|affected|not\s+(?:safe|secure))`, String.raw`isnt\s+(?:safe|secure)`].join('|');
const VAGUE = /^(it|this|that|which|its|the|stable|major|minor|version|release|limit|default|size|plan|page|figure|value|price|is|are|use|with|on|in|of|for|and)$/i;
const clean = (name: string): string => name.replace(/[.,]$/, '').replace(/^(?:the)\s+/i, '');

export function need(statement: string): Need | null {
  const text = statement.trim().replace(/\b(it|that|this)['’]s\b/gi, '$1 is').replace(/(\w)['’]s\b/g, '$1').replace(/[“”"'’`]/g, '');
  const at = `${NAME}(?:\\s+version)?[\\s@]+${VERSION}`;
  const holes: [RegExp, boolean][] = [
    [new RegExp(`${at}${JOIN}(?:${CLEAR})`, 'i'), true],
    [new RegExp(`${at}${JOIN}(?:${HOLED})`, 'i'), false],
    [new RegExp(`\\b(?:no|zero)\\s+${HOLES}\\s+(?:(?:(?:are|were|is|have\\s+been)\\s+)?(?:known|reported|found|listed|published|recorded)\\s+)?(?:in|for|with|on|against|affecting|of)\\s+${at}`, 'i'), true],
  ];
  holes.push([new RegExp(`\\b(?:safely\\s+use|safe\\s+to\\s+(?:use|install|run))\\s+${at}`, 'i'), true]);
  for (const [pattern, safe] of holes) {
    const found = pattern.exec(text);
    if (found && !VAGUE.test(clean(found[1]!))) return { kind: 'holes', project: clean(found[1]!), version: found[2]!, safe };
  }
  const patterns = [
    `${NEWEST}\\s+${KIND}(?:version|release)\\s+(?:of|for)\\s+${NAME}\\s+is\\s+(?:now\\s+|still\\s+)?(?:version\\s+)?${VERSION}${END}`,
    `${NAME}\\s+${NEWEST}\\s+${KIND}(?:version|release)\\s+is\\s+(?:now\\s+|still\\s+)?(?:version\\s+)?${VERSION}${END}`,
    `${NEWEST}\\s+${NAME}(?:\\s+${KIND}(?:version|release))?\\s*,?\\s+(?:which\\s+)?is\\s+(?:now\\s+|still\\s+)?(?:version\\s+)?${VERSION}${END}`,
    `${at}${JOIN}is\\s+(?:still\\s+|now\\s+|currently\\s+)?(?:the|our)\\s+${NEWEST}(?=\\s*(?:$|[.,;:!?)]|and\\b|one\\b|${KIND}(?:version|release|one)\\b|(?:stable|major)\\b))`,
    `${at}\\s*[,(:–-]+\\s*(?:the\\s+)?${NEWEST}(?=\\s*(?:$|[.,;:!?)]|${KIND}(?:version|release|one)\\b|(?:stable|major)\\b))`,
    `${NAME}\\s+is\\s+(?:now\\s+|still\\s+|currently\\s+)?(?:at|on)\\s+(?:version\\s+|v(?=\\d))${VERSION}${END}`,
  ];
  for (const pattern of patterns) {
    const found = new RegExp(pattern, 'i').exec(text);
    if (found && !VAGUE.test(clean(found[1]!))) return { kind: 'release', project: clean(found[1]!), version: found[2]! };
  }
  return null;
}

export interface Release { version: string; on: string; url: string }

const numbers = (version: string): number[] => version.split('.').map(Number);
export function newer(a: string, b: string): number {
  const left = numbers(a);
  const right = numbers(b);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const gap = (left[i] ?? 0) - (right[i] ?? 0);
    if (gap) return gap;
  }
  return 0;
}
/** "16" and "16.1" both describe 16.1.0. */
export const covers = (said: string, version: string): boolean => `${version}.`.startsWith(`${said}.`);

/** Reads GitHub's list of releases. Betas and other packages in the same repository are left out. */
export function releases(body: unknown): Release[] {
  if (!Array.isArray(body)) return [];
  const out: Release[] = [];
  for (const entry of body as Record<string, unknown>[]) {
    const tag = String(entry['tag_name'] ?? '');
    const version = /^(?:[a-z-]+[@-])?v?(\d+(?:\.\d+){1,3})$/i.exec(tag)?.[1];
    if (!version || entry['prerelease'] === true || entry['draft'] === true) continue;
    out.push({ version, on: String(entry['published_at'] ?? '').slice(0, 10), url: String(entry['html_url'] ?? '') });
  }
  return out;
}

export interface ReleaseVerdict { verdict: 'still_true' | 'was_true' | 'says_otherwise' | 'not_found'; latest: Release | null; said: Release | null; until: string | null }

/** A release is the latest until a higher one is published, whatever is patched in between. */
export function judgeRelease(list: Release[], said: string): ReleaseVerdict {
  const latest = [...list].sort((a, b) => newer(b.version, a.version))[0] ?? null;
  if (!latest) return { verdict: 'not_found', latest: null, said: null, until: null };
  if (covers(said, latest.version)) return { verdict: 'still_true', latest, said: latest, until: null };
  const own = list.filter((release) => covers(said, release.version)).sort((a, b) => newer(b.version, a.version))[0] ?? null;
  if (!own) return { verdict: newer(said, latest.version) < 0 && numbers(said).length < 3 ? 'was_true' : 'says_otherwise', latest, said: null, until: null };
  // Old lines keep getting patches, so the day comes from the first higher release that followed one of theirs.
  const first = list.filter((release) => newer(release.version, own.version) > 0 && !covers(said, release.version)).sort((a, b) => a.on.localeCompare(b.on))[0];
  const known = first && list.some((release) => covers(said, release.version) && release.on <= first.on);
  return { verdict: 'was_true', latest, said: own, until: known ? first.on : null };
}

export interface Hole { id: string; summary: string; on: string; severity: string; fixed: string | null; url: string }

/** Reads OSV's answer for one package version. The fix named is the nearest release above it. */
export function holes(body: unknown, version = '0'): Hole[] {
  const list = (body as { vulns?: Record<string, unknown>[] } | null)?.vulns;
  if (!Array.isArray(list)) return [];
  // The same hole is often listed twice, under two names that point at each other.
  const seen = new Set<string>();
  const once = list.filter((entry) => {
    const names = [String(entry['id'] ?? ''), ...((entry['aliases'] ?? []) as string[])];
    const known = names.some((name) => seen.has(name));
    for (const name of names) seen.add(name);
    return !known;
  });
  return once.map((entry) => {
    const affected = (entry['affected'] ?? []) as { ranges?: { events?: { fixed?: string }[] }[] }[];
    const fixed = affected.flatMap((item) => item.ranges ?? []).flatMap((range) => range.events ?? []).map((event) => event.fixed).filter((value): value is string => /^\d+(\.\d+)*$/.test(value ?? ''));
    const id = String(entry['id'] ?? '');
    return {
      id, summary: String(entry['summary'] ?? '').slice(0, 200), on: String(entry['published'] ?? '').slice(0, 10),
      severity: String((entry['database_specific'] as { severity?: string } | undefined)?.severity ?? '').toLowerCase(),
      fixed: fixed.filter((value) => newer(value, version) > 0).sort(newer)[0] ?? null, url: `https://osv.dev/vulnerability/${id}`,
    };
  }).filter((hole) => hole.id).sort((a, b) => a.on.localeCompare(b.on));
}
