/** Public documentation with an open licence, read from its own repository. */
export interface Source {
  id: string;
  name: string;
  repo: string;
  licence: string;
  /** Folders to read, relative to the repository root. */
  roots: string[];
  /** Turns a file path into the address a reader would open. Null means skip. */
  url(path: string): string | null;
}

const trim = (path: string): string => path.replace(/\.mdx?$/, '').replace(/(^|\/)(index|_index)$/, '');

const CLOUDFLARE = ['workers', 'pages', 'kv', 'r2', 'd1', 'durable-objects', 'queues', 'workers-ai', 'vectorize', 'hyperdrive', 'workflows', 'browser-rendering', 'browser-run', 'images', 'turnstile', 'ai-gateway', 'agents', 'containers', 'sandbox'];

export const SOURCES: Source[] = [
  {
    id: 'cloudflare', name: 'Cloudflare', repo: 'cloudflare/cloudflare-docs', licence: 'CC BY 4.0',
    roots: CLOUDFLARE.map((product) => `src/content/docs/${product}/`),
    url: (path) => (/\/(changelog|release-notes)\b/.test(path) ? null : `https://developers.cloudflare.com/${trim(path.replace('src/content/docs/', ''))}/`.replace(/\/+$/, '/')),
  },
  {
    id: 'docker', name: 'Docker', repo: 'docker/docs', licence: 'Apache 2.0',
    roots: ['content/manuals/', 'content/get-started/'],
    url: (path) => (/release-notes|\/_/.test(path.replace(/_index\.md$/, '')) ? null : `https://docs.docker.com/${trim(path.replace(/^content\/(manuals\/)?/, ''))}/`.replace(/([^:])\/+$/, '$1/')),
  },
  {
    id: 'react', name: 'React', repo: 'reactjs/react.dev', licence: 'CC BY 4.0',
    roots: ['src/content/reference/', 'src/content/learn/'],
    url: (path) => `https://react.dev/${trim(path.replace('src/content/', ''))}`.replace(/\/$/, ''),
  },
  {
    id: 'nextjs', name: 'Next.js', repo: 'vercel/next.js', licence: 'MIT',
    roots: ['docs/01-app/', 'docs/04-community/'],
    url: (path) => `https://nextjs.org/docs/${trim(path.replace(/^docs\//, '').replace(/(^|\/)\d+-/g, '$1'))}`.replace(/\/$/, ''),
  },
  {
    id: 'supabase', name: 'Supabase', repo: 'supabase/supabase', licence: 'Apache 2.0',
    roots: ['apps/docs/content/guides/'],
    url: (path) => (/\/_/.test(path) ? null : `https://supabase.com/docs/guides/${trim(path.replace('apps/docs/content/guides/', ''))}`.replace(/\/$/, '')),
  },
];
