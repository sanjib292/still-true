/**
 * Who a statement is about. Our docs speak for five projects. A Supabase page that mentions
 * S3 says nothing about S3's own limits, so a statement about S3 gets no verdict from it.
 * Both lists are written by hand. A name missing from OUTSIDE can still slip through.
 */
const OURS: [RegExp, string[]][] = [
  // "Workers in India must be paid" is about people, so the word alone isn't enough.
  [/\bWorkers?\b(?=.*\b(cpu|memory|script|requests?|subrequests?|deploy\w*|bundle|size|big|plan|isolate|limit|cron|routes?|runtime|bindings?|variables?|logs?|secrets?|code|fetch|triggers?|startup|run|MB|MiB|ms)\b)/, ['cloudflare']],
  [/\b(Cloudflare|Wrangler|Miniflare|R2|D1|KV|Durable Objects?|Hyperdrive|Vectorize|Turnstile|AI Gateway|Browser (Run|Rendering)|Super Slurper)\b/, ['cloudflare']],
  [/\b(docker|dockerfile|buildx|buildkit)\b|\bCompose\b|\bcompose (up|down|stop|file)\b/i, ['docker', 'cloudflare']],
  [/\bsupabase\b|\bsupavisor\b/i, ['supabase']],
  [/\bnext\.?js\b|\bturbopack\b|\bNext\b(?= (app|\d))/i, ['nextjs']],
  [/\bReact\b(?! Native| Router| Query)/i, ['react', 'nextjs']],
];

/** Names that are also plain words count only with their capital letter. */
const EXACT = 'Go|Rust|Java|Ruby|Rails|Swift|Bun|Deno|Express|Slack|Stripe|Chrome|Safari|Square|Clerk|Neon|Render|Fly|Node|Vue|Angular|Svelte|Nuxt|Remix|Astro|Vite|Fastly|Notion|Linear|Discord|Zoom|Oracle|Azure|Apple|Google|Meta|Amazon|Git|Tailwind|Spring|Flask|Julia|Dart|Flutter|Windows|Linux|Android|Lambda|Aurora|Ghost|Segment|Sentry|Twitch|Steam|Unity|Expo|Zig|Elixir|Phoenix|Mongo|Cassandra|Chroma|Pinecone|Terraform|Ansible|Jenkins|Bitbucket|Salesforce|Shopify|Webflow|Intercom|Mailgun|Postmark|Resend|Upstash|Convex|Railway|Claude|Gemini|Llama|Mistral';
const ANY = 'postgres|postgresql|mysql|mariadb|sqlite|redis|valkey|memcached|mongodb|dynamodb|cassandra|elasticsearch|opensearch|clickhouse|snowflake|bigquery|cockroachdb|planetscale|firestore|firebase|kafka|rabbitmq|nats|sqs|sns|s3|ec2|ecs|eks|rds|iam|aws|gcp|gcs|cloudfront|cloudwatch|fargate|kubernetes|k8s|helm|nginx|apache|caddy|haproxy|traefik|envoy|prometheus|grafana|datadog|vercel|netlify|heroku|digitalocean|akamai|fastly|python|django|fastapi|pip|php|laravel|wordpress|kotlin|scala|perl|javascript|typescript|node\\.?js|npm|yarn|pnpm|webpack|esbuild|rollup|jest|vitest|playwright|puppeteer|graphql|grpc|openai|chatgpt|gpt-?\\d\\S*|anthropic|langchain|hugging ?face|github|gitlab|bitbucket|twilio|sendgrid|mailchimp|auth0|okta|clerk|paypal|iphone|ipad|ios|macos|ubuntu|debian|alpine|c\\+\\+|c#|\\.net|react (native|router|query)|jquery|angular|svelte|numpy|pandas|pytorch|tensorflow|sidekiq|celery|airflow|spark|hadoop|oauth|telegram|whatsapp|youtube|instagram|tiktok|twitter|linkedin|reddit';
const OUTSIDE = [new RegExp(`(?<![\\w.])(${EXACT})(?!\\w|\\.\\w)`, 'g'), new RegExp(`(?<![\\w.])(${ANY})(?!\\w)`, 'gi')];

export interface Scope { ours: Set<string> | null; outside: string[] }
export function scope(claim: string, sources: { id: string; name: string }[]): Scope {
  const ours = new Set(sources.filter(({ name }) => claim.toLowerCase().split(/[^a-z0-9.]+/).includes(name.toLowerCase())).map(({ id }) => id));
  let rest = claim;
  for (const [name, ids] of OURS) if (name.test(claim)) { for (const id of ids) ours.add(id); rest = rest.replace(new RegExp(name.source, `${name.flags}g`), ' '); }
  const outside = [...new Set(OUTSIDE.flatMap((names) => [...rest.matchAll(names)].map((match) => match[1] as string)))];
  return { ours: ours.size ? ours : null, outside };
}
