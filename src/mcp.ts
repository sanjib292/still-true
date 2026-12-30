import type { Engine, Role } from './engine.ts';
import { checkLive, needsLive } from './checker.ts';
import type { Recorded } from './recorded.ts';
import type { Router } from './router.ts';
import { sayChecked, sayFound, sayLive } from './speak.ts';

const TOOLS = [
  {
    name: 'find',
    description: 'Look up one fact in the current developer docs. Returns the exact line, its page and the day it changed, or says plainly that it is not there. Covers {sources}.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'One question, with the product and the setting named.' }, role: { type: 'string', enum: ['builder', 'buyer', 'security'], description: 'Who is asking, to rank the other pages.' }, freshness: { type: 'string', description: 'Only list other pages edited since this day, as YYYY-MM-DD.' }, changed_since: { type: 'string', description: 'Only lines that changed on or after this day, as YYYY-MM-DD.' } }, required: ['query'] },
  },
  {
    name: 'check',
    description: 'Before you state a limit, default, price, latest version or package safety from memory, check it here. Says whether it still holds, and what is true now if not. Knows the edit history of the docs of {sources}. For other makers such as AWS, Stripe or GitHub it reads their own site live, and it looks up releases and security holes live.',
    inputSchema: { type: 'object', properties: { claim: { type: 'string', description: 'One statement with its figure, such as "The default image loader fetches source images up to 300 MB".' } }, required: ['claim'] },
  },
  {
    name: 'inspect',
    description: 'See what a docs page holds and what to watch for, without reading the page.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The address of a docs page.' }, query: { type: 'string', description: 'What you hope to find on it.' } }, required: ['url'] },
  },
  {
    name: 'open',
    description: 'Show one line with the lines around it.',
    inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'The page it is on.' }, slice_id: { type: 'string', description: 'The line id that find or inspect returned.' } }, required: ['slice_id'] },
  },
];

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
interface Call { jsonrpc?: unknown; id?: string | number | null; method?: unknown; params?: Record<string, unknown> }

/** One message in, one message out. `null` means the message needs no answer. */
export async function answer(engine: Engine, router: Router, message: Call, mayAskLive: () => boolean = () => true, recorded: Recorded = {}): Promise<object | null> {
  const id = message.id ?? null;
  const ok = (result: object): object => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, text: string): object => ({ jsonrpc: '2.0', id, error: { code, message: text } });
  if (typeof message !== 'object' || message === null || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Not a JSON-RPC 2.0 message.');
  if (message.id === undefined) return null;
  const params = message.params ?? {};
  switch (message.method) {
    case 'initialize': {
      const asked = String(params['protocolVersion'] ?? '');
      return ok({ protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'still-true', version: '0.1.0' } });
    }
    case 'ping': return ok({});
    case 'tools/list': {
      const names = engine.sources.map((source) => source.name).join(', ');
      return ok({ tools: TOOLS.map((tool) => ({ ...tool, description: tool.description.replace('{sources}', names) })) });
    }
    case 'tools/call': {
      const args = (params['arguments'] ?? {}) as Record<string, unknown>;
      const text = (name: string): string => (typeof args[name] === 'string' ? (args[name] as string).trim().slice(0, 400) : '');
      const say = (body: string, isError = false): object => ok({ content: [{ type: 'text', text: body }], ...(isError ? { isError } : {}) });
      if (params['name'] === 'find') {
        const since = text('changed_since');
        if (!text('query')) return say('Give a query.', true);
        if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) return say('Write changed_since as YYYY-MM-DD.', true);
        const role = text('role');
        const freshness = text('freshness');
        if (freshness && !/^\d{4}-\d{2}-\d{2}$/.test(freshness)) return say('Write freshness as YYYY-MM-DD.', true);
        const links = engine.links(text('query'), { ...(['builder', 'buyer', 'security'].includes(role) ? { role: role as Role } : {}), ...(freshness ? { freshness } : {}) }, 3);
        return say(`${sayFound(engine.find(text('query'), since ? { changedSince: since } : {}))}${links.length ? `\nOther pages:\n${links.map((link) => `${link.url} (${link.date ? `edited ${link.date}` : 'not edited since 2025 began'}, trust ${link.trust}). ${link.reason}`).join('\n')}` : ''}`);
      }
      if (params['name'] === 'check') {
        const claim = text('claim');
        if (!claim) return say('Give a claim.', true);
        const fromDocs = needsLive(claim) ? null : sayChecked(engine.check(claim));
        if (!router.on && fromDocs) return say(fromDocs);
        if (!mayAskLive()) return say([fromDocs, 'NOT CHECKED LIVE. That is more than 20 live checks in a minute.'].filter(Boolean).join('\n'), !fromDocs);
        const live = await checkLive(engine, router, claim, undefined, recorded);
        // When the maker's own site settled it, "not found in our docs" would only confuse.
        return say([live.verdict && fromDocs?.startsWith('NOT FOUND') ? null : fromDocs, sayLive(live)].filter(Boolean).join('\n'));
      }
      if (params['name'] === 'inspect') {
        const page = engine.inspect(text('url'), text('query'));
        return page ? say([`${page.title}: ${page.url}`, ...page.warnings.map((warning) => `Watch out: ${warning}`), page.best ? `Best line: "${page.best.line.replace(/"/g, "'")}" (${page.best.slice_id})` : '', 'Sections:', ...page.outline.slice(0, 40).map((part) => `${part.slice_id} ${part.heading} (${part.lines} lines)`)].filter(Boolean).join('\n')) : say('That page is not one of the docs this engine reads.', true);
      }
      if (params['name'] === 'open') {
        const found = engine.open(text('slice_id') || text('id'));
        return found ? say(`${found.url}\n${found.lines.map((line) => `${line.asked ? '>' : ' '} ${line.line}: "${line.text.replace(/"/g, "'")}"`).join('\n')}`) : say('No line has that id. Ids change when a page changes, so run find again.', true);
      }
      return fail(-32602, 'There is no tool with that name.');
    }
    default: return fail(-32601, 'This server does not know that method.');
  }
}
