/**
 * The program we send to Produck's hosted MCP router. It runs there, through the `execute` tool:
 * it searches for services, picks one by what the job needs, reads the maker's docs and its
 * announcements at once, tries again when a call fails for a passing reason, moves to the next
 * service when it keeps failing, and brings back only the lines we read.
 * It names no service. Nothing from the web is trusted here: the answer is judged by our own rules.
 */
export interface ChainInput { subject: string; docs: string[]; news: string[] }
export interface ChainPage { url: string; title: string; on: string; parts: string[] }
export interface ChainCall { job: 'docs' | 'news'; service: string; route: string; ok: boolean; status: number; tries: number; ms: number; pages: ChainPage[] }
export interface ChainOutput { offered: string[]; skipped: string[]; calls: ChainCall[]; ms: number }

const PROGRAM = String.raw`async () => {
  const input = INPUT;
  const started = Date.now();
  const goal = 'search the web for pages';
  const { providers = [] } = await produck.search(goal, { limit: 5 });
  const skipped = [];
  const routes = (await Promise.all(providers.map(async (entry) => {
    const name = String(entry.name || entry.id);
    const { candidates = [] } = await produck.search(goal, { provider: entry.id, limit: 5 }).catch(() => ({}));
    const fit = candidates.filter((route) => route.method === 'POST' && /\/search$/.test(route.path));
    const ready = fit.filter((route) => route.auth_status === 'instant' || route.auth_status === 'public' || route.auth_status === 'ready');
    if (!ready.length) skipped.push(fit.length ? name + ' needs an account' : name + ' does not search the web');
    return Promise.all(ready.slice(0, 1).map(async (route) => {
      const full = route.card ? route : await produck.getRoute(route.routeId);
      const fields = Object.keys(full.card?.requestBody?.properties || {});
      return { id: route.routeId, name, label: route.method + ' ' + route.path, fields };
    }));
  }))).flat();
  // Only a service that can stay on one site may speak for a maker.
  const onSite = routes.filter((route) => route.fields.includes('includeDomains') || route.fields.includes('include_domains'));
  // The others are the backup. What they find elsewhere is thrown away afterwards.
  const choices = [...onSite, ...routes.filter((route) => !onSite.includes(route))];
  const bodyFor = (route, query, sites, count) => {
    const has = (field) => route.fields.includes(field);
    const camel = has('includeDomains');
    return {
      query,
      ...(camel ? { includeDomains: sites } : has('include_domains') ? { include_domains: sites } : { query: query + ' ' + sites[0] }),
      ...(has('max_results') ? { max_results: count } : {}),
      ...(camel ? { numResults: count, contents: { highlights: { query, numSentences: 3, highlightsPerUrl: 4 } } } : {}),
    };
  };
  const call = async (job, query, sites, count) => {
    const from = Date.now();
    let last = { job, service: '', route: '', ok: false, status: 0, tries: 0, ms: 0, pages: [] };
    for (const route of choices.slice(0, 2)) {
      for (let tries = 1; tries <= 2; tries++) {
        const reply = await produck.call({ route_id: route.id, body: bodyFor(route, query, sites, count) }).catch((error) => ({ status: Number(error?.status) || 599 }));
        const results = reply.body?.results;
        // The router says "out of credits" in place of an answer, with no status of its own.
        const status = /credit/.test(String(reply.error)) ? 402 : reply.error || !Array.isArray(results) ? Math.max(Number(reply.status) || 0, 502) : Number(reply.status ?? 200);
        last = { job, service: route.name, route: route.label, ok: status < 400, status, tries, ms: Date.now() - from, pages: [] };
        if (last.ok) {
          last.pages = results.map((page) => ({
            url: String(page.url || ''), title: String(page.title || '').slice(0, 160), on: String(page.publishedDate || page.published_date || '').slice(0, 10),
            parts: (Array.isArray(page.highlights) && page.highlights.length ? page.highlights : [page.content || '']).map((part) => String(part).slice(0, 2500)),
          }));
          return last;
        }
        if (status < 429 || status === 451) break;
        await new Promise((done) => setTimeout(done, 400));
      }
    }
    return last;
  };
  const calls = await Promise.all([
    call('docs', input.subject, input.docs, 10),
    call('news', input.subject + ' increased new limit announcement', input.news, 8),
  ]);
  return { offered: routes.map((route) => route.name), skipped, calls, ms: Date.now() - started };
}`;

/** The input goes in as JSON, so a statement can never become part of the program. */
export const program = (input: ChainInput): string => PROGRAM.replace('INPUT', () => JSON.stringify(input).replace(/[<\u2028\u2029]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`));
