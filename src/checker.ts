import type { Checked, Engine } from './engine.ts';
import { flat, KNOWN, npmLatest } from './known.ts';
import { askMaker, from, judgeMaker } from './makerdocs.ts';
import { readPages } from './pages.ts';
import { makerOf, type Maker } from './makers.ts';
import type { ChainOutput, ChainPage } from './chain.ts';
import { covers, holes, judgeRelease, need, newer, releases, type Hole, type Need, type Release } from './live.ts';
import { RouterError, type Reply, type Route, type Router } from './router.ts';
import { day, orSaved, type Recorded } from './recorded.ts';
import { sameValue, squash, values, words } from './text.ts';

/** One live service that was asked, and what came of it. */
export interface Step {
  job: string;
  ok: boolean;
  /** Chosen at run time by searching for the job. Empty when no service answered. */
  service: string;
  route: string;
  passed: string[];
  note: string;
  link: string | null;
  tries: number;
  ms: number;
  at: string;
  /** True when the service was busy and this is its last good answer. */
  old: boolean;
  /** The service that was asked instead, and answered. */
  covered: string;
  /** Read by our own server and not through Produck. */
  direct?: boolean;
}
export interface Evidence { when: string | null; line: string; url: string; label: string }
export interface Page { url: string; site: string; title: string; text: string }
export interface Live {
  /** Null when the docs already settled the statement and the live part only adds to it. */
  verdict: Checked['verdict'] | 'unchecked' | null;
  summary: string;
  evidence: Evidence[];
  /** The words in the statement that are wrong, and what they should be. */
  swap: { from: string; to: string } | null;
  /** Pages found on the web today that still give the old figure. */
  repeating: { url: string; site: string; quote: string }[];
  /** Pages to read when the docs we hold do not cover the statement. */
  reading: { url: string; site: string; title: string }[];
  steps: Step[];
  /** Set when the maker's own site was read: what one run on Produck's router did. */
  run?: { maker: string; services: number; skipped: string[]; calls: number; ms: number };
  /** Set when no service answered and this is an answer we saved earlier: the time it was given. */
  saved?: string;
  /** Why the saved answer is shown: the page just opened, no search credits are free, or a service failed. */
  savedFor?: 'opening' | 'credits' | 'failure';
  /** The time is known to within a minute, not to the second: these came from a test run that kept no time of its own. */
  about?: boolean;
}

interface Repo { owner: string; repo: string; language: string; url: string }
const ECOSYSTEM: Record<string, string> = { JavaScript: 'npm', TypeScript: 'npm', Python: 'PyPI', Go: 'Go', Rust: 'crates.io', Ruby: 'RubyGems', Java: 'Maven', PHP: 'Packagist' };

const step = (job: string, reply: Reply, note: string, link: string | null): Step => ({
  job, ok: true, service: reply.route.name, route: `${reply.route.method} ${reply.route.path}`, passed: reply.passed, note, link, tries: reply.tries, ms: reply.ms, at: reply.at, old: reply.old, covered: '',
});
function failed(job: string, error: unknown): Step {
  const known = error instanceof RouterError ? error : new RouterError('down', 'Something broke while asking.');
  // A service that answered with nothing did its job. Only a service that did not answer is a failure.
  if (known.trouble === 'nothing' && known.reply) return step(job, known.reply, 'It has nothing by that name.', null);
  if (!(error instanceof RouterError)) console.error(error);
  return { job, ok: false, service: known.service, route: '', passed: [], note: known.message, link: null, tries: known.tries, ms: 0, at: new Date().toISOString(), old: false, covered: '' };
}

const findRepo = (router: Router, project: string): Promise<{ value: Repo; reply: Reply }> =>
  router.run('search GitHub repositories by name', {}, () => ({ query: { q: `${project} in:name,description`, sort: 'stars', per_page: 30 } }), (body) => {
    const items = (body as { items?: Record<string, unknown>[] } | null)?.items;
    // The name has to match, or the owner's when the project was renamed. The most starred stranger is not an answer.
    const list = Array.isArray(items) ? items : [];
    const named = list.find((item) => [String(item['name']), String(item['full_name'])].some((name) => flat(name) === flat(project))) ?? list.find((item) => flat(String(item['full_name']).split('/')[0]!) === flat(project));
    const [owner, repo] = String(named?.['full_name'] ?? '').split('/');
    return owner && repo ? { owner, repo, language: String(named?.['language'] ?? ''), url: String(named?.['html_url'] ?? '') } : null;
  }, (route) => route.method === 'GET' && /search\/repositories$/.test(route.path), 24 * 60);

const latestRelease = (router: Router, repo: Repo): Promise<{ value: Release[]; reply: Reply }> =>
  router.run('get the latest release of a GitHub repository', { owner: repo.owner, repo: repo.repo }, () => ({}), (body) => {
    const list = releases(Array.isArray(body) ? body : [body]);
    return list.length ? list : null;
  }, (route) => route.method === 'GET' && /releases(\/latest)?$/.test(route.path));

export interface Package { name: string; ecosystem: string }
/** The name a package goes by where it is published, which is often not what people call it. */
export function packageOf(project: string, version: string, repo: Repo | null): Package {
  const known = KNOWN[flat(project)];
  if (known?.npm) return { ecosystem: 'npm', name: known.npm };
  const ecosystem = ECOSYSTEM[repo?.language ?? ''] ?? 'npm';
  if (ecosystem === 'Go' && repo) {
    // Go puts the major version in the name. Without it, old warnings land on new releases.
    const major = Number(version.split('.')[0]);
    return { ecosystem, name: `github.com/${repo.owner}/${repo.repo}${major >= 2 ? `/v${major}` : ''}`.toLowerCase() };
  }
  const typed = /\s/.test(project) ? (repo?.repo ?? project.replace(/\s+/g, '-')) : project;
  return { ecosystem, name: typed.toLowerCase().replace(/\.js$/, '') };
}

const askHoles = (router: Router, wanted: Package, version: string | null): Promise<{ value: Hole[]; reply: Reply }> =>
  router.run('find known vulnerabilities for a package version', {}, () => ({ body: { package: wanted, ...(version ? { version } : {}) } }),
    (body) => (body && typeof body === 'object' && !Array.isArray(body) ? holes(body, version ?? '0') : null), (route) => route.method === 'POST' && route.fields.includes('package') && route.fields.includes('version'));

/** An empty list also comes back for a package that does not exist, so a clean result needs a name we can trust. */
async function listHoles(router: Router, repo: Repo | null, project: string, version: string): Promise<{ value: Hole[]; reply: Reply; pack: Package; sure: boolean }> {
  const pack = packageOf(project, version, repo);
  const asked = await askHoles(router, pack, version);
  const sure = asked.value.length > 0 || KNOWN[flat(project)] !== undefined || (repo !== null && (pack.ecosystem === 'Go' || flat(repo.repo) === flat(pack.name))) || (await askHoles(router, pack, null)).value.length > 0;
  return { ...asked, pack, sure };
}

/** Any service that searches the web by a query. The request is shaped from the fields it lists. */
const searchWeb = (router: Router, query: string): Promise<{ value: Page[]; reply: Reply }> =>
  router.run('search the web for pages', {}, (route: Route) => ({
    body: {
      query,
      ...(route.fields.includes('max_results') ? { max_results: 10 } : {}), ...(route.fields.includes('numResults') ? { numResults: 10 } : {}),
      ...(route.fields.includes('contents') ? { contents: { text: { maxCharacters: 4000 } } } : {}),
    },
  }), (body) => {
    const list = (body as { results?: Record<string, unknown>[] } | null)?.results;
    if (!Array.isArray(list)) return null;
    const pages = list.flatMap((entry): Page[] => {
      const url = String(entry['url'] ?? '');
      if (!/^https?:\/\//.test(url) || !URL.canParse(url) || new URL(url).username) return [];
      return [{ url, site: new URL(url).hostname.replace(/^www\./, ''), title: squash(String(entry['title'] ?? '')).slice(0, 140), text: String(entry['content'] ?? entry['text'] ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]{1,200}>/g, ' ') }];
    });
    return pages.length ? pages : null;
  }, (route) => route.method === 'POST' && /\/search$/.test(route.path) && route.fields.includes('query'));

const many = (n: number): string => `${n} known security ${n === 1 ? 'hole' : 'holes'}`;
const empty = (): Live => ({ verdict: null, summary: '', evidence: [], swap: null, repeating: [], reading: [], steps: [] });

async function askServices(router: Router, wanted: Need, statement: string, npm: typeof npmLatest): Promise<Live> {
  const live = empty();
  const settle = (verdict: Live['verdict'], summary: string, evidence: Evidence[] = [], swap: Live['swap'] = null): Live => Object.assign(live, { verdict, summary, evidence, swap });
  const full = /^\d+\.\d+\.\d+/.test(wanted.version);
  // Finding the services takes the longest, so all of them are looked up at once.
  let unknown = false;
  const sureOf = KNOWN[flat(wanted.project)];
  const [owner, name] = (sureOf?.repo ?? '/').split('/') as [string, string];
  const repoAsked = sureOf ? Promise.resolve<Repo>({ owner, repo: name, language: sureOf.language, url: `https://github.com/${sureOf.repo}` }) : findRepo(router, wanted.project).then((found) => {
    live.steps.push(step(`Project called ${wanted.project}`, found.reply, `It is ${found.value.owner}/${found.value.repo}.`, found.value.url));
    return found.value;
  }).catch((error: unknown) => { live.steps.push(failed(`Project called ${wanted.project}`, error)); unknown = error instanceof RouterError && error.trouble === 'nothing'; return null; });
  void router.discover('get the latest release of a GitHub repository', ['owner', 'repo']).catch(() => {});
  if (full) void router.discover('find known vulnerabilities for a package version', []).catch(() => {});
  const repo = await repoAsked;
  if (unknown && (wanted.kind === 'release' || !full)) return settle('not_found', `We found no project called ${wanted.project} on GitHub, so this can’t be checked.`);

  const [listed, known] = await Promise.allSettled([
    repo ? latestRelease(router, repo) : Promise.reject(new RouterError('no_route', 'We need to know the project first.')),
    full ? listHoles(router, repo, wanted.project, wanted.version) : Promise.resolve(null),
  ]);
  let got = listed.status === 'fulfilled' ? judgeRelease(listed.value.value, wanted.version) : null;
  if (repo) live.steps.push(listed.status === 'fulfilled' ? step('Latest release', listed.value.reply, `It is ${got!.latest!.version}, released on ${got!.latest!.on}.`, got!.latest!.url) : failed('Latest release', listed.reason));
  // The backup for a busy release service, and it says so.
  if (!got && sureOf?.npm) {
    const version = await npm(sureOf.npm);
    if (version) {
      const url = `https://www.npmjs.com/package/${sureOf.npm}`;
      got = judgeRelease([{ version, on: '', url }], wanted.version);
      const missed = live.steps.find((entry) => !entry.ok);
      if (missed) missed.covered = 'npm';
      live.steps.push({ job: 'Latest release, from the npm registry instead', ok: true, service: 'npm', route: 'GET /-/package/{name}/dist-tags', passed: [], note: `The latest release there is ${version}.`, link: url, tries: 1, ms: 0, at: new Date().toISOString(), old: false, covered: '' });
    }
  }
  const looked = known.status === 'fulfilled' ? known.value : null;
  const bad = looked && (looked.sure || looked.value.length) ? looked.value : null;
  const named = looked ? `${looked.pack.ecosystem} package ${looked.pack.name}` : '';
  if (known.status === 'rejected') live.steps.push(failed(`Security holes in ${wanted.version}`, known.reason));
  else if (looked) live.steps.push(step(`Security holes in ${wanted.version}`, looked.reply, !bad ? `Nothing is on record for the ${named}, but we can’t confirm that’s its name.` : bad.length ? `The ${named} has ${many(bad.length)}.` : `None on record for the ${named}.`, bad?.[0]?.url ?? null));

  const latest: Evidence[] = got?.latest ? [{ when: got.latest.on || null, line: `${wanted.project} ${got.latest.version} is the latest release.`, url: got.latest.url, label: 'See the release' }] : [];
  const found: Evidence[] = (bad ?? []).slice(0, 5).map((hole) => ({ when: hole.on, line: `${hole.summary.replace(/\.$/, '')}.${hole.severity ? ` Rated ${hole.severity}.` : ''}${hole.fixed ? ` Fixed in ${hole.fixed}.` : ''}`, url: hole.url, label: hole.id }));

  if (wanted.kind === 'holes') {
    if (!full) return settle('no_figure', 'Give the full version number, such as 4.17.21, so it can be looked up.');
    if (looked && !bad) return settle('unchecked', `We can’t confirm that the ${named} exists, so this isn’t checked. Use the exact package name.`, latest);
    if (!bad) return settle('unchecked', 'The security service didn’t answer, so this isn’t checked. Don’t read that as safe.', latest);
    if (!bad.length) return settle(wanted.safe ? 'still_true' : 'says_otherwise', `${wanted.safe ? 'Yes. None are' : 'No. None are'} on record for the ${named}, version ${wanted.version}.`, latest);
    const fixes = bad.map((hole) => hole.fixed);
    const fixed = fixes.every((value) => value !== null) ? (fixes as string[]).sort(newer).at(-1) : null;
    const words = `${wanted.project} ${wanted.version} has ${many(bad.length)}.${fixed ? ` ${fixed} fixes ${bad.length === 1 ? 'it' : 'them all'}.` : ''}`;
    if (!wanted.safe) return settle('still_true', `Yes. ${words}`, found);
    // Only words that stand for the claim itself are swapped in the headline.
    const claimed = /\b(?:no|zero)\s+(?:(?:known|reported|open|security)\s+)*(?:vulnerabilit(?:y|ies)|holes?|issues?|problems?|flaws?|bugs?|CVEs?)\b/i.exec(statement)?.[0];
    return settle('says_otherwise', `No. ${words}`, found, claimed ? { from: claimed, to: many(bad.length) } : null);
  }
  if (!got?.latest) return settle('unchecked', 'The release service didn’t answer, so this isn’t checked.', found);
  const holesNote = bad?.length ? ` ${wanted.version} also has ${many(bad.length)}.` : '';
  if (covers(wanted.version, got.latest.version)) return settle('still_true', `Yes. ${got.latest.version} is the latest release.${holesNote}`, [...latest, ...found]);
  return settle(got.verdict, `${got.verdict === 'was_true' ? 'Not any more' : 'No'}. The latest release is ${got.latest.version}.${holesNote}`, [...latest, ...found], { from: wanted.version, to: got.latest.version });
}

/** Pages whose own words still give the old figure for the same thing, and never mention the new one. */
export function stillRepeating(pages: Page[], statement: string, today: string): Live['repeating'] {
  const old = values(statement).filter((value) => !values(today).some((now) => sameValue(now, value)));
  const fresh = values(today).filter((value) => value.unit && !values(statement).some((then) => sameValue(then, value)));
  const about = new Set(words(statement).filter((word) => !/\d/.test(word)));
  const out: Live['repeating'] = [];
  for (const page of pages) {
    if (values(page.text).some((value) => fresh.some((now) => sameValue(now, value)))) continue;
    const said = page.text.split(/(?<=[.!?])\s+|\n+/).map((part) => squash(part.replace(/[*_`#|>]+/g, ' '))).find((part) => {
      const own = new Set(words(part));
      return part.length < 400 && values(part).some((value) => old.some((then) => sameValue(then, value))) && [...about].filter((word) => own.has(word)).length >= Math.max(2, Math.ceil(about.size * 0.4));
    });
    if (said && !out.some((entry) => entry.site === page.site)) out.push({ url: page.url, site: page.site, quote: said.length > 160 ? `${said.slice(0, 157).trimEnd()}...` : said });
  }
  return out.slice(0, 3);
}

/** What the live web says about a statement the docs have settled, or do not cover. */
async function askWeb(router: Router, checked: Checked, statement: string): Promise<Live> {
  const live = empty();
  const today = checked.verdict === 'was_true' && checked.was?.next ? checked.answer : null;
  if (!today && checked.verdict !== 'not_found') return live;
  // The figure is left out, so the search is not pushed towards pages that repeat it.
  const label = today ? today.line.split(' | ')[0]!.split(': ').at(-1)! : '';
  const topic = [...new Set(statement.replace(/\$?\d[\d,.]*\s?(?:[KMGT]i?B|ms|%)?/gi, ' ').match(/[A-Za-z][\w.-]+/g) ?? [])].filter((word) => !/^(can|be|up|to|the|on|is|are|has|have|of|an?|by|default|defaults|in|for)$/i.test(word.replace(/\.$/, '')));
  const query = today ? squash(`${today.source} ${label.length < 40 ? label : ''} ${topic.join(' ')} limit`).replace(/\.(?= |$)/g, '') : statement;
  const job = today ? 'The same thing on the web' : 'Pages about it on the web';
  try {
    const { value, reply } = await searchWeb(router, query);
    // The docs' own old copies are old on purpose, so they are not counted against anyone.
    const own = today ? new URL(today.url).hostname : '';
    const pages = value.filter((page) => !own || !(page.site.endsWith(own) || page.site === 'web.archive.org' || /^(raw\.)?github(usercontent)?\.com$/.test(page.site)));
    if (today) {
      live.repeating = stillRepeating(pages, statement, today.line);
      live.steps.push(step(job, reply, live.repeating.length ? `${live.repeating.length} of ${pages.length} pages still ${live.repeating.length === 1 ? 'gives' : 'give'} the old figure.` : `None of ${pages.length} pages gives the old figure.`, null));
    } else {
      const about = new Set(words(statement).filter((word) => !/\d/.test(word)));
      const near = pages.filter((page, place) => {
        const theirs = new Set(words(`${page.title} ${page.text.slice(0, 1200)}`));
        return [...about].filter((word) => theirs.has(word)).length >= Math.ceil(about.size * 0.75) && pages.findIndex((other) => other.site === page.site) === place;
      });
      live.reading = near.slice(0, 3).map(({ url, site, title }) => ({ url, site, title: title || site }));
      live.steps.push(step(job, reply, near.length ? `${near.length} ${near.length === 1 ? 'page covers' : 'pages cover'} the same words. We haven’t checked what ${near.length === 1 ? 'it says' : 'they say'}.` : 'No page covers the same words either.', null));
    }
  } catch (error) { live.steps.push(failed(job, error)); }
  return live;
}

const brief = (line: string): string => (line.length > 300 ? `${line.slice(0, 297).trimEnd()}...` : line);
/** Turns what one run brought back into an answer. The rules decide, not the services. */
export function readRun(maker: Maker, run: ChainOutput | null, statement: string, at: string, old = false, direct: ChainPage[] = [], trouble: Step | null = null): Live {
  const live = empty();
  const whose = `${maker.name}’s own docs`;
  if (run) live.run = { maker: maker.name, services: new Set([...run.offered, ...run.skipped]).size, skipped: run.skipped, calls: run.calls.reduce((sum, call) => sum + call.tries, 0), ms: run.ms };
  if (trouble) live.steps.push(trouble);
  for (const call of run?.calls ?? []) {
    const mine = from(call.pages, call.job === 'docs' ? maker.sites : maker.news);
    const job = call.job === 'docs' ? whose : `${maker.name}’s announcements`;
    const note = call.ok ? (mine.length ? `Read lines from ${mine.length} of its pages.` : 'It found no page there.') : call.status === 402 ? 'No web search credits are free right now.' : 'It did not answer.';
    live.steps.push({ job, ok: call.ok, service: call.service, route: call.route, passed: run!.skipped, note, link: mine[0]?.url ?? null, tries: call.tries, ms: call.ms, at, old, covered: '' });
  }
  const docs = run?.calls.find((call) => call.job === 'docs');
  if (!docs?.ok && !direct.length) return Object.assign(live, { verdict: 'unchecked', summary: docs?.status === 402 ? 'No web search credits are free right now, so this isn’t checked.' : `No service could read ${whose} just now, so this isn’t checked.` });
  const found = from(docs?.pages ?? [], maker.sites);
  const pages = [...found, ...from(run?.calls.find((call) => call.job === 'news')?.pages ?? [], [...maker.news, ...maker.sites])];
  let got = judgeMaker(maker, pages, statement);
  // The search failed or settled nothing, so the page the maker keeps its limits on gets a say.
  if (!got.verdict && direct.length) {
    got = judgeMaker(maker, [...direct, ...pages], statement);
    for (const step of live.steps) if (!step.ok) step.covered = `${maker.name}’s own page`;
    live.steps.push({ job: whose, ok: true, service: maker.name, route: '', passed: [], note: `Read ${direct.length === 1 ? 'the page' : `${direct.length} pages`} ourselves.`, link: got.quote?.url ?? direct[0]!.url, tries: 1, ms: 0, at: new Date().toISOString(), old: false, covered: '', direct: true });
  }
  if (!got.verdict || !got.quote) {
    live.reading = [...direct, ...found].filter((page, n, all) => all.findIndex(({ url }) => url === page.url) === n).slice(0, 3).map(({ url, title }) => ({ url, site: new URL(url).hostname.replace(/^www\./, ''), title: title || url }));
    return live;
  }
  // The page is the announcement itself when its title gives the new figure.
  const announced = !!got.change && !!got.swap && values(got.change.page.replace(/(?<=\d)-(?=[a-z])/gi, ' ')).some((value) => values(got.swap!.to).some((now) => sameValue(now, value)));
  live.evidence = [
    ...(got.change && got.change.line !== got.quote.line ? [{ when: got.change.on || null, line: brief(got.change.line), url: got.change.url, label: got.change.page || `${maker.name} on the change` }] : []),
    { when: got.quote.on || null, line: brief(got.quote.line), url: got.quote.url, label: got.quote.page || whose },
  ];
  live.swap = got.swap;
  live.verdict = got.verdict;
  live.summary = got.verdict === 'still_true' ? `Still true. ${whose} say this right now.`
    : got.verdict === 'was_true' ? `Not any more. ${!got.change?.on ? `${maker.name} has changed it.` : announced ? `${maker.name} announced the change on ${day(got.change.on)}.` : `${maker.name} had changed it by ${day(got.change.on)}.`}`
      : `No. ${whose} give a different figure.`;
  return live;
}

async function askMakerLive(router: Router, maker: Maker, statement: string, pages: typeof readPages): Promise<Live> {
  // Both start at once, so a search that fails costs no extra time.
  const direct = pages(maker, statement);
  try {
    const { run, at, old } = await askMaker(router, maker, statement);
    return readRun(maker, run, statement, at, old, await direct);
  } catch (error) {
    const trouble = failed(`${maker.name}’s own docs`, error);
    const read = await direct;
    if (read.length) return readRun(maker, null, statement, trouble.at, false, read, trouble);
    return Object.assign(empty(), { verdict: 'unchecked', summary: 'Produck’s router didn’t answer, so this isn’t checked.', steps: [trouble] });
  }
}

/** Whether a statement needs a live service to be settled at all. */
export const needsLive = (statement: string): boolean => need(statement) !== null;

export async function checkLive(engine: Engine, router: Router, statement: string, npm = npmLatest, recorded: Recorded = {}, pages = readPages): Promise<Live> {
  const wanted = need(statement);
  const checked = wanted ? null : engine.check(statement);
  // Our docs come first. A product they don't cover goes to its maker's own site.
  const maker = checked?.verdict === 'not_found' && checked.missing.length && !checked.was && values(statement).length ? makerOf(statement) : null;
  const live = await (wanted ? askServices(router, wanted, statement, npm) : maker ? askMakerLive(router, maker, statement, pages) : askWeb(router, checked!, statement));
  return orSaved(live, statement, recorded);
}
