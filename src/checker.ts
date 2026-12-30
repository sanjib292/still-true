import type { Checked, Engine } from './engine.ts';
import { holes, judgeRelease, need, newer, releases, type Hole, type Need, type Release } from './live.ts';
import { parse } from './markdown.ts';
import { RouterError, type Reply, type Router } from './router.ts';

/** One live service that was asked, and what came of it. */
export interface Step {
  job: string;
  ok: boolean;
  /** Chosen at run time by searching for the job. Empty when no service was reached. */
  service: string;
  route: string;
  picked: string;
  note: string;
  link: string | null;
  tries: number;
  ms: number;
  at: string;
}
export interface Evidence { when: string | null; line: string; url: string; label: string; old: boolean }
export type LiveVerdict = Checked['verdict'] | 'unchecked';
export interface Live { verdict: LiveVerdict | null; summary: string; evidence: Evidence[]; instead: string | null; steps: Step[] }

interface Repo { owner: string; repo: string; language: string; url: string }
const flat = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '');

const ECOSYSTEM: Record<string, string> = { JavaScript: 'npm', TypeScript: 'npm', Python: 'PyPI', Go: 'Go', Rust: 'crates.io', Ruby: 'RubyGems', Java: 'Maven', PHP: 'Packagist' };
/** The few projects whose package has another name than the project. */
const PACKAGE: Record<string, string> = { nextjs: 'next', reactnative: 'react-native', vuejs: 'vue', nodejs: 'node', tailwindcss: 'tailwindcss', expressjs: 'express' };

function step(job: string, reply: Reply, note: string, link: string | null): Step {
  return { job, ok: true, service: reply.route.provider, route: `${reply.route.method} ${reply.route.path}`, picked: reply.picked, note, link, tries: reply.tries, ms: reply.ms, at: reply.at };
}
function failed(job: string, error: unknown): Step {
  const known = error instanceof RouterError ? error : new RouterError('down', 'Something broke while asking.');
  if (!(error instanceof RouterError)) console.error(error);
  return { job, ok: false, service: '', route: '', picked: '', note: known.message, link: null, tries: known.tries, ms: 0, at: new Date().toISOString() };
}

async function repository(router: Router, project: string): Promise<{ value: Repo; reply: Reply }> {
  return router.run('search repositories by name', { q: project }, () => ({ query: { q: `${project} in:name`, sort: 'stars', per_page: 10 } }), (body) => {
    const items = (body as { items?: Record<string, unknown>[] } | null)?.items;
    if (!Array.isArray(items) || !items.length) return null;
    const named = items.find((item) => flat(String(item['name'])) === flat(project)) ?? items.find((item) => flat(String(item['full_name'])) === flat(project).repeat(2)) ?? items[0]!;
    const [owner, repo] = String(named['full_name']).split('/');
    return owner && repo ? { owner, repo, language: String(named['language'] ?? ''), url: String(named['html_url'] ?? '') } : null;
  }, (route) => route.method === 'GET' && /search\/repositories/.test(route.path));
}

const listReleases = (router: Router, repo: Repo): Promise<{ value: Release[]; reply: Reply }> =>
  router.run('list the releases of a repository', { owner: repo.owner, repo: repo.repo }, () => ({ query: { per_page: 100 } }), (body) => {
    const list = releases(body);
    return list.length ? list : null;
  }, (route) => route.method === 'GET' && /releases$/.test(route.path));

const listHoles = (router: Router, repo: Repo | null, project: string, version: string): Promise<{ value: Hole[]; reply: Reply }> => {
  const ecosystem = ECOSYSTEM[repo?.language ?? ''] ?? 'npm';
  const name = ecosystem === 'Go' && repo ? `github.com/${repo.owner}/${repo.repo}` : PACKAGE[flat(project)] ?? project.toLowerCase().replace(/\s+/g, '-');
  return router.run('find known vulnerabilities for a package version', {}, () => ({ body: { package: { name, ecosystem }, version } }),
    (body) => (body && typeof body === 'object' ? holes(body) : null), (route) => route.method === 'POST' && /query$/.test(route.path));
};

const plural = (n: number, one: string): string => `${n} known security ${n === 1 ? one : `${one}s`}`;

async function askLive(router: Router, wanted: Need): Promise<Live> {
  const steps: Step[] = [];
  const live = (verdict: LiveVerdict, summary: string, evidence: Evidence[] = [], instead: string | null = null): Live => ({ verdict, summary, evidence, instead, steps });
  let repo: Repo | null = null;
  try {
    const found = await repository(router, wanted.project);
    repo = found.value;
    steps.push(step(`Find the project behind “${wanted.project}”`, found.reply, `It is ${repo.owner}/${repo.repo}.`, repo.url));
  } catch (error) { steps.push(failed(`Find the project behind “${wanted.project}”`, error)); }

  const full = /^\d+\.\d+\.\d+/.test(wanted.version);
  const [listed, known] = await Promise.allSettled([
    repo ? listReleases(router, repo) : Promise.reject(new RouterError('no_route', 'We need the project first.')),
    full ? listHoles(router, repo, wanted.project, wanted.version) : Promise.resolve(null),
  ]);
  const got = listed.status === 'fulfilled' ? judgeRelease(listed.value.value, wanted.version) : null;
  if (listed.status === 'fulfilled') steps.push(step('List its releases', listed.value.reply, got?.latest ? `The latest is ${got.latest.version}, from ${got.latest.on}.` : 'No numbered release turned up.', got?.latest?.url ?? null));
  else steps.push(failed('List its releases', listed.reason));
  const bad = known.status === 'fulfilled' && known.value ? known.value.value : null;
  if (known.status === 'rejected') steps.push(failed('Look for known security holes', known.reason));
  else if (known.value) steps.push(step('Look for known security holes', known.value.reply, bad!.length ? `${plural(bad!.length, 'hole')} in ${wanted.version}.` : `None known in ${wanted.version}.`, bad![0]?.url ?? null));

  const latest: Evidence[] = got?.latest ? [{ when: got.latest.on, line: `${wanted.project} ${got.latest.version} is the latest release.`, url: got.latest.url, label: 'See the release', old: false }] : [];
  const listOfHoles: Evidence[] = (bad ?? []).slice(0, 4).map((hole) => ({ when: hole.on, line: `${hole.summary}${hole.severity ? ` (${hole.severity})` : ''}${hole.fixed ? `. Fixed in ${hole.fixed}.` : ''}`, url: hole.url, label: hole.id, old: false }));

  if (wanted.kind === 'holes') {
    if (!full) return live('no_figure', 'Give the full version number, such as 4.17.21, so it can be looked up.');
    if (!bad) return live('unchecked', 'The security service didn’t answer, so this isn’t checked. Don’t read that as safe.');
    if (!bad.length) return live(wanted.safe ? 'still_true' : 'says_otherwise', `No known security holes in ${wanted.project} ${wanted.version}.`, latest);
    const fixed = bad.map((hole) => hole.fixed).filter((value): value is string => value !== null).sort(newer).at(-1) ?? null;
    return wanted.safe
      ? live('was_true', `Not since ${bad[0]!.on}. ${wanted.project} ${wanted.version} has ${plural(bad.length, 'hole')}.${fixed ? ` All with a fix are fixed by ${fixed}.` : ''}`, listOfHoles, null)
      : live('still_true', `Yes, ${plural(bad.length, 'hole')} in ${wanted.project} ${wanted.version}.`, listOfHoles);
  }
  if (!got?.latest) return live('unchecked', 'The release service didn’t answer, so this isn’t checked.');
  if (got.verdict === 'still_true') return live('still_true', `Yes. ${got.latest.version} is the latest release.`, [...latest, ...listOfHoles]);
  const before: Evidence[] = got.said ? [{ when: got.said.on, line: `${wanted.project} ${got.said.version} was released.`, url: got.said.url, label: 'See the release', old: true }] : [];
  return live(got.verdict, got.verdict === 'was_true' ? (got.until ? `Not since ${got.until}. The latest release is ${got.latest.version}.` : `Not any more. The latest release is ${got.latest.version}.`) : `No. The latest release is ${got.latest.version}.`, [...before, ...latest, ...listOfHoles], got.latest.version);
}

/** Reads the docs file again, right now, to see whether the line is still in it. */
async function reread(router: Router, checked: Checked): Promise<Step | null> {
  const line = checked.answer;
  const at = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/[0-9a-f]+\/(.+?)\?/.exec(line?.proof.file ?? '');
  if (!line || !at) return null;
  const job = 'Read the docs file again';
  try {
    const { value, reply } = await router.run('get the contents of a file in a repository', { owner: at[1]!, repo: at[2]!, path: at[3]! }, () => ({}), (body) => {
      const file = body as { content?: unknown; encoding?: unknown } | string | null;
      if (typeof file === 'string') return file;
      return typeof file?.content === 'string' ? (file.encoding === 'base64' ? Buffer.from(file.content, 'base64').toString('utf8') : file.content) : null;
    }, (route) => route.method === 'GET' && /contents/.test(route.path));
    const there = parse(value).pieces.some((piece) => piece.text === line.line);
    return step(job, reply, there ? 'The line is on the page right now.' : 'The page was edited after we last read it, so open it before you rely on this.', line.url);
  } catch (error) { return failed(job, error); }
}

/** Whether a statement needs a live service to be settled at all. */
export const needsLive = (statement: string): boolean => need(statement) !== null;

export async function checkLive(engine: Engine, router: Router, statement: string): Promise<Live> {
  const wanted = need(statement);
  if (wanted) return askLive(router, wanted);
  const again = await reread(router, engine.check(statement));
  return { verdict: null, summary: '', evidence: [], instead: null, steps: again ? [again] : [] };
}
