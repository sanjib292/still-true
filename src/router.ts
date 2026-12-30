/**
 * Talks to Produck's API router. Nothing here names a provider: a goal in plain words is
 * searched, the best route is picked by what it needs and what we know, and then it is called.
 */
export type Trouble = 'timeout' | 'refused' | 'busy' | 'down' | 'no_route' | 'spent' | 'off';
export class RouterError extends Error {
  readonly trouble: Trouble;
  readonly tries: number;
  constructor(trouble: Trouble, message: string, tries = 1) { super(message); this.trouble = trouble; this.tries = tries; }
}

export interface Route { routeId: string; method: string; path: string; provider: string; summary: string }
export interface Reply { body: unknown; route: Route; ms: number; tries: number; at: string; picked: string }
export interface RouterOptions {
  key: string | undefined;
  base?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  pauseMs?: number;
  /** The most requests this server may send in a day, so visitors cannot use up the credits. */
  perDay?: number;
  now?: () => number;
}
type Json = Record<string, unknown>;

const MINUTES = 60_000;

export class Router {
  private readonly key: string | undefined;
  private readonly base: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;
  private readonly pauseMs: number;
  private readonly perDay: number;
  private readonly now: () => number;
  private readonly saved = new Map<string, { until: number; value: Promise<{ body: unknown; tries: number }> }>();
  private spent = { day: '', count: 0 };

  constructor(options: RouterOptions) {
    this.key = options.key || undefined;
    this.base = options.base ?? 'https://agentic.tryproduck.com/api/v1';
    this.fetcher = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.pauseMs = options.pauseMs ?? 400;
    this.perDay = options.perDay ?? 400;
    this.now = options.now ?? Date.now;
  }

  get on(): boolean { return this.key !== undefined; }

  /** One request, tried twice when the fault is likely to pass. A refusal is never tried again. */
  private async send(endpoint: string, body: Json): Promise<{ body: unknown; tries: number }> {
    if (!this.key) throw new RouterError('off', 'Live checks are switched off on this server.');
    for (let tries = 1; ; tries++) {
      const day = new Date(this.now()).toISOString().slice(0, 10);
      if (this.spent.day !== day) this.spent = { day, count: 0 };
      if (++this.spent.count > this.perDay) throw new RouterError('spent', 'Today’s live checks are used up. They start again tomorrow.', tries);
      let trouble: RouterError;
      let wait = this.pauseMs;
      try {
        const reply = await this.fetcher(`${this.base}/${endpoint}`, {
          method: 'POST', signal: AbortSignal.timeout(this.timeoutMs),
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.key}` }, body: JSON.stringify(body),
        });
        if (reply.ok) return { body: await reply.json(), tries };
        await reply.body?.cancel();
        if (reply.status === 429) {
          trouble = new RouterError('busy', 'The service is busy.', tries);
          wait = Math.min(Number(reply.headers.get('retry-after') ?? 0) * 1000 || wait, 2500);
        } else if (reply.status >= 500) trouble = new RouterError('down', 'The service had a fault.', tries);
        else throw new RouterError('refused', `The service refused the request (${reply.status}).`, tries);
      } catch (error) {
        if (error instanceof RouterError) throw error;
        trouble = (error as Error).name === 'TimeoutError' ? new RouterError('timeout', 'The service took too long.', tries) : new RouterError('down', 'The service could not be reached.', tries);
      }
      if (tries === 2) throw trouble;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  /** The same question within ten minutes costs nothing. A failure is never kept. */
  private ask(endpoint: string, body: Json, minutes: number): Promise<{ body: unknown; tries: number }> {
    const name = `${endpoint} ${JSON.stringify(body)}`;
    const known = this.saved.get(name);
    if (known && known.until > this.now()) return known.value;
    if (this.saved.size > 500) this.saved.clear();
    const value = this.send(endpoint, body);
    this.saved.set(name, { until: this.now() + minutes * MINUTES, value });
    value.catch(() => this.saved.delete(name));
    return value;
  }

  private async search(query: string, provider?: string): Promise<Json[]> {
    const { body } = await this.ask('search', provider ? { query, provider } : { query }, 60);
    const found = (body as Json | null)?.['candidates'];
    return Array.isArray(found) ? (found as Json[]) : [];
  }

  /** Works out who can do a job: first the provider, then a route that needs only what we have. */
  async discover(goal: string, have: string[], fits: (route: Route) => boolean = () => true): Promise<Route[]> {
    const providers = [...new Set((await this.search(goal)).map((entry) => String(entry['provider'] ?? entry['slug'] ?? entry['id'] ?? '')).filter(Boolean))].slice(0, 3);
    const lists = await Promise.all(providers.map(async (provider) => (await this.search(goal, provider)).map((entry): Route => ({
      routeId: String(entry['routeId'] ?? entry['route_id'] ?? ''), method: String(entry['method'] ?? 'GET').toUpperCase(), path: String(entry['path'] ?? ''),
      provider, summary: String(entry['summary'] ?? entry['description'] ?? ''),
    }))));
    return lists.flat().filter((route) => route.routeId && [...route.path.matchAll(/\{(\w+)\}/g)].every((match) => have.includes(match[1] as string)) && fits(route));
  }

  /** Finds a service for the job, calls it, and moves to the next one if it fails. */
  async run<T>(goal: string, facts: Record<string, string>, send: (route: Route) => Json, read: (body: unknown) => T | null, fits?: (route: Route) => boolean): Promise<{ value: T; reply: Reply }> {
    const started = this.now();
    const routes = (await this.discover(goal, Object.keys(facts), fits)).slice(0, 3);
    if (!routes.length) throw new RouterError('no_route', 'No service offers this.');
    let last: RouterError | null = null;
    for (const [place, route] of routes.entries()) {
      try {
        const path = Object.fromEntries([...route.path.matchAll(/\{(\w+)\}/g)].map((match) => [match[1] as string, facts[match[1] as string] as string]));
        const { body, tries } = await this.ask('call', { route_id: route.routeId, ...(Object.keys(path).length ? { path_params: path } : {}), ...send(route) }, 10);
        const value = read(unwrap(body));
        if (value === null) { last = new RouterError('no_route', 'The service answered with something else.', tries); continue; }
        return { value, reply: { body: null, route, ms: this.now() - started, tries, at: new Date(this.now()).toISOString(), picked: place ? `choice ${place + 1} of ${routes.length}, after ${place === 1 ? 'one' : 'two'} failed` : `first of ${routes.length}` } };
      } catch (error) {
        if (!(error instanceof RouterError)) throw error;
        last = error;
        if (error.trouble === 'spent' || error.trouble === 'off') break;
      }
    }
    throw last ?? new RouterError('no_route', 'No service offers this.');
  }
}

/** The router wraps what the provider said. */
export function unwrap(body: unknown): unknown {
  const box = body as Json | null;
  if (!box || typeof box !== 'object' || Array.isArray(box)) return body;
  for (const name of ['data', 'body', 'result', 'response']) if (name in box) return unwrap(box[name]);
  return body;
}
