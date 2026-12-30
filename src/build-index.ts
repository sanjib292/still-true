import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { SOURCES } from './sources.ts';
import { blobs, edits, git, type Edit } from './git.ts';
import { dateLines, type Version } from './history.ts';
import type { IndexFile, PageRecord } from './types.ts';

const only = process.argv.slice(2);
mkdirSync('data', { recursive: true });

for (const source of SOURCES.filter((entry) => !only.length || only.includes(entry.id))) {
  const cwd = `.sources/${source.id}`;
  const started = Date.now();
  const all = edits(cwd, source.roots);
  const firstCommit = git(cwd, 'log', '--first-parent', '--reverse', '--format=%H %cs').split('\n')[0] ?? '';
  const [boundary, historyFrom] = firstCommit.split(' ') as [string, string];

  // Follow each page through its renames, so a moved page keeps its past.
  const open = new Map<string, Edit[]>();
  for (const edit of all) {
    if (!/\.mdx?$/.test(edit.path)) continue;
    const trail = open.get(edit.from) ?? [];
    if (edit.from !== edit.path) open.delete(edit.from);
    if (edit.blob === null) open.delete(edit.path);
    else open.set(edit.path, [...trail, edit]);
  }
  const texts = await blobs(cwd, [...new Set([...open.values()].flat().map((edit) => edit.blob as string))]);
  const head = git(cwd, 'rev-parse', 'HEAD').trim();
  const pages: PageRecord[] = [];
  let missing = 0;
  for (const [path, trail] of open) {
    const url = source.url(path);
    if (!url) continue;
    const versions: Version[] = [];
    for (const edit of trail) {
      const text = texts.get(edit.blob as string);
      if (text === undefined) { missing++; continue; }
      versions.push({ commit: edit.commit, date: edit.date, source: text, first: edit.commit === boundary });
    }
    const last = versions.at(-1);
    if (!last) continue;
    const dated = dateLines(versions);
    if (!dated.lines.length) continue;
    pages.push({
      url, path, title: dated.title || url.split('/').filter(Boolean).at(-1) || url, description: dated.description,
      updated: last.first ? null : last.date, chars: last.source.length,
      // Long listings are kept out: nobody asks for one, and they would double the download.
      lines: dated.lines.filter((line) => line.kind !== 'code' || line.text.length <= 400).map((line) => (line.kind === 'code' ? { ...line, past: [] } : line)), gone: dated.gone.filter((past) => past.text.length < 600),
    });
  }
  const file: IndexFile = { source: { id: source.id, name: source.name, repo: source.repo, licence: source.licence, head, historyFrom, readOn: new Date().toISOString().slice(0, 10) }, pages };
  const json = JSON.stringify(file);
  const packed = gzipSync(json, { level: 9 });
  writeFileSync(`data/${source.id}.json.gz`, packed);
  const lines = pages.reduce((sum, page) => sum + page.lines.length, 0);
  const past = pages.reduce((sum, page) => sum + page.gone.length + page.lines.reduce((n, line) => n + line.past.length, 0), 0);
  console.log(`${source.name}: ${pages.length} pages, ${lines} lines, ${past} old lines, ${missing} versions missing, ${(packed.length / 1e6).toFixed(1)} MB packed, ${((Date.now() - started) / 1000).toFixed(1)} s, ${createHash('sha256').update(json).digest('hex').slice(0, 12)}`);
}
