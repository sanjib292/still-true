/**
 * Talks to Produck's API router. Nothing here names a provider: a goal in plain words is
 * searched, the best route is picked by what it needs and what we know, and then it is called.
 */
export type Trouble = 'timeout' | 'refused' | 'busy' | 'down' | 'no_route' | 'nothing' | 'spent' | 'off';
export class RouterError extends Error {
  readonly trouble: Trouble;
  readonly tries: number;
  /** The service that answered with nothing, when one did. */
  readonly reply: Reply | null;
  /** The service that failed, once one was picked. */
  service = '';
  constructor(trouble: Trouble, message: string, tries = 1, reply: Reply | null = null) { super(message); this.trouble = trouble; this.tries = tries; this.reply = reply; }
}

export interface Route {
  routeId: string; method: string; path: string; provider: string; name: string;
  /** What the body may hold, read from the route's own card, so a request can be shaped to fit. */
  fields: string[];
}
interface Found { routes: Route[]; passed: string[] }
export interface Reply {
  route: Route; ms: number; tries: number;
  /** When the service gave this answer. Earlier than now if it is busy and its last answer is used. */
  at: string; old: boolean;
  /** Services that matched the job but were not used, and why. */
  passed: string[];
}
export interface RouterOptions {
  key: string | undefined;
  base?: string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
  pauseMs?: number;
  /** The most requests this server may send in a day, so visitors cannot use up the credits. */
  perDay?: number;
  now?: () => number;
}
type Json = Record<string, unknown>;
interface Answer { body: unknown; tries: number; at: number; old: boolean }

const MINUTES = 60_000;

/** What a program returned. The router wraps it twice: once for MCP, once for the run itself. */
function ran(answer: Json, tries: number): unknown {
  const text = ((answer['result'] as Json | undefined)?.['content'] as { text?: string }[] | undefined)?.[0]?.text;
  let run: Json = {};
  try { run = JSON.parse(text ?? '{}') as Json; } catch { /* Handled below: there is no result. */ }
  if (run['result'] === undefined || run['result'] === null) throw new RouterError('down', 'Produck’s router could not finish the run.', tries);
  return run['result'];
}

export class Router {
  private readonly key: string | undefined;
  private readonly base: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;
  private readonly pauseMs: number;
  private readonly perDay: number;
  private readonly now: () => number;
  private readonly saved = new Map<string, { until: number; value: Promise<Answer> }>();
  private readonly lastGood = new Map<string, Answer>();
  private spent = { day: '', count: 0 };

  constructor(options: RouterOptions) {
    this.key = options.key || undefined;
    this.base = options.base ?? 'https://agentic.tryproduck.com/api/v1';
    this.fetcher = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.pauseMs = options.pauseMs ?? 400;
    this.perDay = options.perDay ?? 300;
    this.now = options.now ?? Date.now;
  }

  get on(): boolean { return this.key !== undefined; }

  /** One request, tried twice when the fault is likely to pass. A refusal is never tried again. */
  private async send(endpoint: string, body: Json): Promise<Answer> {
    if (!this.key) throw new RouterError('off', 'Live checks are switched off on this server.');
    for (let tries = 1; ; tries++) {
      const day = new Date(this.now()).toISOString().slice(0, 10);
      if (this.spent.day !== day) this.spent = { day, count: 0 };
      // One run on the hosted router makes two paid calls.
      if ((this.spent.count += endpoint === 'mcp' ? 2 : 1) > this.perDay) throw new RouterError('spent', 'Today’s live checks are used up. They start again tomorrow.', tries);
      let trouble: RouterError;
      let wait = this.pauseMs;
      try {
        const reply = await this.fetcher(endpoint === 'mcp' ? new URL('/mcp', this.base).href : `${this.base}/${endpoint}`, {
          method: 'POST', signal: AbortSignal.timeout(endpoint === 'mcp' ? this.timeoutMs * 3 : this.timeoutMs),
          headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${this.key}` }, body: JSON.stringify(body),
        });
        // Produck answers 200 even when the service behind it did not: its own status is inside.
        const answer = reply.ok ? ((await reply.json()) as Json) : {};
        const status = reply.ok && endpoint === 'call' ? Number(answer['status'] ?? 200) : reply.status;
        if (status < 400 && endpoint === 'mcp') return { body: ran(answer, tries), tries, at: this.now(), old: false };
        if (status < 400) return { body: endpoint === 'call' ? answer['body'] : answer, tries, at: this.now(), old: false };
        if (status === 429 || (status === 403 && reply.ok)) {
          trouble = new RouterError('busy', 'The service is busy. Try again in a minute.', tries);
          wait = Math.min(Number(reply.headers.get('retry-after') ?? 0) * 1000 || wait, 2500);
        } else if (status >= 500) trouble = new RouterError('down', 'The service had a fault.', tries);
        else if (status === 402) throw new RouterError('refused', 'No web search credits are free right now.', tries);
        else if (status === 404) throw new RouterError('refused', 'The service has no record of this.', tries);
        else throw new RouterError('refused', `The service refused the request (${status}).`, tries);
      } catch (error) {
        if (error instanceof RouterError) throw error;
        trouble = (error as Error).name === 'TimeoutError' ? new RouterError('timeout', 'The service took too long.', tries) : new RouterError('down', 'The service could not be reached.', tries);
      }
      if (tries === 2) throw trouble;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }

  /**
   * The same question again within a few minutes costs nothing. A failure is never kept. If a
   * service that answered in the last day is busy or down, its last answer is used, marked as old.
   */
  private ask(endpoint: string, body: Json, minutes: number): Promise<Answer> {
    const name = `${endpoint} ${JSON.stringify(body)}`;
    const known = this.saved.get(name);
    if (known && known.until > this.now()) return known.value;
    if (this.saved.size > 500) { this.saved.clear(); this.lastGood.clear(); }
    const value = this.send(endpoint, body).then((answer) => { this.lastGood.set(name, answer); return answer; }, (error: unknown) => {
      const last = this.lastGood.get(name);
      this.saved.delete(name);
      if (last && this.now() - last.at < 24 * 60 * MINUTES && error instanceof RouterError && error.trouble !== 'refused') return { ...last, old: true, tries: error.tries };
      throw error;
    });
    this.saved.set(name, { until: this.now() + minutes * MINUTES, value });
    value.catch(() => {});
    return value;
  }

  /**
   * Runs a program on Produck's hosted MCP router, through its `execute` tool. One run may call
   * several services. A run that didn't get what it went for is not kept, so the next ask is new.
   */
  async execute(code: string, whole: (result: unknown) => boolean = () => true, minutes = 60): Promise<{ result: unknown; at: string; ms: number; old: boolean }> {
    const started = this.now();
    const request = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'execute', arguments: { code } } };
    const { body, at, old } = await this.ask('mcp', request, minutes);
    if (!whole(body)) for (const kept of [this.saved, this.lastGood]) kept.delete(`mcp ${JSON.stringify(request)}`);
    return { result: body, at: new Date(at).toISOString(), ms: this.now() - started, old };
  }

  private async search(query: string, provider?: string): Promise<Json[]> {
    const { body } = await this.ask('search', provider ? { query, provider } : { query }, 360);
    const found = (body as Json | null)?.[provider ? 'candidates' : 'providers'];
    return Array.isArray(found) ? (found as Json[]) : [];
  }

  /**
   * Works out who can do a job. Services are ranked by the search. A route is kept when it can be
   * called right now without anyone's account, and needs nothing in its path that we do not know.
   */
  async discover(goal: string, have: string[], fits: (route: Route) => boolean = () => true): Promise<Found> {
    const services = (await this.search(goal)).map((entry) => ({ id: String(entry['id'] ?? ''), name: String(entry['name'] ?? entry['id'] ?? '').replace(/ REST$/, '') })).filter((entry) => entry.id).slice(0, 4);
    const passed: string[] = [];
    const lists = await Promise.all(services.map(async ({ id, name }) => {
      const all = (await this.search(goal, id)).map((entry) => ({
        ready: /^(public|instant)$/.test(String(entry['auth_status'])),
        route: {
          routeId: String(entry['routeId'] ?? ''), method: String(entry['method'] ?? 'GET').toUpperCase(), path: String(entry['path'] ?? ''), provider: id, name,
          fields: Object.keys(((entry['card'] as Json | undefined)?.['requestBody'] as Json | undefined)?.['properties'] ?? {}),
        } satisfies Route,
      })).filter(({ route }) => route.routeId && [...route.path.matchAll(/\{(\w+)\}/g)].every((match) => have.includes(match[1] as string)));
      const usable = all.filter(({ ready, route }) => ready && fits(route)).map(({ route }) => route);
      if (!usable.length && all.length && all.every(({ ready }) => !ready)) passed.push(`${name} needs an account`);
      return usable;
    }));
    return { routes: lists.flat(), passed };
  }

  /** Finds a service for the job, calls it, and moves to the next one if it fails. */
  async run<T>(goal: string, facts: Record<string, string>, send: (route: Route) => Json, read: (body: unknown) => T | null, fits?: (route: Route) => boolean, minutes = 10): Promise<{ value: T; reply: Reply }> {
    const started = this.now();
    const found = await this.discover(goal, Object.keys(facts), fits);
    const routes = found.routes.slice(0, 3);
    const passed = [...found.passed];
    if (!routes.length) throw new RouterError('no_route', 'No service offers this.');
    let last: RouterError | null = null;
    for (const route of routes) {
      try {
        const path = Object.fromEntries([...route.path.matchAll(/\{(\w+)\}/g)].map((match) => [match[1] as string, facts[match[1] as string] as string]));
        const { body, tries, at, old } = await this.ask('call', { route_id: route.routeId, ...(Object.keys(path).length ? { path_params: path } : {}), ...send(route) }, minutes);
        const value = read(body);
        const reply: Reply = { route, ms: this.now() - started, tries, at: new Date(at).toISOString(), old, passed };
        if (value === null) { last = new RouterError('nothing', 'The service had nothing for this.', tries, reply); passed.push(`${route.name} had nothing for this`); continue; }
        return { value, reply };
      } catch (error) {
        if (!(error instanceof RouterError)) throw error;
        last = new RouterError(error.trouble, error.message.replace('The service', route.name), error.tries);
        last.service = route.name;
        passed.push(last.message.replace(/\.$/, ''));
        if (error.trouble === 'spent' || error.trouble === 'off') break;
      }
    }
    throw last ?? new RouterError('no_route', 'No service offers this.');
  }
}
