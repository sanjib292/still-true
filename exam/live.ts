/** Asks the makers' own sites about the statements in live.json, through Produck. It spends credits. Usage: node exam/live.ts [how many] [skip] */
import { readFileSync } from 'node:fs';
import { checkLive } from '../src/checker.ts';
import { load } from '../src/load.ts';
import { Router } from '../src/router.ts';

const { statements } = JSON.parse(readFileSync(new URL('./live.json', import.meta.url), 'utf8')) as { statements: { say: string; true: boolean }[] };
const [count = 5, skip = 0] = process.argv.slice(2).map(Number);
const router = new Router({ key: process.env['PRODUCK_API_KEY'] });
if (!router.on) throw new Error('Set PRODUCK_API_KEY first.');
const engine = load();
const tally: Record<string, number> = {};
for (const row of statements.slice(skip, skip + count)) {
  const live = await checkLive(engine, router, row.say);
  const key = `${row.true ? 'true' : 'false'} statement, ${live.verdict ?? 'no verdict'}`;
  tally[key] = (tally[key] ?? 0) + 1;
  console.log(`${key}: ${row.say}\n   ${live.summary}${live.evidence[0] ? `\n   ${live.evidence[0].line.slice(0, 200)}\n   ${live.evidence[0].url}` : ''}`);
}
for (const [key, n] of Object.entries(tally).sort()) console.log(`${key}: ${n}`);
