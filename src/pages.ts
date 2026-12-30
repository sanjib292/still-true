/**
 * The limits pages makers publish as plain text for agents. When no search service answers, or
 * the lines it found settle nothing, we read the page itself. This does not go through Produck,
 * and the answer says so. Only the addresses in this list are ever fetched.
 */
import type { ChainPage } from './chain.ts';
import type { Maker } from './makers.ts';

/** Maker, what the statement has to mention, and the page. */
const PAGES: [maker: string, about: RegExp, url: string][] = [
  ['AWS', /\blambda\b/i, 'https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.md'],
  ['AWS', /\blambda\b.*(time|timeout|minutes|seconds|run)/i, 'https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.md'],
  ['AWS', /\bs3\b.*(multipart|part)/i, 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.md'],
  ['AWS', /\bs3\b/i, 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingObjects.md'],
  ['AWS', /\bs3\b.*(put|upload)/i, 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.md'],
  ['AWS', /\bsqs\b|simple queue/i, 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.md'],
  ['AWS', /\bdynamodb\b/i, 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.md'],
  ['Google Cloud', /\bcloud run\b.*(time|timeout|minutes|seconds)/i, 'https://docs.cloud.google.com/run/docs/configuring/request-timeout.md.txt'],
  ['Google Cloud', /\bcloud run\b/i, 'https://docs.cloud.google.com/run/quotas.md.txt'],
  ['Google Cloud', /pub\/?sub/i, 'https://docs.cloud.google.com/pubsub/quotas.md.txt'],
  ['Firebase', /firestore/i, 'https://firebase.google.com/docs/firestore/quotas.md.txt'],
  ['Firebase', /realtime/i, 'https://firebase.google.com/docs/database/usage/limits.md.txt'],
  ['Microsoft Azure', /functions?\b/i, 'https://learn.microsoft.com/en-us/azure/azure-functions/functions-scale?accept=text/markdown'],
  ['Microsoft Azure', /queue/i, 'https://learn.microsoft.com/en-us/azure/storage/queues/scalability-targets?accept=text/markdown'],
  ['Microsoft Azure', /blob/i, 'https://learn.microsoft.com/en-us/azure/storage/blobs/scalability-targets?accept=text/markdown'],
  ['Stripe', /rate|per second|requests/i, 'https://docs.stripe.com/rate-limits.md'],
  ['Stripe', /webhook/i, 'https://docs.stripe.com/webhooks.md'],
  ['Stripe', /metadata/i, 'https://docs.stripe.com/metadata.md'],
  ['Stripe', /idempoten/i, 'https://docs.stripe.com/api/idempotent_requests.md'],
  ['Vercel', /function|duration|body|bundle|memory/i, 'https://vercel.com/docs/functions/limitations.md'],
  ['Vercel', /function.*(run|time|duration|seconds)|duration/i, 'https://vercel.com/docs/functions/configuring-functions/duration.md'],
  ['Vercel', /./, 'https://vercel.com/docs/limits.md'],
  ['GitHub', /\bapi\b|per hour/i, 'https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api.md'],
  ['GitHub', /actions|workflow|runner|\bjobs?\b/i, 'https://docs.github.com/en/actions/reference/limits.md'],
  ['GitHub', /file|push/i, 'https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github.md'],
  ['OpenAI', /batch/i, 'https://developers.openai.com/api/docs/guides/batch.md'],
  ['OpenAI', /embedding/i, 'https://developers.openai.com/api/docs/guides/embeddings.md'],
  ['Anthropic', /rate|per minute|batch/i, 'https://platform.claude.com/docs/en/api/rate-limits.md'],
  ['Slack', /block/i, 'https://docs.slack.dev/reference/block-kit/blocks.md'],
  ['Slack', /rate|per (second|minute)/i, 'https://docs.slack.dev/apis/web-api/rate-limits.md'],
  ['Slack', /message|characters/i, 'https://docs.slack.dev/reference/methods/chat.postMessage.md'],
  ['Discord', /rate|per second/i, 'https://docs.discord.com/developers/topics/rate-limits.md'],
  ['Discord', /message|embed/i, 'https://docs.discord.com/developers/resources/message.md'],
  ['Twilio', /message|sms|body/i, 'https://www.twilio.com/docs/messaging/api/message-resource.md'],
  ['MongoDB', /./, 'https://www.mongodb.com/docs/manual/reference/limits.md'],
  ['Heroku', /request|router|time/i, 'https://devcenter.heroku.com/articles/request-timeout.md'],
  ['Heroku', /./, 'https://devcenter.heroku.com/articles/limits.md'],
  ['Shopify', /variant/i, 'https://help.shopify.com/en/manual/products/variants/add-variants.md'],
  ['Shopify', /rate|\bapi\b|per second/i, 'https://shopify.dev/docs/api/usage/limits.md'],
  ['Notion', /./, 'https://developers.notion.com/reference/request-limits.md'],
  ['Pinecone', /./, 'https://docs.pinecone.io/reference/api/database-limits.md'],
  ['Redis', /string|key|value/i, 'https://redis.io/docs/latest/develop/data-types/strings/index.html.md'],
  ['Telegram', /bot/i, 'https://core.telegram.org/bots/api.md'],
  ['Node.js', /http|keepalive|timeout|header/i, 'https://nodejs.org/docs/latest/api/http.md'],
];
export const pagesFor = (maker: Maker, statement: string): string[] => PAGES.filter(([name, about]) => name === maker.name && about.test(statement)).map(([, , url]) => url).slice(0, 3);

/** A line that is only a bold label, such as "**Message retention**", names what comes under it, so it counts as a heading. */
const labelled = (text: string): string => text.replace(/ ?\\?\[\d{1,2}\\?\](?!\()/g, '').replace(/^[ \t]*\|?(?:[ \t]*:?-{1,2}:?[ \t]*\|)+(?:[ \t]*:?-{1,2}:?[ \t]*)?$/gm, (row) => row.replace(/-+/g, '---')).replace(/^[ \t]*(?:[-*+][ \t]+)?\*\*([^*\n]{2,80})\*\*[ \t]*$/gm, '\n#### $1\n').replace(/^[ \t]+(?=[-*+] )/gm, '');

const HOUR = 3_600_000;
const kept = new Map<string, { until: number; page: Promise<ChainPage | null> }>();
/** Reads one listed page. A page that is slow, missing or not plain text counts as not read. */
async function read(url: string, get: typeof fetch): Promise<ChainPage | null> {
  try {
    const reply = await get(url, { signal: AbortSignal.timeout(6000), headers: { accept: 'text/markdown, text/plain;q=0.9' } });
    const type = reply.headers.get('content-type') ?? '';
    // A page that moved to another site is not the maker's page any more.
    if (!reply.ok || !/markdown|plain/.test(type) || (reply.url && new URL(reply.url).hostname !== new URL(url).hostname)) return null;
    const whole = (await reply.text()).slice(0, 400_000);
    const text = labelled(whole.replace(/^---\n[\s\S]*?\n---\n/, ''));
    const title = (/^#\s+(.+)$/m.exec(text)?.[1] ?? /^title:\s*(.+)$/m.exec(whole)?.[1] ?? '').replace(/[*_`"]|\{#.*$/g, '').trim();
    return { url: url.replace(/\.md(\.txt)?$/, '').replace(/\?accept=.*$/, '').replace(/\/index\.html$/, '/').replace(/(docs\.aws\.amazon\.com\/.*)$/, '$1.html'), title, on: '', parts: [text] };
  } catch { return null; }
}
export async function readPages(maker: Maker, statement: string, get: typeof fetch = fetch, now = Date.now()): Promise<ChainPage[]> {
  const pages = await Promise.all(pagesFor(maker, statement).map((url) => {
    const known = kept.get(url);
    if (get === fetch && known && known.until > now) return known.page;
    const page = read(url, get);
    if (get === fetch) { kept.set(url, { until: now + HOUR, page }); void page.then((got) => { if (!got) kept.delete(url); }); }
    return page;
  }));
  return pages.filter((page) => page !== null);
}
