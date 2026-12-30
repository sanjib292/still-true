import { spawn, execFileSync } from 'node:child_process';

export const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 30 });

export interface Edit { commit: string; date: string; blob: string | null; path: string; from: string }

/** Every edit that landed on the main branch, oldest first. Renames keep their history. */
export function edits(cwd: string, roots: string[]): Edit[] {
  const log = git(cwd, '-c', 'diff.renameLimit=20000', 'log', '--first-parent', '--diff-merges=first-parent', '--reverse', '--raw', '--no-abbrev', '-M',
    '--format=@%H %cs', 'HEAD', '--', ...roots);
  const out: Edit[] = [];
  let commit = '';
  let date = '';
  for (const line of log.split('\n')) {
    if (line.startsWith('@')) { [commit, date] = line.slice(1).split(' ') as [string, string]; continue; }
    const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) ([A-Z])\d*\t([^\t]+)(?:\t(.+))?$/.exec(line);
    if (!m) continue;
    const path = (m[4] ?? m[3]) as string;
    out.push({ commit, date, blob: m[2] === 'D' ? null : (m[1] as string), path, from: m[3] as string });
  }
  return out;
}

/** Reads many files from the repository in one pass. Missing ones are left out. */
export function blobs(cwd: string, ids: string[]): Promise<Map<string, string>> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['cat-file', '--batch'], { cwd, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', () => {
      const data = Buffer.concat(chunks);
      const found = new Map<string, string>();
      let at = 0;
      while (at < data.length) {
        const end = data.indexOf(10, at);
        const [id, type, size] = data.toString('utf8', at, end).split(' ') as [string, string, string];
        at = end + 1;
        if (type === 'missing') continue;
        found.set(id, data.toString('utf8', at, at + Number(size)));
        at += Number(size) + 1;
      }
      resolve(found);
    });
    child.stdin.end(ids.join('\n') + '\n');
  });
}
