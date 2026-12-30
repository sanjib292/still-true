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
const clean = (name: string): string => name.replace(/[.,]$/, '').replace(/^(?:the)\s+/i, '');

export function need(statement: string): Need | null {
  const text = statement.trim().replace(/[“”"']/g, '');
  const safe = new RegExp(`${NAME}(?:\\s+version)?[\\s@]+${VERSION}\\s+(?:has|contains|is)\\s+(no known (?:vulnerabilit|security|hole)|safe|secure|free of|not vulnerable|vulnerable|known (?:vulnerabilit|security)|unsafe)`, 'i').exec(text);
  if (safe) return { kind: 'holes', project: clean(safe[1]!), version: safe[2]!, safe: !/^(vulnerable|known|unsafe)/i.test(safe[3]!) };
  const patterns: [RegExp, number, number][] = [
    [new RegExp(`(?:latest|newest|current)\\s+(?:stable\\s+)?(?:version|release)\\s+of\\s+${NAME}\\s+is\\s+(?:version\\s+)?${VERSION}`, 'i'), 1, 2],
    [new RegExp(`(?:latest|newest|current)\\s+${NAME}\\s+(?:version|release)\\s+is\\s+(?:version\\s+)?${VERSION}`, 'i'), 1, 2],
    [new RegExp(`(?:latest|newest)\\s+${NAME}\\s+is\\s+(?:now\\s+)?(?:version\\s+)?${VERSION}`, 'i'), 1, 2],
    [new RegExp(`${NAME}(?:\\s+version)?\\s+${VERSION}\\s+is\\s+(?:still\\s+)?the\\s+(?:latest|newest|current)`, 'i'), 1, 2],
    [new RegExp(`${NAME}\\s+is\\s+(?:now\\s+)?(?:at|on)\\s+(?:version\\s+)?${VERSION}`, 'i'), 1, 2],
  ];
  for (const [pattern, name, version] of patterns) {
    const found = pattern.exec(text);
    if (found) return { kind: 'release', project: clean(found[name]!), version: found[version]! };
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
