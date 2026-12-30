/**
 * Well known projects, so a common name costs no search. Anything else is looked up live.
 * npm is given only where the package is certain, because it is also the backup for releases.
 */
export interface Known { repo: string; npm?: string; language: string }
const js = (repo: string, npm: string): Known => ({ repo, npm, language: 'JavaScript' });
export const KNOWN: Record<string, Known> = {
  next: js('vercel/next.js', 'next'), react: js('react/react', 'react'), reactnative: js('facebook/react-native', 'react-native'), reactrouter: js('remix-run/react-router', 'react-router'),
  vue: js('vuejs/core', 'vue'), svelte: js('sveltejs/svelte', 'svelte'), typescript: js('microsoft/TypeScript', 'typescript'), tailwindcss: js('tailwindlabs/tailwindcss', 'tailwindcss'),
  tailwind: js('tailwindlabs/tailwindcss', 'tailwindcss'), vite: js('vitejs/vite', 'vite'), express: js('expressjs/express', 'express'), lodash: js('lodash/lodash', 'lodash'),
  axios: js('axios/axios', 'axios'), prisma: js('prisma/orm', 'prisma'), zod: js('colinhacks/zod', 'zod'), eslint: js('eslint/eslint', 'eslint'),
  dockercompose: { repo: 'docker/compose', language: 'Go' }, django: { repo: 'django/django', language: 'Python' }, flask: { repo: 'pallets/flask', language: 'Python' },
};
/** "Next.js", "next" and "nextjs" are one project. */
export const flat = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(?<=\w{2})js$/, '');

/** The public npm registry, asked directly. Used only when the service found through Produck is busy or down. */
export async function npmLatest(name: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const reply = await fetcher(`https://registry.npmjs.org/-/package/${encodeURIComponent(name)}/dist-tags`, { signal: AbortSignal.timeout(5000) });
    const latest = reply.ok ? ((await reply.json()) as Record<string, unknown>)['latest'] : null;
    return typeof latest === 'string' && /^\d+(\.\d+)+$/.test(latest) ? latest : null;
  } catch { return null; }
}
