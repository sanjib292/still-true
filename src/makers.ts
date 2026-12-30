/**
 * Who makes a product, and where its own docs live. Only the maker can settle a statement about
 * its product, so live pages are read from these sites and nowhere else. Written by hand: a
 * product that is not here gets pages to read and no verdict.
 */
export interface Maker { name: string; sites: string[]; /** Where it announces changes, when that is another site. */ news: string[] }
const LIST: [string, string, ...string[]][] = [
  ['aws|amazon web services|s3|lambda|dynamodb|ec2|sqs|sns|rds|ecs|eks|iam|fargate|cloudfront|cloudwatch|aurora|api gateway|step functions|eventbridge|kinesis|secrets manager|route 53|ebs|efs|elasticache|cognito|bedrock|app runner|amplify', 'AWS', 'docs.aws.amazon.com'],
  ['google cloud|gcp|cloud run|cloud functions|bigquery|gcs|cloud storage|pub/sub|gke|cloud sql|spanner|bigtable|vertex ai', 'Google Cloud', 'cloud.google.com', 'docs.cloud.google.com'],
  ['firebase|firestore|cloud messaging|fcm', 'Firebase', 'firebase.google.com'],
  ['azure|cosmos db|blob storage|service bus', 'Microsoft Azure', 'learn.microsoft.com'],
  ['gemini', 'Google Gemini', 'ai.google.dev'],
  ['stripe', 'Stripe', 'docs.stripe.com'],
  ['vercel', 'Vercel', 'vercel.com'],
  ['netlify', 'Netlify', 'docs.netlify.com'],
  ['heroku', 'Heroku', 'devcenter.heroku.com'],
  ['digitalocean', 'DigitalOcean', 'docs.digitalocean.com'],
  ['fly\\.io', 'Fly.io', 'fly.io'],
  ['github', 'GitHub', 'docs.github.com'],
  ['gitlab', 'GitLab', 'docs.gitlab.com'],
  ['bitbucket|jira|confluence', 'Atlassian', 'support.atlassian.com', 'developer.atlassian.com'],
  ['openai|chatgpt|gpt-?\\d\\S*|whisper|dall-e', 'OpenAI', 'developers.openai.com', 'platform.openai.com'],
  ['anthropic|claude', 'Anthropic', 'platform.claude.com', 'docs.claude.com', 'docs.anthropic.com'],
  ['mistral', 'Mistral', 'docs.mistral.ai'],
  ['pinecone', 'Pinecone', 'docs.pinecone.io'],
  ['slack', 'Slack', 'docs.slack.dev', 'api.slack.com'],
  ['discord', 'Discord', 'docs.discord.com', 'discord.com'],
  ['telegram', 'Telegram', 'core.telegram.org'],
  ['whatsapp|instagram graph', 'Meta', 'developers.facebook.com'],
  ['twilio', 'Twilio', 'www.twilio.com', 'help.twilio.com'],
  ['sendgrid', 'SendGrid', 'www.twilio.com', 'docs.sendgrid.com'],
  ['shopify', 'Shopify', 'shopify.dev', 'help.shopify.com'],
  ['notion', 'Notion', 'developers.notion.com', 'www.notion.com'],
  ['airtable', 'Airtable', 'airtable.com', 'support.airtable.com'],
  ['auth0', 'Auth0', 'auth0.com'],
  ['clerk', 'Clerk', 'clerk.com'],
  ['okta', 'Okta', 'developer.okta.com', 'help.okta.com'],
  ['resend', 'Resend', 'resend.com'],
  ['upstash', 'Upstash', 'upstash.com'],
  ['neon', 'Neon', 'neon.com'],
  ['planetscale', 'PlanetScale', 'planetscale.com'],
  ['postgres(?:ql)?', 'PostgreSQL', 'www.postgresql.org'],
  ['mysql', 'MySQL', 'dev.mysql.com'],
  ['mariadb', 'MariaDB', 'mariadb.com'],
  ['sqlite', 'SQLite', 'sqlite.org', 'www.sqlite.org'],
  ['redis', 'Redis', 'redis.io'],
  ['mongodb|mongo|atlas', 'MongoDB', 'www.mongodb.com'],
  ['elasticsearch', 'Elastic', 'www.elastic.co'],
  ['clickhouse', 'ClickHouse', 'clickhouse.com'],
  ['snowflake', 'Snowflake', 'docs.snowflake.com'],
  ['kafka', 'Apache Kafka', 'kafka.apache.org'],
  ['rabbitmq', 'RabbitMQ', 'www.rabbitmq.com'],
  ['kubernetes|k8s|kubectl', 'Kubernetes', 'kubernetes.io'],
  ['terraform', 'Terraform', 'developer.hashicorp.com'],
  ['nginx', 'nginx', 'nginx.org'],
  ['node(?:\\.?js)?', 'Node.js', 'nodejs.org'],
  ['npm', 'npm', 'docs.npmjs.com'],
  ['deno', 'Deno', 'docs.deno.com'],
  ['bun', 'Bun', 'bun.com', 'bun.sh'],
  ['python', 'Python', 'docs.python.org'],
  ['django', 'Django', 'docs.djangoproject.com'],
  ['fastapi', 'FastAPI', 'fastapi.tiangolo.com'],
  ['flutter|dart', 'Flutter', 'docs.flutter.dev', 'dart.dev'],
  ['vue', 'Vue', 'vuejs.org'],
  ['angular', 'Angular', 'angular.dev'],
  ['svelte(?:kit)?', 'Svelte', 'svelte.dev'],
  ['vite', 'Vite', 'vite.dev'],
  ['vitest', 'Vitest', 'vitest.dev'],
  ['jest', 'Jest', 'jestjs.io'],
  ['playwright', 'Playwright', 'playwright.dev'],
  ['prisma', 'Prisma', 'www.prisma.io'],
  ['tailwind(?:css)?', 'Tailwind CSS', 'tailwindcss.com'],
  ['typescript', 'TypeScript', 'www.typescriptlang.org'],
  ['express', 'Express', 'expressjs.com'],
];
const NEWS: Record<string, string[]> = {
  AWS: ['aws.amazon.com'], Stripe: ['stripe.com', 'docs.stripe.com'], GitHub: ['github.blog'], OpenAI: ['openai.com', 'developers.openai.com'], Anthropic: ['www.anthropic.com', 'claude.com', 'platform.claude.com'], 'Google Cloud': ['cloud.google.com', 'docs.cloud.google.com'],
  Firebase: ['firebase.blog', 'firebase.google.com'], 'Microsoft Azure': ['azure.microsoft.com', 'techcommunity.microsoft.com', 'learn.microsoft.com'], Netlify: ['www.netlify.com'], Heroku: ['devcenter.heroku.com', 'www.heroku.com'], Slack: ['docs.slack.dev', 'slack.com'], Shopify: ['shopify.dev'],
  GitLab: ['about.gitlab.com', 'docs.gitlab.com'], 'Node.js': ['nodejs.org'], MongoDB: ['www.mongodb.com'], npm: ['github.blog', 'docs.npmjs.com'], Pinecone: ['www.pinecone.io', 'docs.pinecone.io'],
};
/** Names that are also plain words count only with their capital letter. */
const CAPITAL = /^(lambda|aurora|express|slack|discord|neon|clerk|resend|notion|dart|bun|node|vue|angular|jest|atlas|mongo|aws|whisper|amplify|bedrock|python|square|kinesis|cognito|gemini|claude|mistral|confluence|spanner|vite|svelte|flutter)$/i;
const MAKERS = LIST.map(([names, name, ...sites]) => ({ name, sites, pattern: new RegExp(`(?<![\\w.@/-])(?:${names})(?![\\w-]|\\.\\w)`, 'gi') }));

/** The one maker a statement is about. Two makers in one sentence means we cannot tell whose limit it is. */
export function makerOf(statement: string): Maker | null {
  const found = MAKERS.filter(({ pattern }) => [...statement.matchAll(pattern)].some(([word]) => !CAPITAL.test(word) || /^[A-Z]/.test(word)));
  return found.length === 1 ? { name: found[0]!.name, sites: found[0]!.sites, news: NEWS[found[0]!.name] ?? found[0]!.sites } : null;
}
export const makers = [...new Set(MAKERS.map(({ name }) => name))].length;
