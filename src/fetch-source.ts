/** Downloads a repository's edit history, then only the versions of the pages we read. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { SOURCES } from './sources.ts';
import { edits, git } from './git.ts';

const only = process.argv.slice(2);
mkdirSync('.sources', { recursive: true });
for (const source of SOURCES.filter((entry) => !only.length || only.includes(entry.id))) {
  const cwd = `.sources/${source.id}`;
  const started = Date.now();
  if (!existsSync(cwd)) {
    execFileSync('git', ['clone', '-q', '--filter=blob:none', '--shallow-since=2025-01-01', '--single-branch', '--no-checkout', `https://github.com/${source.repo}.git`, cwd], { stdio: 'inherit' });
  }
  const log = git(cwd, 'log', '--first-parent', '--diff-merges=first-parent', '--raw', '--no-abbrev', '--no-renames', '--format=', 'HEAD', '--', ...source.roots);
  const ids = new Set<string>();
  for (const line of log.split('\n')) {
    const [, , , after, change] = line.split(/\s+/);
    if (after && !/^0+$/.test(after) && change && /\.mdx?$/.test(line)) ids.add(after);
  }
  execFileSync('git', ['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', 'origin', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--filter=blob:none', '--stdin'], { cwd, input: [...ids].join('\n') + '\n' });
  console.log(`${source.name}: ${ids.size} page versions, ${edits(cwd, source.roots).length} edits, ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
